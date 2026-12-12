import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// ---- plugins nativos simulados ----
const vault = new Map<string, string>()
const prefs = new Map<string, string>()
const opened: string[] = []
let fire: (params: Record<string, string>) => void = () => {}
let loopbackFails = false
const stops: number[] = []
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }))
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: {
    get: async (k: string) => vault.get(k) ?? null,
    set: async (k: string, v: string) => void vault.set(k, v),
    remove: async (k: string) => vault.delete(k),
  },
}))
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: prefs.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void prefs.set(key, value),
  },
}))
vi.mock('@capacitor/browser', () => ({ Browser: { open: async ({ url }: { url: string }) => void opened.push(url) } }))
vi.mock('../native/loopback.ts', () => ({
  Loopback: {
    start: async () => {
      if (loopbackFails) throw new Error('"Loopback" plugin is not implemented on web')
      return { port: 4455 }
    },
    stop: async () => void stops.push(1),
    addListener: async (_e: string, h: (d: { params: Record<string, string> }) => void) => {
      fire = (params) => h({ params })
      return { remove: async () => {} }
    },
  },
}))

const auth = await import('./chatgptAuth.ts')
const { setFetch } = await import('../llm/http.ts')

// ---- servidor de autenticacao falso, com chave RSA de verdade ----
const ISS = 'https://auth.openai.com'
const enc = new TextEncoder()
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const jb = (o: unknown) => b64(enc.encode(JSON.stringify(o)))
let keyPair: CryptoKeyPair
let otherPair: CryptoKeyPair
let publicJwk: JsonWebKey

async function makeIdToken(claims: Record<string, unknown>, pair = keyPair): Promise<string> {
  const head = jb({ alg: 'RS256', kid: 'k1' })
  const body = jb({ iss: ISS, sub: 'user-1', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, email: 'ana@example.com', name: 'Ana', ...claims })
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, enc.encode(`${head}.${body}`))
  return `${head}.${body}.${b64(sig)}`
}

interface Server {
  tokenForms: Record<string, string>[]
  revokes: Record<string, string>[]
  grantScope: string
  refreshFail: string | null
  jwksDown: boolean
  idTokenKey: CryptoKeyPair | null
  nonceOverride: string | null
  hits: number
}
let srv: Server
let lastAuth: URL
let clientIssued = 'oaiapp_issued_1'
let refreshCount = 0

function install() {
  setFetch(async (input, init) => {
    const url = String(input)
    const form = init?.body ? Object.fromEntries(new URLSearchParams(String(init.body))) : {}
    if (url.endsWith('/.well-known/openid-configuration')) {
      return new Response(JSON.stringify({
        issuer: ISS, authorization_endpoint: `${ISS}/api/accounts/authorize`, token_endpoint: `${ISS}/api/accounts/oauth/token`,
        jwks_uri: `${ISS}/.well-known/jwks.json`, revocation_endpoint: `${ISS}/api/accounts/oauth/revoke`,
      }))
    }
    if (url.endsWith('/jwks.json')) return srv.jwksDown ? new Response('down', { status: 503 }) : new Response(JSON.stringify({ keys: [{ ...publicJwk, kid: 'k1', use: 'sig' }] }))
    if (url.endsWith('/oauth/revoke')) {
      srv.revokes.push(form)
      return new Response('', { status: 200 })
    }
    if (url.endsWith('/oauth/token')) {
      srv.tokenForms.push(form)
      srv.hits++
      if (form.grant_type === 'refresh_token') {
        if (srv.refreshFail) return new Response(JSON.stringify({ error: srv.refreshFail }), { status: 400 })
        refreshCount++
        return new Response(JSON.stringify({
          access_token: `access-r${refreshCount}`, token_type: 'Bearer', expires_in: 3600, refresh_token: `refresh-r${refreshCount}`, scope: srv.grantScope,
          id_token: await makeIdToken({ aud: form.client_id }, srv.idTokenKey ?? keyPair),
        }))
      }
      const nonce = srv.nonceOverride ?? lastAuth.searchParams.get('nonce')!
      return new Response(JSON.stringify({
        access_token: 'access-1', token_type: 'Bearer', expires_in: 3600, refresh_token: 'refresh-1', scope: srv.grantScope,
        id_token: await makeIdToken({ aud: form.client_id, nonce }, srv.idTokenKey ?? keyPair),
      }))
    }
    throw new Error(`unexpected fetch ${url}`)
  })
}

const ALL = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
beforeAll(async () => {
  const gen = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']) as Promise<CryptoKeyPair>
  keyPair = await gen()
  otherPair = await gen()
  publicJwk = await crypto.subtle.exportKey('jwk', keyPair.publicKey)
})
beforeEach(() => {
  vault.clear()
  prefs.clear()
  opened.length = 0
  stops.length = 0
  loopbackFails = false
  refreshCount = 0
  clientIssued = 'oaiapp_issued_1'
  srv = { tokenForms: [], revokes: [], grantScope: ALL, refreshFail: null, jwksDown: false, idTokenKey: null, nonceOverride: null, hits: 0 }
  install()
})

/** Inicia o login, espera o navegador abrir, devolve a URL de autorizacao e entrega o retorno. */
async function login(callback?: (url: URL) => Record<string, string>) {
  const p = auth.signIn()
  p.catch(() => {})
  for (let i = 0; i < 200 && !opened.length; i++) await new Promise((r) => setTimeout(r, 5))
  expect(opened).toHaveLength(1)
  lastAuth = new URL(opened[opened.length - 1])
  fire(callback ? callback(lastAuth) : { code: 'CODE-1', state: lastAuth.searchParams.get('state')!, client_id: clientIssued })
  return p
}
const stored = () => JSON.parse(vault.get('preceptora.chatgpt.connection') ?? 'null')
const expire = () => {
  const c = stored()
  c.credentials.expiresAt = Date.now() - 1000
  vault.set('preceptora.chatgpt.connection', JSON.stringify(c))
}

describe('entrar com ChatGPT', () => {
  it('pede tudo o que o protocolo exige, conclui e guarda no cofre', async () => {
    const state = await login()
    const q = lastAuth.searchParams
    expect(lastAuth.origin + lastAuth.pathname).toBe(`${ISS}/api/accounts/authorize`)
    expect(q.get('client_id')).toBe('dynamic_agent_client') // primeiro uso: registro dinamico
    expect(q.get('response_type')).toBe('code')
    expect(q.get('redirect_uri')).toBe('http://127.0.0.1:4455/auth/callback')
    expect(q.get('scope')).toBe(ALL)
    expect(q.get('resource')).toBe('https://api.openai.com/v1')
    expect(q.get('code_challenge_method')).toBe('S256')
    expect(q.get('agent_name_hint')).toBe('Preceptora')
    expect(q.get('ext_agent_host_id')).toMatch(/^urn:uuid:[0-9a-f-]{36}$/)
    for (const k of ['state', 'nonce', 'code_challenge']) expect(q.get(k)!.length).toBeGreaterThanOrEqual(43)

    expect(state).toEqual({ status: 'connected', identity: { name: 'Ana', email: 'ana@example.com' } })
    const form = srv.tokenForms[0]
    expect(form).toMatchObject({ grant_type: 'authorization_code', client_id: 'oaiapp_issued_1', code: 'CODE-1', redirect_uri: 'http://127.0.0.1:4455/auth/callback', resource: 'https://api.openai.com/v1' })
    const challenge = b64(await crypto.subtle.digest('SHA-256', enc.encode(form.code_verifier)))
    expect(challenge).toBe(q.get('code_challenge')) // PKCE: o verificador enviado confere com o desafio da URL
    expect(stored()).toMatchObject({ subject: 'user-1', status: 'connected', credentials: { accessToken: 'access-1', refreshToken: 'refresh-1' } })
    expect(JSON.parse(prefs.get('preceptora.chatgpt.registration')!).clientId).toBe('oaiapp_issued_1')
    expect(JSON.stringify([...prefs.values()])).not.toContain('access-1') // token so no cofre
    expect(stops).toHaveLength(1) // servidor local fechado
    expect(await auth.accessToken()).toBe('access-1')
  })

  it('segundo login reaproveita o client_id emitido, sem registrar de novo', async () => {
    await login()
    await auth.disconnect()
    opened.length = 0
    await login((u) => ({ code: 'CODE-2', state: u.searchParams.get('state')!, client_id: 'oaiapp_issued_1' }))
    expect(lastAuth.searchParams.get('client_id')).toBe('oaiapp_issued_1')
    expect(lastAuth.searchParams.has('agent_name_hint')).toBe(false)
  })

  it('recusa retorno com state errado, erro da OpenAI, e client_id invalido', async () => {
    await expect(login(() => ({ code: 'x', state: 'errado', client_id: clientIssued }))).rejects.toMatchObject({ code: 'invalid_state' })
    opened.length = 0
    await expect(login((u) => ({ error: 'access_denied', state: u.searchParams.get('state')! }))).rejects.toMatchObject({ code: 'access_denied' })
    opened.length = 0
    await expect(login((u) => ({ code: 'x', state: u.searchParams.get('state')!, client_id: 'dynamic_agent_client' }))).rejects.toMatchObject({ code: 'registration_incomplete' })
    expect(vault.size).toBe(0)
    expect(srv.hits).toBe(0) // nenhum codigo foi trocado
  })

  it('recusa identidade com assinatura de outra chave e com nonce de outro login', async () => {
    srv.idTokenKey = otherPair
    await expect(login()).rejects.toMatchObject({ code: 'invalid_id_token' })
    srv.idTokenKey = null
    opened.length = 0
    srv.nonceOverride = 'nonce-de-outro-login'
    await expect(login()).rejects.toMatchObject({ code: 'invalid_id_token' })
    expect(vault.size).toBe(0)
  })

  it('exige que a pessoa tenha liberado o uso do plano (escopo chatgpt.tokens.use.direct)', async () => {
    srv.grantScope = 'openid profile email offline_access'
    await expect(login()).rejects.toMatchObject({ code: 'sharing_not_granted' })
    expect(vault.size).toBe(0)
  })

  it('cancelar fecha o servidor local; sem plugin nativo da erro claro', async () => {
    const p = auth.signIn()
    p.catch(() => {})
    for (let i = 0; i < 200 && !opened.length; i++) await new Promise((r) => setTimeout(r, 5))
    auth.cancelSignIn()
    await expect(p).rejects.toMatchObject({ code: 'cancelled' })
    expect(stops.length).toBeGreaterThan(0)
    loopbackFails = true
    await expect(auth.signIn()).rejects.toMatchObject({ code: 'loopback_unavailable' })
  })
})

describe('usar e renovar', () => {
  it('sem login, avisa; com token valido nao chama a rede', async () => {
    await expect(auth.accessToken()).rejects.toMatchObject({ code: 'disconnected' })
    await login()
    const hits = srv.hits
    expect(await auth.accessToken()).toBe('access-1')
    expect(srv.hits).toBe(hits)
  })

  it('renova token vencido uma unica vez mesmo com varios pedidos juntos, e guarda o refresh novo', async () => {
    await login()
    expire()
    const tokens = await Promise.all([auth.accessToken(), auth.accessToken(), auth.accessToken()])
    expect(tokens).toEqual(['access-r1', 'access-r1', 'access-r1'])
    expect(srv.tokenForms.filter((f) => f.grant_type === 'refresh_token')).toHaveLength(1)
    expect(srv.tokenForms.at(-1)).toMatchObject({ grant_type: 'refresh_token', client_id: 'oaiapp_issued_1', refresh_token: 'refresh-1', resource: 'https://api.openai.com/v1' })
    expect(stored().credentials).toMatchObject({ accessToken: 'access-r1', refreshToken: 'refresh-r1' })
    expect(stored().pending).toBeUndefined()
  })

  it('refresh invalido: pede novo login, apaga os tokens e continua avisando', async () => {
    await login()
    expire()
    srv.refreshFail = 'invalid_grant'
    await expect(auth.accessToken()).rejects.toMatchObject({ code: 'reauth_required' })
    expect(stored()).toMatchObject({ status: 'reauth_required' })
    expect(stored().credentials).toBeUndefined()
    expect(auth.chatgptState.value.status).toBe('reauth_required')
    await expect(auth.accessToken()).rejects.toMatchObject({ code: 'reauth_required' })
  })

  it('se a verificacao da identidade falhar por rede, nao perde o token novo e nao renova de novo', async () => {
    await login()
    expire()
    srv.jwksDown = true
    await expect(auth.accessToken()).rejects.toMatchObject({ code: 'identity_verification_unavailable', retryable: true })
    expect(stored().pending.credentials.refreshToken).toBe('refresh-r1') // o refresh antigo ja foi consumido: o novo esta salvo
    const refreshes = srv.tokenForms.filter((f) => f.grant_type === 'refresh_token').length
    srv.jwksDown = false
    expect(await auth.accessToken()).toBe('access-r1')
    expect(srv.tokenForms.filter((f) => f.grant_type === 'refresh_token')).toHaveLength(refreshes) // nao consumiu outro
    expect(stored().pending).toBeUndefined()
  })

  it('renovacao com identidade de outra conta e recusada', async () => {
    await login()
    expire()
    srv.idTokenKey = otherPair
    await expect(auth.accessToken()).rejects.toMatchObject({ code: 'invalid_id_token' })
  })

  it('desconectar revoga o refresh token, apaga os tokens e mantem o registro', async () => {
    await login()
    const res = await auth.disconnect()
    expect(res.revoked).toBe(true)
    expect(srv.revokes[0]).toMatchObject({ token: 'refresh-1', token_type_hint: 'refresh_token', client_id: 'oaiapp_issued_1' })
    expect(vault.size).toBe(0)
    expect(auth.chatgptState.value).toEqual({ status: 'disconnected' })
    expect(JSON.parse(prefs.get('preceptora.chatgpt.registration')!).clientId).toBe('oaiapp_issued_1')
    await expect(auth.accessToken()).rejects.toMatchObject({ code: 'disconnected' })
  })

  it('ao abrir o app, le o estado salvo', async () => {
    await login()
    auth.chatgptState.value = { status: 'disconnected' }
    expect(await auth.loadState()).toEqual({ status: 'connected', identity: { name: 'Ana', email: 'ana@example.com' } })
  })
})

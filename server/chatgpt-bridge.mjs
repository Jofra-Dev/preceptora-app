import { createServer } from 'node:http'
import { createHash, createPublicKey, randomBytes, randomUUID, verify as verifySignature } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'

const ISSUER = 'https://auth.openai.com'
const RESOURCE = 'https://api.openai.com/v1'
const SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const CALLBACK_PATH = '/auth/callback'
const COOKIE = 'preceptora_chatgpt_session'
const SIGN_IN_TTL = 5 * 60_000
const SESSION_TTL = 30 * 24 * 60 * 60_000
const MAX_BODY = 8 * 1024 * 1024
const b64url = (value) => Buffer.from(value).toString('base64url')
const random = (size = 32) => b64url(randomBytes(size))
const json = (res, status, value, extra = {}) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra })
  res.end(JSON.stringify(value))
}

function parseCookies(header = '') {
  const out = Object.create(null)
  for (const part of header.split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function callbackPage(ok, message) {
  const title = ok ? 'Login finalizado' : 'Nao foi possivel entrar'
  const safe = String(message).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><body style="font:16px system-ui;max-width:36rem;margin:12vh auto;padding:24px;background:#110c09;color:#f6ece4"><h1>${title}</h1><p>${safe}</p><p>Voce pode fechar esta janela e voltar ao Preceptora.</p><script>setTimeout(()=>window.close(),900)</script></body></html>`
}

async function bodyJson(req, maxBytes = MAX_BODY) {
  let data = ''
  for await (const chunk of req) {
    data += chunk
    if (data.length > maxBytes) throw new Error('request_too_large')
  }
  return data ? JSON.parse(data) : {}
}

function validOrigin(req) {
  const origin = req.headers.origin
  if (!origin) return false
  try {
    const url = new URL(origin)
    const configured = (process.env.PRECEPTORA_BROWSER_ORIGINS ?? 'http://127.0.0.1:5173,http://localhost:5173,http://127.0.0.1:4173,http://localhost:4173').split(',').map((x) => x.trim())
    return url.protocol === 'http:' && configured.includes(url.origin)
  } catch {
    return false
  }
}

function decodeJwt(token) {
  const parts = token.split('.')
  if (parts.length !== 3) throw new Error('invalid_id_token')
  try {
    return { header: JSON.parse(Buffer.from(parts[0], 'base64url').toString()), payload: JSON.parse(Buffer.from(parts[1], 'base64url').toString()), signed: `${parts[0]}.${parts[1]}`, signature: Buffer.from(parts[2], 'base64url') }
  } catch {
    throw new Error('invalid_id_token')
  }
}

export function createChatGptBridge({ port = 0, host = '127.0.0.1', dataDir = join(homedir(), '.preceptora'), fetchImpl = globalThis.fetch } = {}) {
  const sessions = new Map()
  const transactions = new Map()
  const regFile = join(dataDir, 'chatgpt-registration.json')
  let registrationPromise
  let discoveryPromise
  let server
  let actualPort

  const registration = () => registrationPromise ??= (async () => {
    await mkdir(dataDir, { recursive: true, mode: 0o700 })
    try {
      const saved = JSON.parse(await readFile(regFile, 'utf8'))
      if (typeof saved.hostId === 'string' && saved.hostId.startsWith('urn:uuid:')) return saved
    } catch { /* create below */ }
    const saved = { hostId: `urn:uuid:${randomUUID()}` }
    await writeFile(regFile, JSON.stringify(saved), { mode: 0o600 })
    return saved
  })()

  const discovery = () => discoveryPromise ??= fetchImpl(`${ISSUER}/.well-known/openid-configuration`, { headers: { Accept: 'application/json' } })
    .then(async (res) => {
      const d = await res.json()
      if (!res.ok || d.issuer !== ISSUER || ![d.authorization_endpoint, d.token_endpoint, d.jwks_uri].every((u) => typeof u === 'string' && new URL(u).origin === ISSUER)) throw new Error('discovery_failed')
      return d
    }).catch((e) => { discoveryPromise = undefined; throw e })

  async function verifyIdToken(token, clientId, nonce, at = Date.now()) {
    const { header, payload, signed, signature } = decodeJwt(token)
    if (header.alg !== 'RS256') throw new Error('invalid_id_token')
    const d = await discovery()
    const res = await fetchImpl(d.jwks_uri, { headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error('identity_verification_unavailable')
    const { keys = [] } = await res.json()
    const jwk = keys.find((k) => k.kty === 'RSA' && k.kid === header.kid)
    if (!jwk) throw new Error('invalid_id_token')
    const key = createPublicKey({ key: jwk, format: 'jwk' })
    const valid = verifySignature('RSA-SHA256', Buffer.from(signed), key, signature)
    const now = Math.floor(at / 1000)
    const audOk = typeof payload.aud === 'string' ? payload.aud === clientId : Array.isArray(payload.aud) && payload.aud.includes(clientId)
    if (!valid || payload.iss !== ISSUER || !audOk || typeof payload.sub !== 'string' || !payload.sub || typeof payload.exp !== 'number' || payload.exp + 5 < now || typeof payload.iat !== 'number' || (nonce !== undefined && payload.nonce !== nonce) || (payload.azp !== undefined && payload.azp !== clientId) || (Array.isArray(payload.aud) && payload.aud.length > 1 && payload.azp !== clientId)) throw new Error('invalid_id_token')
    return { subject: payload.sub, identity: { ...(typeof payload.name === 'string' ? { name: payload.name } : {}), ...(typeof payload.email === 'string' ? { email: payload.email } : {}) } }
  }

  async function tokenRequest(form) {
    const d = await discovery()
    const res = await fetchImpl(d.token_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(form) })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(typeof data.error === 'string' ? data.error : `http_${res.status}`)
    if (typeof data.access_token !== 'string' || typeof data.token_type !== 'string' || data.token_type.toLowerCase() !== 'bearer' || typeof data.expires_in !== 'number') throw new Error('invalid_token_response')
    return { data, credentials: { accessToken: data.access_token, expiresAt: Date.now() + data.expires_in * 1000, ...(typeof data.refresh_token === 'string' ? { refreshToken: data.refresh_token } : {}) }, scopes: typeof data.scope === 'string' ? data.scope.split(/\s+/).filter(Boolean) : [] }
  }

  async function completeCallback(params) {
    const tx = transactions.get(params.state)
    if (!tx || tx.expiresAt < Date.now()) throw new Error('invalid_state')
    transactions.delete(params.state)
    const session = sessions.get(tx.sessionId)
    if (!session) throw new Error('session_expired')
    try {
      if (params.error) throw new Error(params.error)
      const clientId = params.client_id ?? tx.clientId
      if (!params.code || !clientId || !/^[a-zA-Z0-9_-]{1,200}$/.test(clientId) || clientId === 'dynamic_agent_client' || (tx.clientId && params.client_id && params.client_id !== tx.clientId)) throw new Error('registration_incomplete')
      const reg = await registration()
      if (reg.clientId !== clientId) {
        reg.clientId = clientId
        await writeFile(regFile, JSON.stringify(reg), { mode: 0o600 })
      }
      const { data, credentials, scopes } = await tokenRequest({ grant_type: 'authorization_code', client_id: clientId, code: params.code, code_verifier: tx.verifier, redirect_uri: tx.redirectUri, resource: RESOURCE })
      if (typeof data.id_token !== 'string') throw new Error('invalid_id_token')
      const who = await verifyIdToken(data.id_token, clientId, tx.nonce)
      if (session.subject && session.subject !== who.subject) throw new Error('account_mismatch')
      if (!scopes.includes('chatgpt.tokens.use.direct') || !credentials.refreshToken) throw new Error('sharing_not_granted')
      session.subject = who.subject
      session.identity = who.identity
      session.clientId = clientId
      session.scopes = scopes
      session.credentials = credentials
      session.status = 'connected'
      session.lastError = null
      session.expiresAt = Date.now() + SESSION_TTL
    } catch (e) {
      session.lastError = e instanceof Error ? e.message : 'login_failed'
      throw e
    }
  }

  async function getAccess(session) {
    if (!session || session.status !== 'connected' || !session.credentials) throw new Error('disconnected')
    if (session.credentials.expiresAt - Date.now() > 60_000) return session.credentials.accessToken
    if (!session.credentials.refreshToken) { session.status = 'reauth_required'; session.credentials = null; throw new Error('reauth_required') }
    try {
      if (!session.pendingRefresh) {
        const { data, credentials, scopes } = await tokenRequest({ grant_type: 'refresh_token', client_id: session.clientId, refresh_token: session.credentials.refreshToken, resource: RESOURCE })
        if (!credentials.refreshToken) throw new Error('invalid_token_response')
        session.pendingRefresh = { credentials, scopes, idToken: typeof data.id_token === 'string' ? data.id_token : null, receivedAt: Date.now() }
      }
      const pending = session.pendingRefresh
      if (pending.idToken) {
        const who = await verifyIdToken(pending.idToken, session.clientId, undefined, pending.receivedAt)
        if (who.subject !== session.subject) throw new Error('account_mismatch')
      }
      session.credentials = pending.credentials
      session.scopes = pending.scopes.length ? pending.scopes : session.scopes
      session.pendingRefresh = null
      return pending.credentials.accessToken
    } catch (e) {
      if (e.message === 'invalid_grant' || e.message === 'account_mismatch' || e.message === 'invalid_id_token') {
        session.status = 'reauth_required'
        session.credentials = null
        session.pendingRefresh = null
      }
      throw e
    }
  }

  function getSession(req, res, create = false) {
    const sid = parseCookies(req.headers.cookie)[COOKIE]
    let session = sid ? sessions.get(sid) : undefined
    if (session && session.expiresAt < Date.now()) {
      sessions.delete(session.id)
      session = undefined
    }
    if (!session && create) {
      const id = random(36)
      session = { id, status: 'disconnected', expiresAt: Date.now() + SESSION_TTL }
      sessions.set(id, session)
      res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(id)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL / 1000}`)
    }
    return session
  }

  async function handle(req, res) {
    const url = new URL(req.url ?? '/', `http://${host}:${actualPort ?? port}`)
    if (url.pathname === CALLBACK_PATH && req.method === 'GET') {
      try {
        await completeCallback(Object.fromEntries(url.searchParams))
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
        res.end(callbackPage(true, 'Sua conta foi conectada ao Preceptora.'))
      } catch (e) {
        const message = e instanceof Error ? e.message : 'login_failed'
        const tx = transactions.get(url.searchParams.get('state'))
        if (tx) {
          const session = sessions.get(tx.sessionId)
          if (session) session.lastError = message
          transactions.delete(url.searchParams.get('state'))
        }
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' })
        res.end(callbackPage(false, message))
      }
      return
    }

    if (!url.pathname.startsWith('/__chatgpt/')) return json(res, 404, { error: 'not_found' })
    if (!validOrigin(req)) return json(res, 403, { error: 'origin_not_allowed' })
    if (req.method === 'OPTIONS') return res.writeHead(204, { 'Access-Control-Allow-Origin': req.headers.origin, 'Access-Control-Allow-Credentials': 'true', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' }).end()

    if (url.pathname === '/__chatgpt/auth/start' && req.method === 'POST') {
      let session
      try {
        session = getSession(req, res, true)
        if (session.status === 'connected') return json(res, 409, { error: 'already_connected' })
        const reg = await registration()
        const state = random()
        const nonce = random()
        const verifier = random(48)
        const challenge = createHash('sha256').update(verifier).digest('base64url')
        const redirectUri = `http://127.0.0.1:${actualPort}${CALLBACK_PATH}`
        const d = await discovery()
        const authUrl = new URL(d.authorization_endpoint)
        authUrl.search = new URLSearchParams({ client_id: reg.clientId ?? 'dynamic_agent_client', response_type: 'code', redirect_uri: redirectUri, scope: SCOPES, resource: RESOURCE, state, nonce, code_challenge_method: 'S256', code_challenge: challenge, ext_agent_host_id: reg.hostId, ...(reg.clientId ? {} : { agent_name_hint: 'Preceptora' }), ...(session.identity?.email ? { login_hint: session.identity.email } : {}) }).toString()
        transactions.set(state, { sessionId: session.id, state, nonce, verifier, redirectUri, clientId: reg.clientId, expiresAt: Date.now() + SIGN_IN_TTL })
        session.lastError = null
        json(res, 200, { authUrl: authUrl.toString() })
      } catch (e) {
        json(res, 503, { error: e instanceof Error ? e.message : 'backend_unavailable' })
      }
      return
    }

    if (url.pathname === '/__chatgpt/auth/status' && req.method === 'GET') {
      const session = getSession(req, res, true)
      const pending = [...transactions.values()].some((tx) => tx.sessionId === session.id && tx.expiresAt >= Date.now())
      return json(res, 200, { status: session.status, pending, identity: session.identity ?? null, error: session.lastError ?? null })
    }

    if (url.pathname === '/__chatgpt/auth/cancel' && req.method === 'POST') {
      const session = getSession(req, res)
      if (session) for (const [state, tx] of transactions) if (tx.sessionId === session.id) transactions.delete(state)
      return json(res, 200, { ok: true })
    }

    if (url.pathname === '/__chatgpt/auth/logout' && req.method === 'POST') {
      const session = getSession(req, res)
      let revoked = false
      if (session?.credentials?.refreshToken && session.clientId) {
        try {
          const d = await discovery()
          if (d.revocation_endpoint) {
            const response = await fetchImpl(d.revocation_endpoint, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ token: session.credentials.refreshToken, token_type_hint: 'refresh_token', client_id: session.clientId }) })
            revoked = response.status === 200
          }
        } catch { /* the local session is cleared even if revocation is unavailable */ }
      }
      if (session) {
        sessions.delete(session.id)
        for (const [state, tx] of transactions) if (tx.sessionId === session.id) transactions.delete(state)
      }
      return json(res, 200, { ok: true, revoked }, { 'Set-Cookie': `${COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` })
    }

    if ((url.pathname === '/__chatgpt/api/models' && req.method === 'GET') || (url.pathname === '/__chatgpt/api/responses' && req.method === 'POST')) {
      const session = getSession(req, res)
      let token
      try { token = await getAccess(session) } catch (e) { return json(res, 401, { error: e instanceof Error ? e.message : 'disconnected' }) }
      let body
      if (req.method === 'POST') {
        try { body = await bodyJson(req) } catch { return json(res, 400, { error: 'invalid_request_body' }) }
      }
      const path = url.pathname.endsWith('/models') ? '/models' : '/responses'
      const ctl = new AbortController()
      res.on('close', () => { if (!res.writableEnded) ctl.abort() })
      try {
        const upstream = await fetchImpl(`${RESOURCE}${path}`, { method: req.method, headers: { Authorization: `Bearer ${token}`, Accept: path === '/responses' ? 'text/event-stream' : 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: ctl.signal })
        res.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('content-type') ?? 'application/json', 'Cache-Control': 'no-store', ...(path === '/responses' ? { 'X-Accel-Buffering': 'no' } : {}) })
        if (!upstream.body) return res.end()
        for await (const chunk of upstream.body) {
          if (!res.write(Buffer.from(chunk))) await new Promise((resolve) => res.once('drain', resolve))
        }
        res.end()
      } catch (e) {
        if (!res.headersSent) json(res, 502, { error: e instanceof Error ? e.message : 'upstream_failed' })
        else res.destroy(e instanceof Error ? e : undefined)
      }
      return
    }

    return json(res, 404, { error: 'not_found' })
  }

  return {
    async listen() {
      server = createServer((req, res) => { void handle(req, res).catch((e) => { if (!res.headersSent) json(res, 500, { error: e instanceof Error ? e.message : 'internal_error' }); else res.destroy() }) })
      await new Promise((resolve, reject) => {
        server.once('error', reject)
        server.listen(port, host, () => { server.off('error', reject); actualPort = server.address().port; resolve() })
      })
      return actualPort
    },
    close() { return new Promise((resolve) => server ? server.close(() => resolve()) : resolve()) },
    get port() { return actualPort },
  }
}

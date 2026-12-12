// Login "Sign in with ChatGPT" (programa oficial da OpenAI para apps de codigo aberto): usa o plano Plus/Pro da pessoa.
//
// Implementacao propria do protocolo OAuth documentado (autorizacao + PKCE + registro dinamico + renovacao com rotacao).
// Fatos do protocolo: https://developers.openai.com/siwc  (nao usa codigo do SDK deles, que tem licenca nao comercial).
//
// Em resumo: o app abre o navegador em auth.openai.com; a OpenAI devolve o resultado para http://127.0.0.1:PORTA/auth/callback
// (servidor minimo do plugin nativo Loopback); o app troca o codigo por tokens e guarda tudo no cofre do Android.

import { Browser } from '@capacitor/browser'
import { Capacitor } from '@capacitor/core'
import { Preferences } from '@capacitor/preferences'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { signal } from '@preact/signals'
import { doFetch } from '../llm/http.ts'
import type { TokenSource } from '../llm/chatgpt.ts'
import { Loopback } from '../native/loopback.ts'

const ISSUER = 'https://auth.openai.com'
const RESOURCE = 'https://api.openai.com/v1'
const SCOPES = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const NEED_SCOPE = 'chatgpt.tokens.use.direct'
const CALLBACK_PATH = '/auth/callback'
const APP_NAME = 'Preceptora'
const CONN_KEY = 'preceptora.chatgpt.connection' // cofre: tokens
const REG_KEY = 'preceptora.chatgpt.registration' // nao secreto: client_id emitido + id desta instalacao
const SIGN_IN_TIMEOUT_MS = 5 * 60_000

export type ChatGptStatus = 'disconnected' | 'connected' | 'reauth_required'
export interface ChatGptState {
  status: ChatGptStatus
  identity?: { name?: string; email?: string }
}
export const chatgptState = signal<ChatGptState>({ status: 'disconnected' })

export class ChatGptAuthError extends Error {
  code: string
  retryable: boolean
  constructor(code: string, message: string, retryable = false) {
    super(message)
    this.code = code
    this.retryable = retryable
  }
}

interface Credentials {
  accessToken: string
  expiresAt: number
  refreshToken?: string
}
interface Connection {
  subject: string
  identity: { name?: string; email?: string }
  scopes: string[]
  status: ChatGptStatus
  credentials?: Credentials
  /** Renovacao ja consumida mas ainda sem identidade verificada: so passa a valer depois de verificar. */
  pending?: { credentials: Credentials; scopes: string[]; idToken: string; receivedAt: number }
}
interface Registration {
  hostId: string
  clientId?: string
}

// ---------------------------------------------------------------- utilidades
const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const unb64url = (s: string): Uint8Array => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const random = (): string => b64url(crypto.getRandomValues(new Uint8Array(32)))
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

async function readJson<T>(key: string): Promise<T | null> {
  try {
    const v = await SecureStorage.get(key, false, false)
    return typeof v === 'string' ? (JSON.parse(v) as T) : null
  } catch {
    return null
  }
}
async function loadRegistration(): Promise<Registration> {
  try {
    const { value } = await Preferences.get({ key: REG_KEY })
    if (value) {
      const r = JSON.parse(value) as Registration
      if (r.hostId) return r
    }
  } catch {
    /* cria abaixo */
  }
  const fresh: Registration = { hostId: `urn:uuid:${crypto.randomUUID()}` } // opaco e estavel: uma instalacao = um host
  await Preferences.set({ key: REG_KEY, value: JSON.stringify(fresh) })
  return fresh
}
const saveRegistration = (r: Registration) => Preferences.set({ key: REG_KEY, value: JSON.stringify(r) })
const loadConnection = () => readJson<Connection>(CONN_KEY)
async function saveConnection(c: Connection): Promise<void> {
  await SecureStorage.set(CONN_KEY, JSON.stringify(c), false, false)
  publish(c)
}
function publish(c: Connection | null): void {
  chatgptState.value = c ? { status: c.status, identity: c.identity } : { status: 'disconnected' }
}

// ---------------------------------------------------------------- descoberta e identidade
interface Discovery {
  issuer: string
  authorization_endpoint: string
  token_endpoint: string
  jwks_uri: string
  revocation_endpoint?: string
}
let discoveryCache: Promise<Discovery> | undefined

export function discovery(): Promise<Discovery> {
  discoveryCache ??= (async () => {
    const res = await doFetch(`${ISSUER}/.well-known/openid-configuration`, { headers: { Accept: 'application/json' } })
    const d = (await res.json()) as Discovery
    const ok = res.ok && d.issuer === ISSUER && [d.authorization_endpoint, d.token_endpoint, d.jwks_uri].every((u) => typeof u === 'string' && new URL(u).origin === ISSUER)
    if (!ok) throw new ChatGptAuthError('discovery_failed', 'Could not verify the ChatGPT sign-in configuration.', true)
    return d
  })().catch((e) => {
    discoveryCache = undefined
    throw e instanceof ChatGptAuthError ? e : new ChatGptAuthError('network_error', 'Could not reach ChatGPT. Check your connection.', true)
  })
  return discoveryCache
}

/** Confere a assinatura (RS256 pelas chaves publicas da OpenAI) e as declaracoes do id_token. */
export async function verifyIdToken(idToken: string, clientId: string, nonce?: string, at: number = Date.now()): Promise<{ subject: string; identity: { name?: string; email?: string } }> {
  const bad = () => new ChatGptAuthError('invalid_id_token', 'The ChatGPT identity could not be verified. Please sign in again.')
  const unavailable = () => new ChatGptAuthError('identity_verification_unavailable', 'ChatGPT identity verification is temporarily unavailable. Try again shortly.', true)
  const parts = idToken.split('.')
  if (parts.length !== 3) throw bad()
  let header: Record<string, unknown>
  let payload: Record<string, unknown>
  try {
    header = JSON.parse(new TextDecoder().decode(unb64url(parts[0])))
    payload = JSON.parse(new TextDecoder().decode(unb64url(parts[1])))
  } catch {
    throw bad()
  }
  if (header.alg !== 'RS256') throw bad()
  const disc = await discovery().catch(() => {
    throw unavailable()
  })
  let jwks: { keys?: (JsonWebKey & { kid?: string })[] }
  try {
    const res = await doFetch(disc.jwks_uri, { headers: { Accept: 'application/json' } })
    if (!res.ok) throw unavailable()
    jwks = await res.json()
  } catch {
    throw unavailable()
  }
  const keys = (jwks.keys ?? []).filter((k) => k.kty === 'RSA')
  const jwk = keys.find((k) => k.kid === header.kid) ?? (header.kid ? undefined : keys[0])
  if (!jwk) throw bad()
  let valid = false
  try {
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'])
    valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, unb64url(parts[2]) as BufferSource, new TextEncoder().encode(`${parts[0]}.${parts[1]}`))
  } catch {
    throw bad()
  }
  const now = Math.floor(at / 1000)
  const aud = payload.aud
  const audOk = typeof aud === 'string' ? aud === clientId : Array.isArray(aud) && aud.includes(clientId)
  if (
    !valid || payload.iss !== ISSUER || !audOk || typeof payload.sub !== 'string' || !payload.sub ||
    typeof payload.exp !== 'number' || payload.exp + 5 < now || typeof payload.iat !== 'number' ||
    (nonce !== undefined && payload.nonce !== nonce) || (payload.azp !== undefined && payload.azp !== clientId) ||
    (Array.isArray(aud) && aud.length > 1 && payload.azp !== clientId)
  ) throw bad()
  return {
    subject: payload.sub,
    identity: { ...(typeof payload.name === 'string' ? { name: payload.name } : {}), ...(typeof payload.email === 'string' ? { email: payload.email } : {}) },
  }
}

// ---------------------------------------------------------------- tokens
async function tokenRequest(form: Record<string, string>): Promise<Record<string, unknown>> {
  const d = await discovery()
  let res: Response
  try {
    res = await doFetch(d.token_endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body: new URLSearchParams(form).toString(),
    })
  } catch {
    throw new ChatGptAuthError('network_error', 'Could not reach ChatGPT. Check your connection.', true)
  }
  let data: unknown = null
  try {
    data = await res.json()
  } catch {
    /* corpo vazio ou nao JSON */
  }
  if (!res.ok) {
    const code = isObj(data) && typeof data.error === 'string' ? data.error : `http_${res.status}`
    throw new ChatGptAuthError(code, code === 'invalid_grant' ? 'Your ChatGPT connection has expired. Sign in again.' : `ChatGPT sign-in failed (${code}).`, res.status >= 500)
  }
  if (!isObj(data)) throw new ChatGptAuthError('invalid_token_response', 'ChatGPT returned an invalid response. Please sign in again.')
  return data
}

function readTokens(data: Record<string, unknown>, requireRefresh: boolean, fallbackScope?: string, at: number = Date.now()): { scopes: string[]; credentials: Credentials } {
  const scope = typeof data.scope === 'string' ? data.scope : fallbackScope
  const bad = (m: string) => new ChatGptAuthError('invalid_token_response', `${m} Please sign in again.`)
  if (!scope) throw bad('ChatGPT did not confirm the granted permissions.')
  const scopes = scope.split(/\s+/).filter(Boolean)
  if (typeof data.access_token !== 'string' || !data.access_token || typeof data.token_type !== 'string' || data.token_type.toLowerCase() !== 'bearer' ||
      typeof data.expires_in !== 'number' || !(data.expires_in > 0)) throw bad('ChatGPT returned incomplete credentials.')
  const refresh = typeof data.refresh_token === 'string' && data.refresh_token ? data.refresh_token : undefined
  if ((requireRefresh || scopes.includes('offline_access')) && !refresh) throw bad('ChatGPT returned incomplete credentials.')
  return { scopes, credentials: { accessToken: data.access_token, expiresAt: at + data.expires_in * 1000, ...(refresh ? { refreshToken: refresh } : {}) } }
}

// ---------------------------------------------------------------- entrar
let signing: AbortController | null = null

async function webRequest(path: string, init?: RequestInit): Promise<Response> {
  return fetch(`/__chatgpt${path}`, { ...init, credentials: 'same-origin' })
}

async function webState(): Promise<ChatGptState & { pending?: boolean; error?: string | null }> {
  const res = await webRequest('/auth/status', { headers: { Accept: 'application/json' } })
  if (!res.ok) throw new ChatGptAuthError('bridge_unavailable', 'Start the local Preceptora web server to use ChatGPT in a browser.')
  return res.json()
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new ChatGptAuthError('cancelled', 'Sign-in was cancelled.'))
    const done = () => { signal.removeEventListener('abort', abort); resolve() }
    const abort = () => { clearTimeout(timer); signal.removeEventListener('abort', abort); reject(new ChatGptAuthError('cancelled', 'Sign-in was cancelled.')) }
    const timer = setTimeout(done, ms)
    signal.addEventListener('abort', abort, { once: true })
  })
}

async function signInWeb(ctl: AbortController): Promise<ChatGptState> {
  if (typeof window === 'undefined' || !['localhost', '127.0.0.1'].includes(window.location.hostname)) {
    throw new ChatGptAuthError('bridge_unavailable', 'Run Preceptora with its local web server to sign in with ChatGPT in a browser.')
  }
  // Open synchronously in the button click so browser popup blockers allow the OAuth window.
  const popup = window.open('about:blank', 'preceptora-chatgpt-login', 'popup,width=560,height=720')
  if (!popup) throw new ChatGptAuthError('popup_blocked', 'Allow popups for Preceptora, then try signing in again.')
  const closePopup = () => { if (!popup.closed) popup.close() }
  ctl.signal.addEventListener('abort', closePopup, { once: true })
  try {
    let started: Response
    try {
      started = await webRequest('/auth/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    } catch {
      throw new ChatGptAuthError('bridge_unavailable', 'Start the local Preceptora web server to use ChatGPT in a browser.')
    }
    const data = await started.json().catch(() => ({})) as { authUrl?: string; error?: string }
    if (!started.ok || !data.authUrl) throw new ChatGptAuthError(data.error ?? 'bridge_unavailable', data.error ?? 'The local ChatGPT service is unavailable.')
    popup.location.replace(data.authUrl)
    const deadline = Date.now() + SIGN_IN_TIMEOUT_MS
    while (Date.now() < deadline) {
      if (ctl.signal.aborted) throw new ChatGptAuthError('cancelled', 'Sign-in was cancelled.')
      const state = await webState()
      if (state.status === 'connected') {
        chatgptState.value = { status: state.status, identity: state.identity ?? undefined }
        return chatgptState.value
      }
      if (state.error) throw new ChatGptAuthError(state.error, state.error === 'access_denied' ? 'Sign-in was denied.' : `ChatGPT sign-in failed (${state.error}).`)
      await sleep(900, ctl.signal)
    }
    throw new ChatGptAuthError('timeout', 'The sign-in took too long. Try again.')
  } finally {
    closePopup()
    await webRequest('/auth/cancel', { method: 'POST' }).catch(() => {})
  }
}

export function cancelSignIn(): void {
  signing?.abort()
}

/** Abre o navegador, espera o retorno em 127.0.0.1 e conclui o login. */
export async function signIn(): Promise<ChatGptState> {
  if (signing) throw new ChatGptAuthError('already_running', 'A sign-in is already in progress.')
  const ctl = new AbortController()
  signing = ctl
  const handles: { remove(): Promise<void> }[] = []
  try {
    if (!Capacitor.isNativePlatform()) return await signInWeb(ctl)
    const [reg, prev] = await Promise.all([loadRegistration(), loadConnection()])
    const state = random()
    const nonce = random()
    const verifier = random()
    const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))

    // escuta ANTES de abrir o servidor/navegador: o retorno pode chegar muito rapido
    const callback = new Promise<Record<string, string>>((resolve, reject) => {
      const timer = setTimeout(() => reject(new ChatGptAuthError('timeout', 'The sign-in took too long. Try again.')), SIGN_IN_TIMEOUT_MS)
      ctl.signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new ChatGptAuthError('cancelled', 'Sign-in was cancelled.'))
      }, { once: true })
      void Loopback.addListener('callback', (ev) => {
        clearTimeout(timer)
        resolve(ev.params)
      }).then((h) => handles.push(h))
    })
    callback.catch(() => {}) // evita aviso de promessa sem tratamento se falhar antes do await

    let port: number
    try {
      ;({ port } = await Loopback.start({ path: CALLBACK_PATH, state, timeoutMs: SIGN_IN_TIMEOUT_MS }))
    } catch {
      throw new ChatGptAuthError('loopback_unavailable', 'ChatGPT sign-in only works in the installed Android app.')
    }
    const redirectUri = `http://127.0.0.1:${port}${CALLBACK_PATH}`
    const disc = await discovery() // depois do servidor local: sem o plugin nativo a mensagem certa aparece antes de qualquer rede

    const url = new URL(disc.authorization_endpoint)
    url.search = new URLSearchParams({
      client_id: reg.clientId ?? 'dynamic_agent_client', response_type: 'code', redirect_uri: redirectUri, scope: SCOPES, resource: RESOURCE,
      state, nonce, code_challenge_method: 'S256', code_challenge: challenge, ext_agent_host_id: reg.hostId,
      ...(reg.clientId ? {} : { agent_name_hint: APP_NAME }), ...(prev?.identity.email ? { login_hint: prev.identity.email } : {}),
    }).toString()
    await Browser.open({ url: url.toString() })

    const params = await callback
    if (params.state !== state) throw new ChatGptAuthError('invalid_state', 'The sign-in response did not match. Please try again.')
    if (params.error) throw new ChatGptAuthError(params.error, params.error === 'access_denied' ? 'Sign-in was denied.' : `ChatGPT sign-in failed (${params.error}).`)
    const clientId = params.client_id ?? reg.clientId
    if (!params.code || !clientId || !/^[a-zA-Z0-9_-]{1,200}$/.test(clientId) || clientId === 'dynamic_agent_client' || (reg.clientId && params.client_id && params.client_id !== reg.clientId)) {
      throw new ChatGptAuthError('registration_incomplete', 'ChatGPT did not complete app registration. Please try signing in again.')
    }
    // o codigo vale uma vez: guarda o client_id emitido ja, para uma nova tentativa nao registrar outro app
    if (reg.clientId !== clientId) await saveRegistration({ ...reg, clientId })

    const data = await tokenRequest({
      grant_type: 'authorization_code', client_id: clientId, code: params.code, code_verifier: verifier, redirect_uri: redirectUri, resource: RESOURCE,
    })
    if (typeof data.id_token !== 'string') throw new ChatGptAuthError('invalid_id_token', 'ChatGPT did not return a verifiable identity. Please try again.')
    const who = await verifyIdToken(data.id_token, clientId, nonce)
    if (prev?.subject && prev.subject !== who.subject) {
      throw new ChatGptAuthError('account_mismatch', 'This sign-in returned a different ChatGPT account. Disconnect first to switch accounts.')
    }
    const { scopes, credentials } = readTokens(data, false)
    if (!scopes.includes(NEED_SCOPE)) {
      throw new ChatGptAuthError('sharing_not_granted', 'You signed in, but did not allow using your ChatGPT plan. Sign in again and allow it.')
    }
    await saveConnection({ subject: who.subject, identity: who.identity, scopes, status: 'connected', credentials })
    return chatgptState.value
  } finally {
    await Loopback.stop().catch(() => {})
    for (const h of handles) await h.remove().catch(() => {})
    signing = null
  }
}

// ---------------------------------------------------------------- usar e renovar
let refreshing: Promise<Credentials> | null = null

async function refresh(conn: Connection): Promise<Credentials> {
  const reg = await loadRegistration()
  if (!reg.clientId) throw new ChatGptAuthError('reauth_required', 'Sign in with ChatGPT again.')
  let finalConn = conn
  if (!conn.pending) {
    if (!conn.credentials?.refreshToken) throw await needReauth(conn)
    let data: Record<string, unknown>
    try {
      data = await tokenRequest({ grant_type: 'refresh_token', client_id: reg.clientId, refresh_token: conn.credentials.refreshToken, resource: RESOURCE })
    } catch (e) {
      if (e instanceof ChatGptAuthError && e.code === 'invalid_grant') throw await needReauth(conn)
      throw e
    }
    const fields = readTokens(data, true, conn.scopes.join(' '))
    if (typeof data.id_token === 'string') {
      // a renovacao consumiu o token antigo: grava ja, e so passa a valer depois de verificar a identidade
      finalConn = { ...conn, pending: { credentials: fields.credentials, scopes: fields.scopes, idToken: data.id_token, receivedAt: Date.now() } }
      await saveConnection(finalConn)
    } else {
      finalConn = { ...conn, credentials: fields.credentials, scopes: fields.scopes }
      await saveConnection(finalConn)
      return fields.credentials
    }
  }
  const p = finalConn.pending!
  const who = await verifyIdToken(p.idToken, reg.clientId, undefined, p.receivedAt)
  if (who.subject !== conn.subject) throw await needReauth(conn, 'account_mismatch')
  const done: Connection = { subject: conn.subject, identity: who.identity, scopes: p.scopes, status: 'connected', credentials: p.credentials }
  await saveConnection(done)
  return p.credentials
}

async function needReauth(conn: Connection, code = 'reauth_required'): Promise<ChatGptAuthError> {
  await saveConnection({ ...conn, status: 'reauth_required', credentials: undefined, pending: undefined })
  return new ChatGptAuthError(code, 'Your ChatGPT connection has expired. Sign in again in Settings.')
}

/** Token de acesso valido: renova (uma vez por vez) quando falta menos de 1 minuto para expirar. */
export async function accessToken(): Promise<string> {
  const conn = await loadConnection()
  if (!conn || conn.status === 'disconnected') throw new ChatGptAuthError('disconnected', 'Sign in with ChatGPT in Settings first.')
  if (conn.status === 'reauth_required') throw new ChatGptAuthError('reauth_required', 'Your ChatGPT connection has expired. Sign in again in Settings.')
  if (!conn.pending && conn.credentials && conn.credentials.expiresAt - Date.now() > 60_000) return conn.credentials.accessToken
  refreshing ??= refresh(conn).finally(() => {
    refreshing = null
  })
  return (await refreshing).accessToken
}

export const tokenSource: TokenSource = {
  accessToken,
  request: Capacitor.isNativePlatform() ? undefined : (path, init) => webRequest(`/api${path}`, init),
}

/** Le o estado salvo (usado ao abrir o app). */
export async function loadState(): Promise<ChatGptState> {
  if (!Capacitor.isNativePlatform()) {
    try {
      const state = await webState()
      chatgptState.value = { status: state.status, identity: state.identity ?? undefined }
      return chatgptState.value
    } catch {
      chatgptState.value = { status: 'disconnected' }
      return chatgptState.value
    }
  }
  publish(await loadConnection())
  return chatgptState.value
}

/** Desconecta: apaga os tokens do aparelho e tenta revogar na OpenAI. Mantem o registro (client_id) para reconectar. */
export async function disconnect(): Promise<{ revoked: boolean }> {
  if (!Capacitor.isNativePlatform()) {
    const result = await webRequest('/auth/logout', { method: 'POST' }).then((r) => r.json()).catch(() => ({ revoked: false })) as { revoked?: boolean }
    chatgptState.value = { status: 'disconnected' }
    return { revoked: !!result.revoked }
  }
  const conn = await loadConnection()
  const reg = await loadRegistration()
  let revoked = false
  const token = conn?.pending?.credentials.refreshToken ?? conn?.credentials?.refreshToken
  if (token && reg.clientId) {
    try {
      const d = await discovery()
      if (d.revocation_endpoint) {
        const res = await doFetch(d.revocation_endpoint, {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ token, token_type_hint: 'refresh_token', client_id: reg.clientId }).toString(),
        })
        revoked = res.status === 200
      }
    } catch {
      /* os tokens locais saem de qualquer jeito */
    }
  }
  await SecureStorage.remove(CONN_KEY, false).catch(() => {})
  publish(null)
  return { revoked }
}

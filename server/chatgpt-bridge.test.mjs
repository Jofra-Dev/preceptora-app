import { afterEach, describe, expect, it } from 'vitest'
import { generateKeyPairSync, sign } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createChatGptBridge } from './chatgpt-bridge.mjs'

const origin = 'http://127.0.0.1:5173'
const scope = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const enc = (value) => Buffer.from(JSON.stringify(value)).toString('base64url')
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', use: 'sig' }
let bridge
let dir

async function setup() {
  dir = await mkdtemp(join(tmpdir(), 'preceptora-bridge-'))
  const fetchImpl = async (url, init = {}) => {
    const target = String(url)
    if (target.endsWith('/.well-known/openid-configuration')) return Response.json({
      issuer: 'https://auth.openai.com', authorization_endpoint: 'https://auth.openai.com/api/accounts/authorize',
      token_endpoint: 'https://auth.openai.com/api/accounts/oauth/token', jwks_uri: 'https://auth.openai.com/.well-known/jwks.json',
      revocation_endpoint: 'https://auth.openai.com/api/accounts/oauth/revoke',
    })
    if (target.endsWith('/jwks.json')) return Response.json({ keys: [jwk] })
    if (target.endsWith('/oauth/token')) {
      const form = new URLSearchParams(init.body)
      const authUrl = new URL(globalThis.authUrl)
      const head = enc({ alg: 'RS256', kid: 'test-key' })
      const claims = enc({ iss: 'https://auth.openai.com', sub: 'user-1', aud: form.get('client_id'), exp: Math.floor(Date.now() / 1000) + 3600, iat: Math.floor(Date.now() / 1000), nonce: authUrl.searchParams.get('nonce'), email: 'learner@example.com' })
      const input = `${head}.${claims}`
      const idToken = `${input}.${sign('RSA-SHA256', Buffer.from(input), privateKey).toString('base64url')}`
      return Response.json({ access_token: 'access-secret', refresh_token: 'refresh-secret', token_type: 'Bearer', expires_in: 3600, scope, id_token: idToken })
    }
    if (target === 'https://api.openai.com/v1/models') {
      expect(new Headers(init.headers).get('authorization')).toBe('Bearer access-secret')
      return Response.json({ models: [{ slug: 'gpt-test', visibility: 'list' }] })
    }
    throw new Error(`unexpected URL ${target}`)
  }
  bridge = createChatGptBridge({ dataDir: dir, fetchImpl })
  const port = await bridge.listen()
  return `http://127.0.0.1:${port}`
}

async function start(base) {
  const first = await fetch(`${base}/__chatgpt/auth/status`, { headers: { Origin: origin } })
  const cookie = first.headers.get('set-cookie').split(';')[0]
  const started = await fetch(`${base}/__chatgpt/auth/start`, { method: 'POST', headers: { Origin: origin, Cookie: cookie, 'Content-Type': 'application/json' }, body: '{}' })
  const { authUrl } = await started.json()
  globalThis.authUrl = authUrl
  return { cookie, authUrl: new URL(authUrl) }
}

afterEach(async () => {
  await bridge?.close()
  if (dir) await rm(dir, { recursive: true, force: true })
  delete globalThis.authUrl
})

describe('local ChatGPT backend', () => {
  it('starts the loopback OAuth flow and binds the saved app host id', async () => {
    const base = await setup()
    const { authUrl } = await start(base)
    expect(authUrl.origin).toBe('https://auth.openai.com')
    expect(authUrl.searchParams.get('client_id')).toBe('dynamic_agent_client')
    expect(authUrl.searchParams.get('redirect_uri')).toBe(`http://127.0.0.1:${bridge.port}/auth/callback`)
    expect(authUrl.searchParams.get('scope')).toBe(scope)
    expect(authUrl.searchParams.get('ext_agent_host_id')).toMatch(/^urn:uuid:/)
  })

  it('validates the OAuth callback, keeps tokens server-side, and proxies model requests', async () => {
    const base = await setup()
    const { cookie, authUrl } = await start(base)
    const callback = new URL(authUrl.searchParams.get('redirect_uri'))
    callback.search = new URLSearchParams({ code: 'one-time-code', state: authUrl.searchParams.get('state'), client_id: 'oaiapp_test' }).toString()
    const completed = await fetch(callback)
    expect(completed.status).toBe(200)
    const state = await fetch(`${base}/__chatgpt/auth/status`, { headers: { Origin: origin, Cookie: cookie } }).then((r) => r.json())
    expect(state).toMatchObject({ status: 'connected', identity: { email: 'learner@example.com' } })
    expect(JSON.stringify(state)).not.toContain('access-secret')
    expect(JSON.stringify(state)).not.toContain('refresh-secret')
    const models = await fetch(`${base}/__chatgpt/api/models`, { headers: { Origin: origin, Cookie: cookie } }).then((r) => r.json())
    expect(models.models[0].slug).toBe('gpt-test')
  })

  it('rejects requests from origins outside the local app and handles denied consent', async () => {
    const base = await setup()
    const bad = await fetch(`${base}/__chatgpt/auth/status`, { headers: { Origin: 'https://attacker.example' } })
    expect(bad.status).toBe(403)
    const { cookie, authUrl } = await start(base)
    const callback = new URL(authUrl.searchParams.get('redirect_uri'))
    callback.search = new URLSearchParams({ error: 'access_denied', state: authUrl.searchParams.get('state') }).toString()
    expect((await fetch(callback)).status).toBe(400)
    const state = await fetch(`${base}/__chatgpt/auth/status`, { headers: { Origin: origin, Cookie: cookie } }).then((r) => r.json())
    expect(state.error).toBe('access_denied')
  })
})

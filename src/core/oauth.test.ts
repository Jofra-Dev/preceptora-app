import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const vault = new Map<string, string>()
const opened: string[] = []
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: {
    get: async (k: string) => vault.get(k) ?? null,
    set: async (k: string, v: string) => void vault.set(k, v),
    remove: async (k: string) => vault.delete(k),
  },
}))
vi.mock('@capacitor/browser', () => ({ Browser: { open: async ({ url }: { url: string }) => void opened.push(url) } }))

const { challengeFor, cleanCode, finishOpenRouterLogin, hasPendingLogin, newVerifier, openRouterAuthUrl, startOpenRouterLogin, OAuthError } = await import('./oauth.ts')
const { setFetch } = await import('../llm/http.ts')

beforeEach(() => {
  vault.clear()
  opened.length = 0
})
afterEach(() => setFetch(null))

describe('PKCE', () => {
  it('challenge confere com o exemplo oficial da RFC 7636', async () => {
    expect(await challengeFor('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM')
  })
  it('verificador: aleatorio, 43 caracteres, so base64url', () => {
    const a = newVerifier()
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(newVerifier()).not.toBe(a)
  })
  it('url de autorizacao leva challenge S256 e nao leva o verificador', async () => {
    const url = new URL(openRouterAuthUrl('abc'))
    expect(url.origin + url.pathname).toBe('https://openrouter.ai/auth')
    expect(url.searchParams.get('code_challenge')).toBe('abc')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })
})

describe('login do OpenRouter', () => {
  it('abre o navegador e guarda o verificador; a url publica so o challenge', async () => {
    await startOpenRouterLogin()
    expect(opened).toHaveLength(1)
    const verifier = [...vault.values()][0]
    const url = new URL(opened[0])
    expect(url.searchParams.get('code_challenge')).toBe(await challengeFor(verifier))
    expect(opened[0]).not.toContain(verifier)
    expect(await hasPendingLogin()).toBe(true)
  })

  it('troca o codigo pela chave enviando o verificador, e depois apaga o pendente', async () => {
    await startOpenRouterLogin()
    const verifier = [...vault.values()][0]
    let body: Record<string, string> = {}
    setFetch(async (_u, init) => {
      body = JSON.parse(String((init as RequestInit).body))
      return new Response(JSON.stringify({ key: 'sk-or-v1-abc', user_id: 'u1' }), { status: 200 })
    })
    expect(await finishOpenRouterLogin('  CODE123\n')).toBe('sk-or-v1-abc')
    expect(body).toEqual({ code: 'CODE123', code_verifier: verifier, code_challenge_method: 'S256' })
    expect(await hasPendingLogin()).toBe(false)
  })

  it('aceita a url inteira colada e rejeita vazio, sem login pendente, codigo errado e rede fora', async () => {
    expect(cleanCode('https://x.app/cb?state=1&code=ABC_def-9&z=2')).toBe('ABC_def-9')
    await expect(finishOpenRouterLogin('   ')).rejects.toThrow('empty')
    await expect(finishOpenRouterLogin('abc')).rejects.toThrow('no-pending') // nunca iniciou o login
    await startOpenRouterLogin()
    setFetch(async () => new Response('{}', { status: 403 }))
    await expect(finishOpenRouterLogin('bad')).rejects.toThrow('rejected')
    expect(await hasPendingLogin()).toBe(true) // erro nao apaga: da para tentar de novo com o codigo certo
    setFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    await expect(finishOpenRouterLogin('abc')).rejects.toBeInstanceOf(OAuthError)
  })
})

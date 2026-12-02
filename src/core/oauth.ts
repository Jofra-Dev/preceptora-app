// Login por OAuth (PKCE) sem servidor. Hoje: OpenRouter, que devolve uma chave de API da conta da pessoa.
//
// Fluxo "sem callback" (headless) da documentacao do OpenRouter: o app abre a pagina de login no navegador, a pessoa autoriza,
// a pagina mostra um codigo, e a pessoa cola o codigo de volta no app. Nao precisa de servidor nem de esquema de link proprio.
// https://openrouter.ai/docs/guides/overview/auth/oauth

import { Browser } from '@capacitor/browser'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import { doFetch } from '../llm/http.ts'

const AUTH_URL = 'https://openrouter.ai/auth'
const EXCHANGE_URL = 'https://openrouter.ai/api/v1/auth/keys'
const PENDING_KEY = 'preceptora.oauth.openrouter.verifier'

const b64url = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

/** Verificador aleatorio (43 caracteres, RFC 7636). Fica so no aparelho ate a troca do codigo. */
export function newVerifier(): string {
  return b64url(crypto.getRandomValues(new Uint8Array(32)))
}

/** code_challenge = base64url(SHA-256(verifier)) */
export async function challengeFor(verifier: string): Promise<string> {
  return b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
}

export function openRouterAuthUrl(challenge: string, label = 'Preceptora'): string {
  const q = new URLSearchParams({ code_challenge: challenge, code_challenge_method: 'S256', key_label: label })
  return `${AUTH_URL}?${q}`
}

/** Comeca o login: guarda o verificador e abre o navegador. */
export async function startOpenRouterLogin(): Promise<void> {
  const verifier = newVerifier()
  await SecureStorage.set(PENDING_KEY, verifier, false, false)
  await Browser.open({ url: openRouterAuthUrl(await challengeFor(verifier)) })
}

export class OAuthError extends Error {}

/** O codigo colado pode vir com espacos, quebras de linha ou a URL inteira (?code=...). */
export function cleanCode(raw: string): string {
  const t = raw.trim()
  const m = t.match(/[?&]code=([^&\s]+)/)
  return (m ? m[1] : t).replace(/\s+/g, '')
}

/** Troca o codigo colado pela chave de API. Devolve a chave; quem chama guarda no cofre. */
export async function finishOpenRouterLogin(rawCode: string): Promise<string> {
  const code = cleanCode(rawCode)
  if (!code) throw new OAuthError('empty')
  const verifier = (await SecureStorage.get(PENDING_KEY, false, false)) as string | null
  if (!verifier) throw new OAuthError('no-pending')
  let res: Response
  try {
    res = await doFetch(EXCHANGE_URL, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: 'S256' }),
    })
  } catch (e) {
    throw new OAuthError(`network: ${(e as Error).message}`)
  }
  if (!res.ok) throw new OAuthError(res.status === 403 ? 'rejected' : `http-${res.status}`)
  const key = ((await res.json()) as { key?: string }).key
  if (!key) throw new OAuthError('no-key')
  await SecureStorage.remove(PENDING_KEY, false).catch(() => {}) // o codigo so vale uma vez
  return key
}

export async function hasPendingLogin(): Promise<boolean> {
  return !!(await SecureStorage.get(PENDING_KEY, false, false).catch(() => null))
}

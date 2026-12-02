// Chaves de API: guardadas no cofre do aparelho (Android Keystore). Nunca vao para o banco, para o log nem para servidor nosso.
// No navegador (preview/desenvolvimento) o plugin usa o localStorage: por isso a tela de ajustes avisa quando nao e seguro.

import { Capacitor } from '@capacitor/core'
import { SecureStorage } from '@aparajita/capacitor-secure-storage'

const PREFIX = 'preceptora.key.'

/** True quando as chaves ficam em cofre de verdade (app instalado), nao no localStorage do navegador. */
export const secureVault = (): boolean => Capacitor.isNativePlatform()

export async function getKey(providerId: string): Promise<string> {
  try {
    const v = await SecureStorage.get(PREFIX + providerId, false, false)
    return typeof v === 'string' ? v : ''
  } catch {
    return ''
  }
}

export async function setKey(providerId: string, key: string): Promise<void> {
  const k = key.trim()
  if (!k) {
    await SecureStorage.remove(PREFIX + providerId, false).catch(() => {})
    return
  }
  await SecureStorage.set(PREFIX + providerId, k, false, false)
}

export async function hasKey(providerId: string): Promise<boolean> {
  return (await getKey(providerId)).length > 0
}

/** Mostra so o comeco e o fim da chave ("sk-or-v1…a1b2"), para a pessoa reconhecer sem expor. */
export function maskKey(key: string): string {
  if (key.length <= 10) return key ? '••••••' : ''
  return `${key.slice(0, 6)}…${key.slice(-4)}`
}

/** Remove TODAS as chaves guardadas (usado em "apagar todos os meus dados"). */
export async function clearAllKeys(): Promise<void> {
  try {
    for (const k of await SecureStorage.keys(false)) if (k.startsWith(PREFIX)) await SecureStorage.remove(k, false)
  } catch {
    /* nada guardado */
  }
}

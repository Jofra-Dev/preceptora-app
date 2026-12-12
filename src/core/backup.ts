// Backup e restauracao dos dados (conversas, memoria, exercicios, notas, configuracoes). As chaves de API NUNCA entram no arquivo.

import { Capacitor } from '@capacitor/core'
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { Preferences } from '@capacitor/preferences'
import { getDb } from './db.ts'
import { clearAllKeys } from './secrets.ts'
import { DEFAULTS, loadSettings, settings } from './settings.ts'

const STORES = ['kv', 'topics', 'exercises', 'sessions', 'chats', 'messages', 'notes'] as const
const VERSION = 2

export interface Backup {
  app: 'preceptora'
  version: number
  exportedAt: string
  settings: unknown
  data: Record<string, { key?: IDBValidKey; value: unknown }[]>
}

export async function makeBackup(): Promise<Backup> {
  const db = await getDb()
  const data: Backup['data'] = {}
  for (const name of STORES) {
    const tx = db.transaction(name)
    const keys = await tx.store.getAllKeys()
    const values = await tx.store.getAll()
    // os guias embutidos (trust 'curated') nao entram: o app os reinstala sozinho
    data[name] = values
      .map((value, i) => ({ key: name === 'kv' ? keys[i] : undefined, value }))
      .filter((r) => !(name === 'notes' && (r.value as { trust?: string }).trust === 'curated'))
  }
  // chave de API fica de fora de proposito; o restante das configuracoes pode ir
  return { app: 'preceptora', version: VERSION, exportedAt: new Date().toISOString(), settings: settings.value, data }
}

export function parseBackup(text: string): Backup {
  let b: Backup
  try {
    b = JSON.parse(text)
  } catch {
    throw new Error('invalid json')
  }
  if (!b || b.app !== 'preceptora' || typeof b.data !== 'object' || b.version > VERSION) throw new Error('not a Preceptora backup')
  return b
}

/** Restaura por cima do que existe (mesmo id substitui). Nao apaga o que nao estiver no arquivo. */
export async function restoreBackup(b: Backup): Promise<void> {
  const db = await getDb()
  for (const name of STORES) {
    const rows = b.data[name] ?? []
    const tx = db.transaction(name, 'readwrite')
    for (const r of rows) {
      if (name === 'kv') await tx.store.put(r.value, r.key as IDBValidKey)
      else await tx.store.put(r.value)
    }
    await tx.done
  }
  if (b.settings) {
    await Preferences.set({ key: 'preceptora.settings', value: JSON.stringify({ ...DEFAULTS, ...(b.settings as object), onboarded: true }) })
    await loadSettings()
  }
}

export async function wipeAll(): Promise<void> {
  const db = await getDb()
  for (const name of [...STORES, 'audio', 'chunks'] as const) await db.clear(name)
  await Preferences.clear()
  await clearAllKeys()
  settings.value = { ...DEFAULTS }
}

/** Salva/compartilha o arquivo: no celular abre a folha de compartilhamento; no navegador baixa. */
export async function saveFile(name: string, text: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    const res = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 })
    await Share.share({ title: name, url: res.uri, dialogTitle: name })
    return
  }
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

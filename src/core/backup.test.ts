import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// plugins nativos: simulados em memoria (no teste nao ha Android)
const prefs = new Map<string, string>()
const vault = new Map<string, string>()
vi.mock('@capacitor/preferences', () => ({
  Preferences: {
    get: async ({ key }: { key: string }) => ({ value: prefs.get(key) ?? null }),
    set: async ({ key, value }: { key: string; value: string }) => void prefs.set(key, value),
    clear: async () => prefs.clear(),
  },
}))
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: {
    get: async (k: string) => vault.get(k) ?? null,
    set: async (k: string, v: string) => void vault.set(k, v),
    remove: async (k: string) => vault.delete(k),
    keys: async () => [...vault.keys()],
  },
}))
vi.mock('@capacitor/filesystem', () => ({ Filesystem: {}, Directory: {}, Encoding: {} }))
vi.mock('@capacitor/share', () => ({ Share: {} }))

const SECRET = 'sk-or-v1-SUPER-SECRET-KEY-1234567890'

const db = await import('./db.ts')
const L = await import('../learning/service.ts')
const { makeBackup, parseBackup, restoreBackup, wipeAll } = await import('./backup.ts')
const { setKey, getKey } = await import('./secrets.ts')
const { saveSettings, settings, DEFAULTS } = await import('./settings.ts')

beforeEach(async () => {
  await db.resetDb()
  prefs.clear()
  vault.clear()
  settings.value = { ...DEFAULTS }
})

async function seed() {
  const chat = await db.createChat('Oi')
  await db.addMessage({ chatId: chat.id, role: 'user', content: 'hello' })
  await db.addMessage({ chatId: chat.id, role: 'assistant', content: 'hi!' })
  await L.record('Past simple', 'grammar', 0.4, ['x'], ['irregular verbs'])
  await L.updateProfile({ level: 'B1', goal: 'trabalho' })
  await L.createMcq(chat.id, 'Past simple', 'grammar', 'Q', [{ q: 'a', options: ['b', 'c'], answer: 0 }], 'assessment', false)
  await setKey('openrouter', SECRET)
  await saveSettings({ goal: 'viajar', providerId: 'openrouter' })
  return chat
}

describe('backup', () => {
  it('exporta conversas, memoria e exercicios, e NUNCA a chave de API', async () => {
    await seed()
    const text = JSON.stringify(await makeBackup())
    expect(text).not.toContain(SECRET)
    expect(text).not.toContain('SUPER-SECRET')
    expect(text).not.toMatch(/apiKey|api_key|sk-or/i)
    const b = parseBackup(text)
    expect(b.data.messages).toHaveLength(2)
    expect(b.data.topics).toHaveLength(1)
    expect(b.data.exercises).toHaveLength(1)
  })

  it('restaura em um banco novo, com perfil, assuntos, mensagens e configuracoes', async () => {
    const chat = await seed()
    const text = JSON.stringify(await makeBackup())
    await db.resetDb()
    prefs.clear()
    settings.value = { ...DEFAULTS }
    await restoreBackup(parseBackup(text))
    expect((await db.listMessages(chat.id)).map((m) => m.content)).toEqual(['hello', 'hi!'])
    expect((await db.allTopics())[0]).toMatchObject({ name: 'Past simple', level: 40 })
    expect((await db.getProfile()).level).toBe('B1')
    expect(settings.value.goal).toBe('viajar')
    expect(settings.value.onboarded).toBe(true)
    expect(await getKey('openrouter')).toBe(SECRET) // a chave nunca saiu do cofre, e restaurar nao mexe nela
  })

  it('leva as notas no backup e as restaura em um banco novo', async () => {
    await db.putNote({ id: 'note_1', title: 'Stand-up', body: 'Ver [[Code review]]', kind: 'note', trust: 'user', origin: '', created: 1, updated: 2 })
    const text = JSON.stringify(await makeBackup())
    expect(parseBackup(text).data.notes).toHaveLength(1)
    await db.resetDb()
    await restoreBackup(parseBackup(text))
    expect((await db.getNote('note_1'))?.body).toBe('Ver [[Code review]]')
  })

  it('aceita um backup antigo (versao 1, sem notas)', async () => {
    const old = JSON.stringify({ app: 'preceptora', version: 1, exportedAt: '2026-01-01', settings: null, data: { topics: [] } })
    await restoreBackup(parseBackup(old))
    expect(await db.allNotes()).toEqual([])
  })

  it('apagar tudo tambem apaga as notas', async () => {
    await db.putNote({ id: 'note_1', title: 'x', body: '', kind: 'note', trust: 'user', origin: '', created: 1, updated: 1 })
    await wipeAll()
    expect(await db.allNotes()).toEqual([])
  })

  it('recusa arquivos que nao sao backup', () => {
    expect(() => parseBackup('nao e json')).toThrow()
    expect(() => parseBackup(JSON.stringify({ hello: 1 }))).toThrow(/not a Preceptora backup/)
    expect(() => parseBackup(JSON.stringify({ app: 'preceptora', version: 99, data: {} }))).toThrow(/not a Preceptora backup/)
  })

  it('apagar tudo remove conversas, memoria, configuracoes E as chaves', async () => {
    await seed()
    expect(vault.size).toBe(1)
    await wipeAll()
    expect(await db.listChats()).toHaveLength(0)
    expect(await db.allTopics()).toHaveLength(0)
    expect(vault.size).toBe(0)
    expect(prefs.size).toBe(0)
    expect(settings.value.onboarded).toBe(false)
    expect(settings.value.goal).toBe('')
  })
})

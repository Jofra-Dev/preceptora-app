// Banco local (IndexedDB). Tudo fica no aparelho: conversas, mensagens, memoria de aprendizado e exercicios.

import { openDB, deleteDB } from 'idb'
import type { IDBPDatabase } from 'idb'
import type { Exercise, Profile, Session, Topic } from '../learning/types.ts'

export interface ChatRow {
  id: string
  title: string
  created: number
  updated: number
}

export interface StoredMessage {
  id?: number
  chatId: string
  role: 'user' | 'assistant' | 'tool' | 'notice'
  content: string
  toolCalls?: ToolCall[]
  toolCallId?: string
  name?: string
  isError?: boolean
  meta?: Record<string, unknown> // ex.: { artifact: { type: 'learn', id } }
  level?: 'info' | 'error' | 'switch'
  model?: string
  created: number
}

export interface ToolCall {
  id: string
  name: string
  args: Record<string, unknown>
  argsError?: string
}

export type NoteKind = 'note' | 'source' | 'scenario'

/** Nota do "segundo cerebro". Os links entre notas vivem no texto, como [[Titulo]], e sao lidos de la (nada duplicado aqui). */
export interface NoteRow {
  id: string
  title: string
  body: string // markdown
  kind: NoteKind
  trust: 'user' | 'curated' // curated = fonte embutida no app, somente leitura
  origin: string // de onde veio (ex.: nome da fonte); vazio nas notas do usuario
  created: number
  updated: number
}

const NAME_DEFAULT = 'preceptora'
let dbName = NAME_DEFAULT
let dbPromise: Promise<IDBPDatabase> | null = null

export function getDb(): Promise<IDBPDatabase> {
  dbPromise ??= openDB(dbName, 3, {
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('kv')
        db.createObjectStore('topics', { keyPath: 'id' })
        const ex = db.createObjectStore('exercises', { keyPath: 'id' })
        ex.createIndex('chatId', 'chatId')
        db.createObjectStore('sessions', { keyPath: 'chatId' })
        const chats = db.createObjectStore('chats', { keyPath: 'id' })
        chats.createIndex('updated', 'updated')
        const msgs = db.createObjectStore('messages', { keyPath: 'id', autoIncrement: true })
        msgs.createIndex('chatId', 'chatId')
        db.createObjectStore('audio') // audio de ditado/pronuncia ja sintetizado (Blob), chave "exercicio:indice"
      }
      if (oldVersion < 3) {
        // vetores (embeddings) dos trechos das notas: derivados, nunca entram no backup e podem ser refeitos
        db.createObjectStore('chunks', { keyPath: 'id' }).createIndex('noteId', 'noteId')
      }
      if (oldVersion < 2) {
        const notes = db.createObjectStore('notes', { keyPath: 'id' })
        notes.createIndex('updated', 'updated')
      }
    },
  })
  return dbPromise
}

/** Para testes: troca o banco por um novo e vazio. */
export async function resetDb(name = `test-${Math.random().toString(36).slice(2)}`): Promise<void> {
  if (dbPromise) (await dbPromise).close()
  dbPromise = null
  dbName = name
  await deleteDB(name)
}

export function uid(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`
}

// ---- kv / perfil ----
export const emptyProfile = (): Profile => ({ level: '', goal: '', strengths: [], difficulties: [], updated: null })

export async function getProfile(): Promise<Profile> {
  return { ...emptyProfile(), ...((await (await getDb()).get('kv', 'profile')) as Partial<Profile> | undefined) }
}
export async function putProfile(p: Profile): Promise<void> {
  await (await getDb()).put('kv', p, 'profile')
}

// ---- assuntos ----
export async function getTopic(id: string): Promise<Topic | undefined> {
  return (await getDb()).get('topics', id)
}
export async function putTopic(t: Topic): Promise<void> {
  await (await getDb()).put('topics', t)
}
export async function allTopics(): Promise<Topic[]> {
  return (await getDb()).getAll('topics')
}

// ---- exercicios e sessoes ----
export async function getExercise(id: string): Promise<Exercise | undefined> {
  return (await getDb()).get('exercises', id)
}
export async function putExercise(e: Exercise): Promise<void> {
  await (await getDb()).put('exercises', e)
}
export async function exercisesByChat(chatId: string): Promise<Exercise[]> {
  return (await getDb()).getAllFromIndex('exercises', 'chatId', chatId)
}
export async function getSession(chatId: string): Promise<Session> {
  return ((await (await getDb()).get('sessions', chatId)) as Session | undefined) ?? { chatId, assessed: false, conversation: null, touched: 0 }
}
export async function putSession(s: Session): Promise<void> {
  await (await getDb()).put('sessions', { ...s, touched: Date.now() })
}

// ---- conversas e mensagens ----
export async function createChat(title = ''): Promise<ChatRow> {
  const now = Date.now()
  const chat: ChatRow = { id: uid('chat'), title, created: now, updated: now }
  await (await getDb()).put('chats', chat)
  return chat
}
export async function getChat(id: string): Promise<ChatRow | undefined> {
  return (await getDb()).get('chats', id)
}
export async function listChats(): Promise<ChatRow[]> {
  return ((await (await getDb()).getAll('chats')) as ChatRow[]).sort((a, b) => b.updated - a.updated)
}
export async function renameChat(id: string, title: string): Promise<void> {
  const db = await getDb()
  const chat = (await db.get('chats', id)) as ChatRow | undefined
  if (chat) await db.put('chats', { ...chat, title: title.slice(0, 120), updated: Date.now() })
}
export async function addMessage(m: Omit<StoredMessage, 'id' | 'created'>): Promise<StoredMessage> {
  const db = await getDb()
  const row: StoredMessage = { ...m, created: Date.now() }
  row.id = (await db.add('messages', row)) as number
  const chat = (await db.get('chats', m.chatId)) as ChatRow | undefined
  if (chat) await db.put('chats', { ...chat, updated: row.created })
  return row
}
export async function listMessages(chatId: string): Promise<StoredMessage[]> {
  return ((await (await getDb()).getAllFromIndex('messages', 'chatId', chatId)) as StoredMessage[]).sort((a, b) => (a.id ?? 0) - (b.id ?? 0))
}

/** Apaga uma conversa. Devolve uma copia completa para "desfazer" (a tela mostra o aviso por alguns segundos). */
export async function deleteChat(id: string): Promise<{ chat: ChatRow; messages: StoredMessage[] } | null> {
  const db = await getDb()
  const chat = (await db.get('chats', id)) as ChatRow | undefined
  if (!chat) return null
  const messages = await listMessages(id)
  const tx = db.transaction(['chats', 'messages'], 'readwrite')
  for (const m of messages) await tx.objectStore('messages').delete(m.id as number)
  await tx.objectStore('chats').delete(id)
  await tx.done
  return { chat, messages }
}
export async function restoreChat(copy: { chat: ChatRow; messages: StoredMessage[] }): Promise<void> {
  const db = await getDb()
  await db.put('chats', copy.chat)
  for (const m of copy.messages) await db.put('messages', m)
}

// ---- notas ----
export async function getNote(id: string): Promise<NoteRow | undefined> {
  return (await getDb()).get('notes', id)
}
export async function putNote(n: NoteRow): Promise<void> {
  await (await getDb()).put('notes', n)
}
export async function allNotes(): Promise<NoteRow[]> {
  return ((await (await getDb()).getAll('notes')) as NoteRow[]).sort((a, b) => b.updated - a.updated)
}
export async function deleteNote(id: string): Promise<void> {
  await (await getDb()).delete('notes', id)
}

// ---- vetores dos trechos (busca por significado) ----
/** Vetor ja normalizado (comprimento 1) de um trecho. `h` identifica o texto + modelo: mudou, refaz. */
export interface ChunkVec {
  id: string // id do trecho: "<idDaNota>#<n>"
  noteId: string
  h: string
  model: string
  vec: Float32Array
}
export async function allChunkVecs(): Promise<ChunkVec[]> {
  return (await getDb()).getAll('chunks')
}
export async function putChunkVecs(rows: ChunkVec[]): Promise<void> {
  const tx = (await getDb()).transaction('chunks', 'readwrite')
  for (const r of rows) await tx.store.put(r)
  await tx.done
}
export async function deleteChunkVecs(ids: string[]): Promise<void> {
  const tx = (await getDb()).transaction('chunks', 'readwrite')
  for (const id of ids) await tx.store.delete(id)
  await tx.done
}
export async function clearChunkVecs(): Promise<void> {
  await (await getDb()).clear('chunks')
}

// ---- audio ja gerado ----
export async function getAudio(key: string): Promise<Blob | undefined> {
  return (await getDb()).get('audio', key)
}
export async function putAudio(key: string, blob: Blob): Promise<void> {
  await (await getDb()).put('audio', blob, key)
}

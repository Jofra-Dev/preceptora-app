// Estado global da interface e as acoes principais (enviar, parar, abrir/apagar conversa).

import { signal } from '@preact/signals'
import { runTurn } from '../agent/loop.ts'
import * as db from '../core/db.ts'
import type { ChatRow, StoredMessage } from '../core/db.ts'
import { t } from '../core/i18n.ts'
import { providerConfig, settings } from '../core/settings.ts'
import { chatgptState, loadState, tokenSource } from '../core/chatgptAuth.ts'
import { getKey } from '../core/secrets.ts'
import { embedSetup, syncEmbeddings } from '../knowledge/embed.ts'
import { installPack } from '../knowledge/pack.ts'
import { getLang } from '../learning/service.ts'
import { makeProvider } from '../llm/presets.ts'

export type Tab = 'today' | 'chat' | 'notes' | 'progress' | 'settings'
export const tab = signal<Tab>('today')
export const chats = signal<ChatRow[]>([])
export const activeChat = signal<string | null>(null)
export const messages = signal<StoredMessage[]>([])
export const streaming = signal('') // texto que esta chegando agora
export const running = signal(false)
export const keyReady = signal(false)
export const historyOpen = signal(false)
/** Painel de acoes rapidas (botao + da barra inferior). */
export const quickOpen = signal(false)
/** Pratica pedida pelo botao + (sem IA): a aba Hoje abre e consome. */
export const practiceRequest = signal<'review' | 'dictation' | 'pronunciation' | 'level' | null>(null)
/** Pedido para a aba Notas: abrir direto uma nota nova. A tela consome e zera. */
export const notesIntent = signal<'new' | null>(null)
export const toast = signal<{ text: string; action?: { label: string; run: () => void } } | null>(null)
/** Uma sessao de tarefas esta em tela cheia: a barra inferior some. */
export const immersive = signal(false)
/** Aumenta quando algo na memoria muda: a tela de progresso se atualiza. */
export const memoryVersion = signal(0)

let controller: AbortController | null = null
let toastTimer: ReturnType<typeof setTimeout> | undefined

export function showToast(text: string, action?: { label: string; run: () => void }, ms = 4500): void {
  clearTimeout(toastTimer)
  toast.value = { text, action }
  toastTimer = setTimeout(() => (toast.value = null), action ? Math.max(ms, 6000) : ms)
}

export async function refreshChats(): Promise<void> {
  chats.value = await db.listChats()
}

export async function refreshKeyState(): Promise<void> {
  const cfg = providerConfig()
  if (cfg.kind === 'chatgpt') {
    await loadState()
    keyReady.value = chatgptState.value.status === 'connected'
    return
  }
  keyReady.value = cfg.keyOptional ? true : (await getKey(cfg.id)).length > 0
}

export async function openChat(id: string | null): Promise<void> {
  if (running.value) stop()
  activeChat.value = id
  streaming.value = ''
  messages.value = id ? await db.listMessages(id) : []
  historyOpen.value = false
  tab.value = 'chat'
}

export async function newChat(): Promise<void> {
  await openChat(null)
}

export async function initApp(): Promise<void> {
  await installPack().catch(() => undefined) // guias embutidos; uma falha aqui nao pode impedir o app de abrir
  if (embedSetup()) void syncEmbeddings().catch(() => undefined) // busca por significado ligada: poe os vetores em dia em segundo plano
  await refreshChats()
  await refreshKeyState()
  const last = chats.value[0]
  if (last) {
    const keep = tab.value // abrir a ultima conversa nao deve tirar a pessoa da tela em que ela esta
    await openChat(last.id)
    tab.value = keep
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
/** Espera a resposta atual terminar (os cartoes de exercicio enviam resultados por codigo). */
export async function whenIdle(timeoutMs = 120_000): Promise<void> {
  const t0 = Date.now()
  while (running.value && Date.now() - t0 < timeoutMs) await wait(250)
}

async function pushMessage(m: StoredMessage): Promise<void> {
  if (m.chatId === activeChat.value) messages.value = [...messages.value, m]
  if (m.role === 'tool' && m.meta) memoryVersion.value++
}

async function respond(chatId: string): Promise<void> {
  const cfg = providerConfig()
  const chat = cfg.kind === 'chatgpt'
  const key = chat ? '' : await getKey(cfg.id)
  if (chat ? chatgptState.value.status !== 'connected' && (await loadState()).status !== 'connected' : !key && !cfg.keyOptional) {
    showToast(t('noKeyTitle'))
    tab.value = 'settings'
    return
  }
  controller = new AbortController()
  running.value = true
  streaming.value = ''
  const status = await runTurn({
    chatId, provider: makeProvider(cfg, key, tokenSource), model: cfg.model, signal: controller.signal, lang: getLang(),
    assistantName: settings.value.assistantName, goal: settings.value.goal,
    events: {
      onMessage: (m) => {
        streaming.value = ''
        void pushMessage(m)
      },
      onDelta: (text) => {
        if (chatId === activeChat.value) streaming.value += text
      },
    },
  }).catch((e: unknown) => (e instanceof Error ? e.message : String(e)))
  streaming.value = ''
  running.value = false
  controller = null
  if (status !== 'done' && status !== 'aborted') {
    await pushMessage(await db.addMessage({ chatId, role: 'notice', level: 'error', content: status }))
  }
  await refreshChats()
  memoryVersion.value++
}

/** Envia uma mensagem do usuario. `hidden` = resumo de exercicio enviado a professora sem aparecer como balao. */
export async function send(text: string, opts: { hidden?: boolean; chatId?: string } = {}): Promise<void> {
  const body = text.trim()
  if (!body) return
  if (opts.hidden) await whenIdle()
  else if (running.value) return
  let chatId = opts.chatId ?? activeChat.value
  if (!chatId) {
    const chat = await db.createChat(body.replace(/\s+/g, ' ').slice(0, 50))
    chatId = chat.id
    activeChat.value = chat.id
    messages.value = []
  } else if (!(await db.listMessages(chatId)).length) await db.renameChat(chatId, body.replace(/\s+/g, ' ').slice(0, 50))
  const row = await db.addMessage({ chatId, role: 'user', content: body, meta: opts.hidden ? { hidden: true } : undefined })
  await pushMessage(row)
  await refreshChats()
  await respond(chatId)
}

export function stop(): void {
  controller?.abort()
}

let pendingDelete: { copy: Awaited<ReturnType<typeof db.deleteChat>> } | null = null

/** Apaga na hora (some da lista) e permite desfazer enquanto o aviso esta na tela. */
export async function removeChat(id: string): Promise<void> {
  const copy = await db.deleteChat(id)
  if (!copy) return
  pendingDelete = { copy }
  if (activeChat.value === id) await openChat(null)
  await refreshChats()
  showToast(t('chatDeleted'), {
    label: t('undo'),
    run: async () => {
      if (pendingDelete?.copy) await db.restoreChat(pendingDelete.copy)
      pendingDelete = null
      await refreshChats()
      toast.value = null
    },
  })
}

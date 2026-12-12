// Loop do agente: modelo -> ferramentas -> modelo, ate responder sem ferramentas. Tudo roda no aparelho.

import * as db from '../core/db.ts'
import type { StoredMessage, ToolCall } from '../core/db.ts'
import { knowledgeContext } from '../knowledge/retrieve.ts'
import * as L from '../learning/service.ts'
import type { ChatMsg, Provider, ToolSpec } from '../llm/types.ts'
import { Aborted, LLMError } from '../llm/types.ts'
import { persona } from './prompt.ts'
import { TOOL_SPECS, runTool } from './tools.ts'

const CONTEXT_CHARS = 240_000
const NUDGE =
  '[System] You said you would do something but did not emit any tool call. Do it NOW: emit the needed tool call(s) in this turn. ' +
  'If you actually need no tool, answer completely and finally.'
const EMPTY_NUDGE = '[System] Your previous reply was empty. Answer the last request now, with text and, if needed, the tool call(s).'

const INTENT = /\b(vou|vamos|irei|ja vou|deixa eu|deixe-me|agora vou|i will|i'll|let me|let's|i am going to|i'm going to|voy a|vamos a|dejame)\b/i
const DONE = /\b(pronto|feito|concluido|criei|salvei|registrei|done|created|saved|recorded|here is|here's|listo|cree|guarde|nao consigo|nao posso|can't|cannot)\b/i
const PROMISE_SAVE = /\b(vou|irei|vamos|i will|i'll|let me)\s+(guardar|registrar|anotar|salvar|atualizar|save|record|log|note|update)\b/i

const plain = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '')

/** True se a resposta so ANUNCIA uma acao ("vou criar...", "I'll record that") sem te-la feito. */
export function announcesAction(text: string): boolean {
  const t = (text ?? '').trim()
  if (!t || t.length > 1200 || t.slice(-160).includes('?')) return false
  const norm = plain(t)
  if (PROMISE_SAVE.test(norm)) return true
  return INTENT.test(norm.slice(0, 260)) && !DONE.test(norm)
}

export interface TurnEvents {
  onMessage(m: StoredMessage): void
  onDelta(text: string): void
}

export interface TurnOptions {
  chatId: string
  provider: Provider
  model: string
  signal: AbortSignal
  events: TurnEvents
  lang: L.LangPrefs
  assistantName?: string
  goal?: string
  maxSteps?: number
}

/** Mensagens do banco -> formato do modelo, garantindo que toda chamada de ferramenta tenha resultado. */
export function toChatMessages(rows: StoredMessage[]): ChatMsg[] {
  const msgs: ChatMsg[] = []
  for (const r of rows) {
    if (r.role === 'user') msgs.push({ role: 'user', content: r.content })
    else if (r.role === 'assistant') msgs.push({ role: 'assistant', content: r.content, toolCalls: r.toolCalls })
    else if (r.role === 'tool') msgs.push({ role: 'tool', toolCallId: r.toolCallId ?? '', name: r.name ?? '', content: r.content, isError: r.isError })
  }
  const out: ChatMsg[] = []
  let open = new Set<string>()
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i]
    if (m.role === 'tool') {
      if (!open.has(m.toolCallId)) continue // resultado solto quebra a API
      open.delete(m.toolCallId)
      out.push(m)
      continue
    }
    if (open.size) {
      for (const id of open) out.push({ role: 'tool', toolCallId: id, name: '', content: '(no result: execution interrupted)', isError: true })
      open = new Set()
    }
    out.push(m)
    if (m.role === 'assistant' && m.toolCalls?.length) open = new Set(m.toolCalls.map((c) => c.id))
  }
  for (const id of open) out.push({ role: 'tool', toolCallId: id, name: '', content: '(no result: execution interrupted)', isError: true })
  return out
}

const size = (m: ChatMsg) => m.content.length + (m.role === 'assistant' ? JSON.stringify(m.toolCalls ?? []).length : 0)

/** Mantem a conversa dentro do orcamento: tira o que e mais antigo e garante que comece por uma mensagem do usuario. */
export function fitContext(msgs: ChatMsg[], budget = CONTEXT_CHARS): ChatMsg[] {
  const out = [...msgs]
  let total = out.reduce((s, m) => s + size(m), 0)
  while (total > budget && out.length > 4) total -= size(out.shift()!)
  while (out.length && out[0].role !== 'user') total -= size(out.shift()!)
  return out
}

export async function runTurn(o: TurnOptions): Promise<'done' | 'aborted' | string> {
  const maxSteps = o.maxSteps ?? 12
  let nudges = 0
  let empties = 0
  let nudge: string | null = null
  let finalText = ''

  const save = async (m: Omit<StoredMessage, 'id' | 'created'>) => {
    const row = await db.addMessage(m)
    o.events.onMessage(row)
    return row
  }

  for (let step = 1; step <= maxSteps; step++) {
    if (o.signal.aborted) return 'aborted'
    const last = step === maxSteps
    const conv = await L.activeConversation(o.chatId)
    // na conversacao nada de ferramentas de ajuda: so a de encerrar
    const tools: ToolSpec[] = last ? [] : conv ? TOOL_SPECS.filter((t) => t.name === 'learn_conversation_end') : TOOL_SPECS
    let system = persona(o.lang, o.assistantName, o.goal) + '\n\n' + (await L.contextFor(o.chatId))
    if (!conv && !last) {
      const kb = await knowledgeContext()
      if (kb) system += '\n\n' + kb
    }
    if (last) system += '\n\n[STEP LIMIT REACHED] Do not use tools. Answer with text only: summarise what was done and the next step.'

    const history = fitContext(toChatMessages(await db.listMessages(o.chatId)))
    if (nudge) {
      history.push({ role: 'user', content: nudge }) // lembrete transitorio: nao vai para o historico
      nudge = null
    }

    let content = ''
    let toolCalls: ToolCall[] = []
    let stop = 'stop'
    try {
      for await (const ev of o.provider.stream({ system, messages: history, tools, model: o.model, signal: o.signal })) {
        if (ev.kind === 'text') {
          content += ev.text
          o.events.onDelta(ev.text)
        } else {
          content = ev.content
          toolCalls = ev.toolCalls
          stop = ev.stop
        }
      }
    } catch (e) {
      if (e instanceof Aborted) {
        if (content.trim()) await save({ chatId: o.chatId, role: 'assistant', content: content + '\n\n_(interrupted)_', model: o.model })
        return 'aborted'
      }
      if (content.trim()) await save({ chatId: o.chatId, role: 'assistant', content, model: o.model })
      return e instanceof LLMError || e instanceof Error ? e.message : String(e)
    }
    if (tools.length === 0) toolCalls = []

    if (!toolCalls.length && !content.trim() && stop !== 'length') {
      // resposta vazia (acontece com alguns modelos): nao grava bolha vazia; se nada foi dito ainda, pede de novo uma vez
      if (tools.length && empties < 1 && step < maxSteps && !finalText) {
        empties++
        nudge = EMPTY_NUDGE
        continue
      }
      return 'done'
    }

    await save({ chatId: o.chatId, role: 'assistant', content, toolCalls: toolCalls.length ? toolCalls : undefined, model: o.model })
    if (content.trim()) finalText = content
    if (!toolCalls.length) {
      if (stop === 'length') return 'The reply was cut off by the model token limit.'
      if (tools.length && nudges < 1 && step < maxSteps && announcesAction(content)) {
        nudges++
        nudge = NUDGE
        continue
      }
      return 'done'
    }
    for (const call of toolCalls) {
      if (o.signal.aborted) {
        await save({ chatId: o.chatId, role: 'tool', toolCallId: call.id, name: call.name, content: 'Execution interrupted by the user.', isError: true })
        continue
      }
      const res = call.argsError
        ? { text: call.argsError, isError: true as const, meta: undefined }
        : await runTool(call.name, call.args, { chatId: o.chatId })
      await save({ chatId: o.chatId, role: 'tool', toolCallId: call.id, name: call.name, content: res.text, isError: res.isError, meta: res.meta })
    }
    if (o.signal.aborted) return 'aborted'
  }
  return 'done'
}

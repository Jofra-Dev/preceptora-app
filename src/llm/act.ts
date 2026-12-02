// Protocolo de ferramentas em texto: <act>{"name": "...", "arguments": {...}}</act>.
//
// O canal "Sign in with ChatGPT" so aceita mensagens de texto (sem function calling nativo), entao as ferramentas rodam por
// este protocolo, o mesmo que ja funciona no Sorvini Hub. A tag e <act>, nao <tool_call>: o servidor trata <tool_call>
// de forma especial e a devolve deformada. O leitor aceita tambem [act], &lt;act&gt; e as formas <tool_call>.

import type { ToolCall } from '../core/db.ts'
import type { ChatMsg, ToolSpec } from './types.ts'

const TAG = '(?:act|tool_call)'
const OPEN = `(?:<|\\[|&lt;)\\s*${TAG}\\s*(?:>|\\]|&gt;)`
const CLOSE = `(?:<|\\[|&lt;)\\s*\\/\\s*${TAG}\\s*(?:>|\\]|&gt;)`
const CALL_RX = new RegExp(`${OPEN}(.*?)${CLOSE}`, 'gis')
const OPEN_RX = new RegExp(`${OPEN}(?!.*${CLOSE})(.*)$`, 'is')
const MARKERS = ['<act', '[act', '&lt;act', '<tool_call', '[tool_call', '&lt;tool_call'] // comecos de tag: nunca vao para a tela
const JUNK_LEAD = /^[⟂∅\s]+/ // simbolos estranhos que o servidor as vezes antepoe

export const PROTOCOL = `## How to call tools (IMPORTANT)
You do NOT have native function calling. To use a tool, write exactly:
<act>{"name": "tool_name", "arguments": {"parameter": "value"}}</act>
- The tag content is valid JSON (escape newlines inside strings as \\n). Several tags in the same turn are allowed.
- After the tag(s), STOP writing and wait. The system answers in the next message with <act_result id="..." name="..." status="ok|error">...</act_result>.
- NEVER write <act_result> yourself and never invent results.
- When you say you will use a tool, write the tag in the SAME turn; never end by only saying you will do it.
- When the task is finished, answer the user normally, with no tag.

### Tools (parameters marked * are required)
`

/** Descreve um esquema JSON de forma curta, como um tipo: "{q*: string, options*: string[]}". */
export function describeSchema(s: unknown): string {
  if (!s || typeof s !== 'object') return 'any'
  const o = s as { type?: string; enum?: unknown[]; items?: unknown; properties?: Record<string, unknown>; required?: string[] }
  if (o.enum?.length) return o.enum.map((v) => JSON.stringify(v)).join(' | ')
  if (o.type === 'array') return `${describeSchema(o.items)}[]`
  if (o.type === 'object' && o.properties) {
    const req = new Set(o.required ?? [])
    return `{${Object.entries(o.properties).map(([k, v]) => `${k}${req.has(k) ? '*' : ''}: ${describeSchema(v)}`).join(', ')}}`
  }
  return o.type ?? 'any'
}

export function toolCatalog(tools: ToolSpec[]): string {
  const lines: string[] = []
  for (const t of tools) {
    const props = (t.parameters.properties ?? {}) as Record<string, { description?: string }>
    const req = new Set((t.parameters.required as string[] | undefined) ?? [])
    const sig = Object.entries(props).map(([k, v]) => `${k}${req.has(k) ? '*' : ''}: ${describeSchema(v)}`).join(', ')
    lines.push(`- ${t.name}(${sig}) — ${t.description}`)
    for (const [k, v] of Object.entries(props)) if (v.description) lines.push(`    ${k}: ${v.description}`)
  }
  return lines.join('\n')
}

/** Parte do texto que ja pode ir para a tela: nunca a tag <act> nem o comeco dela. */
export function safePrefix(buf: string, withTools: boolean): string {
  if (!withTools) return buf
  const low = buf.toLowerCase()
  const cuts = MARKERS.map((m) => low.indexOf(m)).filter((i) => i >= 0)
  if (cuts.length) return buf.slice(0, Math.min(...cuts))
  for (let k = Math.min(buf.length, 14); k > 0; k--) {
    const tail = low.slice(-k)
    if (MARKERS.some((m) => m.startsWith(tail))) return buf.slice(0, -k)
  }
  return buf
}

function renderCall(c: ToolCall): string {
  return `<act>${JSON.stringify({ name: c.name, arguments: c.args ?? {} })}</act>`
}

/** Mensagens canonicas -> lista user/assistant em texto puro (resultados de ferramenta viram mensagens do usuario). */
export function toTextMessages(messages: ChatMsg[]): { role: 'user' | 'assistant'; content: string }[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = []
  const push = (role: 'user' | 'assistant', text: string) => {
    const last = out[out.length - 1]
    if (last && last.role === role) last.content += '\n\n' + text
    else out.push({ role, content: text })
  }
  for (const m of messages) {
    if (m.role === 'user') push('user', m.content || '(empty)')
    else if (m.role === 'assistant') {
      const parts = [m.content.trim(), ...(m.toolCalls ?? []).map(renderCall)].filter(Boolean)
      if (parts.length) push('assistant', parts.join('\n'))
    } else {
      const body = (m.content || '(no output)').replaceAll('</act_result>', '</ act_result>')
      push('user', `<act_result id="${m.toolCallId}" name="${m.name}" status="${m.isError ? 'error' : 'ok'}">\n${body}\n</act_result>`)
    }
  }
  return out
}

let seq = 0
const newId = () => `tc_${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 6)}`

/** Texto do modelo -> texto visivel + chamadas de ferramenta (com `argsError` quando o JSON veio quebrado). */
export function parseOutput(text: string): { visible: string; calls: ToolCall[] } {
  const calls: ToolCall[] = []
  const build = (body: string) => {
    const raw = body.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')
    const call: ToolCall = { id: newId(), name: 'invalid_call', args: {} }
    try {
      const data = JSON.parse(raw)
      if (!data || typeof data !== 'object' || Array.isArray(data) || typeof data.name !== 'string') throw new Error("missing 'name'")
      let args = data.arguments ?? data.args ?? data.input ?? {}
      if (typeof args === 'string') args = args.trim() ? JSON.parse(args) : {}
      if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error("'arguments' must be an object")
      call.name = data.name
      call.args = args
    } catch (e) {
      call.name = raw.match(/"name"\s*:\s*"(\w+)"/)?.[1] ?? 'invalid_call'
      call.argsError = `invalid call (${(e as Error).message}). Use <act>{"name": "...", "arguments": {...}}</act> with valid JSON.`
    }
    calls.push(call)
  }
  for (const m of text.matchAll(CALL_RX)) build(m[1])
  let visible = text.replace(CALL_RX, '').replace(JUNK_LEAD, '')
  const trunc = OPEN_RX.exec(visible)
  if (trunc) {
    // tag aberta e nunca fechada: a resposta foi cortada
    visible = visible.slice(0, trunc.index)
    build(trunc[1])
    calls[calls.length - 1].argsError = 'Your tool call was incomplete (missing </act>). Redo it in smaller pieces.'
  }
  return { visible: visible.trim(), calls }
}

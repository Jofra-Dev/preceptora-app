// Contrato dos provedores de IA. Todo provedor devolve texto em fluxo e, no fim, as chamadas de ferramenta (se houver).

import type { ToolCall } from '../core/db.ts'

export interface ToolSpec {
  name: string
  description: string
  parameters: Record<string, unknown> // JSON Schema (objeto)
}

export type ChatMsg =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string; isError?: boolean }

export interface Usage {
  input?: number
  output?: number
}

export type StreamEvent =
  | { kind: 'text'; text: string }
  | { kind: 'done'; content: string; toolCalls: ToolCall[]; stop: 'stop' | 'tool_calls' | 'length' | 'other'; usage?: Usage }

export interface StreamOptions {
  system: string
  messages: ChatMsg[]
  tools: ToolSpec[]
  model: string
  signal?: AbortSignal
  maxTokens?: number
}

export type ProviderKind = 'openai' | 'anthropic' | 'chatgpt'

/** Configuracao de um provedor (a chave fica separada, no armazenamento seguro do aparelho). */
export interface ProviderConfig {
  id: string
  kind: ProviderKind
  label: string
  baseUrl: string
  model: string
  models?: string[]
  /** Local (Ollama/LM Studio na rede): nao exige chave. */
  keyOptional?: boolean
  /** Endereco para a pessoa gerar a chave. */
  keyUrl?: string
  /** Entra por conta (OAuth) em vez de colar chave. */
  oauth?: 'openrouter' | 'chatgpt'
  note?: string
}

export interface Provider {
  config: ProviderConfig
  stream(opts: StreamOptions): AsyncGenerator<StreamEvent>
  listModels(): Promise<string[]>
}

export class LLMError extends Error {
  status?: number
  retryable: boolean
  constructor(message: string, status?: number, retryable = false) {
    super(message)
    this.status = status
    this.retryable = retryable
  }
}

export class Aborted extends Error {
  constructor() {
    super('aborted')
  }
}

// Provedores prontos. A pessoa so cola a chave (ou aponta para um servidor proprio). Os modelos podem ser buscados no provedor.

import { AnthropicProvider } from './anthropic.ts'
import { ChatGptProvider } from './chatgpt.ts'
import type { TokenSource } from './chatgpt.ts'
import { OpenAiProvider } from './openai.ts'
import type { Provider, ProviderConfig } from './types.ts'

export const PRESETS: ProviderConfig[] = [
  {
    id: 'chatgpt', kind: 'chatgpt', label: 'ChatGPT (sua assinatura)', baseUrl: 'https://api.openai.com/v1', model: '', keyOptional: true, oauth: 'chatgpt',
    note: 'Entre com sua conta ChatGPT Plus ou Pro. Usa o seu plano, sem chave de API.',
  },
  {
    id: 'openrouter', kind: 'openai', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4.1-mini', oauth: 'openrouter',
    keyUrl: 'https://openrouter.ai/keys', note: 'Uma chave para centenas de modelos, inclusive gratuitos.',
  },
  { id: 'openai', kind: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4.1-mini', keyUrl: 'https://platform.openai.com/api-keys' },
  {
    id: 'anthropic', kind: 'anthropic', label: 'Anthropic (Claude)', baseUrl: 'https://api.anthropic.com', model: 'claude-haiku-4-5',
    keyUrl: 'https://console.anthropic.com/settings/keys',
  },
  {
    id: 'gemini', kind: 'openai', label: 'Google Gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.5-flash',
    keyUrl: 'https://aistudio.google.com/apikey', note: 'Tem plano gratuito.',
  },
  {
    id: 'groq', kind: 'openai', label: 'Groq', baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile',
    keyUrl: 'https://console.groq.com/keys', note: 'Muito rapido; tem plano gratuito.',
  },
  { id: 'deepseek', kind: 'openai', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat', keyUrl: 'https://platform.deepseek.com/api_keys' },
  { id: 'opencode', kind: 'openai', label: 'OpenCode', baseUrl: 'https://opencode.ai/inference', model: 'deepseek-v4.1-flash', keyUrl: 'https://opencode.ai' },
  {
    id: 'local', kind: 'openai', label: 'Servidor proprio (Ollama, LM Studio...)', baseUrl: 'http://192.168.0.10:11434/v1', model: 'llama3.1', keyOptional: true,
    note: 'Endereco de um servidor compativel com OpenAI na sua rede. Nao exige chave.',
  },
  { id: 'custom', kind: 'openai', label: 'Outro (compativel com OpenAI)', baseUrl: 'https://', model: '', keyOptional: true },
]

export function makeProvider(config: ProviderConfig, key: string, tokens?: TokenSource): Provider {
  if (config.kind === 'chatgpt') {
    if (!tokens) throw new Error('ChatGPT needs a token source')
    return new ChatGptProvider(config, tokens)
  }
  return config.kind === 'anthropic' ? new AnthropicProvider(config, key) : new OpenAiProvider(config, key)
}

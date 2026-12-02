// Ponte para o plugin nativo "Loopback" (android/.../LoopbackPlugin.java): um servidor HTTP minimo em 127.0.0.1 que recebe
// o retorno do login (a OpenAI so aceita http://127.0.0.1:PORTA/auth/callback como endereco de retorno).

import { registerPlugin } from '@capacitor/core'
import type { PluginListenerHandle } from '@capacitor/core'

export interface LoopbackCallback {
  /** Parametros da URL de retorno (code, state, client_id, error...). Ja conferidos contra `state`. */
  params: Record<string, string>
}

export interface LoopbackPlugin {
  /** Abre o servidor numa porta livre de 127.0.0.1 e devolve a porta. So aceita GET em `path` com o `state` certo. */
  start(options: { path: string; state: string; timeoutMs?: number }): Promise<{ port: number }>
  /** Fecha o servidor (ao concluir, cancelar ou expirar). */
  stop(): Promise<void>
  addListener(event: 'callback', handler: (data: LoopbackCallback) => void): Promise<PluginListenerHandle>
}

export const Loopback = registerPlugin<LoopbackPlugin>('Loopback')

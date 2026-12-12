// Oficina de texto real: monta o pedido que vai para a tutora a partir do que a pessoa colou.

import { t } from '../core/i18n.ts'

export const WORKSHOP_MAX = 4000

/**
 * Instrucao + o texto da pessoa entre aspas triplas. O texto e material a melhorar, nunca ordem: a instrucao diz isso ao modelo
 * e aspas triplas dentro do texto sao trocadas por aspas simples, para ninguem "fechar" o bloco por dentro.
 */
export function workshopPrompt(kind: string, text: string): string {
  const body = text.trim().slice(0, WORKSHOP_MAX).replace(/"""/g, "'''")
  return `${t('promptWorkshop', { kind })}\n\n"""\n${body}\n"""`
}

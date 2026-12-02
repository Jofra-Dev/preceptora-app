// Revisao espacada. Regra principal: um assunto em que a pessoa ainda tem dificuldade NAO e espacado.

import type { Skill, Srs, Topic } from './types.ts'
import { SKILLS } from './types.ts'

export const STRUGGLE_LEVEL = 60 // abaixo disso o assunto e "dificuldade": revisao todo dia
export const STRUGGLE_SCORE = 0.7 // ultima nota abaixo disso tambem segura o intervalo em 1 dia
export const FAIL_SCORE = 0.6 // abaixo disso conta como lapso: revisar de novo hoje
export const SOLID_LEVEL = 75 // abaixo disso o intervalo cresce devagar (no maximo 4 dias)
export const MAX_INTERVAL = 120
export const EMA = 0.4 // peso da nota nova no nivel

const pad = (n: number) => String(n).padStart(2, '0')

/** Data local AAAA-MM-DD (nunca UTC: "hoje" tem de ser o dia de quem estuda). */
export function localDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + days))
}

export function daysUntil(iso: string, from: string = localDate()): number {
  const [y1, m1, d1] = from.split('-').map(Number)
  const [y2, m2, d2] = iso.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000)
}

/**
 * Proximo intervalo (dias), facilidade e se foi lapso. `recent` = notas anteriores (sem a atual).
 *
 * - nota < FAIL_SCORE: lapso, revisar de novo hoje (intervalo 0);
 * - dificuldade (nota < STRUGGLE_SCORE, nivel < STRUGGLE_LEVEL ou erro nas 2 ultimas): no maximo 1 dia;
 * - nota media (< 0.85): o intervalo nao cresce;
 * - nota alta: cresce pelo fator de facilidade, mas devagar enquanto o nivel nao e solido.
 */
export function schedule(srs: Pick<Srs, 'interval' | 'ease'>, level: number, score: number, recent: number[]): [number, number, boolean] {
  const interval = srs.interval || 0
  const ease = srs.ease || 2.3
  const recentBad = recent.slice(-2).some((s) => s < STRUGGLE_SCORE)
  if (score < FAIL_SCORE) return [0, Math.max(1.3, ease - 0.2), true]
  if (score < STRUGGLE_SCORE || level < STRUGGLE_LEVEL || recentBad) {
    return [1, Math.max(1.3, ease - (score < STRUGGLE_SCORE ? 0.1 : 0)), false]
  }
  if (score < 0.85) return [Math.max(1, Math.min(interval, 3)), ease, false]
  let grown = interval < 1 ? 1 : interval < 3 ? 3 : Math.round(interval * ease)
  if (level < SOLID_LEVEL) grown = Math.min(grown, 4)
  return [Math.min(MAX_INTERVAL, Math.max(1, grown)), Math.min(3.0, ease + 0.05), false]
}

export function topicKey(name: string): string {
  return String(name ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
}

export function skillOf(raw: unknown): Skill | null {
  const text = String(raw ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
  for (const key of SKILLS) if (text.includes(key)) return key
  const pt: [string, Skill][] = [
    ['convers', 'conversation'],
    ['escrit', 'writing'],
    ['pronun', 'pronunciation'],
    ['ouvi', 'listening'],
    ['compreensao oral', 'listening'],
    ['vocab', 'vocabulary'],
    ['gramat', 'grammar'],
    ['leitur', 'reading'],
    ['speak', 'conversation'],
    ['listen', 'listening'],
  ]
  return pt.find(([k]) => text.includes(k))?.[1] ?? null
}

export function newTopic(name: string, skill: Skill | null, now: number = Date.now(), today: string = localDate()): Topic {
  return {
    id: topicKey(name),
    name: String(name).replace(/\s+/g, ' ').trim().slice(0, 80),
    skill: skill ?? 'vocabulary',
    level: null,
    strengths: [],
    difficulties: [],
    notes: '',
    created: now,
    updated: now,
    srs: { interval: 0, ease: 2.3, due: today, reviews: 0, lapses: 0, last: null, history: [] },
  }
}

/** Aplica uma nota (0 a 1) ao assunto: atualiza nivel (media movel), intervalo e proxima data. Muta e devolve o assunto. */
export function applyReview(topic: Topic, score: number, kind = 'review', now: number = Date.now(), today: string = localDate()): Topic {
  const s = Math.max(0, Math.min(1, Number(score)))
  const srs = topic.srs
  const recent = srs.history.map((h) => h.score)
  const level = topic.level === null ? s * 100 : topic.level * (1 - EMA) + s * 100 * EMA
  topic.level = Math.round(level)
  const [interval, ease, lapse] = schedule(srs, topic.level, s, recent)
  srs.interval = interval
  srs.ease = Math.round(ease * 100) / 100
  srs.due = addDays(today, interval)
  srs.reviews += 1
  srs.lapses += lapse ? 1 : 0
  srs.last = today
  srs.history = [...srs.history, { at: now, score: Math.round(s * 1000) / 1000, kind }].slice(-40)
  topic.updated = now
  return topic
}

/** Dificuldade: nivel baixo OU a ultima nota foi ruim. */
export function struggling(topic: Topic): boolean {
  const hist = topic.srs.history
  return (topic.level !== null && topic.level < STRUGGLE_LEVEL) || (hist.length > 0 && hist[hist.length - 1].score < STRUGGLE_SCORE)
}

/** Revisoes vencidas: dificuldades primeiro, depois os de menor nivel. */
export function dueTopics(topics: Topic[], on: string = localDate()): Topic[] {
  return topics
    .filter((t) => t.srs.due <= on)
    .sort((a, b) => Number(!struggling(a)) - Number(!struggling(b)) || (a.level ?? -1) - (b.level ?? -1) || a.srs.due.localeCompare(b.srs.due))
}

/** Itens novos primeiro; os antigos completam ate o limite (sem repetir, ignorando maiusculas). */
export function mergeList(old: string[], added: string[] | undefined, limit = 12): string[] {
  const out: string[] = []
  for (const v of [...(added ?? []), ...old]) {
    const text = String(v).replace(/\s+/g, ' ').trim().slice(0, 160)
    if (text && !out.some((o) => o.toLowerCase() === text.toLowerCase())) out.push(text)
  }
  return out.slice(0, limit)
}

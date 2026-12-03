// Revisao espacada. Regra principal: um assunto em que a pessoa ainda tem dificuldade NAO e espacado.

import { intervalFor, ratingOf, retrievability, review } from './fsrs.ts'
import type { Memory, Rating } from './fsrs.ts'
import type { Calibration, Skill, Srs, Topic } from './types.ts'
import { SKILLS } from './types.ts'

export const STRUGGLE_LEVEL = 60 // abaixo disso o assunto e "dificuldade": revisao todo dia
export const STRUGGLE_SCORE = 0.7 // ultima nota abaixo disso tambem segura o intervalo em 1 dia
export const FAIL_SCORE = 0.6 // abaixo disso conta como lapso: revisar de novo hoje
export const SOLID_LEVEL = 75 // abaixo disso a retencao desejada sobe (revisoes mais frequentes)
export const MAX_INTERVAL = 120
export const GROWTH_CAP = 2.5 // o intervalo nao passa de 2.5x o tempo que a pessoa ja provou lembrar
export const RAMP = [1, 3, 7] // 1a, 2a e 3a revisao: um acerto isolado nao prova que esta aprendido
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
 * REGRA ANTIGA (heuristica sem modelo de memoria), mantida so para comparacao nos testes de simulacao.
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

export interface ReviewOpts {
  confidentMiss?: number // erros com muita certeza (hipercorrecao): contam como esquecimento
  fragile?: number // acertos com pouca certeza: contam como "dificil"
  retention?: number // sobrepoe a retencao desejada (0.7 a 0.99)
  calib?: Calibration // calibracao do aprendiz: lida para ajustar o intervalo e atualizada com o resultado desta revisao
}

/**
 * Retencao desejada. Assuntos fracos voltam antes (mais esforco agora, menos esquecimento depois); e mesmo os solidos usam 0.96 (o padrao do FSRS, 0.90, deixou o aprendiz simulado esquecendo ~10% a mais; veja simulation.test.ts).
 * Quem acerta o ritmo de verdade para cada pessoa e a calibracao (abaixo), nao este numero.
 */
export function desiredRetention(level: number | null, struggle: boolean): number {
  if (struggle) return 0.98
  if (level !== null && level < SOLID_LEVEL) return 0.97
  return 0.96
}

const CALIB_ALPHA = 0.08 // peso de cada revisao
const CALIB_PRIOR = 0.4 // pseudo-contagem: com pouca evidencia a razao fica perto de 1
const CALIB_MIN_N = 6
export const CALIB_RANGE: [number, number] = [0.25, 1.6]

/**
 * Multiplicador dos intervalos. A chance de falhar cresce ~proporcional ao tempo desde a revisao, entao se o aprendiz falha
 * duas vezes mais do que o modelo previu, o intervalo certo e ~metade. O modelo padrao foi treinado com outras pessoas; isto o ajusta a esta.
 */
export function calibMultiplier(c?: Calibration): number {
  if (!c || c.n < CALIB_MIN_N) return 1
  const ratio = (c.obs + CALIB_PRIOR) / (c.pred + CALIB_PRIOR)
  return Math.min(CALIB_RANGE[1], Math.max(CALIB_RANGE[0], 1 / ratio))
}

/** Estado FSRS de um assunto que so tem os campos antigos (intervalo/facilidade): migra sem perder o ritmo atual. */
export function memoryOf(srs: Srs, level: number | null): Memory | null {
  if (srs.mem) return srs.mem
  if (!srs.reviews) return null
  return { s: Math.max(srs.interval || 1, 0.5), d: Math.min(10, Math.max(1, 10 - ((level ?? 50) / 100) * 8)) }
}

/** Aplica uma nota (0 a 1) ao assunto: atualiza nivel (media movel), memoria FSRS, intervalo e proxima data. Muta e devolve o assunto. */
export function applyReview(topic: Topic, score: number, kind = 'review', now: number = Date.now(), today: string = localDate(), opts: ReviewOpts = {}): Topic {
  const s = Math.max(0, Math.min(1, Number(score)))
  const srs = topic.srs
  const recent = srs.history.map((h) => h.score)
  const level = topic.level === null ? s * 100 : topic.level * (1 - EMA) + s * 100 * EMA
  topic.level = Math.round(level)

  let rating: Rating = ratingOf(s)
  if (opts.confidentMiss) rating = 1 // errar com certeza e o sinal mais forte de que a ideia errada esta instalada
  else if (opts.fragile && rating > 2) rating = 2 // acertou sem confiar: o acerto e fragil

  const prev = memoryOf(srs, topic.level)
  const elapsed = srs.last ? Math.max(0, -daysUntil(srs.last, today)) : 0
  const mem = review(prev, rating, elapsed)
  if (opts.calib && prev && elapsed >= 1) {
    const c = opts.calib
    c.obs = c.obs * (1 - CALIB_ALPHA) + (s >= 0.6 ? 0 : 1)
    c.pred = c.pred * (1 - CALIB_ALPHA) + (1 - retrievability(prev.s, elapsed))
    c.n += 1
  }
  const reviews = srs.reviews + 1
  const recentBad = recent.slice(-2).some((x) => x < STRUGGLE_SCORE)
  const struggle = s < STRUGGLE_SCORE || topic.level < STRUGGLE_LEVEL || recentBad

  let interval = 0
  const lapse = rating === 1
  if (!lapse) {
    interval = Math.max(1, Math.round(intervalFor(mem.s, opts.retention ?? desiredRetention(topic.level, struggle)) * calibMultiplier(opts.calib)))
    const proven = Math.max(elapsed, srs.interval || 0, 1)
    interval = Math.min(interval, MAX_INTERVAL, RAMP[reviews - 1] ?? MAX_INTERVAL, Math.max(1, Math.round(proven * GROWTH_CAP)))
    if (rating === 2) interval = Math.min(interval, Math.max(1, srs.interval || 1)) // "dificil" nao cresce
    if (struggle) interval = Math.min(interval, 1) // dificuldade nunca e espacada
  }
  srs.mem = { s: Math.round(mem.s * 1000) / 1000, d: Math.round(mem.d * 1000) / 1000 }
  srs.interval = interval
  srs.due = addDays(today, interval)
  srs.reviews = reviews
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

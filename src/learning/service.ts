// Memoria de aprendizado + exercicios. Porta do motor da Preceptora do Sorvini Hub, agora no aparelho e para qualquer idioma.

import * as db from '../core/db.ts'
import { align, words } from './align.ts'
import { markMode, nextDifficulty, pendingRetests, pickTargets, planText } from './practice.ts'
import { applyReview, dueTopics, localDate, mergeList, newTopic, skillOf, struggling, topicKey } from './srs.ts'
import type { ReviewOpts } from './srs.ts'
import { MODES } from './types.ts'
import type {
  AlignOp, Conversation, DictationExercise, Exercise, ExerciseKind, McqExercise, McqItem, Mode, Profile, Purpose, PronAttempt,
  PronunciationExercise, Session, Skill, Topic, WrittenExercise,
} from './types.ts'

export class LearningError extends Error {}

// ---------------------------------------------------------------- idiomas
export interface LangPrefs {
  target: string // codigo do idioma estudado (en, es, fr, ja...)
  targetName: string // nome para o prompt ("English")
  native: string // idioma das explicacoes (pt-BR, en...)
  nativeName: string
}
let lang: LangPrefs = { target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' }
export const getLang = () => lang
export function setLang(l: LangPrefs): void {
  lang = l
}

// ---------------------------------------------------------------- memoria
async function topicFor(name: string, skill?: Skill | null, create = true): Promise<Topic | undefined> {
  const key = topicKey(name)
  if (!key) throw new LearningError('Provide the topic name.')
  let t = await db.getTopic(key)
  if (!t && create) t = newTopic(name, skill ?? null)
  if (t && skill) t.skill = skill
  return t
}

/**
 * Aplica uma nota ao assunto: FSRS (com a calibracao do aprendiz, guardada no perfil), camada de pratica demonstrada e
 * dificuldade da proxima demanda. Todo caminho que reagenda um assunto passa por aqui.
 */
async function applyScore(t: Topic, score: number, kind: string, mode?: Mode, opts: ReviewOpts = {}): Promise<void> {
  const prof = await db.getProfile()
  const calib = { ...(prof.calib ?? { obs: 0, pred: 0, n: 0 }) }
  applyReview(t, score, kind, Date.now(), localDate(), { ...opts, calib })
  if (mode) markMode(t, mode, score)
  t.difficultyLevel = nextDifficulty(t.difficultyLevel ?? 2, t.srs.history.map((h) => h.score))
  await db.putProfile({ ...prof, calib })
}

/** Registra o que foi estudado: cria o assunto se preciso, junta fortes/dificuldades e, com nota, reagenda a revisao. */
export async function record(
  name: string, skill?: unknown, score?: number | null, strengths?: string[], difficulties?: string[], notes = '', kind = 'review',
): Promise<Topic> {
  const t = (await topicFor(name, skillOf(skill)))!
  t.strengths = mergeList(t.strengths, strengths)
  t.difficulties = mergeList(t.difficulties, difficulties)
  if (notes) t.notes = (String(notes).trim() + (t.notes ? '\n' + t.notes : '')).slice(0, 1500)
  if (score !== undefined && score !== null) await applyScore(t, score, kind)
  t.updated = Date.now()
  await db.putTopic(t)
  return t
}

export async function resolveDifficulty(name: string, difficulty: string): Promise<Topic> {
  const t = await topicFor(name, null, false)
  if (!t) throw new LearningError(`Topic not found: ${name}`)
  const low = difficulty.trim().toLowerCase()
  t.difficulties = t.difficulties.filter((d) => d.toLowerCase() !== low)
  await db.putTopic(t)
  return t
}

export async function updateProfile(p: { level?: string; goal?: string; strengths?: string[]; difficulties?: string[] }): Promise<Profile> {
  const prof = await db.getProfile()
  if (p.level) prof.level = p.level.trim().slice(0, 40)
  if (p.goal) prof.goal = p.goal.trim().slice(0, 400)
  prof.strengths = mergeList(prof.strengths, p.strengths, 15)
  prof.difficulties = mergeList(prof.difficulties, p.difficulties, 15)
  prof.updated = Date.now()
  await db.putProfile(prof)
  return prof
}

export async function overview() {
  const topics = (await db.allTopics()).sort((a, b) => a.srs.due.localeCompare(b.srs.due) || (a.level ?? 0) - (b.level ?? 0))
  return {
    profile: await db.getProfile(),
    topics,
    due: dueTopics(topics).map((t) => t.id),
    struggling: topics.filter(struggling).map((t) => t.id),
    today: localDate(),
  }
}

// ---------------------------------------------------------------- sessoes
export async function markAssessed(chatId: string, summary = ''): Promise<Session> {
  const s = await db.getSession(chatId)
  const next: Session = { ...s, assessed: true, assessedAt: Date.now() }
  void summary
  await db.putSession(next)
  return next
}

export async function conversationStart(chatId: string, topic: string, scenario: string, role = '', terms: string[] = []): Promise<Conversation> {
  const s = await db.getSession(chatId)
  const conv: Conversation = {
    active: true, topic: String(topic).slice(0, 80), scenario: String(scenario).slice(0, 600), role: String(role).slice(0, 200),
    terms: mergeList([], terms, 20), started: Date.now(),
  }
  await db.putSession({ ...s, conversation: conv })
  return conv
}

export async function conversationEnd(chatId: string): Promise<Conversation> {
  const s = await db.getSession(chatId)
  const conv = s.conversation
  if (!conv?.active) throw new LearningError('There is no active conversation session in this chat.')
  conv.active = false
  conv.ended = Date.now()
  await db.putSession({ ...s, conversation: conv })
  return conv
}

export async function activeConversation(chatId: string): Promise<Conversation | null> {
  const c = (await db.getSession(chatId)).conversation
  return c?.active ? c : null
}

export function conversationRules(l: LangPrefs = lang): string {
  return (
    '## ACTIVE CONVERSATION SESSION (strict rules)\n' +
    `You are playing a role in a conversation in ${l.targetName}. Until the session ends:\n` +
    `- Reply ONLY in ${l.targetName}, in character, in short natural messages (1 to 4 sentences), and keep the conversation going.\n` +
    '- Do NOT give tips, translations, grammar explanations, corrections or any help, even if the user asks for it (in any language). ' +
    'If they ask for help or go off-topic, answer in character, in the target language, steering back to the scenario.\n' +
    `- If they write in ${l.nativeName} or another language, react like a colleague who does NOT understand it ` +
    '(e.g. "Sorry, I didn\'t catch that. Could you say it in the target language?"). Never rephrase what they meant in the target language: that would hand over the answer.\n' +
    '- Do not use tools, except learn_conversation_end.\n' +
    "- The session only ends when the user asks to end it (e.g. 'end session', '/end') or when the scenario goal is reached. " +
    `Then call learn_conversation_end with the score, corrections and term explanations, and explain in ${l.nativeName} afterwards.\n`
  )
}

/** Bloco de contexto que a professora recebe em todo turno: perfil, assuntos, revisoes do dia e estado da sessao. */
export async function contextFor(chatId: string): Promise<string> {
  const prof = await db.getProfile()
  const topics = (await db.allTopics()).sort((a, b) => a.srs.due.localeCompare(b.srs.due) || (a.level ?? 0) - (b.level ?? 0))
  const lines = [
    '## Learning memory (updated now)',
    `- Today: ${localDate()}`,
    `- Estimated overall level: ${prof.level || 'not assessed yet'}` + (prof.goal ? ` | goal: ${prof.goal}` : ''),
  ]
  if (prof.strengths.length) lines.push('- Strengths: ' + prof.strengths.join('; '))
  if (prof.difficulties.length) lines.push('- Difficulties: ' + prof.difficulties.join('; '))
  if (topics.length) {
    lines.push(`- Topics (${topics.length}): name | skill | level | next review | difficulties`)
    for (const t of topics.slice(0, 40)) {
      lines.push(`  - ${t.name} | ${t.skill} | ${t.level ?? '?'} | ${t.srs.due}${struggling(t) ? ' [STRUGGLING]' : ''}` +
        (t.difficulties.length ? ` | ${t.difficulties.slice(0, 3).join('; ')}` : ''))
    }
  } else lines.push('- No topics recorded yet.')
  const due = dueTopics(topics)
  if (due.length) lines.push('- REVIEWS DUE TODAY (priority, struggling first): ' + due.slice(0, 12).map((t) => t.name).join(', '))
  const sess = await db.getSession(chatId)
  const done = (await db.exercisesByChat(chatId)).sort((a, b) => a.created - b.created)
  if (!sess.conversation?.active && topics.length) {
    // plano de pratica deterministico: o modelo executa, nao improvisa a ordem
    const lastTopic = done.length ? topicKey(done[done.length - 1].topic) : null
    lines.push(...planText(pickTargets(topics, 4, localDate(), lastTopic), pendingRetests(done)))
  }
  if (sess.conversation?.active) {
    const c = sess.conversation
    lines.push('', conversationRules(), `Scenario: ${c.scenario}` + (c.role ? `\nYour role: ${c.role}` : '') +
      (c.terms.length ? `\nTarget terms (use naturally, without explaining): ${c.terms.join(', ')}` : ''))
  } else if (sess.assessed) {
    lines.push('', "- This chat's initial assessment is ALREADY done. Do not run another diagnostic quiz: go straight to what the user asks.")
  } else {
    lines.push('', '## NEW LEARNING SESSION',
      'This chat has not had its initial assessment yet. Before teaching new content, assess what the user already knows: ' +
      "create a short quiz (4 to 6 questions) with learn_quiz (purpose='assessment') about the topics above, prioritising due reviews and " +
      'struggling topics; if there are no topics yet, run a level diagnostic (vocabulary, grammar and everyday use of the target language). ' +
      'If the user asks for something specific, do the assessment on that subject. Adjust the rest of the session to the result.')
  }
  return lines.join('\n')
}

// ---------------------------------------------------------------- exercicios
const exId = () => db.uid('ex')

function shuffled<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/** Aceita indice (0 ou "0"), letra ("B") ou o proprio texto da opcao. */
function answerIndex(raw: unknown, opts: string[]): number {
  if (typeof raw === 'boolean') return -1
  if (typeof raw === 'number') return Math.trunc(raw)
  const text = String(raw ?? '').trim()
  if (/^-?\d+$/.test(text)) return parseInt(text, 10)
  if (/^[A-Fa-f][).]?$/.test(text)) return 'abcdef'.indexOf(text[0].toLowerCase())
  return opts.map((o) => o.toLowerCase()).indexOf(text.toLowerCase())
}

const pick = (o: Record<string, unknown>, keys: string[]): unknown => keys.map((k) => o[k]).find((v) => v !== undefined && v !== null && v !== '')
const str = (v: unknown, max: number) => String(v ?? '').slice(0, max)

export async function createMcq(
  chatId: string, topic: string, skill: unknown, title: string, questions: unknown[], purpose: Purpose | string = 'practice', shuffle = true, mode?: unknown,
): Promise<McqExercise> {
  const items: McqItem[] = []
  for (const raw of questions ?? []) {
    if (!raw || typeof raw !== 'object') throw new LearningError("Each question must be an object with 'q', 'options' and 'answer'.")
    const q = raw as Record<string, unknown>
    const text = String(pick(q, ['q', 'question', 'text', 'prompt']) ?? '').trim()
    const opts = ((pick(q, ['options', 'choices', 'alternatives']) as unknown[]) ?? []).map((o) => String(o).trim()).filter(Boolean).slice(0, 6)
    const ans = answerIndex(pick(q, ['answer', 'correct', 'answer_index', 'correct_index']), opts)
    if (!text || opts.length < 2 || ans < 0 || ans >= opts.length) {
      throw new LearningError("Each question needs 'q' (the question), 2 to 6 'options' and 'answer' (index of the correct option, 0 = first).")
    }
    const order = shuffle ? shuffled(opts.map((_, i) => i)) : opts.map((_, i) => i)
    items.push({ q: text.slice(0, 500), options: order.map((k) => opts[k]), answer: order.indexOf(ans), explain: str(pick(q, ['explain', 'explanation']), 500) })
  }
  if (!items.length) throw new LearningError('Send at least one question.')
  const ex: McqExercise = {
    id: exId(), chatId, kind: 'mcq', title: str(title || topic, 120), topic, skill: skillOf(skill) ?? 'grammar',
    purpose: (['practice', 'assessment', 'review'].includes(purpose) ? purpose : 'practice') as Purpose, items: items.slice(0, 15), created: Date.now(), result: null,
    ...(MODES.includes(mode as Mode) ? { mode: mode as Mode } : {}),
  }
  await db.putExercise(ex)
  return ex
}

export async function createWritten(chatId: string, topic: string, skill: unknown, title: string, rawItems: unknown[]): Promise<WrittenExercise> {
  const items: WrittenExercise['items'] = []
  for (const raw of rawItems ?? []) {
    const it = typeof raw === 'object' && raw ? (raw as Record<string, unknown>) : { prompt: raw }
    const prompt = String(pick(it, ['prompt', 'question', 'q', 'text']) ?? '').trim()
    if (!prompt) continue
    const type = ['translate', 'write', 'explain', 'fix'].includes(String(it.type)) ? (it.type as WrittenExercise['items'][number]['type']) : 'write'
    items.push({ prompt: prompt.slice(0, 600), type, reference: str(it.reference, 600) })
  }
  if (!items.length) throw new LearningError("Send at least one item with 'prompt'.")
  const ex: WrittenExercise = {
    id: exId(), chatId, kind: 'written', title: str(title || topic, 120), topic, skill: skillOf(skill) ?? 'writing', purpose: 'practice',
    items: items.slice(0, 10), created: Date.now(), result: null,
  }
  await db.putExercise(ex)
  return ex
}

/** Ditado: o audio e sintetizado na hora (voz do aparelho ou provedor de voz do usuario); aqui so guardamos as frases. */
export async function createDictation(chatId: string, topic: string, title: string, sentences: string[]): Promise<DictationExercise> {
  const texts = (sentences ?? []).map((s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 400)).filter(Boolean).slice(0, 8)
  if (!texts.length) throw new LearningError('Send at least one sentence.')
  const ex: DictationExercise = {
    id: exId(), chatId, kind: 'dictation', title: str(title || 'Dictation', 120), topic, skill: 'listening', purpose: 'practice',
    items: texts.map((text) => ({ text, voice: '' })), created: Date.now(), result: null,
  }
  await db.putExercise(ex)
  return ex
}

export async function createPronunciation(chatId: string, topic: string, title: string, phrases: string[]): Promise<PronunciationExercise> {
  const texts = (phrases ?? []).map((s) => String(s).replace(/\s+/g, ' ').trim().slice(0, 300)).filter(Boolean).slice(0, 8)
  if (!texts.length) throw new LearningError('Send at least one phrase.')
  const ex: PronunciationExercise = {
    id: exId(), chatId, kind: 'pronunciation', title: str(title || 'Pronunciation', 120), topic, skill: 'pronunciation', purpose: 'practice',
    items: texts.map((text) => ({ text, voice: '', attempt: null })), created: Date.now(), result: null,
  }
  await db.putExercise(ex)
  return ex
}

async function need(id: string): Promise<Exercise> {
  const ex = await db.getExercise(id)
  if (!ex) throw new LearningError('Exercise not found.')
  return ex
}
export const getExercise = need

/** Grava o resultado, registra a revisao do assunto e marca a avaliacao inicial da sessao. */
async function finish(ex: Exercise, result: Record<string, unknown>, score: number | null, opts: ReviewOpts = {}, misconceptions: string[] = []): Promise<Exercise> {
  const fresh = await need(ex.id)
  if (fresh.result) throw new LearningError('This exercise was already answered.')
  fresh.result = { ...result, score: score === null ? null : Math.round(score * 1000) / 1000, at: Date.now() }
  await db.putExercise(fresh)
  if (score !== null && fresh.topic) {
    const t = (await topicFor(fresh.topic, fresh.skill))!
    await applyScore(t, score, fresh.kind, fresh.mode, opts)
    if (misconceptions.length) t.difficulties = mergeList(t.difficulties, misconceptions)
    await db.putTopic(t)
  }
  if (fresh.purpose === 'assessment') await markAssessed(fresh.chatId)
  return fresh
}

/** Certeza declarada (0 a 100): "chute" ~33, "acho que sim" ~66, "tenho certeza" ~95. */
export const CONFIDENT = 85 // erro com tanta certeza e hipercorrecao: a ideia errada esta instalada
export const UNSURE = 40 // acerto com tao pouca certeza e fragil (ou sorte)

export interface Calib {
  confidentMisses: number
  fragile: number
  answered: number
  avgConfidence: number | null
  accuracy: number
}

export function calibrationOf(per: { given: number | null; correct: boolean; confidence: number | null }[]): Calib {
  const answered = per.filter((p) => p.given !== null)
  const withConf = answered.filter((p) => p.confidence !== null)
  return {
    confidentMisses: answered.filter((p) => !p.correct && (p.confidence ?? 0) >= CONFIDENT).length,
    fragile: answered.filter((p) => p.correct && p.confidence !== null && p.confidence <= UNSURE).length,
    answered: answered.length,
    avgConfidence: withConf.length ? Math.round(withConf.reduce((a, p) => a + (p.confidence as number), 0) / withConf.length) : null,
    accuracy: answered.length ? answered.filter((p) => p.correct).length / answered.length : 0,
  }
}

export async function answer(id: string, payload: { answers?: unknown[]; confidence?: (number | null)[] }): Promise<Exercise> {
  const ex = await need(id)
  if (ex.result) throw new LearningError('This exercise was already answered.')
  const given = payload.answers ?? []
  if (ex.kind === 'mcq') {
    const conf = payload.confidence ?? []
    const per = ex.items.map((it, i) => {
      const g = given[i] === null || given[i] === undefined ? null : Number(given[i])
      const c = conf[i] === null || conf[i] === undefined ? null : Math.max(0, Math.min(100, Number(conf[i])))
      return { given: Number.isFinite(g as number) ? g : null, correct: g === it.answer, confidence: Number.isFinite(c as number) ? c : null }
    })
    const right = per.filter((p) => p.correct).length
    const cal = calibrationOf(per)
    const misconceptions = per
      .map((p, i) => (p.given !== null && !p.correct && (p.confidence ?? 0) >= CONFIDENT ? `Misconception: "${ex.items[i].q.slice(0, 80)}" (chose "${ex.items[i].options[p.given as number]}")` : ''))
      .filter(Boolean)
    return finish(ex, { items: per, right, total: per.length, calibration: cal }, right / per.length, { confidentMiss: cal.confidentMisses, fragile: cal.fragile }, misconceptions)
  }
  if (ex.kind === 'written') {
    const answers = given.map((x) => String(x ?? '').trim().slice(0, 2000))
    if (!answers.some(Boolean)) throw new LearningError('Write at least one answer.')
    return finish(ex, { answers }, null) // a nota vem da professora (leva em conta a intencao)
  }
  if (ex.kind === 'dictation') {
    const per = ex.items.map((it, i) => {
      const got = String(given[i] ?? '').slice(0, 1000)
      const a = align(it.text, got, getLang().target)
      return { given: got, score: Math.round(a.score * 1000) / 1000, ops: a.ops }
    })
    return finish(ex, { items: per }, per.reduce((s, p) => s + p.score, 0) / per.length)
  }
  const tries = ex.items.map((it) => it.attempt)
  if (!tries.some(Boolean)) throw new LearningError('Record at least one phrase.')
  return finish(ex, { items: tries }, tries.reduce((s, t) => s + (t?.score ?? 0), 0) / ex.items.length)
}

export interface Heard {
  text: string
  words?: { word: string; confidence: number }[]
}

/** Compara a fala transcrita com a frase: palavras certas, faltando e pouco claras (confianca baixa do reconhecedor). */
export async function pronunciationAttempt(id: string, index: number, heard: Heard): Promise<PronAttempt> {
  const ex = await need(id)
  if (ex.kind !== 'pronunciation' || ex.result) throw new LearningError('Exercise closed or of another type.')
  const item = ex.items[index]
  if (!item) throw new LearningError('Invalid phrase.')
  const a = align(item.text, heard.text, getLang().target)
  const conf = new Map<string, number[]>()
  for (const w of heard.words ?? []) {
    const k = words(w.word, getLang().target)[0]
    if (k) conf.set(k, [...(conf.get(k) ?? []), Number(w.confidence) || 0])
  }
  const ops: AlignOp[] = a.ops.map((o) => ({ ...o }))
  const unclear: string[] = []
  for (const op of ops) {
    if (op.got && (op.s === 'ok' || op.s === 'typo')) {
      const c = Math.min(...(conf.get(op.got) ?? [1]))
      op.conf = Math.round(c * 100) / 100
      if (c < 0.6) {
        op.s = 'unclear'
        if (op.w) unclear.push(op.w)
      }
    }
  }
  const confs = ops.filter((o) => o.conf !== undefined).map((o) => o.conf as number)
  const score = a.score * 0.8 + (confs.length ? confs.reduce((x, y) => x + y, 0) / confs.length : 0) * 0.2
  const attempt: PronAttempt = { heard: heard.text, score: Math.round(Math.max(0, Math.min(1, score)) * 1000) / 1000, ops, unclear, tries: (item.attempt?.tries ?? 0) + 1 }
  item.attempt = attempt
  await db.putExercise(ex)
  return attempt
}

const pct = (v: number) => `${Math.round(v * 100)}%`

/** Resumo do resultado em texto (vai para a professora como mensagem oculta do usuario). */
export function summaryText(ex: Exercise): string {
  const label: Record<ExerciseKind, string> = { mcq: 'Quiz', written: 'Written exercise', dictation: 'Dictation', pronunciation: 'Pronunciation' }
  const res = ex.result
  const lines = [`[${label[ex.kind]} answered · ${ex.title} · id ${ex.id}]`]
  if (!res) return lines.join('\n')
  if (ex.kind === 'mcq') {
    lines.push(`I got ${res.right} of ${res.total} right.`)
    const per = res.items as { given: number | null; correct: boolean; confidence?: number | null }[]
    ex.items.forEach((it, i) => {
      if (!per[i].correct) {
        const mine = per[i].given !== null ? it.options[per[i].given as number] : '(blank)'
        const sure = (per[i].confidence ?? 0) >= CONFIDENT
        lines.push(`- Q${i + 1} wrong: "${it.q}" · I chose "${mine}" · correct "${it.options[it.answer]}"` + (sure ? ' · I was SURE (a likely misconception: repair it with a surgical nudge, do not just state the rule)' : per[i].given === null ? ' · I did not know' : ''))
      } else if (per[i].confidence !== null && per[i].confidence !== undefined && (per[i].confidence as number) <= UNSURE) {
        lines.push(`- Q${i + 1} right but I guessed: "${it.q}" (fragile: practise it again soon)`)
      }
    })
  } else if (ex.kind === 'written') {
    ex.items.forEach((it, i) => lines.push(`${i + 1}. ${it.prompt}\n   My answer: ${res.answers?.[i] || '(blank)'}`))
    lines.push('Correct it taking my intended meaning into account, give a score (0 to 1) and record it with learn_record.')
  } else if (ex.kind === 'dictation') {
    lines.push(`Score: ${pct(res.score ?? 0)}.`)
    const per = res.items as { given: string; score: number; ops: AlignOp[] }[]
    ex.items.forEach((it, i) => {
      const miss = per[i].ops.filter((o) => o.s === 'missing').map((o) => o.w)
      lines.push(`${i + 1}. Audio: "${it.text}"\n   I wrote: "${per[i].given || '(blank)'}" (${pct(per[i].score)})` + (miss.length ? ` · missing: ${miss.join(', ')}` : ''))
    })
  } else {
    lines.push(`Score: ${pct(res.score ?? 0)}.`)
    const per = res.items as (PronAttempt | null)[]
    ex.items.forEach((it, i) => {
      const r = per[i]
      if (!r) return void lines.push(`${i + 1}. "${it.text}" · not recorded`)
      const miss = r.ops.filter((o) => o.s === 'missing').map((o) => o.w)
      lines.push(`${i + 1}. "${it.text}" · heard: "${r.heard}" (${pct(r.score)})` + (r.unclear.length ? ` · unclear: ${r.unclear.join(', ')}` : '') + (miss.length ? ` · not recognised: ${miss.join(', ')}` : ''))
    })
  }
  return lines.join('\n')
}

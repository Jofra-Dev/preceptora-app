// Tipos da memoria de aprendizado. Tudo vive no aparelho (IndexedDB): nada disso vai para servidor nenhum.

export const SKILLS = ['conversation', 'writing', 'pronunciation', 'listening', 'vocabulary', 'grammar', 'reading'] as const
export type Skill = (typeof SKILLS)[number]

export interface ReviewEntry {
  at: number
  score: number
  kind: string
}

export interface Srs {
  interval: number // dias ate a proxima revisao (0 = hoje)
  ease: number // legado (antes do FSRS); mantido para migrar dados antigos
  mem?: { s: number; d: number } // estado FSRS: estabilidade (dias) e dificuldade (1 a 10)
  due: string // AAAA-MM-DD, data local
  reviews: number
  lapses: number
  last: string | null
  history: ReviewEntry[]
}

/** Camadas de pratica, da mais barata para a mais cara: lembrar -> distinguir -> compor. */
export const MODES = ['recall', 'discrimination', 'composition'] as const
export type Mode = (typeof MODES)[number]

export interface Topic {
  id: string
  name: string
  skill: Skill
  level: number | null // 0 a 100
  strengths: string[]
  difficulties: string[]
  notes: string
  created: number
  updated: number
  srs: Srs
  modes?: Partial<Record<Mode, string>> // data (AAAA-MM-DD) da ultima vez que cada camada foi demonstrada
  difficultyLevel?: number // 1 a 5: dificuldade atual da pratica neste assunto
}

/** Calibracao do modelo de memoria ao proprio aprendiz: falhas observadas x falhas previstas (ambas com decaimento). */
export interface Calibration {
  obs: number // soma (com decaimento) das falhas que realmente aconteceram nas revisoes
  pred: number // soma (com decaimento) das falhas que o modelo previu
  n: number // revisoes consideradas
}

export interface Profile {
  calib?: Calibration
  level: string
  goal: string
  strengths: string[]
  difficulties: string[]
  updated: number | null
}

export type ExerciseKind = 'mcq' | 'written' | 'dictation' | 'pronunciation'
export type Purpose = 'practice' | 'assessment' | 'review'

export interface McqItem {
  q: string
  options: string[]
  answer: number
  explain: string
}
export interface WrittenItem {
  prompt: string
  type: 'translate' | 'write' | 'explain' | 'fix'
  reference: string
}
export interface DictationItem {
  text: string
  voice: string
}
export interface PronAttempt {
  heard: string
  score: number
  ops: AlignOp[]
  unclear: string[]
  tries: number
}
export interface PronItem {
  text: string
  voice: string
  attempt: PronAttempt | null
}

export interface ExerciseBase {
  id: string
  chatId: string
  title: string
  topic: string
  skill: Skill
  purpose: Purpose
  created: number
  mode?: Mode // camada de pratica que o exercicio treina
  result: ExerciseResult | null
}
export interface McqExercise extends ExerciseBase {
  kind: 'mcq'
  items: McqItem[]
}
export interface WrittenExercise extends ExerciseBase {
  kind: 'written'
  items: WrittenItem[]
}
export interface DictationExercise extends ExerciseBase {
  kind: 'dictation'
  items: DictationItem[]
}
export interface PronunciationExercise extends ExerciseBase {
  kind: 'pronunciation'
  items: PronItem[]
}
export type Exercise = McqExercise | WrittenExercise | DictationExercise | PronunciationExercise

export type OpState = 'ok' | 'typo' | 'missing' | 'extra' | 'unclear'
export interface AlignOp {
  w?: string
  got?: string
  s: OpState
  conf?: number
}

export interface ExerciseResult {
  score: number | null // null = a professora corrige (escrita)
  at: number
  // mcq
  right?: number
  total?: number
  items?: unknown[]
  calibration?: { confidentMisses: number; fragile: number; answered: number; avgConfidence: number | null; accuracy: number }
  // written
  answers?: string[]
}

export interface Conversation {
  active: boolean
  topic: string
  scenario: string
  role: string
  terms: string[]
  started: number
  ended?: number
}

export interface Session {
  chatId: string
  assessed: boolean
  assessedAt?: number
  conversation: Conversation | null
  touched: number
}

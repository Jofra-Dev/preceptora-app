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
  ease: number
  due: string // AAAA-MM-DD, data local
  reviews: number
  lapses: number
  last: string | null
  history: ReviewEntry[]
}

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
}

export interface Profile {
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

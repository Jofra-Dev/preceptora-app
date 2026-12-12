// SO PARA DESENVOLVIMENTO. Enche o app com dados de exemplo (assuntos, notas, conversa, exercicios) para dar para ajustar o design
// com tudo preenchido. Quem chama protege com `import.meta.env.DEV`: no app de verdade este arquivo nem entra no pacote.
// Tudo o que o seed cria fica registrado em kv["demo"], para "Remover dados de exemplo" apagar so isso.

import * as db from '../core/db.ts'
import { createNote } from '../knowledge/notes.ts'
import { installPack } from '../knowledge/pack.ts'
import { formatHits, search } from '../knowledge/retrieve.ts'
import * as L from '../learning/service.ts'
import { addDays, localDate, newTopic } from '../learning/srs.ts'
import type { Mode, Skill, Topic } from '../learning/types.ts'

interface DemoIds {
  topics: string[]
  notes: string[]
  chats: string[]
}

const GOAL = 'Work in tech: stand-ups, code reviews and incident updates'

interface Spec {
  name: string
  skill: Skill
  level: number
  lastDaysAgo: number | null
  dueIn: number
  stability: number
  strengths?: string[]
  difficulties?: string[]
  lapses?: number
  reviews: number[] // quantos dias atras houve revisao
  modes?: Partial<Record<Mode, number>> // quantos dias atras cada camada foi demonstrada
  difficultyLevel?: number
}

const TOPICS: Spec[] = [
  { name: 'Stand-up updates', skill: 'conversation', level: 72, lastDaysAgo: 2, dueIn: 3, stability: 9, strengths: ['clear structure'], reviews: [2, 5], modes: { recall: 5, discrimination: 2 }, difficultyLevel: 3 },
  { name: 'Code review phrasing', skill: 'writing', level: 46, lastDaysAgo: 1, dueIn: 0, stability: 2.5, difficulties: ['sounds too blunt', 'missing "could we"'], lapses: 2, reviews: [1, 3, 6], modes: { recall: 6 }, difficultyLevel: 2 },
  { name: 'Present perfect vs simple past', skill: 'grammar', level: 38, lastDaysAgo: 2, dueIn: 0, stability: 1.8, difficulties: ['"I have finished yesterday"', 'since vs for'], lapses: 3, reviews: [2, 4, 5], difficultyLevel: 1 },
  { name: 'PR descriptions', skill: 'writing', level: 65, lastDaysAgo: 3, dueIn: 1, stability: 6, difficulties: ['imperative titles'], reviews: [3, 12], modes: { recall: 3 }, difficultyLevel: 3 },
  { name: 'Deploy and rollback vocabulary', skill: 'vocabulary', level: 81, lastDaysAgo: 4, dueIn: 6, stability: 14, strengths: ['deploy', 'rollback', 'hotfix'], reviews: [4, 13], modes: { recall: 4, discrimination: 4, composition: 13 }, difficultyLevel: 4 },
  { name: 'Pronouncing thread and database', skill: 'pronunciation', level: 44, lastDaysAgo: 2, dueIn: 0, stability: 2.2, difficulties: ['th in "thread"'], lapses: 1, reviews: [2, 6], difficultyLevel: 2 },
  { name: 'Incident status updates', skill: 'writing', level: 55, lastDaysAgo: 3, dueIn: 0, stability: 3.5, difficulties: ['tense in timelines'], reviews: [3, 9], modes: { recall: 9 }, difficultyLevel: 2 },
  { name: 'Meeting interruptions', skill: 'conversation', level: 60, lastDaysAgo: 5, dueIn: 2, stability: 5, reviews: [5], difficultyLevel: 3 },
  { name: 'Prepositions of time', skill: 'grammar', level: 70, lastDaysAgo: 0, dueIn: 4, stability: 8, strengths: ['in / on / at with dates'], reviews: [0, 4], modes: { recall: 0, discrimination: 4 }, difficultyLevel: 3 },
  { name: 'False friends: actually and eventually', skill: 'vocabulary', level: 52, lastDaysAgo: 0, dueIn: 2, stability: 3, difficulties: ['actually vs atualmente'], reviews: [0, 1, 3], difficultyLevel: 2 },
  { name: 'Listening: fast stand-ups', skill: 'listening', level: 58, lastDaysAgo: 4, dueIn: 2, stability: 5, reviews: [4], difficultyLevel: 2 },
  { name: 'Phrasal verbs for debugging', skill: 'vocabulary', level: 40, lastDaysAgo: 1, dueIn: 0, stability: 2, difficulties: ['look into vs look at'], lapses: 1, reviews: [1, 2], difficultyLevel: 2 },
]

const SCORES = [0.55, 0.8, 0.45, 0.9, 0.7, 0.6]

function buildTopic(s: Spec, today: string): Topic {
  const now = Date.now()
  const t = newTopic(s.name, s.skill, now, today)
  const at = (daysAgo: number, hour: number) => {
    const d = new Date()
    d.setDate(d.getDate() - daysAgo)
    d.setHours(hour, 0, 0, 0)
    return d.getTime()
  }
  const modes: Partial<Record<Mode, string>> = {}
  for (const [m, ago] of Object.entries(s.modes ?? {})) modes[m as Mode] = addDays(today, -(ago as number))
  return {
    ...t,
    level: s.level,
    strengths: s.strengths ?? [],
    difficulties: s.difficulties ?? [],
    modes,
    difficultyLevel: s.difficultyLevel,
    srs: {
      interval: Math.max(0, s.dueIn),
      ease: 2.3,
      mem: { s: s.stability, d: 5 },
      due: addDays(today, s.dueIn),
      reviews: s.reviews.length,
      lapses: s.lapses ?? 0,
      last: s.lastDaysAgo === null ? null : addDays(today, -s.lastDaysAgo),
      history: [...s.reviews].sort((a, b) => b - a).map((ago, i) => ({ at: at(ago, 8 + (i % 6)), score: SCORES[(i + s.name.length) % SCORES.length], kind: (['mcq', 'dictation', 'pronunciation'] as const)[(i + s.name.length) % 3] })),
    },
  }
}

const NOTES: { title: string; body: string }[] = [
  {
    title: 'My stand-up script',
    body: "My daily template:\n\n- Yesterday I finished ...\n- Today I'm going to ...\n- Blockers: ...\n\nGuide: [[Giving a stand-up update]]. Practise it in [[Stand-up updates]]. Watch the tense: [[Present perfect vs simple past]].",
  },
  {
    title: 'Code review phrases to steal',
    body: '- Could we rename this to `retryCount`?\n- What happens if the list is empty?\n- Nice catch!\n\nMore in [[Writing code review comments]]. I still sound blunt, so I practise [[Code review phrasing]].',
  },
  {
    title: 'Words I keep mixing up',
    body: 'actually is not "atualmente". eventually is not "eventualmente". pretend is not "pretender".\n\nSee [[False friends for Portuguese speakers]] and [[False friends: actually and eventually]].',
  },
  {
    title: 'Incident update template',
    body: 'Impact, what we know, what we are doing, next update.\n\nGuide: [[Incident updates and postmortems]]. Practice: [[Incident status updates]].',
  },
  {
    title: 'Interview stories',
    body: 'Three STAR stories: the flaky deploys, the migration, the on-call week.\n\nGuides: [[Technical interview English]] and [[Describing trade-offs and estimates]].',
  },
  {
    title: 'Sounds to practise',
    body: 'thread, database, throughput, schedule.\n\nDrill: [[Pronouncing thread and database]].',
  },
]

async function post(chatId: string, role: 'user' | 'assistant' | 'tool', content: string, extra: Partial<db.StoredMessage> = {}) {
  await db.addMessage({ chatId, role, content, ...extra })
}

/** Uma chamada de ferramenta completa: a mensagem do modelo com a chamada e o resultado, como o app grava de verdade. */
async function toolTurn(chatId: string, id: string, name: string, say: string, result: string, meta?: Record<string, unknown>, args: Record<string, unknown> = {}) {
  await post(chatId, 'assistant', say, { toolCalls: [{ id, name, args }] })
  await post(chatId, 'tool', result, { toolCallId: id, name, meta })
}

export async function seedDemo(): Promise<{ topics: number; notes: number; chats: number }> {
  await clearDemo() // refazer do zero, sem duplicar
  const today = localDate()
  const ids: DemoIds = { topics: [], notes: [], chats: [] }

  await installPack()
  for (const spec of TOPICS) {
    const t = buildTopic(spec, today)
    await db.putTopic(t)
    ids.topics.push(t.id)
  }
  await db.putProfile({
    level: 'B1', goal: GOAL, updated: Date.now(),
    strengths: ['Clear sentence structure', 'Technical vocabulary'],
    difficulties: ['Verb tenses in timelines', 'Tone in written feedback', 'The "th" sound'],
  })

  const notes: Record<string, string> = {}
  for (const n of NOTES) {
    const row = await createNote({ title: n.title, body: n.body })
    ids.notes.push(row.id)
    notes[n.title] = row.id
  }

  // uma conversa curta, criada antes: a principal (abaixo) e a mais recente e e a que o app abre
  const chat2 = await db.createChat('Code review tone')
  ids.chats.push(chat2.id)
  await post(chat2.id, 'user', 'Como eu digo "você esqueceu o teste" sem soar grosseiro?')
  await post(chat2.id, 'assistant', 'Troque "you" por "we" e use uma pergunta: **"Could we add a test for this?"**')

  // conversa principal, com cartoes de exercicio de verdade (nenhum respondido, para ver o estado inicial)
  await new Promise((r) => setTimeout(r, 5)) // garante que ela fique com a data mais recente
  const chat = await db.createChat('Stand-up practice')
  ids.chats.push(chat.id)
  await post(chat.id, 'user', "Let's practise a daily stand-up for my team.")
  const hits = await search('daily stand-up update blockers', { k: 3 })
  const sources = [...new Map(hits.map((h) => [h.noteId, { id: h.noteId, title: h.title, trust: h.trust }])).values()]
  await toolTurn(chat.id, 'c1', 'search_knowledge', 'Vou olhar os seus guias antes.', formatHits(hits), { sources }, { query: 'daily stand-up update blockers' })
  await post(chat.id, 'assistant', [
    'Um stand-up dura **30 a 60 segundos**. Três coisas: o que você terminou, o que vai fazer hoje e se precisa de ajuda.',
    '',
    'Tente assim:',
    '- Yesterday I **finished** the login bug.',
    "- Today I'm **going to** pick up the payment retries.",
    "- I'm **blocked on** the staging credentials.",
    '',
    'Com "yesterday", use o passado simples. [Giving a stand-up update]',
  ].join('\n'))
  const quiz = await L.createMcq(chat.id, 'Present perfect vs simple past', 'grammar', 'Past or perfect?', [
    { q: 'I ___ the bug yesterday.', options: ['fixed', 'have fixed', 'have been fixing'], answer: 0, explain: 'Com "yesterday" usamos o passado simples.' },
    { q: 'We ___ this service since 2022.', options: ['ran', 'have been running', 'are running'], answer: 1, explain: '"since" liga o passado ao presente: present perfect.' },
    { q: 'She ___ the deploy last Friday.', options: ['has approved', 'approved', 'is approving'], answer: 1, explain: 'Tempo terminado (last Friday): passado simples.' },
  ], 'practice', false, 'discrimination')
  await toolTurn(chat.id, 'c2', 'learn_quiz', 'Vamos checar o tempo verbal.', `Quiz created (3 questions, id ${quiz.id}).`, { artifact: { type: 'learn', id: quiz.id } })
  const dict = await L.createDictation(chat.id, 'Stand-up updates', 'Stand-up dictation', ['Yesterday I finished the login bug.', "I'm blocked on the staging credentials."])
  await toolTurn(chat.id, 'c3', 'learn_dictation', 'Agora um ditado curto.', `Dictation created (2 sentences, id ${dict.id}).`, { artifact: { type: 'learn', id: dict.id } })
  const pron = await L.createPronunciation(chat.id, 'Pronouncing thread and database', 'Say it clearly', ['The thread is blocked on the database.', 'Could you review my pull request?'])
  await toolTurn(chat.id, 'c4', 'learn_pronunciation', 'E um de pronúncia.', `Pronunciation exercise created (2 phrases, id ${pron.id}).`, { artifact: { type: 'learn', id: pron.id } })
  await toolTurn(chat.id, 'c5', 'save_note', 'Guardei o roteiro na sua nota.', 'Saved note "My stand-up script".', { note: { id: notes['My stand-up script'], title: 'My stand-up script' } })
  await toolTurn(chat.id, 'c6', 'learn_conversation_end', 'Fim da conversa. Foi bem!', 'Session ended and recorded.', {
    artifact: {
      type: 'learn', kind: 'recap', topic: 'Stand-up updates', score: 0.78,
      terms: [
        { term: 'blocked on', meaning: 'travado esperando algo', example: "I'm blocked on the API keys." },
        { term: 'pick up', meaning: 'assumir uma tarefa', example: "I'll pick up the retry bug." },
      ],
      corrections: [
        { said: 'I have finished yesterday', better: 'I finished yesterday', why: 'Com "yesterday", passado simples.' },
        { said: 'I will work on the tests', better: "I'm going to work on the tests", why: 'Para um plano, "going to" soa mais natural.' },
      ],
    },
  })
  await post(chat.id, 'assistant', 'Seu maior ponto fraco hoje é o **tempo verbal em linhas do tempo**. Amanhã eu trago um reforço.')

  await (await db.getDb()).put('kv', ids, 'demo')
  await (await db.getDb()).put('kv', true, 'demoSeeded')
  return { topics: ids.topics.length, notes: ids.notes.length, chats: ids.chats.length }
}

/** Apaga so o que o seed criou. O que a pessoa criou depois (notas, assuntos, conversas) fica. */
export async function clearDemo(): Promise<void> {
  const dbh = await db.getDb()
  const ids = (await dbh.get('kv', 'demo')) as DemoIds | undefined
  if (!ids) return
  for (const id of ids.topics) await dbh.delete('topics', id)
  for (const id of ids.notes) await dbh.delete('notes', id)
  for (const id of ids.chats) {
    for (const ex of await db.exercisesByChat(id)) await dbh.delete('exercises', ex.id)
    await dbh.delete('sessions', id)
    await db.deleteChat(id)
  }
  const profile = await db.getProfile()
  if (profile.goal === GOAL) await db.putProfile(db.emptyProfile())
  await dbh.delete('kv', 'demo')
}

/** Primeira abertura do preview de desenvolvimento: se o banco esta vazio, ja entra com dados de exemplo. */
export async function autoSeed(): Promise<boolean> {
  const dbh = await db.getDb()
  if (await dbh.get('kv', 'demoSeeded')) return false
  const empty = (await db.allTopics()).length === 0 && (await db.listChats()).length === 0
  if (!empty) return false
  await seedDemo()
  return true
}

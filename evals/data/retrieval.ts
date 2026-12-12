// Perguntas rotuladas para avaliar a busca nos guias embutidos. `ok` = guias (nome do arquivo) que respondem bem; vazio = nao ha resposta nos guias.
// Escritas a partir do que cada guia ensina, nao ajustadas ao ranking: as categorias separam o quanto a pergunta repete as palavras do guia.

export type Category = 'exata' | 'estilo-modelo' | 'parafrase' | 'fora'

export interface Query {
  q: string
  ok: string[]
  cat: Category
}

export const QUERIES: Query[] = [
  // exata: repete termos do guia
  { cat: 'exata', q: 'stand-up blockers yesterday today', ok: ['stand-up'] },
  { cat: 'exata', q: 'nit prefix optional style comment', ok: ['code-review'] },
  { cat: 'exata', q: 'pull request title imperative verb', ok: ['pull-request'] },
  { cat: 'exata', q: 'steps to reproduce expected actual behaviour', ok: ['bug-report'] },
  { cat: 'exata', q: 'blameless postmortem root cause timeline', ok: ['incident'] },
  { cat: 'exata', q: 'clarifying questions before coding', ok: ['interview'] },
  { cat: 'exata', q: 'bottom line up front slack message', ok: ['async-writing'] },
  { cat: 'exata', q: "you're on mute share my screen", ok: ['meetings'] },
  { cat: 'exata', q: 'actually atualmente false friends pretend', ok: ['false-friends'] },
  { cat: 'exata', q: 'trade-off ETA estimate scope', ok: ['trade-offs'] },
  // estilo do modelo: como o tutor (um LLM) escreveria a chamada da ferramenta
  { cat: 'estilo-modelo', q: 'polite way to give code review feedback', ok: ['code-review'] },
  { cat: 'estilo-modelo', q: 'how to write a pull request description', ok: ['pull-request'] },
  { cat: 'estilo-modelo', q: 'phrases for daily standup update', ok: ['stand-up'] },
  { cat: 'estilo-modelo', q: 'how to describe a bug to a teammate', ok: ['bug-report'] },
  { cat: 'estilo-modelo', q: 'status update during an outage', ok: ['incident'] },
  { cat: 'estilo-modelo', q: 'behavioral interview STAR answers', ok: ['interview'] },
  { cat: 'estilo-modelo', q: 'follow up on an unanswered email politely', ok: ['async-writing'] },
  { cat: 'estilo-modelo', q: 'disagree politely in a meeting', ok: ['meetings'] },
  { cat: 'estilo-modelo', q: 'common mistakes Portuguese speakers make with information and feedback', ok: ['false-friends', 'async-writing'] },
  { cat: 'estilo-modelo', q: 'explain a technical decision and its trade-offs', ok: ['trade-offs'] },
  { cat: 'estilo-modelo', q: 'how to ask a teammate to review my PR', ok: ['code-review', 'pull-request', 'async-writing'] },
  { cat: 'estilo-modelo', q: 'give an estimate and say we are behind schedule', ok: ['trade-offs'] },
  // parafrase: o mesmo assunto com outras palavras
  { cat: 'parafrase', q: 'tell my team what I did yesterday and what I plan for today', ok: ['stand-up'] },
  { cat: 'parafrase', q: 'kindly tell someone their code has a problem', ok: ['code-review'] },
  { cat: 'parafrase', q: 'what to put in the text that explains my changes to reviewers', ok: ['pull-request', 'code-review'] },
  { cat: 'parafrase', q: 'my program crashes sometimes and I need to report it', ok: ['bug-report'] },
  { cat: 'parafrase', q: 'the service stopped working and customers are affected, what do I write', ok: ['incident'] },
  { cat: 'parafrase', q: 'I have a job interview for a developer position, how to answer questions', ok: ['interview'] },
  { cat: 'parafrase', q: 'write a short message to a coworker asking for something with a deadline', ok: ['async-writing'] },
  { cat: 'parafrase', q: "I need to say I don't agree with the proposal during a call", ok: ['meetings'] },
  { cat: 'parafrase', q: 'words that look like Portuguese but mean something different', ok: ['false-friends'] },
  { cat: 'parafrase', q: 'how long will it take? giving a rough time guess', ok: ['trade-offs'] },
  // fora: nao ha resposta nos guias; o certo e nao devolver nada
  { cat: 'fora', q: 'kubernetes helm chart values', ok: [] },
  { cat: 'fora', q: 'lasagna recipe with bechamel', ok: [] },
  { cat: 'fora', q: 'football transfer window news', ok: [] },
  { cat: 'fora', q: 'quantum chromodynamics lagrangian', ok: [] },
  { cat: 'fora', q: 'tax deductions for freelancers', ok: [] },
  { cat: 'fora', q: 'guitar chords for beginners', ok: [] },
  { cat: 'fora', q: 'mitochondria function in cells', ok: [] },
  { cat: 'fora', q: 'index funds and stock market returns', ok: [] },
]

/** Nome de um assunto da memoria -> guia(s) em que ele deveria cair (para avaliar o encaminhamento da licao). */
export const TOPICS: { name: string; skill: 'conversation' | 'writing' | 'vocabulary' | 'grammar' | 'listening' | 'pronunciation' | 'reading'; ok: string[] }[] = [
  { name: 'Code review phrasing', skill: 'writing', ok: ['code-review'] },
  { name: 'PR descriptions', skill: 'writing', ok: ['pull-request'] },
  { name: 'Stand-up updates', skill: 'conversation', ok: ['stand-up'] },
  { name: 'Incident status updates', skill: 'writing', ok: ['incident'] },
  { name: 'Meeting interruptions', skill: 'conversation', ok: ['meetings'] },
  { name: 'Interview answers using STAR', skill: 'conversation', ok: ['interview'] },
  { name: 'Estimating tasks and deadlines', skill: 'conversation', ok: ['trade-offs'] },
  { name: 'Bug report writing', skill: 'writing', ok: ['bug-report'] },
  { name: 'Slack etiquette', skill: 'writing', ok: ['async-writing'] },
  { name: 'False friends: actually and eventually', skill: 'vocabulary', ok: ['false-friends'] },
  { name: 'Email follow-ups', skill: 'writing', ok: ['async-writing'] },
  { name: 'Postmortem writing', skill: 'writing', ok: ['incident'] },
  { name: 'Describing technical trade-offs', skill: 'conversation', ok: ['trade-offs'] },
  { name: 'Technical interview questions', skill: 'conversation', ok: ['interview'] },
  { name: 'Explaining a bug to a teammate', skill: 'conversation', ok: ['bug-report'] },
  { name: 'Feedback on pull requests', skill: 'writing', ok: ['code-review', 'pull-request'] },
  { name: 'Daily scrum', skill: 'conversation', ok: ['stand-up'] },
  { name: 'Speaking up in meetings', skill: 'conversation', ok: ['meetings'] },
  { name: 'Uncountable nouns', skill: 'grammar', ok: ['false-friends'] },
  { name: 'Reproducing a bug', skill: 'reading', ok: ['bug-report'] },
  { name: 'Asking for a review by Friday', skill: 'writing', ok: ['async-writing', 'code-review', 'pull-request'] },
  { name: 'On-call incident communication', skill: 'conversation', ok: ['incident'] },
  { name: 'Prepositions after verbs like depend and agree', skill: 'grammar', ok: ['false-friends', 'meetings'] },
  { name: 'Sprint planning estimates', skill: 'conversation', ok: ['trade-offs'] },
]

/**
 * Conjunto reservado: perguntas escritas DEPOIS de a primeira versao do corte de cobertura (MIN_COVERAGE) ter mostrado que ele
 * troca "recall de parafrase" por "nao devolver lixo". O corte e escolhido no conjunto acima (QUERIES) e confirmado AQUI, sem
 * ter sido ajustado a estas perguntas. Inclui perguntas fora do dominio que repetem palavras dos guias ("library", "async").
 */
export const HELDOUT: Query[] = [
  { cat: 'parafrase', q: "what should I say when I'm stuck waiting for someone else's work", ok: ['stand-up', 'meetings'] },
  { cat: 'parafrase', q: "how do I make my feedback on a colleague's code sound friendly", ok: ['code-review'] },
  { cat: 'parafrase', q: 'writing the explanation that goes with a code change request', ok: ['pull-request', 'code-review'] },
  { cat: 'parafrase', q: 'how to write up a defect so someone else can recreate it', ok: ['bug-report'] },
  { cat: 'parafrase', q: 'telling everyone the outage is fixed and what we learned', ok: ['incident'] },
  { cat: 'parafrase', q: 'preparing to explain my thinking out loud while solving a coding challenge', ok: ['interview'] },
  { cat: 'parafrase', q: "chasing someone who hasn't replied to my message", ok: ['async-writing'] },
  { cat: 'parafrase', q: 'how to politely cut in when someone else is talking in a call', ok: ['meetings'] },
  { cat: 'parafrase', q: 'English words that trick Brazilians', ok: ['false-friends'] },
  { cat: 'parafrase', q: 'saying we might miss the date and why', ok: ['trade-offs'] },
  { cat: 'estilo-modelo', q: 'phrases to use when estimating work', ok: ['trade-offs'] },
  { cat: 'estilo-modelo', q: 'how to write an incident postmortem', ok: ['incident'] },
  { cat: 'estilo-modelo', q: 'interview tips thinking aloud', ok: ['interview'] },
  { cat: 'estilo-modelo', q: 'short examples of polite requests in Slack', ok: ['async-writing'] },
  { cat: 'fora', q: 'how to train for a marathon', ok: [] },
  { cat: 'fora', q: 'best python library for plotting graphs', ok: [] },
  { cat: 'fora', q: 'visa requirements for traveling to japan', ok: [] },
  { cat: 'fora', q: 'how to bake sourdough bread at home', ok: [] },
  { cat: 'fora', q: 'symptoms of the flu in children', ok: [] },
  { cat: 'fora', q: 'javascript promise async await tutorial', ok: [] },
  { cat: 'fora', q: 'docker compose networking between containers', ok: [] },
  { cat: 'fora', q: 'history of the roman empire', ok: [] },
]

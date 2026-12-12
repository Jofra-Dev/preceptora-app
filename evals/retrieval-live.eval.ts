import 'fake-indexeddb/auto'
import { beforeAll, describe, vi } from 'vitest'

const vault = new Map<string, string>()
vi.mock('@aparajita/capacitor-secure-storage', () => ({
  SecureStorage: {
    get: async (k: string) => vault.get(k) ?? null,
    set: async (k: string, v: string) => void vault.set(k, v),
    remove: async (k: string) => vault.delete(k),
    keys: async () => [...vault.keys()],
  },
}))

import * as db from '../src/core/db.ts'
import { DEFAULTS, settings } from '../src/core/settings.ts'
import { tokens } from '../src/knowledge/bm25.ts'
import { EMBED_PROVIDERS, syncEmbeddings } from '../src/knowledge/embed.ts'
import { installPack } from '../src/knowledge/pack.ts'
import { resetIndex } from '../src/knowledge/retrieve.ts'
import { setFetch } from '../src/llm/http.ts'
import { HELDOUT, QUERIES } from './data/retrieval.ts'
import { evalCase, evalSkipped, round } from './harness.ts'
import { scoreByCategory } from './retrieval-helpers.ts'

// EVAL_EMBED_KEY: chave do provedor de embeddings (nao e gravada em lugar nenhum). EVAL_EMBED_PROVIDER (padrao openai) e EVAL_EMBED_MODEL opcionais.
// EVAL_EMBED_FAKE=1: so para testar o encanamento desta avaliacao com um "modelo" de saco de palavras; o resultado NAO vale como medida.
const FAKE = process.env.EVAL_EMBED_FAKE === '1'
const KEY = FAKE ? 'fake' : process.env.EVAL_EMBED_KEY
const PROVIDER = process.env.EVAL_EMBED_PROVIDER ?? 'openai'

const CARD = {
  id: 'E09b', title: 'Busca por significado (embeddings reais) vs somente lexical: ganho nas parafrases sem perder nas outras', area: 'busca' as const,
  studies: [
    { cite: 'Cormack, Clarke & Buttcher (2009). Reciprocal rank fusion outperforms Condorcet and individual rank learning methods. SIGIR 2009, 758-759.', url: 'https://www.doi.org/10.1145/1571941.1572114' },
    { cite: 'Thakur et al. (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. NeurIPS 2021.', url: 'https://arxiv.org/abs/2104.08663' },
  ],
  claim: 'Juntar a lista lexical com a de vetores por fusao de posicoes (RRF) costuma superar cada uma sozinha; BEIR mostra que BM25 e uma base forte e que modelos densos nem sempre a superam fora do seu dominio.',
  method: 'As mesmas 62 perguntas rotuladas (QUERIES + HELDOUT) com a busca lexical e com a busca hibrida (embeddings do provedor escolhido, RRF). Compara recall@3 por categoria e a fracao sem resultado fora do dominio.',
  pass: 'Hibrida >= lexical em recall@3 em CADA categoria (exata, estilo-modelo, parafrase); ganho de pelo menos 0,10 em parafrase; fora do dominio sem resultado em >= 75%.',
  limits: 'Depende do modelo de embeddings e de uma chave: o resultado vale para aquele modelo, em 10 guias e 62 perguntas. O limite MIN_SIM (0,28) foi pensado para modelos da OpenAI; outros podem precisar de outro valor.',
}

/** "Modelo" falso de saco de palavras (256 dimensoes). So prova que o encanamento funciona. */
function fakeEmbedFetch(): typeof fetch {
  const hash = (w: string) => [...w].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
  return (async (_url: RequestInfo | URL, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { input: string[] }
    const data = body.input.map((text, index) => {
      const v = new Array(256).fill(0)
      for (const t of tokens(text)) v[hash(t) % 256] += 1
      return { index, embedding: v }
    })
    return new Response(JSON.stringify({ data }), { status: 200, headers: { 'content-type': 'application/json' } })
  }) as typeof fetch
}

describe('busca com embeddings (opcional)', () => {
  if (!KEY) {
    evalSkipped(CARD, 'precisa de uma chave de API: rode com EVAL_EMBED_KEY=... npm run evals (veja docs/EVALS.md)')
    return
  }
  beforeAll(async () => {
    await db.resetDb()
    resetIndex()
    if (FAKE) setFetch(fakeEmbedFetch())
    await installPack()
  })

  evalCase({ ...CARD, title: FAKE ? `${CARD.title} [encanamento, provedor falso: resultado sem valor]` : CARD.title }, async () => {
    const set = [...QUERIES, ...HELDOUT]
    settings.value = { ...DEFAULTS, embeddings: { on: false, providerId: PROVIDER, model: process.env.EVAL_EMBED_MODEL ?? '' } }
    resetIndex()
    const lex = await scoreByCategory(set)

    vault.set(`preceptora.key.${PROVIDER}`, KEY)
    settings.value = { ...DEFAULTS, embeddings: { on: true, providerId: PROVIDER, model: process.env.EVAL_EMBED_MODEL ?? '' } }
    resetIndex()
    const stats = await syncEmbeddings()
    const hyb = await scoreByCategory(set)

    const out: Record<string, number | string> = { 'modelo': `${PROVIDER}/${stats.model ?? EMBED_PROVIDERS[PROVIDER]}`, 'trechos indexados': `${stats.embedded}/${stats.total}` }
    for (const cat of ['exata', 'estilo-modelo', 'parafrase', 'fora'] as const) {
      out[cat] = `lexical recall@3 ${round(lex[cat].recall3, 2)} sem resultado ${round(lex[cat].none, 2)} | hibrida recall@3 ${round(hyb[cat].recall3, 2)} sem resultado ${round(hyb[cat].none, 2)} (n=${lex[cat].n})`
    }
    const pass = !FAKE && (['exata', 'estilo-modelo', 'parafrase'] as const).every((c) => hyb[c].recall3 >= lex[c].recall3) && hyb.parafrase.recall3 >= lex.parafrase.recall3 + 0.1 && hyb.fora.none >= 0.75
    return { metrics: out, pass: FAKE ? true : pass, detail: pass ? undefined : 'a busca hibrida nao superou a lexical nos criterios' }
  })
})

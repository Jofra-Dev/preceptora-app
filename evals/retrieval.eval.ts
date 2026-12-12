import 'fake-indexeddb/auto'
import { beforeAll, describe } from 'vitest'
import * as db from '../src/core/db.ts'
import { installPack } from '../src/knowledge/pack.ts'
import { resetIndex } from '../src/knowledge/retrieve.ts'
import { guidesFor } from '../src/learning/lesson.ts'
import { setLang } from '../src/learning/service.ts'
import { evalCase, round } from './harness.ts'
import { scoreByCategory } from './retrieval-helpers.ts'
import { HELDOUT, TOPICS } from './data/retrieval.ts'

beforeAll(async () => {
  await db.resetDb()
  resetIndex()
  setLang({ target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' })
  await installPack()
})

const BM25 = [
  { cite: 'Robertson & Zaragoza (2009). The probabilistic relevance framework: BM25 and beyond. Foundations and Trends in Information Retrieval, 3(4), 333-389.' },
  { cite: 'Thakur, Reimers, Rucklé, Srivastava & Gurevych (2021). BEIR: A heterogeneous benchmark for zero-shot evaluation of information retrieval models. NeurIPS 2021 Datasets and Benchmarks.', url: 'https://arxiv.org/abs/2104.08663' },
]

describe('busca', () => {
  // ---------------------------------------------------------------------------------------------------------------- E09
  evalCase({
    id: 'E09', title: 'A busca lexical acha o guia certo e sabe quando nao ha resposta', area: 'busca', studies: BM25,
    claim: 'BM25 e uma base forte para recuperacao de texto (Thakur et al. 2021) e e a base da busca do app; como todo metodo lexical, perde quando a pergunta nao repete as palavras do texto.',
    method: '40 perguntas rotuladas (src: evals/data/retrieval.ts) sobre os 10 guias, em 4 categorias: termo exato (10), estilo de consulta de um modelo (12), parafrase sem palavras em comum (10) e fora do dominio (8). Mede recall@1, recall@3 e MRR do guia certo (a nota pode ter varios guias aceitaveis) e, nas de fora do dominio, a fracao sem nenhum resultado.',
    pass: 'exata: recall@3 >= 0,90; estilo-modelo: recall@3 >= 0,80; parafrase: recall@3 >= 0,50; fora: sem resultado em >= 75%.',
    limits: 'Os guias sao poucos (10), entao recall@3 e facil; com centenas de notas a tarefa fica mais dificil. As perguntas foram escritas por quem conhece os guias, o que favorece. Os limiares foram fixados antes de rodar. Processo: a primeira rodada reprovou so em fora do dominio (63% sem resultado: um unico termo fraco em comum devolvia um guia sem relacao). A correcao foi exigir cobertura minima dos termos da pergunta (bm25.ts, MIN_COVERAGE), sem mexer nos limiares. O corte e uma troca: com 0,40 a parafrase caiu de 0,80 para 0,50; escolheu-se 0,30 por varredura neste conjunto (parafrase 0,80 -> 0,60; fora do dominio 0,63 -> 1,00) e a E09h confirma em perguntas escritas depois. Custo: uma pergunta do teste unitario antigo (blockers no daily meeting) perdeu o guia de stand-up, porque so uma das quatro palavras casa.',
  }, async () => {
    const S = await scoreByCategory()
    const out: Record<string, number | string> = {}
    for (const [cat, v] of Object.entries(S)) out[cat] = `recall@1 ${round(v.recall1, 2)} | recall@3 ${round(v.recall3, 2)} | MRR ${round(v.mrr, 2)} | sem resultado ${round(v.none, 2)} (n=${v.n})`
    return { metrics: out, pass: S.exata.recall3 >= 0.9 && S['estilo-modelo'].recall3 >= 0.8 && S.parafrase.recall3 >= 0.5 && S.fora.none >= 0.75 }
  })

  // ---------------------------------------------------------------------------------------------------------------- E09h
  evalCase({
    id: 'E09h', title: 'O corte de cobertura da busca se mantem em perguntas novas (conjunto reservado)', area: 'busca', studies: BM25,
    claim: 'Um limiar escolhido num conjunto de perguntas precisa valer em perguntas que nao foram usadas para escolhe-lo; senao e sobreajuste ao conjunto de avaliacao.',
    method: '22 perguntas escritas depois do primeiro corte, nunca usadas para escolher MIN_COVERAGE: 10 parafrases, 4 de estilo de modelo e 8 fora do dominio, inclusive 2 que repetem palavras dos guias (library, async). Mesmos criterios da E09.',
    pass: 'estilo-modelo: recall@3 >= 0,80; parafrase: recall@3 >= 0,50; fora: sem resultado em >= 75%.',
    limits: 'Conjunto pequeno (a margem de erro com 8 a 10 perguntas por categoria e grande) e escrito pelas mesmas pessoas. Nao ha categoria de termo exato aqui.',
  }, async () => {
    const S = await scoreByCategory(HELDOUT)
    const out: Record<string, number | string> = {}
    for (const [cat, v] of Object.entries(S)) out[cat] = `recall@3 ${round(v.recall3, 2)} | MRR ${round(v.mrr, 2)} | sem resultado ${round(v.none, 2)} (n=${v.n})`
    return { metrics: out, pass: S['estilo-modelo'].recall3 >= 0.8 && S.parafrase.recall3 >= 0.5 && S.fora.none >= 0.75 }
  })

  // ---------------------------------------------------------------------------------------------------------------- E11
  evalCase({
    id: 'E11', title: 'O nome de um assunto leva a licao ao guia certo', area: 'busca', studies: BM25,
    claim: 'Para montar uma licao sem IA, o app transforma o nome do assunto (livre, criado pela tutora ou pela pessoa) em guias; isso so serve se o guia escolhido for o relevante.',
    method: '24 nomes de assunto realistas, cada um com os guias aceitaveis. Mede se o PRIMEIRO guia devolvido por guidesFor e aceitavel (top-1) e se algum dos 2 usados na licao e (top-2).',
    pass: 'top-2 >= 0,85 e top-1 >= 0,70.',
    limits: 'Nomes escritos por nos para o dominio dos guias. Assuntos fora dele caem nos guias padrao da habilidade (por desenho), o que esta avaliacao nao mede.',
  }, async () => {
    let t1 = 0, t2 = 0
    const miss: string[] = []
    for (const x of TOPICS) {
      const g = (await guidesFor(x.name, x.skill)).map((y) => y.slug)
      if (x.ok.includes(g[0])) t1++
      if (g.some((s) => x.ok.includes(s))) t2++
      else miss.push(`${x.name} -> ${g.join(',')}`)
    }
    const n = TOPICS.length
    return { metrics: { 'top-1': round(t1 / n, 2), 'top-2': round(t2 / n, 2), erros: miss.join(' | ') || 'nenhum' }, pass: t2 / n >= 0.85 && t1 / n >= 0.7 }
  })
})

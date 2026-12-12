import 'fake-indexeddb/auto'
import { beforeAll, describe } from 'vitest'
import * as db from '../src/core/db.ts'
import { installPack } from '../src/knowledge/pack.ts'
import { QUIZ } from '../src/knowledge/quizbank.ts'
import { resetIndex } from '../src/knowledge/retrieve.ts'
import { buildLesson } from '../src/learning/lesson.ts'
import { setLang } from '../src/learning/service.ts'
import { MODES, SKILLS } from '../src/learning/types.ts'
import { evalCase, mean, round } from './harness.ts'

beforeAll(async () => {
  await db.resetDb()
  resetIndex()
  setLang({ target: 'en', targetName: 'English', native: 'pt-BR', nativeName: 'Brazilian Portuguese' })
  await installPack()
})

describe('conteudo', () => {
  // ---------------------------------------------------------------------------------------------------------------- E06
  evalCase({
    id: 'E06', title: 'Toda licao e feita de recuperacao ativa, com retorno apos cada item', area: 'conteudo',
    studies: [
      { cite: 'Roediger & Karpicke (2006). Test-enhanced learning: Taking memory tests improves long-term retention. Psychological Science, 17(3), 249-255.', url: 'https://pubmed.ncbi.nlm.nih.gov/16507066/' },
      { cite: 'Karpicke & Roediger (2008). The critical importance of retrieval for learning. Science, 319, 966-968.', url: 'https://doi.org/10.1126/science.1152408' },
    ],
    claim: 'Ser testado (recuperar da memoria) rende mais retencao tardia do que reestudar o mesmo material; a recuperacao e o que consolida.',
    method: 'Monta TODAS as combinacoes de habilidade (7) x camada de pratica (3) x dificuldade (1 a 5) x aparelho com/sem voz x com/sem reconhecimento de fala x idioma da explicacao (pt, en) = 840 licoes. Confere que cada passo e um exercicio de recuperacao (quiz, ditado ou pronuncia, nunca leitura passiva), que a licao tem pelo menos 4 itens e que toda pergunta traz explicacao para mostrar DEPOIS de responder.',
    pass: '100% das licoes: so passos de recuperacao, nenhum passo vazio, >= 4 itens, toda pergunta com explicacao.',
    limits: 'Verifica a estrutura das licoes, nao a qualidade pedagogica de cada item. O efeito do teste foi medido com material verbal e intervalos de dias a semanas; aqui nao ha reestudo para comparar.',
  }, async () => {
    let total = 0, bad = 0
    const why = new Set<string>()
    for (const skill of SKILLS) for (const mode of MODES) for (let difficulty = 1; difficulty <= 5; difficulty++) {
      for (const speak of [true, false]) for (const listen of [true, false]) for (const explainIn of ['pt', 'en'] as const) {
        const plan = await buildLesson({ name: `Assunto ${skill}`, skill, mode, difficulty }, { speak, listen, explainIn, today: '2026-12-12' })
        total++
        let ok = plan.steps.length > 0
        let items = 0
        for (const s of plan.steps) {
          if (!['mcq', 'dictation', 'pronunciation'].includes(s.kind)) { ok = false; why.add('passo nao e recuperacao') }
          const n = (s.questions?.length ?? 0) + (s.phrases?.length ?? 0)
          if (!n) { ok = false; why.add('passo vazio') }
          items += n
          for (const q of s.questions ?? []) if (!q.explain || q.explain.length < 10) { ok = false; why.add('pergunta sem explicacao') }
        }
        if (items < 4) { ok = false; why.add('menos de 4 itens') }
        if (!ok) bad++
      }
    }
    return { metrics: { 'licoes montadas': total, 'licoes com problema': bad }, pass: bad === 0, detail: [...why].join('; ') }
  })

  // ---------------------------------------------------------------------------------------------------------------- E10
  evalCase({
    id: 'E10', title: 'As perguntas do banco seguem boas praticas de escrita de itens de multipla escolha', area: 'conteudo',
    studies: [
      { cite: 'Haladyna, Downing & Rodriguez (2002). A review of multiple-choice item-writing guidelines for classroom assessment. Applied Measurement in Education, 15(3), 309-333.', url: 'https://doi.org/10.1207/s15324818ame1503_5' },
    ],
    claim: 'Itens bem escritos nao entregam a resposta por pistas de forma: a opcao certa nao deve ser sistematicamente a mais longa (nem a mais curta), nao se usa "todas/nenhuma das anteriores", e o enunciado e uma pergunta ou frase completa.',
    method: 'Analise estatica das perguntas do banco (src/knowledge/quizbank.ts): (a) fracao de itens em que a opcao certa e a mais longa; (b) razao media entre o tamanho da certa e o das erradas; (c) uso de "todas/nenhuma das anteriores"; (d) enunciado e uma pergunta (termina em "?") ou tem lacuna ("___").',
    pass: '(a) entre 0,20 e 0,45 (o acaso e ~0,33; bilateral: a mais longa nao pode ser sempre a certa, nem sempre a errada); (b) entre 0,80 e 1,25; (c) nenhum; (d) 100%. Nota de processo: o criterio comecou so com o limite superior (<= 0,45); ele pegou o defeito (certa 34% mais longa), a correcao exagerou (certa a mais longa em 10%) e por isso o limite inferior foi acrescentado.',
    limits: 'Mede pistas de forma que se detectam por contagem. Nao mede se os distratores sao plausiveis nem se ha uma unica resposta correta: isso pede revisao humana ou um modelo-juiz.',
  }, () => {
    const items = Object.values(QUIZ).flat()
    const longest = items.filter((q) => {
      const len = q.options.map((o) => o.length)
      const right = len[q.answer]
      return len.every((l, i) => i === q.answer || l < right)
    }).length / items.length
    const ratio = mean(items.map((q) => {
      const wrong = q.options.filter((_, i) => i !== q.answer)
      return q.options[q.answer].length / mean(wrong.map((o) => o.length))
    }))
    const forbidden = items.filter((q) => q.options.some((o) => /all of the above|none of the above|both of the above|todas as anteriores|nenhuma das anteriores/i.test(o))).length
    const stems = items.filter((q) => /\?\s*$/.test(q.q.trim()) || q.q.includes('___')).length / items.length
    return {
      metrics: { perguntas: items.length, 'certa e a mais longa': round(longest, 2), 'razao certa/erradas': round(ratio, 2), 'todas/nenhuma das anteriores': forbidden, 'enunciado e pergunta ou lacuna': round(stems, 2) },
      pass: longest >= 0.2 && longest <= 0.45 && ratio >= 0.8 && ratio <= 1.25 && forbidden === 0 && stems === 1,
    }
  })
})

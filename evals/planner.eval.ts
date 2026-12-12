import { describe } from 'vitest'
import { planDay } from '../src/learning/path.ts'
import { pickTargets } from '../src/learning/practice.ts'
import { SKILLS } from '../src/learning/types.ts'
import type { Calibration, Skill, Topic } from '../src/learning/types.ts'
import { addDays, applyReview, newTopic } from '../src/learning/srs.ts'
import { evalCase, mean, round } from './harness.ts'
import { makeLearner, seeded } from './learners.ts'
import { DAY, SEEDS, START } from './sim.ts'

describe('planejador de pratica', () => {
  // ---------------------------------------------------------------------------------------------------------------- E05
  evalCase({
    id: 'E05', title: 'O plano do dia mistura os tipos de pratica em vez de agrupa-los', area: 'pratica',
    studies: [
      { cite: 'Rohrer & Taylor (2007). The shuffling of mathematics problems improves learning. Instructional Science, 35, 481-498.', url: 'https://doi.org/10.1007/S11251-007-9015-8' },
      { cite: 'Kornell & Bjork (2008). Learning concepts and categories: Is spacing the "enemy of induction"? Psychological Science, 19(6), 585-592.', url: 'https://pubmed.ncbi.nlm.nih.gov/18578849/' },
    ],
    claim: 'Misturar tipos de problema na pratica (intercalar) rende mais, em teste tardio, do que agrupar por tipo (bloquear), embora quem estuda ache o contrario.',
    method: '2000 dias de plano sorteados: 12 assuntos de habilidades variadas (7 habilidades), 6 escolhidos por pickTargets. Mede a fracao de vizinhos do plano com a MESMA habilidade e compara com uma ordem embaralhada ao acaso e com uma ordem agrupada por habilidade.',
    pass: 'Fracao de vizinhos de mesma habilidade do planejador <= a do embaralhamento ao acaso + 0,03, e <= metade da do agrupado por habilidade.',
    limits: 'O benefício da intercalacao foi medido em tarefas de categorizacao e matematica; ajuda menos quando os itens tem pouco em comum ou o aprendiz e iniciante. Aqui medimos so se o plano mistura, nao se isso melhora a aprendizagem de ingles.',
  }, () => {
    const rnd = seeded(2024)
    const today = START
    const adj = (skills: Skill[]) => skills.slice(1).filter((s, i) => s === skills[i]).length / (skills.length - 1)
    const rows = { plano: [] as number[], acaso: [] as number[], agrupado: [] as number[] }
    for (let day = 0; day < 2000; day++) {
      const topics: Topic[] = Array.from({ length: 12 }, (_, i) => {
        const t = newTopic(`t${i}`, SKILLS[Math.floor(rnd() * SKILLS.length)], 0, today)
        const level = 20 + Math.floor(rnd() * 75)
        return { ...t, level, difficulties: rnd() < 0.3 ? ['x', 'y'] : [], srs: { ...t.srs, due: addDays(today, Math.floor(rnd() * 8) - 3), last: addDays(today, -Math.floor(rnd() * 10)), interval: 2, reviews: 3, mem: { s: 2 + rnd() * 20, d: 5 } } }
      })
      const plan = pickTargets(topics, 6, today).map((x) => x.topic.skill)
      rows.plano.push(adj(plan))
      rows.acaso.push(adj([...plan].sort(() => rnd() - 0.5)))
      rows.agrupado.push(adj([...plan].sort()))
    }
    const m = { plano: mean(rows.plano), acaso: mean(rows.acaso), agrupado: mean(rows.agrupado) }
    return {
      metrics: { 'vizinhos de mesma habilidade: plano': round(m.plano), 'embaralhado ao acaso': round(m.acaso), 'agrupado por habilidade': round(m.agrupado) },
      pass: m.plano <= m.acaso + 0.03 && m.plano <= m.agrupado / 2,
    }
  })

  // ---------------------------------------------------------------------------------------------------------------- E14
  type Strategy = 'planejador' | 'ao acaso' | 'o mais antigo' | 'so o vencido'
  const run = (strategy: Strategy, seed: number, o: { topics?: number; budget?: number; days?: number } = {}) => {
    const n = o.topics ?? 40, k = o.budget ?? 6, days = o.days ?? 60
    const rnd = seeded(seed)
    const learners = Array.from({ length: n }, () => makeLearner('mixed', rnd))
    const topics: Topic[] = Array.from({ length: n }, (_, i) => newTopic(`t${i}`, 'vocabulary', 0, START))
    const calib: Calibration = { obs: 0, pred: 0, n: 0 }
    const idx = (t: { id: string }) => Number(t.id.slice(1))
    const base = learners.map((l) => l.p(7))
    const order = [...base.keys()].sort((a, b) => base[a] - base[b])
    const weak = new Set(order.slice(0, Math.floor(n / 3))), strong = new Set(order.slice(-Math.floor(n / 3)))
    let overall = 0, cnt = 0, atReview = 0, reviews = 0, wk = 0, st = 0
    for (let day = 0; day < days; day++) {
      const today = addDays(START, day)
      if (day >= 20) for (let i = 0; i < n; i++) { const p = learners[i].p(day); overall += p; cnt++; if (weak.has(i)) wk += p; if (strong.has(i)) st += p }
      let todo: number[]
      if (strategy === 'planejador') todo = planDay(topics, today, k).stations.map((s) => idx(s))
      else if (strategy === 'ao acaso') todo = [...Array(n).keys()].sort(() => rnd() - 0.5).slice(0, k)
      else if (strategy === 'o mais antigo') todo = [...topics].sort((a, b) => (a.srs.last ?? '').localeCompare(b.srs.last ?? '')).slice(0, k).map(idx)
      else todo = topics.filter((t) => t.srs.due <= today).sort((a, b) => a.srs.due.localeCompare(b.srs.due)).slice(0, k).map(idx)
      for (const i of todo) {
        const r = learners[i].study(day, rnd)
        if (day >= 1) { reviews++; atReview += r.p }
        applyReview(topics[i], r.ok ? 0.8 + rnd() * 0.2 : 0.15 + rnd() * 0.3, 'sim', day * DAY, today, { calib })
      }
    }
    const third = Math.floor(n / 3) * (days - 20)
    return { overall: overall / cnt, atReview: atReview / Math.max(1, reviews), weak: wk / third, strong: st / third }
  }

  const STRATS: Strategy[] = ['planejador', 'ao acaso', 'o mais antigo', 'so o vencido']
  let table: Record<string, { overall: number; atReview: number; weak: number; strong: number }> | null = null
  const results = () => (table ??= Object.fromEntries(STRATS.map((s) => {
    const rs = SEEDS.map((seed) => run(s, seed * 13))
    return [s, { overall: mean(rs.map((r) => r.overall)), atReview: mean(rs.map((r) => r.atReview)), weak: mean(rs.map((r) => r.weak)), strong: mean(rs.map((r) => r.strong)) }]
  })))

  evalCase({
    id: 'E14', title: 'Escolher o que praticar pelo planejador rende mais que escolher ao acaso ou so o que venceu', area: 'pratica',
    studies: [
      { cite: 'Settles & Meeder (2016). A trainable spaced repetition model for language learning. ACL 2016.', url: 'https://aclanthology.org/P16-1174/' },
      { cite: 'Roediger & Karpicke (2006). Test-enhanced learning. Psychological Science, 17(3), 249-255.', url: 'https://pubmed.ncbi.nlm.nih.gov/16507066/' },
    ],
    claim: 'Com tempo limitado por dia, priorizar o que esta mais perto de ser esquecido rende mais lembranca do que praticar sem criterio.',
    method: '40 assuntos, 6 estacoes por dia (nao cabe tudo que vence), 60 dias, 8 sementes, aprendizes da familia mixed. Mesmo agendador em todos; so muda COMO se escolhe as 6 do dia: planejador do app (planDay), ao acaso, o assunto revisado ha mais tempo, e so o vencido mais antigo (SRS classico). Mede a chance media de lembrar entre os dias 20 e 60.',
    pass: 'planejador >= ao acaso + 0,03, e planejador >= so-o-vencido - 0,01 (nao pior que o SRS simples).',
    limits: 'Aprendizes simulados com um orcamento fixo por dia. Pessoas escolhem o que estudar, pulam dias e se cansam.',
    knownGap: 'Troca de desenho, nao erro: o planejador prioriza os assuntos mais fracos (o README diz "weakest first"), e quando ha mais assuntos vencidos do que estacoes no dia isso deixa os fortes vencidos acumularem atraso. Medido, o planejador da a MELHOR lembranca ao terco mais fraco de todas as estrategias (E14b) e paga com menos lembranca nos fortes e na media. Se a media geral for mais importante que proteger o que e dificil, "o vencido mais antigo" e a alternativa; so um teste com pessoas diz qual dos dois vale mais.',
  }, () => {
    const R = results()
    const out: Record<string, number | string> = {}
    for (const s of STRATS) out[`${s}: lembranca media | chance no momento da revisao`] = `${round(R[s].overall)} | ${round(R[s].atReview)}`
    return { metrics: out, pass: R['planejador'].overall >= R['ao acaso'].overall + 0.03 && R['planejador'].overall >= R['so o vencido'].overall - 0.01 }
  })

  evalCase({
    id: 'E14b', title: 'O planejador protege os assuntos que sao dificeis para a pessoa', area: 'pratica',
    studies: [
      { cite: 'Karpicke & Roediger (2008). The critical importance of retrieval for learning. Science, 319, 966-968.', url: 'https://doi.org/10.1126/science.1152408' },
      { cite: 'Bjork & Bjork (2011). Desirable difficulties, op. cit.' },
    ],
    claim: 'Quem pratica o que tem mais dificuldade lembra mais desse material do que quem pratica sem esse foco (a intencao declarada do planejador: "mais fracos primeiro").',
    method: 'Mesmas simulacoes da E14. Separa os 40 assuntos em tercos pela memoria inicial de cada aprendiz (chance de lembrar apos 7 dias de um unico estudo, que nao depende da estrategia) e mede a lembranca media do terco MAIS FRACO e do MAIS FORTE entre os dias 20 e 60.',
    pass: 'A lembranca do terco mais fraco com o planejador e a maior entre as quatro estrategias.',
    limits: 'Mostra que a prioridade faz o que promete; nao mostra que proteger os fracos e melhor para o objetivo da pessoa. A E14 mostra o custo.',
  }, () => {
    const R = results()
    const out: Record<string, number | string> = {}
    for (const s of STRATS) out[`${s}: terco mais fraco | terco mais forte`] = `${round(R[s].weak)} | ${round(R[s].strong)}`
    return { metrics: out, pass: STRATS.every((s) => R['planejador'].weak >= R[s].weak) }
  })
})

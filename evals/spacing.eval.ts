import { describe } from 'vitest'
import { applyReview, addDays, newTopic } from '../src/learning/srs.ts'
import type { Calibration } from '../src/learning/types.ts'
import { evalCase, mean, round } from './harness.ts'
import { FAMILIES, makeLearner, seeded } from './learners.ts'
import type { Family } from './learners.ts'
import { DAY, SEEDS, START, appPolicy, dailyPolicy, leitnerPolicy, simulate } from './sim.ts'

const SPACING = [
  { cite: 'Cepeda, Pashler, Vul, Wixted & Rohrer (2006). Distributed practice in verbal recall tasks: A review and quantitative synthesis. Psychological Bulletin, 132(3), 354-380.', url: 'https://pubmed.ncbi.nlm.nih.gov/16719566/' },
  { cite: 'Pavlik & Anderson (2005). Practice and forgetting effects on vocabulary memory: An activation-based model of the spacing effect. Cognitive Science, 29, 559-586.', url: 'https://api.crossref.org/works/10.1207%2FS15516709COG0000_14' },
]

describe('memoria e espacamento', () => {
  // ---------------------------------------------------------------------------------------------------------------- E01 / E01b
  type Row = { massed: number; daily: number; app: number; span: number }
  let e01: Record<string, Row> | null = null
  const runE01 = (): Record<string, Row> => {
    if (e01) return e01
    e01 = {}
    for (const fam of FAMILIES) {
      const acc = { massed: [] as number[], daily: [] as number[], app: [] as number[], span: [] as number[] }
      for (const seed of SEEDS) {
        const rnd = seeded(seed * 97)
        for (let k = 0; k < 60; k++) {
          const l1 = makeLearner(fam, seeded(seed * 1000 + k)), l2 = makeLearner(fam, seeded(seed * 1000 + k)), l3 = makeLearner(fam, seeded(seed * 1000 + k))
          for (let r = 0; r < 6; r++) l1.study(0, rnd) // amontoado: 6 vezes no dia 0
          for (let d = 0; d < 6; d++) l2.study(d, rnd) // diario: uma por dia
          // agendador: revisa quando vence, ate completar 6 revisoes
          const t = newTopic('x', 'vocabulary', 0, START)
          const calib: Calibration = { obs: 0, pred: 0, n: 0 }
          let day = 0, done = 0
          while (done < 6 && day < 400) {
            if (t.srs.due <= addDays(START, day)) {
              const res = l3.study(day, rnd)
              applyReview(t, res.ok ? 0.8 + rnd() * 0.2 : 0.15 + rnd() * 0.3, 'sim', day * DAY, addDays(START, day), { calib })
              done++
              if (done === 6) break
            }
            day++
          }
          acc.massed.push(l1.p(90)); acc.daily.push(l2.p(90)); acc.app.push(l3.p(90)); acc.span.push(day)
        }
      }
      e01[fam] = { massed: mean(acc.massed), daily: mean(acc.daily), app: mean(acc.app), span: mean(acc.span) }
    }
    return e01
  }
  const e01Metrics = (rows: Record<string, Row>) => {
    const out: Record<string, number | string> = {}
    for (const fam of FAMILIES) out[fam] = `amontoado ${round(rows[fam].massed)} | diario ${round(rows[fam].daily)} | app ${round(rows[fam].app)} (6a revisao no dia ${round(rows[fam].span, 0)})`
    return out
  }
  const E01_METHOD = '4 familias de aprendizes simulados (nenhuma usa o modelo do agendador), 60 assuntos por familia, 8 sementes. Orcamento fixo de 6 revisoes por assunto: (a) todas no mesmo dia, (b) uma por dia em 6 dias, (c) as datas escolhidas pelo agendador do app. Mede a chance de lembrar no dia 90.'

  evalCase({
    id: 'E01', title: 'Revisoes espacadas lembram mais que revisoes amontoadas, com o mesmo numero de revisoes', area: 'memoria', studies: SPACING,
    claim: 'Com o mesmo esforco de estudo, distribuir as revisoes no tempo produz mais lembranca a longo prazo do que concentra-las (efeito de espacamento).',
    method: E01_METHOD,
    pass: 'Em TODAS as familias: app >= amontoado + 0,10 no dia 90.',
    limits: 'Mede o agendador contra modelos de memoria, nao contra pessoas. O espacamento e um efeito robusto na literatura, mas a forma exata da curva varia entre pessoas e materiais.',
  }, () => {
    const rows = runE01()
    return { metrics: e01Metrics(rows), pass: FAMILIES.every((f) => rows[f].app >= rows[f].massed + 0.1) }
  })

  evalCase({
    id: 'E01b', title: 'O espacamento do app tambem supera uma agenda simples de uma revisao por dia', area: 'memoria', studies: SPACING,
    claim: 'Alem de superar o amontoado, escolher as datas (em vez de revisar em dias seguidos) deve render lembranca maior no longo prazo.',
    method: E01_METHOD + ' Compara o app com a agenda "uma por dia".',
    pass: 'Em TODAS as familias: app >= diario + 0,05 no dia 90. (Limiar fixado antes de ver o resultado.)',
    limits: 'Com so 6 revisoes a diferenca entre espacar e revisar em dias seguidos e pequena em memorias que consolidam rapido; o criterio de 0,05 e uma expectativa nossa, nao um numero da literatura.',
    knownGap: 'Na familia two-process o app fica a frente do diario por uma margem pequena (cerca de 1 ponto), abaixo dos 5 do criterio. Em nenhuma familia o app fica atras do diario; so a margem e menor que a esperada onde a memoria consolida depressa com revisoes em dias seguidos.',
  }, () => {
    const rows = runE01()
    return { metrics: e01Metrics(rows), pass: FAMILIES.every((f) => rows[f].app >= rows[f].daily + 0.05) }
  })

  // ---------------------------------------------------------------------------------------------------------------- E02 + E03
  const cache = new Map<string, ReturnType<typeof simulate>[]>()
  const runAll = (fam: Family, name: string, make: (n: number) => ReturnType<typeof appPolicy>) => {
    const key = `${fam}|${name}`
    if (!cache.has(key)) cache.set(key, SEEDS.map((seed) => simulate(fam, make, { seed })))
    return cache.get(key)!
  }
  const avg = (rs: ReturnType<typeof simulate>[], f: (r: ReturnType<typeof simulate>) => number) => mean(rs.map(f))

  evalCase({
    id: 'E02', title: 'Agendamento adaptativo vs Leitner vs revisar todo dia, em aprendizes que o agendador nunca viu', area: 'memoria',
    studies: [
      { cite: 'Settles & Meeder (2016). A trainable spaced repetition model for language learning. ACL 2016, 1848-1858.', url: 'https://aclanthology.org/P16-1174/' },
      ...SPACING,
    ],
    claim: 'Um agendador que se adapta ao desempenho deve lembrar tanto quanto uma escada fixa (Leitner) com esforco parecido ou menor; revisar tudo todo dia e o teto de memoria e o piso de eficiencia.',
    method: '180 dias, 24 assuntos, 8 sementes, nas 4 familias de aprendizes. Compara o app, o Leitner e "todo dia". Mede a chance media de lembrar no comeco de cada dia e o numero de revisoes por assunto.',
    pass: 'Em TODAS as familias: lembranca media do app >= Leitner - 0,03 com no maximo 1,15x as revisoes do Leitner; e o app usa pelo menos 4x menos revisoes que "todo dia".',
    limits: 'Aprendizes simulados com parametros plausiveis, nao ajustados a dados reais. Um bom resultado aqui e condicao necessaria, nao suficiente.',
    knownGap: 'Na familia act-r (memoria muito persistente) o app lembra um pouco mais que o Leitner, mas gasta bem mais revisoes. A causa e uma escolha de produto: um assunto em dificuldade nunca e espacado (volta todo dia ate melhorar), entao cada falha custa revisoes extras. Nas outras tres familias o app iguala ou supera o Leitner com revisoes parecidas ou menos. Nao foi mudada a politica por causa de uma familia simulada; so um teste com pessoas diz se a troca compensa.',
  }, () => {
    const out: Record<string, number | string> = {}
    let pass = true
    for (const fam of FAMILIES) {
      const app = runAll(fam, 'app', (n) => appPolicy(n)), lei = runAll(fam, 'leitner', leitnerPolicy), day = runAll(fam, 'daily', dailyPolicy)
      const A = { rec: avg(app, (r) => r.overall), rev: avg(app, (r) => r.reviews) }, L = { rec: avg(lei, (r) => r.overall), rev: avg(lei, (r) => r.reviews) }, D = { rec: avg(day, (r) => r.overall), rev: avg(day, (r) => r.reviews) }
      out[`${fam}: app (lembranca | revisoes)`] = `${round(A.rec)} | ${round(A.rev, 1)}`
      out[`${fam}: Leitner`] = `${round(L.rec)} | ${round(L.rev, 1)}`
      out[`${fam}: todo dia`] = `${round(D.rec)} | ${round(D.rev, 1)}`
      if (!(A.rec >= L.rec - 0.03 && A.rev <= L.rev * 1.15 && A.rev * 4 <= D.rev)) pass = false
    }
    return { metrics: out, pass, detail: pass ? undefined : 'em alguma familia o app lembrou menos que o Leitner ou gastou mais revisoes' }
  })

  evalCase({
    id: 'E03', title: 'A revisao chega quando lembrar ainda exige esforco (nem facil demais, nem tarde demais)', area: 'memoria',
    studies: [
      { cite: 'Bjork & Bjork (2011). Making things hard on yourself, but in a good way: Creating desirable difficulties to enhance learning. In Psychology and the Real World (pp. 56-64). Worth Publishers.' },
      { cite: 'Cepeda et al. (2006), op. cit.', url: 'https://pubmed.ncbi.nlm.nih.gov/16719566/' },
    ],
    claim: 'Revisar quando a recuperacao ainda e possivel mas custa algum esforco rende mais que revisar logo depois de aprender (facil demais) ou depois de esquecer (impossivel).',
    method: 'Mesmas simulacoes da E02. Mede a chance media de lembrar NO MOMENTO de cada revisao feita pelo app.',
    pass: 'Em todas as familias, a chance media de lembrar no momento da revisao fica entre 0,75 e 0,95.',
    limits: 'A faixa 0,75-0,95 e uma leitura de "dificuldade desejavel" e do alvo de ~85% de acerto, nao um numero medido em pessoas. O agendador do app mira 96-98% de retencao desejada (ver srs.ts), ajustado em um unico tipo de aprendiz simulado.',
  }, () => {
    const out: Record<string, number | string> = {}
    let pass = true
    for (const fam of FAMILIES) {
      const v = avg(runAll(fam, 'app', (n) => appPolicy(n)), (r) => r.atReview)
      out[fam] = round(v)
      if (!(v >= 0.75 && v <= 0.95)) pass = false
    }
    return { metrics: out, pass, detail: pass ? undefined : 'a chance de lembrar no momento da revisao fica fora de 0,75-0,95 em alguma familia' }
  })
})

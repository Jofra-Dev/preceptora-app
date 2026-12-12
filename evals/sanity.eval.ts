import { describe } from 'vitest'
import { evalCase, mean, round } from './harness.ts'
import { FAMILIES, makeLearner, seeded } from './learners.ts'
import { dailyPolicy, simulate } from './sim.ts'

describe('validade dos simuladores', () => {
  evalCase({
    id: 'E00', title: 'Os aprendizes simulados sao plausiveis (antes de usa-los para avaliar o agendador)', area: 'memoria',
    studies: [
      { cite: 'Ebbinghaus (1885). Uber das Gedachtnis. Duncker & Humblot (curva do esquecimento).' },
      { cite: 'Pavlik & Anderson (2005). Cognitive Science, 29, 559-586.', url: 'https://api.crossref.org/works/10.1207%2FS15516709COG0000_14' },
    ],
    claim: 'Um simulador so serve para avaliar um agendador se (1) quem estuda com disciplina aprende, e (2) quem para de revisar esquece.',
    method: 'Para cada familia: 300 aprendizes. (1) Revisao todo dia por 90 dias: chance media de lembrar. (2) Um unico estudo e nenhuma revisao: chance de lembrar apos 7 e apos 30 dias. Criterios independentes do agendador do app.',
    pass: 'Em todas as familias: revisar todo dia >= 0,90; apos 7 dias entre 0,10 e 0,80; apos 30 dias entre 0,02 e 0,50.',
    limits: 'Plausibilidade qualitativa, nao ajuste a dados. Os criterios foram escritos antes de mexer nos parametros; so as familias que reprovaram neles foram ajustadas (two-process e act-r), e nenhum parametro foi escolhido olhando o desempenho do app.',
  }, () => {
    const out: Record<string, number | string> = {}
    let pass = true
    for (const fam of FAMILIES) {
      const daily = mean([1, 2, 3].map((seed) => simulate(fam, dailyPolicy, { topics: 100, days: 90, seed }).overall))
      const rnd = seeded(5)
      const ls = Array.from({ length: 300 }, () => makeLearner(fam, rnd))
      const p7 = mean(ls.map((l) => l.p(7))), p30 = mean(ls.map((l) => l.p(30)))
      out[`${fam}: todo dia (90d)`] = round(daily); out[`${fam}: sem revisar, 7d`] = round(p7); out[`${fam}: sem revisar, 30d`] = round(p30)
      if (!(daily >= 0.9 && p7 >= 0.1 && p7 <= 0.8 && p30 >= 0.02 && p30 <= 0.5)) pass = false
    }
    return { metrics: out, pass, detail: pass ? undefined : 'algum simulador nao e plausivel: nao use as avaliacoes dele' }
  })
})

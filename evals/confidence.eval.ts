import { describe } from 'vitest'
import { addDays, applyReview, newTopic } from '../src/learning/srs.ts'
import type { Calibration, Topic } from '../src/learning/types.ts'
import { evalCase, mean, round } from './harness.ts'
import { seeded } from './learners.ts'
import { SEEDS, START, appPolicy, simulate } from './sim.ts'

describe('certeza declarada', () => {
  evalCase({
    id: 'E07', title: 'A certeza declarada protege contra chutes sortudos e marca erros confiantes', area: 'pratica',
    studies: [
      { cite: 'Butterfield & Metcalfe (2001). Errors committed with high confidence are hypercorrected. Journal of Experimental Psychology: Learning, Memory, and Cognition, 27(6), 1491-1494.', url: 'https://doi.org/10.1037//0278-7393.27.6.1491' },
    ],
    claim: 'Erros cometidos com muita certeza sao corrigidos com mais facilidade quando recebem feedback (hipercorrecao), o que mostra que a certeza e um sinal util sobre o que a pessoa realmente sabe; um acerto dito "chute" e fragil.',
    method: '(1) Propriedades: em 400 revisoes sorteadas, um erro confiante e sempre uma falha (volta no mesmo dia) mesmo com nota parcial, e um acerto fragil nunca dura mais que o mesmo acerto sem a marca. (2) Simulacao: aprendizes mixed que acertam 1/3 das vezes chutando (prova de multipla escolha de 3 opcoes), 24 assuntos, 180 dias, 8 sementes, declarando certeza de forma coerente com o que sabem. Compara o app usando a certeza com o app ignorando-a.',
    pass: '(1) 100% dos casos obedecem as duas propriedades e o acerto fragil encurta o intervalo em pelo menos 30% dos casos. (2) Com a certeza: lembranca >= sem a certeza - 0,005 e revisoes <= 1,15x; e ganho em pelo menos um dos dois (lembranca +0,01 ou 5% menos revisoes).',
    limits: 'A hipercorrecao e um efeito sobre a correcao de erros apos feedback; o app a usa como sinal de que a ideia errada esta instalada, o que e uma extrapolacao. O modelo de como a pessoa declara certeza e uma suposicao nossa (quem sabe tende a dizer certeza).',
    knownGap: 'As propriedades (1) valem em 100% dos casos; o que nao aparece e o ganho de agendamento (2): com a certeza o app lembra igual e faz um pouco mais de revisoes. Uma explicacao plausivel e que a calibracao ao aprendiz ja absorve boa parte do efeito dos chutes. O valor que o estudo sugere (apontar ideias erradas que a pessoa tem como certas) nao e medido por metricas de agendamento: ele aparece como "Misconception" nas dificuldades do assunto e na fala da professora. Fica registrado que, no modelo simulado, a certeza nao melhora o intervalo.',
  }, () => {
    const rnd = seeded(77)
    let lapseOk = 0, fragileOk = 0, fragileShorter = 0, total = 0
    for (let i = 0; i < 400; i++) {
      const base = (): Topic => {
        const t = newTopic('x', 'grammar', 0, START)
        // um assunto com 1 a 4 revisoes anteriores
        const c: Calibration = { obs: 0, pred: 0, n: 0 }
        for (let k = 0; k < 1 + Math.floor(rnd() * 4); k++) applyReview(t, 0.85 + rnd() * 0.15, 'sim', k * 86_400_000, addDays(START, k * 3), { calib: c })
        return t
      }
      const t1 = base()
      const t2 = structuredClone(t1)
      const t3 = structuredClone(t1)
      const today = addDays(START, 30)
      // erro confiante com nota parcial (3 de 4 certas, uma errada com certeza)
      applyReview(t1, 0.75, 'mcq', 86_400_000 * 30, today, { confidentMiss: 1 })
      if (t1.srs.interval === 0 && t1.srs.lapses > t2.srs.lapses) lapseOk++
      // acerto fragil x acerto normal (mesma nota alta)
      applyReview(t2, 0.95, 'mcq', 86_400_000 * 30, today, { fragile: 1 })
      applyReview(t3, 0.95, 'mcq', 86_400_000 * 30, today)
      if (t2.srs.interval <= t3.srs.interval) fragileOk++
      if (t2.srs.interval < t3.srs.interval) fragileShorter++
      total++
    }
    const guess = 1 / 3
    const runSim = (useConfidence: boolean) => SEEDS.map((seed) => simulate('mixed', (n) => appPolicy(n, { useConfidence, name: useConfidence ? 'com certeza' : 'sem certeza' }), { seed, guess }))
    const w = runSim(true), wo = runSim(false)
    const W = { rec: mean(w.map((r) => r.overall)), rev: mean(w.map((r) => r.reviews)), lap: mean(w.map((r) => r.lapses)) }
    const O = { rec: mean(wo.map((r) => r.overall)), rev: mean(wo.map((r) => r.reviews)), lap: mean(wo.map((r) => r.lapses)) }
    const props = lapseOk === total && fragileOk === total && fragileShorter / total >= 0.3
    const sim = W.rec >= O.rec - 0.005 && W.rev <= O.rev * 1.15 && (W.rec >= O.rec + 0.01 || W.rev <= O.rev * 0.95)
    return {
      metrics: {
        'erro confiante vira falha': `${lapseOk}/${total}`, 'acerto fragil nunca dura mais': `${fragileOk}/${total}`, 'acerto fragil encurta o intervalo': `${round(fragileShorter / total, 2)}`,
        'com certeza (lembranca | revisoes | falhas)': `${round(W.rec)} | ${round(W.rev, 1)} | ${round(W.lap, 1)}`,
        'sem certeza (lembranca | revisoes | falhas)': `${round(O.rec)} | ${round(O.rev, 1)} | ${round(O.lap, 1)}`,
      },
      pass: props && sim,
      detail: !props ? 'uma propriedade da certeza declarada falhou' : 'a certeza nao melhorou lembranca nem revisoes na simulacao',
    }
  })
})

import { describe } from 'vitest'
import { GROWTH_CAP, MAX_INTERVAL, RAMP, STRUGGLE_LEVEL, addDays, applyReview, newTopic } from '../src/learning/srs.ts'
import type { Calibration, Topic } from '../src/learning/types.ts'
import { evalCase } from './harness.ts'
import { seeded } from './learners.ts'
import { DAY, START } from './sim.ts'

describe('robustez do agendador', () => {
  evalCase({
    id: 'E13', title: 'O agendador respeita suas regras em milhares de sequencias aleatorias de revisoes', area: 'robustez',
    studies: [],
    claim: 'O README promete: intervalos limitados a 120 dias, nunca mais de 2,5x o que a pessoa ja provou lembrar, uma falha volta no mesmo dia, o que e dificuldade nunca e espacado, e as primeiras revisoes seguem uma rampa (1, 3, 7 dias). Essas promessas valem para QUALQUER historico, nao so para os caminhos felizes dos testes unitarios.',
    method: '3000 assuntos, 40 revisoes cada (120 mil revisoes), com intervalos entre revisoes de 0 a 400 dias, notas de 0 a 1 (inclusive extremos), certeza declarada (erro confiante, acerto fragil) e calibracao ligada ou desligada. Depois de CADA revisao confere 10 invariantes.',
    pass: 'Zero violacoes em todos os invariantes.',
    limits: 'Teste de propriedades por sorteio: encontra violacoes provaveis, nao prova a ausencia de todas. Nao avalia se as regras sao as melhores, so se sao cumpridas.',
  }, () => {
    const rnd = seeded(13)
    const viol: Record<string, number> = {}
    const bad = (name: string) => { viol[name] = (viol[name] ?? 0) + 1 }
    let reviews = 0
    for (let run = 0; run < 3000; run++) {
      const t: Topic = newTopic('x', 'grammar', 0, START)
      const calib: Calibration | undefined = run % 2 ? { obs: 0, pred: 0, n: 0 } : undefined
      let day = 0
      for (let step = 0; step < 40; step++) {
        const r = rnd()
        day += r < 0.15 ? 0 : r < 0.4 ? 1 : r < 0.9 ? 1 + Math.floor(rnd() * 20) : Math.floor(rnd() * 400)
        const score = rnd() < 0.1 ? (rnd() < 0.5 ? 0 : 1) : rnd()
        const confidentMiss = rnd() < 0.08 ? 1 : 0
        const fragile = rnd() < 0.1 ? 1 : 0
        const today = addDays(START, day)
        const prevInterval = t.srs.interval
        const prevLast = t.srs.last
        const prevLapses = t.srs.lapses
        const elapsed = prevLast ? Math.max(0, day - Math.round((new Date(prevLast).getTime() - new Date(START).getTime()) / DAY)) : 0
        applyReview(t, score, 'sim', day * DAY, today, { calib, confidentMiss, fragile })
        reviews++
        const s = t.srs
        const lapse = score < 0.6 || confidentMiss === 1
        if (!Number.isFinite(s.mem?.s) || !(s.mem!.s > 0) || !Number.isFinite(s.mem!.d) || s.mem!.d < 1 || s.mem!.d > 10) bad('memoria FSRS finita (s > 0, 1 <= d <= 10)')
        if (!Number.isInteger(t.level) || t.level! < 0 || t.level! > 100) bad('nivel inteiro de 0 a 100')
        if (!Number.isInteger(s.interval) || s.interval < 0 || s.interval > MAX_INTERVAL) bad(`intervalo inteiro de 0 a ${MAX_INTERVAL}`)
        if (s.due !== addDays(today, s.interval) || s.last !== today) bad('vencimento = hoje + intervalo')
        if (lapse && s.interval !== 0) bad('falha volta no mesmo dia')
        if (lapse && s.lapses !== prevLapses + 1) bad('falha conta como lapso')
        if (!lapse && s.interval < 1) bad('acerto nunca volta no mesmo dia')
        if ((score < 0.7 || t.level! < STRUGGLE_LEVEL) && s.interval > 1) bad('dificuldade nunca e espacada (<= 1 dia)')
        if (s.reviews <= RAMP.length && s.interval > RAMP[s.reviews - 1]) bad('rampa das primeiras revisoes (1, 3, 7)')
        if (!lapse && s.interval > Math.max(1, Math.round(Math.max(elapsed, prevInterval, 1) * GROWTH_CAP))) bad(`nunca mais que ${GROWTH_CAP}x o que ja provou`)
        if (s.history.length > 40) bad('historico limitado a 40')
        if (!lapse && fragile && s.interval > Math.max(1, prevInterval)) bad('acerto fragil nao aumenta o intervalo')
      }
    }
    const names = Object.keys(viol)
    return { metrics: { 'revisoes verificadas': reviews, 'invariantes violados': names.length ? names.map((n) => `${n}: ${viol[n]}`).join(' | ') : 'nenhum' }, pass: names.length === 0, detail: names.join('; ') }
  })
})

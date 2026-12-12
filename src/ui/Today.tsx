import { useEffect, useState } from 'preact/hooks'
import { keyReady, memoryVersion, newChat, send, tab } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { planDay } from '../learning/path.ts'
import type { DayPlan, Station } from '../learning/path.ts'
import { overview } from '../learning/service.ts'
import type { Skill } from '../learning/types.ts'
import { Icon } from './icons.tsx'

type IconName = Parameters<typeof Icon>[0]['name']

const SKILL: Record<Skill, [IconName, Key]> = {
  conversation: ['chat', 'conversation'], writing: ['note', 'written'], pronunciation: ['mic', 'pronunciation'], listening: ['headphones', 'skListening'],
  vocabulary: ['book', 'skVocabulary'], grammar: ['target', 'skGrammar'], reading: ['book', 'skReading'],
}

const SCENARIOS: Key[] = ['scnStandup', 'scnReview', 'scnBug', 'scnIncident', 'scnInterview', 'scnPlanning']

/** Sem IA conectada o caminho e o mesmo do chat: levar aos ajustes. `fresh` abre uma conversa nova (simulacoes sao por conversa). */
async function go(prompt: string, fresh = false): Promise<void> {
  if (!keyReady.value) {
    tab.value = 'settings'
    return
  }
  if (fresh) await newChat()
  tab.value = 'chat'
  void send(prompt)
}

// geometria da trilha: 360 de largura, uma estacao a cada 132, em ondas suaves
const W = 360
const STEP = 132
const TOP = 56
const point = (i: number) => ({ x: W / 2 + Math.round(Math.sin(i * 1.15) * 78), y: TOP + i * STEP })

function curve(from: number, to: number): string {
  let d = ''
  for (let i = from; i <= to; i++) {
    const p = point(i)
    if (i === from) d = `M ${p.x} ${p.y}`
    else {
      const q = point(i - 1)
      const my = (q.y + p.y) / 2
      d += ` C ${q.x} ${my}, ${p.x} ${my}, ${p.x} ${p.y}`
    }
  }
  return d
}

function Trail({ stations, onStart }: { stations: Station[]; onStart: (s: Station) => void }) {
  const n = stations.length
  if (!n) return null
  const cur = stations.findIndex((s) => s.state === 'current')
  const reached = cur < 0 ? n - 1 : cur
  const height = TOP + (n - 1) * STEP + 96
  return (
    <div class="trail" style={{ height: `${height}px` }}>
      <svg class="trail-svg" width={W} height={height} viewBox={`0 0 ${W} ${height}`} aria-hidden="true">
        {n > 1 ? <path class="tr-bg" d={curve(0, n - 1)} /> : null}
        {reached > 0 ? <path class="tr-done" d={curve(0, reached)} /> : null}
      </svg>
      {stations.map((s, i) => {
        const p = point(i)
        const [icon, label] = SKILL[s.skill]
        return (
          <div key={s.id} class="st" style={{ left: `${p.x}px`, top: `${p.y}px` }}>
            {s.state === 'current' ? <span class={`st-bubble ${p.x < W / 2 ? 'right' : 'left'}`}>{t('start')}</span> : null}
            <button class={`st-node ${s.state}`} aria-label={s.name} onClick={() => onStart(s)}>
              <Icon name={s.state === 'done' ? 'check' : icon} size={s.state === 'current' ? 30 : 26} />
            </button>
            <span class="st-name">{s.name}</span>
            <span class="st-sub">{t(label)}</span>
          </div>
        )
      })}
    </div>
  )
}

function DayRing({ done, total }: { done: number; total: number }) {
  const r = 24
  const c = 2 * Math.PI * r
  const f = total ? Math.min(1, done / total) : 0
  return (
    <svg class="day-ring" width="60" height="60" viewBox="0 0 60 60" aria-hidden="true">
      <circle cx="30" cy="30" r={r} fill="none" stroke="var(--raised2)" stroke-width="6" />
      <circle cx="30" cy="30" r={r} fill="none" stroke="var(--accent)" stroke-width="6" stroke-linecap="round" stroke-dasharray={`${c * f} ${c}`} transform="rotate(-90 30 30)" />
      <text x="30" y="35" text-anchor="middle" font-size="15" font-weight="700" fill="currentColor">{done}</text>
    </svg>
  )
}

export function TodayView() {
  const [state, setState] = useState<{ plan: DayPlan; goal: string } | null>(null)
  useEffect(() => {
    void overview().then((ov) => setState({ plan: planDay(ov.topics, ov.today), goal: ov.profile.goal }))
  }, [memoryVersion.value])
  if (!state) return <section class="screen" />
  const { plan, goal } = state
  const finished = plan.total > 0 && plan.stations.every((s) => s.state === 'done')

  const start = (s: Station) => void go(t('promptStation', { topic: s.name }))
  const levelCheck: Station = { id: 'level-check', name: t('todayLevelCheck'), skill: 'grammar', mode: 'recall', difficulty: 2, why: 'assessment', state: 'current' }

  return (
    <section class="screen">
      <header class="top"><div class="title"><b>{t('todayTitle')}</b></div></header>
      <div class="scroll pad-x">
        <div class="day-card">
          <DayRing done={plan.done} total={plan.total} />
          <div class="day-text">
            <b>{t('todayPath')}</b>
            <span class="muted">{plan.total ? t(finished ? 'todayGoalDone' : 'todayProgress', { done: plan.done, total: plan.total }) : t('emptyTitle')}</span>
            {goal ? <span class="small muted day-goal">{goal}</span> : null}
          </div>
          <span class={`streak ${plan.streak ? 'on' : ''}`}><Icon name="flame" size={16} />{plan.streak ? t('todayStreak', { n: plan.streak }) : t('todayStreakNone')}</span>
        </div>

        {plan.total ? <Trail stations={plan.stations} onStart={start} /> : <Trail stations={[levelCheck]} onStart={() => void go(t('promptAssess'))} />}

        <h3 class="sec">{t('todayScenarios')}</h3>
        <div class="scn-grid">
          {SCENARIOS.map((k) => (
            <button key={k} class="scn" onClick={() => void go(t('promptScenario', { scenario: t(k) }), true)}>
              <b>{t(k)}</b>
              <span class="small muted">{t('todayRoleplay')}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

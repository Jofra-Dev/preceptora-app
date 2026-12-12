import { useEffect, useState } from 'preact/hooks'
import { keyReady, memoryVersion, newChat, send, tab } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { planDay } from '../learning/path.ts'
import type { DayPlan, Station } from '../learning/path.ts'
import { overview } from '../learning/service.ts'
import type { Skill } from '../learning/types.ts'
import { Doodle, RoughDefs, blobPath } from './doodles.tsx'
import type { DoodleName } from './doodles.tsx'
import { Icon } from './icons.tsx'
import { CURRENT_R, NODE_R, W, curve, labelBox, landmarkAt, nodeX, nodeY, trailHeight } from './trailGeometry.ts'

// o desenho de cada estacao vem da habilidade que ela treina
const SKILL: Record<Skill, [DoodleName, Key]> = {
  conversation: ['bubbles', 'conversation'], writing: ['notepad', 'written'], pronunciation: ['mic', 'pronunciation'], listening: ['headphones', 'skListening'],
  vocabulary: ['book', 'skVocabulary'], grammar: ['signpost', 'skGrammar'], reading: ['page', 'skReading'],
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

/** O no da estacao: circulo de marcador (duas passadas) com o desenho da habilidade dentro. */
function NodeArt({ size, state, seed, icon }: { size: number; state: Station['state']; seed: number; icon: DoodleName }) {
  const c = size / 2
  const r = c - 5
  const current = state === 'current'
  const ink = current ? 'var(--bg)' : state === 'todo' ? 'var(--muted)' : 'var(--text)'
  const k = (size * 0.64) / 64
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <g filter="url(#rough)">
        <path d={blobPath(c, c, r, seed * 3 + 1)} fill={current ? 'var(--accent)' : 'var(--bg)'} stroke={current ? 'var(--text)' : ink} stroke-width="3.4" stroke-linejoin="round" />
        <path d={blobPath(c, c, r + 2, seed * 3 + 2, 0.07)} fill="none" stroke={current ? 'var(--text)' : ink} stroke-width="1.6" opacity=".55" />
        <Doodle name={icon} x={c - 32 * k} y={c - 32 * k} size={64 * k} ink={ink} accent={current ? 'var(--text)' : 'var(--accent)'} width={3.2 / k > 4 ? 4 : 3.2 / k} />
      </g>
    </svg>
  )
}

function Trail({ stations, onStart }: { stations: Station[]; onStart: (s: Station) => void }) {
  const n = stations.length
  if (!n) return null
  const cur = stations.findIndex((s) => s.state === 'current')
  const reached = cur < 0 ? n - 1 : cur
  const finished = cur < 0
  const goal = labelBox(n)
  return (
    <div class="trail" style={{ height: `${trailHeight(n)}px` }}>
      <svg class="trail-svg" width={W} height={trailHeight(n)} viewBox={`0 0 ${W} ${trailHeight(n)}`} aria-hidden="true">
        <g filter="url(#rough)">
          {n > 0 ? <path class="tr-bg" d={curve(0, n)} /> : null}
          {reached > 0 ? <path class="tr-done" d={curve(0, reached)} /> : null}
          {stations.map((_, i) => {
            const m = landmarkAt(i)
            return <Doodle key={i} name={m.name} x={m.x - m.size / 2} y={m.y - m.size / 2} size={m.size} width={2.6} ink="var(--text)" accent="var(--accent)" />
          })}
          <Doodle name="chest" x={nodeX(n) - 60} y={nodeY(n) - 60} size={120} width={2.4} accent="var(--accent)" />
          <path class="spark" d={`M ${nodeX(n) - 62} ${nodeY(n) - 34} l 10 8 M ${nodeX(n) - 70} ${nodeY(n) - 10} h 12 M ${nodeX(n) + 52} ${nodeY(n) - 40} l -9 8 M ${nodeX(n) + 58} ${nodeY(n) - 14} h -11`} />
        </g>
      </svg>

      {stations.map((s, i) => {
        const r = s.state === 'current' ? CURRENT_R : NODE_R
        const [icon, label] = SKILL[s.skill]
        const box = labelBox(i)
        return (
          <div key={s.id}>
            <button class={`st-node ${s.state}`} style={{ left: `${nodeX(i) - r}px`, top: `${nodeY(i) - r}px`, width: `${r * 2}px`, height: `${r * 2}px` }} aria-label={s.name} onClick={() => onStart(s)}>
              <NodeArt size={r * 2} state={s.state} seed={i + 1} icon={icon} />
              <span class="st-num">{i + 1}</span>
              {s.state === 'done' ? <span class="st-check"><Icon name="check" size={14} /></span> : null}
            </button>
            <div class={`st-label ${s.state}`} style={{ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` }} onClick={() => onStart(s)}>
              <span class="st-name" style={{ transform: `rotate(${i % 2 ? 1 : -1.2}deg)` }}>{s.name}</span>
              <span class="st-sub">{t(label)}</span>
              {s.state === 'current' ? <span class="st-bubble">{t('start')}</span> : null}
            </div>
          </div>
        )
      })}

      <div class={`st-label goal ${finished ? 'finished' : ''}`} style={{ left: `${goal.left}px`, top: `${goal.top}px`, width: `${goal.width}px` }}>
        <span class="st-name" style={{ transform: 'rotate(-1deg)' }}>{t('todayGoalTitle')}</span>
        <span class="st-sub">{t('todayGoalSub', { n })}</span>
      </div>
    </div>
  )
}

function DayRing({ done, total }: { done: number; total: number }) {
  const r = 24
  const c = 2 * Math.PI * r
  const f = total ? Math.min(1, done / total) : 0
  return (
    <svg class="day-ring" width="62" height="62" viewBox="0 0 62 62" aria-hidden="true">
      <g filter="url(#rough)">
        <circle cx="31" cy="31" r={r} fill="none" stroke="var(--text)" stroke-opacity=".28" stroke-width="5.5" />
        <circle cx="31" cy="31" r={r} fill="none" stroke="var(--accent)" stroke-width="5.5" stroke-linecap="round" stroke-dasharray={`${c * f} ${c}`} transform="rotate(-90 31 31)" />
      </g>
      <text x="31" y="38" text-anchor="middle" font-size="20" font-weight="700" fill="currentColor" class="hand">{done}</text>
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
      <RoughDefs />
      <header class="top"><div class="title"><b>{t('todayTitle')}</b></div></header>
      <div class="scroll pad-x">
        <div class="day-card">
          <DayRing done={plan.done} total={plan.total} />
          <div class="day-text">
            <b class="hand">{t('todayPath')}</b>
            <span class="muted hand">{plan.total ? t(finished ? 'todayGoalDone' : 'todayProgress', { done: plan.done, total: plan.total }) : t('emptyTitle')}</span>
            {goal ? <span class="small muted day-goal hand">{goal}</span> : null}
          </div>
          <span class={`streak hand ${plan.streak ? 'on' : ''}`}><Icon name="flame" size={16} />{plan.streak ? t('todayStreak', { n: plan.streak }) : t('todayStreakNone')}</span>
        </div>

        {plan.total ? <Trail stations={plan.stations} onStart={start} /> : <Trail stations={[levelCheck]} onStart={() => void go(t('promptAssess'))} />}

        <h3 class="sec hand">{t('todayScenarios')}</h3>
        <div class="scn-grid">
          {SCENARIOS.map((k) => (
            <button key={k} class="scn" onClick={() => void go(t('promptScenario', { scenario: t(k) }), true)}>
              <b class="hand">{t(k)}</b>
              <span class="small muted hand">{t('todayRoleplay')}</span>
            </button>
          ))}
        </div>
      </div>
    </section>
  )
}

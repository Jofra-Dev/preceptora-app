import { useEffect, useState } from 'preact/hooks'
import { keyReady, memoryVersion, newChat, practiceRequest, send, showToast, tab } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { planDay } from '../learning/path.ts'
import type { DayPlan, Station } from '../learning/path.ts'
import { buildQuick } from '../learning/quick.ts'
import type { QuickKind } from '../learning/quick.ts'
import { overview } from '../learning/service.ts'
import type { Skill } from '../learning/types.ts'
import { Doodle, RoughDefs, blobPath } from './doodles.tsx'
import type { DoodleName } from './doodles.tsx'
import { Icon } from './icons.tsx'
import { LessonView, deviceOptions, stationLoader } from './Lesson.tsx'
import { WorkshopView } from './Workshop.tsx'
import { CURRENT_R, NODE_R, W, curve, labelBox, landmarkAt, nodeX, nodeY, trailHeight } from './trailGeometry.ts'

// o desenho de cada estacao vem da habilidade que ela treina
const SKILL: Record<Skill, [DoodleName, Key]> = {
  conversation: ['bubbles', 'conversation'], writing: ['notepad', 'written'], pronunciation: ['mic', 'pronunciation'], listening: ['headphones', 'skListening'],
  vocabulary: ['book', 'skVocabulary'], grammar: ['signpost', 'skGrammar'], reading: ['page', 'skReading'],
}

const SCENARIOS: Key[] = ['scnStandup', 'scnReview', 'scnBug', 'scnIncident', 'scnInterview', 'scnPlanning']

/** Titulo mostrado enquanto a pratica das acoes rapidas carrega; depois entra o nome do assunto. */
const practiceTitle = (k: QuickKind) => t(k === 'review' ? 'qaReview' : k === 'dictation' ? 'dictation' : k === 'pronunciation' ? 'pronunciation' : 'levelCheckTitle')

/** Sem IA conectada o caminho e o mesmo do chat: levar aos ajustes. `fresh` abre uma conversa nova (simulacoes sao por conversa). */
async function go(prompt: string, fresh = false): Promise<void> {
  if (!keyReady.value) {
    showToast(t('needsAi'))
    tab.value = 'settings'
    return
  }
  if (fresh) await newChat()
  tab.value = 'chat'
  void send(prompt)
}

/**
 * O no da estacao: um circulo de caneta com o desenho da habilidade dentro. As cores seguem o resto do app
 * (feita = acento suave, atual = acento cheio, por fazer = cartao com contorno discreto).
 */
function NodeArt({ size, state, seed, icon }: { size: number; state: Station['state']; seed: number; icon: DoodleName }) {
  const c = size / 2
  const r = c - 4
  const k = (size * 0.62) / 64
  const look =
    state === 'current' ? { fill: 'var(--accent)', line: 'var(--accent)', ink: 'var(--accent-ink)', accent: 'var(--accent-ink)' }
    : state === 'done' ? { fill: 'var(--accent-soft)', line: 'var(--accent)', ink: 'var(--accent)', accent: 'var(--accent)' }
    : { fill: 'var(--card)', line: 'var(--dim)', ink: 'var(--muted)', accent: 'var(--muted)' }
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
      <g filter="url(#rough)">
        <path d={blobPath(c, c, r, seed * 3 + 1)} fill={look.fill} stroke={look.line} stroke-width="2.6" stroke-linejoin="round" />
        <path d={blobPath(c, c, r + 1.5, seed * 3 + 2, 0.06)} fill="none" stroke={look.line} stroke-width="1.2" opacity=".35" />
        <Doodle name={icon} x={c - 32 * k} y={c - 32 * k} size={64 * k} ink={look.ink} accent={look.accent} width={Math.min(4, 2.8 / k)} />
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
          <path class="tr-bg" d={curve(0, n)} />
          {reached > 0 ? <path class="tr-done" d={curve(0, reached)} /> : null}
          <g opacity=".5">
            {stations.map((_, i) => {
              const m = landmarkAt(i)
              return <Doodle key={i} name={m.name} x={m.x - m.size / 2} y={m.y - m.size / 2} size={m.size} width={2.4} ink="var(--muted)" accent="var(--muted)" />
            })}
          </g>
          <Doodle name="chest" x={nodeX(n) - 60} y={nodeY(n) - 60} size={120} width={2.4} ink="var(--muted)" accent="var(--accent)" />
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
              {s.state === 'done' ? <span class="st-check"><Icon name="check" size={13} /></span> : null}
            </button>
            <div class={`st-label ${s.state}`} style={{ left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px` }} onClick={() => onStart(s)}>
              <span class="st-name">{s.name}</span>
              <span class="st-sub">{t(label)}</span>
              {s.state === 'current' ? <span class="st-start">{t('start')}</span> : null}
            </div>
          </div>
        )
      })}

      <div class={`st-label goal ${finished ? 'finished' : ''}`} style={{ left: `${goal.left}px`, top: `${goal.top}px`, width: `${goal.width}px` }}>
        <span class="st-name">{t('todayGoalTitle')}</span>
        <span class="st-sub">{t('todayGoalSub', { n })}</span>
      </div>
    </div>
  )
}

/** Mesmo anel do Progresso: traco limpo, sem tremido. */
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
  const [view, setView] = useState<{ kind: 'lesson'; station: Station } | { kind: 'practice'; req: QuickKind } | { kind: 'workshop' } | null>(null)
  // o botao + da barra pede uma pratica (revisar, ditado, pronuncia, nivel): abre aqui, com o mesmo motor das estacoes
  const req = practiceRequest.value
  useEffect(() => {
    if (!req) return
    practiceRequest.value = null
    setView({ kind: 'practice', req })
  }, [req])
  useEffect(() => {
    void overview().then((ov) => setState({ plan: planDay(ov.topics, ov.today), goal: ov.profile.goal }))
  }, [memoryVersion.value])
  if (view?.kind === 'lesson') return <LessonView key={view.station.id} title={view.station.name} load={stationLoader(view.station)} onClose={() => setView(null)} />
  if (view?.kind === 'practice') {
    const kind = view.req
    return <LessonView key={kind} title={practiceTitle(kind)} load={async () => buildQuick(kind, await deviceOptions())} onClose={() => setView(null)} />
  }
  if (view?.kind === 'workshop') return <WorkshopView onClose={() => setView(null)} />
  if (!state) return <section class="screen" />
  const { plan, goal } = state
  const finished = plan.total > 0 && plan.stations.every((s) => s.state === 'done')

  const start = (s: Station) => setView({ kind: 'lesson', station: s })
  const levelCheck: Station = { id: 'level-check', name: t('todayLevelCheck'), skill: 'grammar', mode: 'recall', difficulty: 2, why: 'assessment', state: 'current' }

  return (
    <section class="screen">
      <RoughDefs />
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

        <button class="wk" onClick={() => setView({ kind: 'workshop' })}>
          <Icon name="note" size={22} />
          <span><b>{t('workshopCardTitle')}</b><span class="small muted">{t('workshopCardSub')}</span></span>
          <Icon name="chev" size={18} />
        </button>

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

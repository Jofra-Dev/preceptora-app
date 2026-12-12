import { useEffect, useState } from 'preact/hooks'
import { memoryVersion, send, tab } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { overview } from '../learning/service.ts'
import { daysUntil, struggling } from '../learning/srs.ts'
import type { Topic } from '../learning/types.ts'
import { HowYouLearn } from './HowYouLearn.tsx'

type Overview = Awaited<ReturnType<typeof overview>>

function when(iso: string): string {
  const d = daysUntil(iso)
  return d <= 0 ? t('dueNow') : d === 1 ? t('dueTomorrow') : t('dueIn', { n: d })
}

function Ring({ value }: { value: number | null }) {
  const v = value ?? 0
  const r = 18
  const c = 2 * Math.PI * r
  return (
    <svg class="ring" width="46" height="46" viewBox="0 0 46 46" aria-label={value === null ? '?' : `${value}`}>
      <circle cx="23" cy="23" r={r} fill="none" stroke="var(--press)" stroke-width="5" />
      <circle
        cx="23" cy="23" r={r} fill="none" stroke={v >= 75 ? 'var(--ok)' : v >= 60 ? 'var(--warn)' : 'var(--err)'} stroke-width="5" stroke-linecap="round"
        stroke-dasharray={`${(c * v) / 100} ${c}`} transform="rotate(-90 23 23)"
      />
      <text x="23" y="27" text-anchor="middle" font-size="12" font-weight="700" fill="currentColor">{value ?? '–'}</text>
    </svg>
  )
}

function TopicRow({ topic }: { topic: Topic }) {
  const bad = struggling(topic)
  return (
    <div class={`topic ${bad ? 'bad' : ''}`}>
      <Ring value={topic.level} />
      <div class="tbody">
        <div class="tname">{topic.name}{bad ? <span class="badge">{t('struggling')}</span> : null}</div>
        <div class="tmeta">{topic.skill} · {t('nextReview')}: {when(topic.srs.due)}</div>
        {topic.difficulties.length ? <div class="tdiff">{topic.difficulties.slice(0, 2).join(' · ')}</div> : null}
      </div>
    </div>
  )
}

export function ProgressView() {
  const [ov, setOv] = useState<Overview | null>(null)
  useEffect(() => {
    void overview().then(setOv)
  }, [memoryVersion.value])
  if (!ov) return <section class="screen" />
  const due = ov.topics.filter((x) => ov.due.includes(x.id))
  const rest = ov.topics.filter((x) => !ov.due.includes(x.id))
  const p = ov.profile
  return (
    <section class="screen">
      <header class="top"><div class="title"><b>{t('progressTitle')}</b></div></header>
      <div class="scroll pad-x">
        <div class="hero-card">
          <div class="hc-l">
            <span class="lbl">{t('overallLevel')}</span>
            <b class="big-level">{p.level || '—'}</b>
            {!p.level ? <span class="muted">{t('notAssessed')}</span> : null}
          </div>
          {p.goal ? <div class="hc-r"><span class="lbl">{t('goal')}</span><span>{p.goal}</span></div> : null}
        </div>

        <h3 class="sec">{t('dueToday')}</h3>
        {due.length ? (
          <>
            {due.map((x) => <TopicRow key={x.id} topic={x} />)}
            <button class="primary full" onClick={() => { tab.value = 'chat'; void send(t('promptReview')) }}>{t('reviewNow')}</button>
          </>
        ) : <p class="muted">{t('nothingDue')}</p>}

        {rest.length ? <><h3 class="sec">{t('topics')}</h3>{rest.map((x) => <TopicRow key={x.id} topic={x} />)}</> : null}
        {!ov.topics.length ? <p class="muted empty-note">{t('noTopics')}</p> : null}

        {p.strengths.length ? <><h3 class="sec">{t('strengths')}</h3><ul class="plain">{p.strengths.map((x) => <li key={x}>{x}</li>)}</ul></> : null}
        {p.difficulties.length ? <><h3 class="sec">{t('difficulties')}</h3><ul class="plain">{p.difficulties.map((x) => <li key={x}>{x}</li>)}</ul></> : null}

        <HowYouLearn topics={ov.topics} />
      </div>
    </section>
  )
}

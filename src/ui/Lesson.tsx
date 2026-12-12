import { useEffect, useState } from 'preact/hooks'
import { keyReady, newChat, send, tab } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { settings } from '../core/settings.ts'
import { buildLesson, createLessonExercises } from '../learning/lesson.ts'
import type { LessonStep } from '../learning/lesson.ts'
import { planDay } from '../learning/path.ts'
import type { Station } from '../learning/path.ts'
import { overview } from '../learning/service.ts'
import { sttAvailable } from '../voice/stt.ts'
import { ttsAvailable } from '../voice/tts.ts'
import { ExerciseCard } from './Cards.tsx'
import { Icon } from './icons.tsx'

type Run = { ids: { id: string; kind: LessonStep['kind'] }[]; guides: string[] }

/**
 * Licao de uma estacao: 2 ou 3 cartoes em sequencia, montados do banco embutido (sem IA). Cada resposta ja entra na memoria
 * (o assunto e reagendado); no fim, um resumo e o caminho para conversar com a tutora.
 */
export function LessonView({ station, onClose }: { station: Station; onClose: () => void }) {
  const [run, setRun] = useState<Run | 'error' | null>(null)
  const [step, setStep] = useState(0)
  const [scores, setScores] = useState<Record<string, number | null>>({})
  const [next, setNext] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const explainIn = settings.value.native.startsWith('pt') ? 'pt' : 'en'
        const plan = await buildLesson(station, { speak: ttsAvailable(), listen: await sttAvailable(), explainIn })
        const ids = await createLessonExercises(plan)
        if (alive) setRun(ids.length ? { ids, guides: plan.guides } : 'error')
      } catch {
        if (alive) setRun('error')
      }
    })()
    return () => { alive = false }
  }, [station.id])

  const total = run && run !== 'error' ? run.ids.length : 0
  const finished = total > 0 && step >= total
  useEffect(() => {
    if (!finished) return
    void overview().then((ov) => setNext(planDay(ov.topics, ov.today).stations.find((s) => s.state === 'current')?.name ?? null))
  }, [finished])

  const talk = async (prompt: string) => {
    await newChat()
    tab.value = 'chat'
    void send(prompt)
  }

  const head = (
    <header class="top">
      <button class="ic" aria-label={t('lessonClose')} onClick={onClose}><Icon name="x" /></button>
      <div class="title"><b>{station.name}</b></div>
      <div class="gap" />
    </header>
  )

  if (run === null) return <section class="screen" data-noswipe>{head}<div class="scroll pad-x"><p class="muted empty-note">{t('lessonPreparing')}</p></div></section>
  if (run === 'error') return <section class="screen" data-noswipe>{head}<div class="scroll pad-x"><p class="muted empty-note">{t('exerciseMissing')}</p></div></section>

  if (finished) {
    const vals = Object.values(scores).filter((v): v is number => v !== null)
    const avg = vals.length ? Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) : 0
    const msg = avg >= 85 ? t('lessonGreat') : avg >= 60 ? t('lessonOk') : t('lessonRepeat')
    return (
      <section class="screen" data-noswipe>
        {head}
        <div class="scroll pad-x">
          <div class="lesson-done">
            <span class="lbl">{t('lessonDone')}</span>
            <b class="big-level">{avg}%</b>
            <p>{t('lessonAvg', { n: avg })}</p>
            <p class="muted">{msg}</p>
            {run.guides.length ? <p class="small muted">{t('lessonFrom', { guides: run.guides.join(', ') })}</p> : null}
            {next ? <p class="small">{t('lessonNext', { topic: next })}</p> : null}
            <button class="primary full" onClick={onClose}>{t('lessonBack')}</button>
            {keyReady.value ? <button class="ghost" onClick={() => void talk(t('lessonPromptTutor', { topic: station.name, score: avg }))}>{t('lessonTutor')}</button> : null}
          </div>
        </div>
      </section>
    )
  }

  const cur = run.ids[step]
  const answered = cur.id in scores
  return (
    <section class="screen" data-noswipe>
      {head}
      <div class="lesson-bar" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={step}><i style={{ width: `${(step / total) * 100}%` }} /></div>
      <div class="scroll pad-x">
        <p class="small muted lesson-step">{t('lessonStep', { n: step + 1, t: total })} · {t('lessonOffline')}</p>
        <ExerciseCard key={cur.id} id={cur.id} standalone onDone={(ex) => setScores((s) => ({ ...s, [ex.id]: ex.result?.score ?? null }))} />
        {answered ? <button class="primary full lesson-next" onClick={() => setStep(step + 1)}>{step + 1 < total ? t('lessonContinue') : t('lessonFinish')}</button> : null}
      </div>
    </section>
  )
}

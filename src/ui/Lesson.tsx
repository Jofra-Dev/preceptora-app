import { useEffect, useState } from 'preact/hooks'
import { keyReady, newChat, send, tab } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { settings } from '../core/settings.ts'
import { buildLesson, createLessonExercises } from '../learning/lesson.ts'
import type { LessonOptions, LessonStep } from '../learning/lesson.ts'
import { planDay } from '../learning/path.ts'
import type { Station } from '../learning/path.ts'
import { QuickUnavailable } from '../learning/quick.ts'
import type { Quick } from '../learning/quick.ts'
import { overview } from '../learning/service.ts'
import { sttAvailable } from '../voice/stt.ts'
import { ttsAvailable } from '../voice/tts.ts'
import { SessionComplete, TaskPlayer } from './Session.tsx'
import type { SessionResult } from './Session.tsx'
import { Icon } from './icons.tsx'

type Run = { title: string; ids: { id: string; kind: LessonStep['kind']; topic: string }[]; guides: string[] }

/** O que o aparelho consegue (falar, ouvir) e o idioma das explicacoes: define como a licao e montada. */
export async function deviceOptions(): Promise<LessonOptions> {
  return { speak: ttsAvailable(), listen: await sttAvailable(), explainIn: settings.value.native.startsWith('pt') ? 'pt' : 'en' }
}

/** Carrega a licao de uma estacao da trilha. */
export const stationLoader = (station: Station) => async (): Promise<Quick> => ({ title: station.name, plan: await buildLesson(station, await deviceOptions()) })

/**
 * Pratica em tela cheia: 1 a 4 exercicios montados do banco embutido (sem IA), respondidos tarefa a tarefa no player de sessao.
 * Serve para a licao de uma estacao, para as acoes rapidas (revisar, ditado, pronuncia) e para a verificacao de nivel. Cada exercicio
 * entra na memoria quando termina (o assunto e reagendado); no fim, a tela de conclusao com o resumo e o caminho para a tutora.
 */
export function LessonView({ title, load, onClose }: { title: string; load: () => Promise<Quick>; onClose: () => void }) {
  const [run, setRun] = useState<Run | { error: string } | null>(null)
  const [result, setResult] = useState<SessionResult | null>(null)
  const [next, setNext] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        const q = await load()
        const ids = await createLessonExercises(q.plan)
        if (alive) setRun(ids.length ? { title: q.title, ids, guides: q.plan.guides } : { error: t('exerciseMissing') })
      } catch (e) {
        if (alive) setRun({ error: e instanceof QuickUnavailable ? t(e.reason) : t('exerciseMissing') })
      }
    })()
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!result) return
    void overview().then((ov) => setNext(planDay(ov.topics, ov.today).stations.find((s) => s.state === 'current')?.name ?? null))
  }, [result])

  const talk = async (prompt: string) => {
    await newChat()
    tab.value = 'chat'
    void send(prompt)
  }

  if (run === null || 'error' in run) {
    return (
      <section class="screen" data-noswipe>
        <header class="top">
          <button class="ic" aria-label={t('lessonClose')} onClick={onClose}><Icon name="x" /></button>
          <div class="title"><b>{run === null ? title : t('lessonClose')}</b></div>
          <div class="gap" />
        </header>
        <div class="scroll pad-x"><p class="muted empty-note">{run === null ? t('lessonPreparing') : run.error}</p></div>
      </section>
    )
  }

  if (!result) return <TaskPlayer ids={run.ids.map((x) => x.id)} title={run.title} chat={false} onExit={onClose} onDone={setResult} />

  // quando a pratica cobre mais de um assunto (verificacao de nivel), mostra o resultado de cada um
  const scored = result.exercises.filter((e) => typeof e.result?.score === 'number')
  const avg = scored.length ? Math.round((scored.reduce((a, e) => a + (e.result!.score as number), 0) / scored.length) * 100) : 0
  const topics = [...new Set(run.ids.map((x) => x.topic))]
  const byTopic = topics.map((name) => {
    const sc = scored.filter((e) => e.topic === name).map((e) => e.result!.score as number)
    return { name, pct: sc.length ? Math.round((sc.reduce((a, b) => a + b, 0) / sc.length) * 100) : 0 }
  })
  const msg = avg >= 85 ? t('lessonGreat') : avg >= 60 ? t('lessonOk') : t('lessonRepeat')
  return (
    <SessionComplete result={result} label={t('lessonBack')} onContinue={onClose}>
      {scored.length ? <p class="muted">{msg}</p> : null}
      {byTopic.length > 1 ? (
        <div class="lesson-rows">
          <span class="lbl">{t('lessonBreakdown')}</span>
          {byTopic.map((x) => (
            <div class="lesson-row" key={x.name}><span>{x.name}</span><span class="fmt-bar"><i style={{ width: `${x.pct}%` }} /></span><b>{x.pct}%</b></div>
          ))}
        </div>
      ) : run.guides.length ? <p class="small muted">{t('lessonFrom', { guides: run.guides.join(', ') })}</p> : null}
      {next ? <p class="small">{t('lessonNext', { topic: next })}</p> : null}
      {keyReady.value ? <button class="ghost" onClick={() => void talk(t('lessonPromptTutor', { topic: run.title, score: avg }))}>{t('lessonTutor')}</button> : null}
    </SessionComplete>
  )
}

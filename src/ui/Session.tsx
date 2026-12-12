// Sessao de tarefas em tela cheia, no estilo Duolingo: uma tarefa por vez, barra de progresso, retorno na hora (verde/vermelho)
// e uma tela de conclusao animada. Serve a trilha, as acoes rapidas e os exercicios que a tutora cria no chat (cartao com "Comecar").

import { signal } from '@preact/signals'
import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { immersive, memoryVersion, send, showToast } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { langByCode } from '../core/langs.ts'
import { settings } from '../core/settings.ts'
import * as L from '../learning/service.ts'
import { accuracy, comboAfter, dictationVerdict, mcqVerdict, pronunciationVerdict, tally, tasksOf, writtenVerdict } from '../learning/session.ts'
import type { Outcome, Tally, Task, Verdict } from '../learning/session.ts'
import type { DictationExercise, Exercise, McqExercise, PronunciationExercise, WrittenExercise } from '../learning/types.ts'
import { SttError, listenOnce, sttAvailable, stopListening } from '../voice/stt.ts'
import { stopSpeaking, ttsAvailable } from '../voice/tts.ts'
import { Diff, PlayButtons } from './Playback.tsx'
import { Icon } from './icons.tsx'

/** Sessao pedida pelo chat: o `SessionHost` (montado no app) abre por cima de tudo. */
export const sessionRun = signal<{ ids: string[]; title: string } | null>(null)

export interface SessionResult {
  tally: Tally
  /** Exercicios gravados nesta sessao, com o resultado. */
  exercises: Exercise[]
}

const locale = () => langByCode(settings.value.target).locale
const RIGHT = ['sessRight1', 'sessRight2', 'sessRight3', 'sessRight4'] as const

/** Esconde a barra inferior enquanto a sessao ocupa a tela. */
function useImmersive(): void {
  useEffect(() => {
    immersive.value = true
    return () => { immersive.value = false }
  }, [])
}

// ---------------------------------------------------------------- rodape: botao Verificar e painel de retorno
interface FootProps {
  v: Verdict | null
  seed: number
  canCheck?: boolean
  onCheck?: () => void
  onNext: () => void
  onSkip?: () => void
  skipLabel?: string
  onRetry?: () => void
  note?: string | null
  busy?: boolean
}

function Foot(p: FootProps) {
  const v = p.v
  if (!v) {
    return (
      <footer class="sess-foot">
        {p.onCheck ? <button class="sess-btn" disabled={!p.canCheck} onClick={p.onCheck}>{t('sessCheck')}</button> : null}
        {p.onSkip ? <button class="sess-skip" onClick={p.onSkip}>{p.skipLabel ?? t('sessSkip')}</button> : null}
      </footer>
    )
  }
  const title = v.outcome === 'right' ? t(RIGHT[p.seed % RIGHT.length]) : v.outcome === 'wrong' ? t('sessWrong') : t('sessSaved')
  return (
    <footer class={`sess-foot fb ${v.outcome}`} aria-live="polite">
      <div class="sess-fb-head"><span class="sess-fb-ico"><Icon name={v.outcome === 'wrong' ? 'x' : 'check'} size={20} /></span><b>{title}</b></div>
      {v.outcome === 'wrong' && v.answer ? <p class="sess-fb-line"><span>{t('sessCorrectAnswer')}</span>{v.answer}</p> : null}
      {v.outcome === 'done' ? <p class="sess-fb-line">{v.answer ? <><span>{t('sessExample')}</span>{v.answer}</> : t('sessReviewed')}</p> : null}
      {v.ops ? <Diff ops={v.ops} /> : null}
      {p.note ? <p class="sess-fb-note">{p.note}</p> : null}
      <div class="sess-fb-actions">
        {p.onRetry ? <button class="sess-skip" onClick={p.onRetry}>{t('sessTryAgain')}</button> : null}
        <button class="sess-btn" disabled={p.busy} onClick={p.onNext}>{t('sessContinue')}</button>
      </div>
    </footer>
  )
}

interface TaskProps<E extends Exercise> {
  ex: E
  index: number
  seed: number
  busy: boolean
  onNext: (v: Verdict, input: unknown, o?: { conf?: number | null; skip?: boolean }) => void
}

// ---------------------------------------------------------------- prova
function McqTask({ ex, index, seed, busy, onNext }: TaskProps<McqExercise>) {
  const item = ex.items[index]
  const [pick, setPick] = useState<number | null>(null)
  const [sure, setSure] = useState<number | null>(null)
  const [v, setV] = useState<Verdict | null>(null)
  const CONF: [number, string][] = [[33, t('confGuess')], [66, t('confThink')], [95, t('confSure')]]
  useEffect(() => {
    if (v) return
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key)
      if (Number.isInteger(n) && n >= 1 && n <= item.options.length && !(e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLInputElement)) setPick(n - 1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [v])
  return (
    <>
      <div class="sess-body">
        <span class="sess-kind">{t('quiz')}</span>
        <h2 class="sess-q">{item.q}</h2>
        <div class="sess-opts">
          {item.options.map((o, oi) => (
            <button
              key={oi} type="button" disabled={!!v} aria-pressed={pick === oi}
              class={`sess-opt ${pick === oi ? 'sel' : ''} ${v && oi === item.answer ? 'right' : ''} ${v && pick === oi && oi !== item.answer ? 'wrong' : ''}`}
              onClick={() => setPick(oi)}
            >
              <span class="sess-letter">{'ABCDEF'[oi]}</span><span>{o}</span>
            </button>
          ))}
        </div>
        {!v && pick !== null ? (
          <div class="lx-conf" role="group" aria-label={t('confAsk')}>
            <span class="lx-conf-l">{t('confAsk')}</span>
            {CONF.map(([n, label]) => (
              <button key={n} type="button" class={`lx-chip ${sure === n ? 'on' : ''}`} aria-pressed={sure === n} onClick={() => setSure(sure === n ? null : n)}>{label}</button>
            ))}
          </div>
        ) : null}
      </div>
      <Foot v={v} seed={seed} canCheck={pick !== null} busy={busy} note={v?.outcome === 'wrong' || v?.outcome === 'right' ? item.explain : null}
        onCheck={() => setV(mcqVerdict(item, pick))} onNext={() => onNext(v!, pick, { conf: sure })} />
    </>
  )
}

// ---------------------------------------------------------------- escrita
const TYPE_MARK = { translate: '↔', write: '✎', explain: '?', fix: '✓' } as const
function WrittenTask({ ex, index, seed, busy, onNext }: TaskProps<WrittenExercise>) {
  const item = ex.items[index]
  const [text, setText] = useState('')
  const [v, setV] = useState<Verdict | null>(null)
  return (
    <>
      <div class="sess-body">
        <span class="sess-kind">{t('written')} <span class="sess-mark">{TYPE_MARK[item.type]}</span></span>
        <h2 class="sess-q">{item.prompt}</h2>
        <textarea
          class="sess-text" rows={4} value={text} disabled={!!v} placeholder={t('writeHere')} spellcheck={false} autocapitalize="off"
          onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)}
        />
      </div>
      <Foot v={v} seed={seed} canCheck={!!text.trim()} busy={busy} onCheck={() => setV(writtenVerdict(item))} onNext={() => onNext(v!, text.trim())} />
    </>
  )
}

// ---------------------------------------------------------------- ditado
function DictationTask({ ex, index, seed, busy, onNext }: TaskProps<DictationExercise>) {
  const item = ex.items[index]
  const [text, setText] = useState('')
  const [v, setV] = useState<Verdict | null>(null)
  const canSpeak = ttsAvailable()
  useEffect(() => () => stopSpeaking(), [])
  return (
    <>
      <div class="sess-body">
        <span class="sess-kind">{t('dictation')}</span>
        <h2 class="sess-q">{t('sessListenHint')}</h2>
        <div class="sess-player"><PlayButtons text={item.text} seed={`${ex.id}:${index}`} size={30} /></div>
        <input
          class="sess-in" value={text} disabled={!!v} placeholder={t('typeWhatYouHeard')} autocapitalize="off" autocomplete="off" spellcheck={false}
          onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
        />
      </div>
      <Foot v={v} seed={seed} canCheck={!!text.trim()} busy={busy}
        onCheck={() => { stopSpeaking(); setV(dictationVerdict(item, text, L.getLang().target)) }}
        onSkip={canSpeak ? undefined : () => onNext({ outcome: 'done' }, '', { skip: true })} skipLabel={t('sessSkipVoice')}
        onNext={() => onNext(v!, text)} />
    </>
  )
}

// ---------------------------------------------------------------- pronuncia
function PronunciationTask({ ex, index, seed, busy, onNext }: TaskProps<PronunciationExercise>) {
  const item = ex.items[index]
  const [v, setV] = useState<Verdict | null>(null)
  const [rec, setRec] = useState(false)
  const [analyzing, setAnalyzing] = useState(false)
  const [canListen, setCanListen] = useState(true)
  useEffect(() => {
    void sttAvailable().then(setCanListen)
    return () => {
      stopSpeaking()
      void stopListening()
    }
  }, [])

  const record = async () => {
    if (rec) return void stopListening() // 2o toque: para e analisa
    stopSpeaking()
    setRec(true)
    try {
      const heard = await listenOnce(locale())
      setRec(false)
      setAnalyzing(true)
      const attempt = await L.pronunciationAttempt(ex.id, index, heard)
      setV(pronunciationVerdict({ ...item, attempt }))
    } catch (e) {
      setRec(false)
      const code = e instanceof SttError ? e.code : 'other'
      showToast(code === 'denied' ? t('micDenied') : code === 'nospeech' ? t('noSpeech') : code === 'unavailable' ? t('sttMissing') : (e as Error).message)
    }
    setAnalyzing(false)
  }
  return (
    <>
      <div class="sess-body">
        <span class="sess-kind">{t('pronunciation')}</span>
        <h2 class="sess-q">{item.text}</h2>
        <div class="sess-player"><PlayButtons text={item.text} seed={`${ex.id}:${index}`} size={30} /></div>
        {canListen ? (
          <div class="sess-mic">
            <button type="button" class={`sess-micbtn ${rec ? 'on' : ''}`} disabled={analyzing || !!v} aria-label={rec ? t('stopRecording') : t('record')} onClick={() => void record()}>
              <Icon name={rec ? 'stop' : 'mic'} size={30} filled={rec} />
            </button>
            <span class="muted">{analyzing ? t('analyzing') : rec ? t('stopRecording') : t('sessSpeakHint')}</span>
          </div>
        ) : <p class="muted sess-nomic">{t('sttMissing')}</p>}
      </div>
      <Foot v={v} seed={seed} busy={busy} onRetry={v ? () => setV(null) : undefined}
        onSkip={v ? undefined : () => onNext({ outcome: 'done' }, '', { skip: true })} skipLabel={t('sessSkipVoice')}
        onNext={() => onNext(v!, '')} />
    </>
  )
}

// ---------------------------------------------------------------- o player
/**
 * Corre as tarefas dos exercicios `ids`, uma por vez. Cada exercicio e corrigido e gravado na memoria quando sua ultima tarefa termina.
 * `chat`: a sessao veio do chat, entao o resultado tambem volta para a tutora (mensagem oculta), como antes.
 */
export function TaskPlayer({ ids, title, chat, onExit, onDone }: { ids: string[]; title: string; chat: boolean; onExit: () => void; onDone: (r: SessionResult) => void }) {
  useImmersive()
  const [exs, setExs] = useState<Exercise[] | null>(null)
  const [pos, setPos] = useState(0)
  const [outcomes, setOutcomes] = useState<Outcome[]>([])
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)
  const store = useRef(new Map<string, { a: unknown[]; c: (number | null)[]; skipped: number }>())
  const finals = useRef<Exercise[]>([])

  useEffect(() => {
    let alive = true
    Promise.all(ids.map((id) => L.getExercise(id))).then((x) => alive && setExs(x), () => alive && setExs([]))
    return () => { alive = false }
  }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.isComposing) return
      const el = e.target as HTMLElement | null
      if (el?.tagName === 'BUTTON') return // o proprio botao em foco ja reage ao Enter
      if (el?.tagName === 'TEXTAREA' && !e.ctrlKey && !e.metaKey) return
      const go = document.querySelector<HTMLButtonElement>('.sess-foot .sess-btn:not(:disabled)')
      if (go) { e.preventDefault(); go.click() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  const tasks: Task[] = useMemo(() => (exs ? tasksOf(exs) : []), [exs])

  const finalize = async (ex: Exercise, rec: { a: unknown[]; c: (number | null)[]; skipped: number }) => {
    if (rec.skipped >= ex.items.length) return // tudo pulado: nada a gravar, o exercicio continua aberto
    try {
      const done = await L.answer(ex.id, ex.kind === 'pronunciation' ? {} : { answers: rec.a, confidence: rec.c })
      memoryVersion.value++
      finals.current.push(done)
      if (chat) void send(L.summaryText(done), { hidden: true, chatId: done.chatId })
    } catch (e) {
      showToast((e as Error).message)
    }
  }

  const next = async (v: Verdict, input: unknown, o?: { conf?: number | null; skip?: boolean }) => {
    if (busy || !exs) return
    const task = tasks[pos]
    const ex = exs.find((e) => e.id === task.exId)!
    const rec = store.current.get(ex.id) ?? { a: ex.items.map(() => ''), c: ex.items.map(() => null), skipped: 0 }
    rec.a[task.index] = input ?? ''
    rec.c[task.index] = o?.conf ?? null
    if (o?.skip) rec.skipped++
    store.current.set(ex.id, rec)
    const all = [...outcomes, v.outcome]
    if (task.last) {
      setBusy(true)
      await finalize(ex, rec)
      setBusy(false)
    }
    setOutcomes(all)
    if (pos + 1 >= tasks.length) onDone({ tally: tally(all), exercises: finals.current })
    else setPos(pos + 1)
  }

  const close = (
    <button class="ic" aria-label={t('lessonClose')} onClick={() => (outcomes.length ? setLeaving(true) : onExit())}><Icon name="x" /></button>
  )
  if (exs === null) return <section class="sess" data-noswipe aria-label={title}><header class="sess-top">{close}</header><p class="muted sess-wait">{t('lessonPreparing')}</p></section>
  if (!tasks.length) return <section class="sess" data-noswipe aria-label={title}><header class="sess-top">{close}</header><p class="muted sess-wait">{t('exerciseMissing')}</p></section>

  const task = tasks[pos]
  const ex = exs.find((e) => e.id === task.exId)!
  const combo = comboAfter(outcomes)
  const props = { index: task.index, seed: pos, busy, onNext: next }
  return (
    <section class="sess" data-noswipe aria-label={title}>
      <header class="sess-top">
        {close}
        <div class="sess-prog">
          {combo >= 2 ? <span class="sess-combo" key={combo}>{t('sessCombo', { n: combo })}</span> : null}
          <div class="sess-track" role="progressbar" aria-valuemin={0} aria-valuemax={tasks.length} aria-valuenow={outcomes.length}><i style={{ width: `${(outcomes.length / tasks.length) * 100}%` }} /></div>
        </div>
      </header>
      <div class="sess-task" key={pos}>
        {ex.kind === 'mcq' ? <McqTask ex={ex} {...props} /> : ex.kind === 'written' ? <WrittenTask ex={ex} {...props} />
          : ex.kind === 'dictation' ? <DictationTask ex={ex} {...props} /> : <PronunciationTask ex={ex} {...props} />}
      </div>
      {leaving ? (
        <div class="sess-scrim" role="dialog" aria-modal="true" aria-label={t('sessLeaveTitle')}>
          <div class="sess-leave">
            <b>{t('sessLeaveTitle')}</b>
            <p class="muted">{t('sessLeaveBody')}</p>
            <button class="sess-btn" onClick={() => setLeaving(false)}>{t('sessStay')}</button>
            <button class="sess-skip" onClick={onExit}>{t('sessLeave')}</button>
          </div>
        </div>
      ) : null}
    </section>
  )
}

// ---------------------------------------------------------------- tela de conclusao
function useCountUp(target: number, ms = 1000, delay = 650): number {
  const [v, setV] = useState(0)
  useEffect(() => {
    if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return setV(target)
    let raf = 0
    const t0 = performance.now() + delay
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / ms))
      setV(Math.round(target * (1 - (1 - p) ** 3)))
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target])
  return v
}

// posicao (% da largura, % da altura), atraso (s), tamanho (px), cor
const SPARKS: [number, number, number, number, string][] = [
  [10, 12, 0.9, 16, 'ok'], [86, 8, 1.3, 12, 'accent'], [4, 46, 1.6, 10, 'accent'], [93, 40, 0.7, 14, 'ok'],
  [20, 78, 1.1, 12, 'ok'], [80, 74, 1.9, 16, 'accent'], [48, 4, 1.5, 10, 'accent'], [62, 90, 0.5, 10, 'ok'],
]

function Badge() {
  return (
    <svg class="done-badge" viewBox="0 0 200 210" aria-hidden="true">
      <polygon class="done-beam" points="66,160 134,160 158,20 42,20" />
      <ellipse class="done-pad" cx="100" cy="172" rx="66" ry="17" />
      <ellipse class="done-ring" cx="100" cy="172" rx="50" ry="12" />
      <ellipse class="done-ring r2" cx="100" cy="172" rx="50" ry="12" />
      <g class="done-float">
        <g class="done-pop">
          <rect class="done-gem" x="56" y="36" width="88" height="88" rx="26" transform="rotate(45 100 80)" />
          <circle class="done-core" cx="100" cy="80" r="27" />
          <path class="done-tick" d="M87 81l9.5 9.5L115 70" pathLength="1" />
        </g>
      </g>
    </svg>
  )
}

/** Conclusao: medalha que sobe, faiscas, pontos que contam ate o total e os numeros da sessao. */
export function SessionComplete({ result, label, onContinue, children }: { result: SessionResult; label: string; onContinue: () => void; children?: ComponentChildren }) {
  useImmersive()
  const tl = result.tally
  const xp = useCountUp(tl.xp)
  const acc = accuracy(tl)
  const graded = tl.right + tl.wrong > 0
  const stats: [string, string][] = []
  if (graded) stats.push([t('sessAccuracy'), `${acc}%`])
  if (tl.bestCombo >= 2) stats.push([t('sessBestCombo'), `x${tl.bestCombo}`])
  stats.push([t('sessTaskCount'), String(tl.right + tl.wrong + tl.done)])
  return (
    <section class="sess done" data-noswipe>
      <div class="sess-scroll">
        <div class="done-stage">
          <Badge />
          {SPARKS.map(([x, y, d, s, c], i) => (
            <svg key={i} class={`done-spark ${c}`} style={{ left: `${x}%`, top: `${y}%`, width: `${Math.round(s * 1.8)}px`, height: `${Math.round(s * 1.8)}px`, animationDelay: `${d}s` }} viewBox="-12 -12 24 24" aria-hidden="true">
              <path d="M0 -11Q1 -1 11 0Q1 1 0 11Q-1 1 -11 0Q-1 -1 0 -11Z" />
            </svg>
          ))}
        </div>
        <h1 class="done-title">{t('sessComplete')}</h1>
        <span class="done-lbl">{t('sessXp')}</span>
        <b class="done-xp" aria-label={`${tl.xp} XP`}>{xp}</b>
        <div class="done-stats">
          {stats.map(([k, v], i) => <div class="done-stat" key={k} style={{ animationDelay: `${1.1 + i * 0.12}s` }}><span>{k}</span><b>{v}</b></div>)}
        </div>
        {children ? <div class="done-extra">{children}</div> : null}
      </div>
      <footer class="sess-foot"><button class="sess-btn" onClick={onContinue}>{label}</button></footer>
    </section>
  )
}

// ---------------------------------------------------------------- chat: cartao e tela cheia
const KIND_ICON = { mcq: 'target', written: 'note', dictation: 'headphones', pronunciation: 'mic' } as const

/** Cartao no chat: a tutora cria a sessao e ela aparece aqui, com o botao Comecar (a pratica em si e em tela cheia). */
export function SessionCard({ id }: { id: string }) {
  const [ex, setEx] = useState<Exercise | null | undefined>(undefined)
  const version = memoryVersion.value
  useEffect(() => {
    L.getExercise(id).then(setEx, () => setEx(null))
  }, [id, version])
  if (ex === undefined) return <div class="lx"><div class="lx-load">{t('loadingExercise')}</div></div>
  if (ex === null) return <div class="lx"><div class="lx-load">{t('exerciseMissing')}</div></div>
  const kind = { mcq: t('quiz'), written: t('written'), dictation: t('dictation'), pronunciation: t('pronunciation') }[ex.kind]
  const n = ex.items.length
  const score = ex.result?.score
  return (
    <div class={`sess-card ${ex.result ? 'done' : ''}`}>
      <span class="sess-card-ico"><Icon name={KIND_ICON[ex.kind]} size={22} /></span>
      <span class="sess-card-txt"><small>{kind}</small><b>{ex.title}</b><span class="muted">{n === 1 ? t('sessTask1') : t('sessTasks', { n })}</span></span>
      {ex.result ? (
        <span class={`lx-score ${score === null || score === undefined ? '' : score >= 0.85 ? 'hi' : score >= 0.6 ? 'mid' : 'lo'}`}>{score === null || score === undefined ? t('sessDoneTag') : `${Math.round(score * 100)}%`}</span>
      ) : <button class="primary" onClick={() => (sessionRun.value = { ids: [id], title: ex.title })}>{t('sessStart')}</button>}
    </div>
  )
}

function ChatSession({ run }: { run: { ids: string[]; title: string } }) {
  const [result, setResult] = useState<SessionResult | null>(null)
  const close = () => { sessionRun.value = null }
  return (
    <div class="sess-host">
      {result
        ? <SessionComplete result={result} label={t('sessBackChat')} onContinue={close} />
        : <TaskPlayer ids={run.ids} title={run.title} chat onExit={close} onDone={setResult} />}
    </div>
  )
}

/** Montado uma vez no app: mostra a sessao pedida pelo chat por cima de tudo. */
export function SessionHost() {
  const run = sessionRun.value
  return run ? <ChatSession key={run.ids.join(',')} run={run} /> : null
}

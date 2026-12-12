// Cartoes interativos no chat: prova, escrita, ditado, pronuncia e sessao de conversacao.
// A correcao e feita aqui, no aparelho; o resultado volta para a professora como uma mensagem oculta.

import type { JSX } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import { memoryVersion, send, showToast } from '../app/state.ts'
import { langByCode } from '../core/langs.ts'
import { t } from '../core/i18n.ts'
import { settings } from '../core/settings.ts'
import * as L from '../learning/service.ts'
import type { AlignOp, DictationExercise, Exercise, McqExercise, PronunciationExercise, WrittenExercise } from '../learning/types.ts'
import { SttError, listenOnce, sttAvailable, stopListening } from '../voice/stt.ts'
import { pickVoice, speak, stopSpeaking, ttsAvailable } from '../voice/tts.ts'
import { Icon } from './icons.tsx'

const pct = (v: number | null | undefined) => `${Math.round((v ?? 0) * 100)}%`
const locale = () => langByCode(settings.value.target).locale
const scoreClass = (s: number | null | undefined) => (s === null || s === undefined ? '' : s >= 0.85 ? 'hi' : s >= 0.6 ? 'mid' : 'lo')

function Head({ kind, title, ex, children }: { kind: string; title: string; ex?: Exercise; children?: JSX.Element | null }) {
  const score = ex?.result?.score
  return (
    <div class="lx-head">
      <span class="lx-kind">{kind}{ex?.purpose === 'assessment' ? ` · ${t('assessment')}` : ''}</span>
      <b class="lx-title">{title}</b>
      <span class="grow" />
      {children}
      {score !== null && score !== undefined ? <span class={`lx-score ${scoreClass(score)}`}>{pct(score)}</span> : null}
    </div>
  )
}

/**
 * Grava a resposta, avisa a memoria e manda o resumo (oculto) para a professora corrigir/comentar.
 * `standalone` (cartao da trilha, fora do chat): so grava na memoria, sem acionar o modelo.
 */
async function submit(ex: Exercise, answers: unknown[], confidence?: (number | null)[], standalone = false): Promise<Exercise> {
  const done = await L.answer(ex.id, { answers, confidence })
  memoryVersion.value++
  if (!standalone) void send(L.summaryText(done), { hidden: true, chatId: done.chatId })
  return done
}

export function LearnCard({ art }: { art: Record<string, unknown> }) {
  if (art.kind === 'conversation') return <ConversationCard art={art} />
  if (art.kind === 'recap') return <RecapCard art={art} />
  return <ExerciseCard id={String(art.id ?? '')} />
}

/** `standalone`: cartao fora do chat (licao da trilha); `onDone` avisa quando a resposta foi gravada. */
export function ExerciseCard({ id, standalone = false, onDone }: { id: string; standalone?: boolean; onDone?: (ex: Exercise) => void }) {
  const [ex, setEx] = useState<Exercise | null | undefined>(undefined)
  useEffect(() => {
    L.getExercise(id).then(setEx, () => setEx(null))
  }, [id])
  if (ex === undefined) return <div class="lx"><div class="lx-load">{t('loadingExercise')}</div></div>
  if (ex === null) return <div class="lx"><div class="lx-load">{t('exerciseMissing')}</div></div>
  const props = { ex, standalone, update: (e: Exercise) => { setEx(e); onDone?.(e) } }
  return ex.kind === 'mcq' ? <McqCard {...props} ex={ex} /> : ex.kind === 'written' ? <WrittenCard {...props} ex={ex} />
    : ex.kind === 'dictation' ? <DictationCard {...props} ex={ex} /> : <PronunciationCard {...props} ex={ex} />
}

// ---------------------------------------------------------------- prova
function McqCard({ ex, update, standalone }: { ex: McqExercise; update: (e: Exercise) => void; standalone?: boolean }) {
  const answered = !!ex.result
  const [picks, setPicks] = useState<(number | null)[]>(() => ex.items.map(() => null))
  const [sure, setSure] = useState<(number | null)[]>(() => ex.items.map(() => null)) // certeza declarada (opcional): 33 chute, 66 acho que sim, 95 certeza
  const [busy, setBusy] = useState(false)
  const per = (ex.result?.items ?? []) as { given: number | null; correct: boolean }[]
  const CONF: [number, string][] = [[33, t('confGuess')], [66, t('confThink')], [95, t('confSure')]]
  const go = async () => {
    setBusy(true)
    try {
      update(await submit(ex, picks, sure, standalone))
    } catch (e) {
      setBusy(false)
      showToast((e as Error).message)
    }
  }
  return (
    <div class={`lx ${answered ? 'done' : ''}`}>
      <Head kind={t('quiz')} title={ex.title} ex={ex} />
      {ex.items.map((it, qi) => (
        <div class="lx-q" key={qi}>
          <div class="lx-qt"><span class="lx-n">{qi + 1}</span>{it.q}</div>
          <div class="lx-opts">
            {it.options.map((o, oi) => {
              const right = answered && oi === it.answer
              const wrong = answered && per[qi]?.given === oi && oi !== it.answer
              return (
                <button
                  key={oi} type="button" disabled={answered || busy} aria-pressed={picks[qi] === oi}
                  class={`lx-opt ${picks[qi] === oi ? 'sel' : ''} ${right ? 'right' : ''} ${wrong ? 'wrong' : ''}`}
                  onClick={() => setPicks((prev) => prev.map((p, i) => (i === qi ? oi : p)))}
                >
                  <span class="lx-letter">{'ABCDEF'[oi]}</span><span class="lx-ot">{o}</span>
                  {right ? <Icon name="check" size={16} /> : wrong ? <Icon name="x" size={16} /> : null}
                </button>
              )
            })}
          </div>
          {!answered && picks[qi] !== null ? (
            <div class="lx-conf" role="group" aria-label={t('confAsk')}>
              <span class="lx-conf-l">{t('confAsk')}</span>
              {CONF.map(([v, label]) => (
                <button key={v} type="button" class={`lx-chip ${sure[qi] === v ? 'on' : ''}`} aria-pressed={sure[qi] === v}
                  onClick={() => setSure((prev) => prev.map((c, i) => (i === qi ? (c === v ? null : v) : c)))}>{label}</button>
              ))}
            </div>
          ) : null}
          {answered && it.explain ? <div class="lx-explain">{it.explain}</div> : null}
        </div>
      ))}
      <div class="lx-foot">
        {answered ? <span>{t('youGot', { r: ex.result?.right ?? 0, t: ex.result?.total ?? 0 })}</span> : (
          <>
            <span class="muted">{t('chooseEach')}</span>
            <button class="lx-send" disabled={busy || picks.some((p) => p === null)} onClick={go}>{busy ? t('correcting') : t('sendAnswers')}</button>
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- escrita
function WrittenCard({ ex, update, standalone }: { ex: WrittenExercise; update: (e: Exercise) => void; standalone?: boolean }) {
  const answered = !!ex.result
  const [text, setText] = useState<string[]>(() => ex.result?.answers ?? ex.items.map(() => ''))
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      update(await submit(ex, text, undefined, standalone))
    } catch (e) {
      setBusy(false)
      showToast((e as Error).message)
    }
  }
  const typeLabel = { translate: '↔', write: '✎', explain: '?', fix: '✓' } as const
  return (
    <div class={`lx ${answered ? 'done' : ''}`}>
      <Head kind={t('written')} title={ex.title} ex={ex} />
      {ex.items.map((it, i) => (
        <div class="lx-q" key={i}>
          <div class="lx-qt"><span class="lx-n">{i + 1}</span><span class="lx-tag">{typeLabel[it.type]}</span>{it.prompt}</div>
          <textarea
            class="lx-text" rows={2} disabled={answered || busy} value={text[i]} placeholder={t('writeHere')} spellcheck={false} autocapitalize="off"
            onInput={(e) => { const v = (e.currentTarget as HTMLTextAreaElement).value; setText((prev) => prev.map((x, k) => (k === i ? v : x))) }}
          />
        </div>
      ))}
      <div class="lx-foot">
        {answered ? <span>{t('writtenSent')}</span> : (
          <>
            <span class="muted">{t('writtenHint')}</span>
            <button class="lx-send" disabled={busy || !text.some((x) => x.trim())} onClick={go}>{busy ? t('correcting') : t('sendAnswers')}</button>
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- audio
function PlayButtons({ text, seed }: { text: string; seed: string }) {
  const [on, setOn] = useState(false)
  const play = async (rate: number) => {
    setOn(true)
    try {
      await speak(text, locale(), { rate: rate * settings.value.tts.rate, voice: await pickVoice(locale(), seed) })
    } catch (e) {
      showToast((e as Error).message)
    }
    setOn(false)
  }
  if (!ttsAvailable()) return <span class="muted">{t('noVoice')}</span>
  return (
    <span class="lx-player">
      <button type="button" class={`lx-play ${on ? 'on' : ''}`} aria-label={t('play')} title={t('play')} onClick={() => void play(1)}><Icon name="play" size={16} filled /></button>
      <button type="button" class="lx-play ghost" aria-label={t('playSlow')} title={t('playSlow')} onClick={() => void play(0.7)}><Icon name="slow" size={16} /></button>
    </span>
  )
}

const OP_CLASS: Record<AlignOp['s'], string> = { ok: 'ok', typo: 'typo', missing: 'miss', extra: 'extra', unclear: 'unclear' }
function Diff({ ops }: { ops: AlignOp[] }) {
  return (
    <div class="lx-diff">
      {ops.map((o, i) => <span key={i} class={`w ${OP_CLASS[o.s]}`} title={o.s === 'typo' && o.got ? o.got : undefined}>{o.s === 'extra' ? o.got : o.w}</span>)}
    </div>
  )
}
const Legend = ({ items }: { items: [string, string][] }) => (
  <div class="lx-legend">{items.map(([c, label]) => <span key={c} class={`w ${c}`}>{label}</span>)}</div>
)

function DictationCard({ ex, update, standalone }: { ex: DictationExercise; update: (e: Exercise) => void; standalone?: boolean }) {
  const answered = !!ex.result
  const res = (ex.result?.items ?? []) as { given: string; score: number; ops: AlignOp[] }[]
  const [text, setText] = useState<string[]>(() => ex.items.map((_, i) => res[i]?.given ?? ''))
  const [busy, setBusy] = useState(false)
  useEffect(() => () => stopSpeaking(), [])
  const go = async () => {
    setBusy(true)
    stopSpeaking()
    try {
      update(await submit(ex, text, undefined, standalone))
    } catch (e) {
      setBusy(false)
      showToast((e as Error).message)
    }
  }
  return (
    <div class={`lx ${answered ? 'done' : ''}`}>
      <Head kind={t('dictation')} title={ex.title} ex={ex} />
      {ex.items.map((it, i) => (
        <div class="lx-q" key={i}>
          <div class="lx-row">
            <span class="lx-n">{i + 1}</span>
            <PlayButtons text={it.text} seed={`${ex.id}:${i}`} />
            <input
              class="lx-in" value={text[i]} disabled={answered || busy} placeholder={t('typeWhatYouHeard')} autocapitalize="off" autocomplete="off" spellcheck={false}
              onInput={(e) => { const v = (e.currentTarget as HTMLInputElement).value; setText((prev) => prev.map((x, k) => (k === i ? v : x))) }}
            />
          </div>
          {answered && res[i] ? <div class="lx-res"><Diff ops={res[i].ops} /><span class="lx-mini">{pct(res[i].score)}</span></div> : null}
        </div>
      ))}
      <div class="lx-foot">
        {answered ? <Legend items={[['ok', t('legendOk')], ['typo', t('legendTypo')], ['miss', t('legendMissing')], ['extra', t('legendExtra')]]} /> : (
          <>
            <span class="muted">{t('listenAndType')}</span>
            <button class="lx-send" disabled={busy || !text.some((x) => x.trim())} onClick={go}>{busy ? t('correcting') : t('checkDictation')}</button>
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- pronuncia
function PronunciationCard({ ex: initial, update, standalone }: { ex: PronunciationExercise; update: (e: Exercise) => void; standalone?: boolean }) {
  const [ex, setEx] = useState(initial)
  const answered = !!ex.result
  const [rec, setRec] = useState<number | null>(null) // indice da frase em gravacao
  const [busy, setBusy] = useState<number | null>(null)
  const [canListen, setCanListen] = useState(true)
  useEffect(() => {
    void sttAvailable().then(setCanListen)
    return () => {
      stopSpeaking()
      void stopListening()
    }
  }, [])

  const record = async (i: number) => {
    if (rec === i) return void stopListening() // 2o toque: para e analisa
    stopSpeaking()
    setRec(i)
    try {
      const heard = await listenOnce(locale())
      setRec(null)
      setBusy(i)
      await L.pronunciationAttempt(ex.id, i, heard)
      setEx({ ...(await L.getExercise(ex.id)) } as PronunciationExercise)
    } catch (e) {
      setRec(null)
      const code = e instanceof SttError ? e.code : 'other'
      showToast(code === 'denied' ? t('micDenied') : code === 'nospeech' ? t('noSpeech') : code === 'unavailable' ? t('sttMissing') : (e as Error).message)
    }
    setBusy(null)
  }
  const sendResult = async () => {
    try {
      const done = await submit(ex, [], undefined, standalone)
      setEx(done as PronunciationExercise)
      update(done)
    } catch (e) {
      showToast((e as Error).message)
    }
  }
  const anyAttempt = ex.items.some((it) => it.attempt)
  return (
    <div class={`lx ${answered ? 'done' : ''}`}>
      <Head kind={t('pronunciation')} title={ex.title} ex={ex} />
      {ex.items.map((it, i) => (
        <div class="lx-q" key={i}>
          <div class="lx-row">
            <span class="lx-n">{i + 1}</span>
            <span class="lx-phrase">{it.text}</span>
            <span class="grow" />
            <PlayButtons text={it.text} seed={`${ex.id}:${i}`} />
            {!answered && canListen ? (
              <button type="button" class={`lx-rec ${rec === i ? 'on' : ''}`} disabled={busy !== null || (rec !== null && rec !== i)} onClick={() => void record(i)}>
                <Icon name={rec === i ? 'stop' : 'mic'} size={16} filled={rec === i} />
                <span>{busy === i ? t('analyzing') : rec === i ? t('stopRecording') : it.attempt ? t('recordAgain') : t('record')}</span>
              </button>
            ) : null}
          </div>
          {it.attempt ? (
            <div class="lx-res">
              <Diff ops={it.attempt.ops} /><span class="lx-mini">{pct(it.attempt.score)}</span>
              <div class="lx-heard">{t('heard')}: “{it.attempt.heard}”</div>
            </div>
          ) : null}
        </div>
      ))}
      <div class="lx-foot">
        {answered ? <Legend items={[['ok', t('legendOk')], ['unclear', t('legendUnclear')], ['miss', t('legendMissing')]]} /> : !canListen ? <span class="muted">{t('sttMissing')}</span> : (
          <>
            <span class="muted">{t('recordHint')}</span>
            <button class="lx-send" disabled={!anyAttempt} onClick={() => void sendResult()}>{t('sendResult')}</button>
          </>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- conversacao
function ConversationCard({ art }: { art: Record<string, unknown> }) {
  const [ended, setEnded] = useState(false)
  return (
    <div class="lx lx-conv">
      <div class="lx-head">
        <span class="lx-kind">{t('conversation')}</span><b class="lx-title">{String(art.topic ?? '')}</b><span class="grow" />
        <button class="lx-send ghost" disabled={ended} onClick={() => { setEnded(true); void send('End the session now.') }}>{t('endSession')}</button>
      </div>
      <p class="lx-scn">{String(art.scenario ?? '')}</p>
      {art.role ? <p class="lx-role">{t('tutorRole')}: <b>{String(art.role)}</b></p> : null}
      <div class="lx-rule">{t('convRule')}</div>
    </div>
  )
}

function RecapCard({ art }: { art: Record<string, unknown> }) {
  const score = Number(art.score ?? 0)
  const terms = (art.terms ?? []) as { term: string; meaning: string; example?: string }[]
  const fixes = (art.corrections ?? []) as { said: string; better: string; why?: string }[]
  return (
    <div class="lx lx-recap done">
      <div class="lx-head">
        <span class="lx-kind">{t('sessionEnd')}</span><b class="lx-title">{String(art.topic ?? '')}</b><span class="grow" />
        <span class={`lx-score ${scoreClass(score)}`}>{pct(score)}</span>
      </div>
      {terms.length ? (
        <div class="lx-sec"><div class="lx-sh">{t('terms')}</div>
          {terms.map((x, i) => <div class="lx-term" key={i}><b>{x.term}</b><span>{x.meaning}</span>{x.example ? <i>{x.example}</i> : null}</div>)}
        </div>
      ) : null}
      {fixes.length ? (
        <div class="lx-sec"><div class="lx-sh">{t('corrections')}</div>
          {fixes.map((x, i) => <div class="lx-fix" key={i}><s>{x.said}</s><span class="arrow">→</span><b>{x.better}</b>{x.why ? <small>{x.why}</small> : null}</div>)}
        </div>
      ) : null}
    </div>
  )
}

// Pecas de audio e de comparacao palavra a palavra usadas pela sessao de tarefas.

import { showToast } from '../app/state.ts'
import { langByCode } from '../core/langs.ts'
import { t } from '../core/i18n.ts'
import { settings } from '../core/settings.ts'
import type { AlignOp } from '../learning/types.ts'
import { pickVoice, speak, ttsAvailable } from '../voice/tts.ts'
import { useState } from 'preact/hooks'
import { Icon } from './icons.tsx'

const locale = () => langByCode(settings.value.target).locale

export function PlayButtons({ text, seed, size = 16 }: { text: string; seed: string; size?: number }) {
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
    <span class="lx-player" data-size={size > 20 ? 'big' : undefined}>
      <button type="button" class={`lx-play ${on ? 'on' : ''}`} aria-label={t('play')} title={t('play')} onClick={() => void play(1)}><Icon name="play" size={size} filled /></button>
      <button type="button" class="lx-play ghost" aria-label={t('playSlow')} title={t('playSlow')} onClick={() => void play(0.7)}><Icon name="slow" size={Math.round(size * 0.9)} /></button>
    </span>
  )
}

const OP_CLASS: Record<AlignOp['s'], string> = { ok: 'ok', typo: 'typo', missing: 'miss', extra: 'extra', unclear: 'unclear' }
export function Diff({ ops }: { ops: AlignOp[] }) {
  return (
    <div class="lx-diff">
      {ops.map((o, i) => <span key={i} class={`w ${OP_CLASS[o.s]}`} title={o.s === 'typo' && o.got ? o.got : undefined}>{o.s === 'extra' ? o.got : o.w}</span>)}
    </div>
  )
}

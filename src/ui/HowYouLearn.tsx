import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { FORMATS, formatStats } from '../learning/adapt.ts'
import type { Format } from '../learning/adapt.ts'
import type { Topic } from '../learning/types.ts'

const LABEL: Record<Format, Key> = { mcq: 'fmtMcq', dictation: 'fmtDictation', pronunciation: 'fmtPronunciation' }

/**
 * O que a adaptacao enxerga: com que frequencia cada tipo de pratica foi seguido de lembranca. E o mesmo numero que decide
 * a mistura das licoes, mostrado para a pessoa poder discordar. So aparecem formatos com pelo menos 3 amostras.
 */
export function HowYouLearn({ topics }: { topics: Topic[] }) {
  const stats = formatStats(topics)
  const rows = FORMATS.map((f) => stats[f]).filter((s) => s.samples >= 3)
  if (!rows.length) return null
  return (
    <>
      <h3 class="sec">{t('howYouLearn')}</h3>
      <p class="hint">{t('howYouLearnHint')}</p>
      {rows.map((s) => {
        const pct = Math.round(s.rate * 100)
        return (
          <div class="fmt" key={s.format}>
            <span class="fmt-l">{t(LABEL[s.format])}</span>
            <span class="fmt-bar"><i style={{ width: `${pct}%` }} /></span>
            <span class="fmt-v">{pct}%<small>{t('fmtSamples', { n: s.samples })}</small></span>
          </div>
        )
      })}
    </>
  )
}

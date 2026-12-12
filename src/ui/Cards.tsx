// Cartoes do chat: a sessao de tarefas criada pela tutora (com o botao Comecar), a sessao de conversacao e o resumo dela.
// A pratica em si (quiz, escrita, ditado, pronuncia) e feita em tela cheia: veja Session.tsx.

import { useState } from 'preact/hooks'
import { send } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { SessionCard } from './Session.tsx'

const pct = (v: number | null | undefined) => `${Math.round((v ?? 0) * 100)}%`
const scoreClass = (s: number | null | undefined) => (s === null || s === undefined ? '' : s >= 0.85 ? 'hi' : s >= 0.6 ? 'mid' : 'lo')

export function LearnCard({ art }: { art: Record<string, unknown> }) {
  if (art.kind === 'conversation') return <ConversationCard art={art} />
  if (art.kind === 'recap') return <RecapCard art={art} />
  return <SessionCard id={String(art.id ?? '')} />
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

import { useState } from 'preact/hooks'
import { keyReady, newChat, send, tab } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { WORKSHOP_MAX, workshopPrompt } from '../learning/workshop.ts'
import { Icon } from './icons.tsx'

/** O tipo vai em ingles para o modelo; o rotulo na tela segue o idioma do app. */
const KINDS: [string, Key][] = [['pull request comment', 'workshopPR'], ['Slack message', 'workshopSlack'], ['email', 'workshopEmail'], ['stand-up update', 'workshopStandup']]
/** Oficina de texto real: a pessoa cola algo que escreveu no trabalho e a tutora reescreve, explica e guarda o padrao como nota. */
export function WorkshopView({ onClose }: { onClose: () => void }) {
  const [kind, setKind] = useState(0)
  const [text, setText] = useState('')
  const go = async () => {
    if (!keyReady.value) {
      tab.value = 'settings'
      return
    }
    const prompt = workshopPrompt(KINDS[kind][0], text)
    await newChat()
    tab.value = 'chat'
    void send(prompt)
  }
  return (
    <section class="screen" data-noswipe>
      <header class="top">
        <button class="ic" aria-label={t('back')} onClick={onClose}><Icon name="back" /></button>
        <div class="title"><b>{t('workshopTitle')}</b></div>
        <div class="gap" />
      </header>
      <div class="scroll pad-x">
        <div class="form">
          <p class="muted">{t('workshopSub')}</p>
          <div class="pick" role="group">
            {KINDS.map(([, label], i) => <button key={label} class={kind === i ? 'on' : ''} aria-pressed={kind === i} onClick={() => setKind(i)}>{t(label)}</button>)}
          </div>
          <label class="field">
            <textarea rows={9} value={text} maxLength={WORKSHOP_MAX} placeholder={t('workshopPlaceholder')} spellcheck={false} onInput={(e) => setText((e.currentTarget as HTMLTextAreaElement).value)} />
          </label>
          <button class="primary full" disabled={!text.trim()} onClick={() => void go()}>{t('workshopGo')}</button>
        </div>
      </div>
    </section>
  )
}

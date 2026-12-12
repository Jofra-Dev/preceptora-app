import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { Icon } from './icons.tsx'

/** Tela provisoria das abas que ainda estao sendo construidas (Hoje e Notas). */
export function Soon({ icon, title, body }: { icon: 'today' | 'graph'; title: Key; body: Key }) {
  return (
    <section class="screen">
      <header class="top"><div class="title"><b>{t(title)}</b></div></header>
      <div class="scroll pad-x" style="display:flex;flex-direction:column">
        <div class="empty">
          <Icon name={icon} size={40} />
          <p>{t(body)}</p>
        </div>
      </div>
    </section>
  )
}

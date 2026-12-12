// Pagina de desenvolvimento (so aparece no preview: o Settings a mostra apenas com import.meta.env.DEV).
// Os textos ficam em ingles de proposito: nao chegam a quem usa o app.

import { useState } from 'preact/hooks'
import { initApp, memoryVersion, showToast } from '../app/state.ts'
import { Icon } from './icons.tsx'

export function DebugPage({ onBack }: { onBack: () => void }) {
  const [busy, setBusy] = useState(false)

  const run = async (what: 'seed' | 'clear') => {
    setBusy(true)
    try {
      const seed = await import('../debug/seed.ts')
      if (what === 'seed') {
        const r = await seed.seedDemo()
        showToast(`Demo data loaded: ${r.topics} topics, ${r.notes} notes, ${r.chats} chats`)
      } else {
        await seed.clearDemo()
        showToast('Demo data removed')
      }
      await initApp()
      memoryVersion.value++
    } catch (e) {
      showToast((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section class="screen">
      <header class="top">
        <button class="ic" aria-label="Back" onClick={onBack}><Icon name="back" /></button>
        <div class="title"><b>Debug</b></div>
        <div class="gap" />
      </header>
      <div class="scroll pad-x">
        <div class="form">
          <p class="muted">Development only. Fills the app with example topics, notes, a chat with exercise cards and a streak, so you can shape the design with everything populated. None of this ships in the installed app.</p>
          <div class="row-actions wrap">
            <button class="primary" disabled={busy} onClick={() => void run('seed')}>Load demo data</button>
            <button class="ghost danger" disabled={busy} onClick={() => void run('clear')}>Remove demo data</button>
          </div>
          <p class="hint">Loading again rebuilds the demo from scratch. Removing deletes only what the demo created, never your own notes, topics or chats.</p>
          <p class="hint">Tip: open the preview with <code>?demo</code> in the address to skip onboarding and start with the demo data.</p>
        </div>
      </div>
    </section>
  )
}

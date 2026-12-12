import { useEffect, useState } from 'preact/hooks'
import { historyOpen, initApp, keyReady, notesIntent, quickOpen, send, tab, toast } from './app/state.ts'
import type { Tab } from './app/state.ts'
import { t } from './core/i18n.ts'
import { loadSettings, saveSettings, settings } from './core/settings.ts'
import { hideSplash, initNative } from './native.ts'
import { ChatView } from './ui/ChatView.tsx'
import { Icon } from './ui/icons.tsx'
import { NotesView } from './ui/Notes.tsx'
import { Onboarding } from './ui/Onboarding.tsx'
import { ProgressView } from './ui/Progress.tsx'
import { SettingsView } from './ui/Settings.tsx'
import { TodayView } from './ui/Today.tsx'

function Toast() {
  const v = toast.value
  if (!v) return null
  return (
    <div class="toast" role="status" aria-live="polite">
      <span>{v.text}</span>
      {v.action ? <button onClick={v.action.run}>{v.action.label}</button> : null}
    </div>
  )
}

type NavIcon = 'today' | 'chat' | 'graph' | 'chart' | 'gear'

/** Atalhos do botao +: cada um abre o tutor ja com o pedido pronto (ou, sem IA conectada, leva aos ajustes). */
function QuickActions() {
  const go = (run: () => void) => { quickOpen.value = false; run() }
  const ask = (prompt: string) => go(() => {
    if (!keyReady.value) { tab.value = 'settings'; return }
    tab.value = 'chat'
    void send(prompt)
  })
  const items: [NavIcon | 'note' | 'repeat' | 'headphones' | 'mic' | 'target', string, () => void][] = [
    ['note', t('qaNote'), () => go(() => { notesIntent.value = 'new'; tab.value = 'notes' })],
    ['repeat', t('qaReview'), () => ask(t('promptReview'))],
    ['chat', t('conversation'), () => ask(t('promptConversation'))],
    ['headphones', t('dictation'), () => ask(t('promptDictation'))],
    ['mic', t('pronunciation'), () => ask(t('promptPronunciation'))],
    ['target', t('qaAssess'), () => ask(t('promptAssess'))],
  ]
  return (
    <div class="qa-wrap" onClick={() => (quickOpen.value = false)}>
      <div class="qa" role="menu" aria-label={t('quickActions')} onClick={(e) => e.stopPropagation()}>
        {items.map(([icon, label, run]) => (
          <button key={label} role="menuitem" onClick={run}><Icon name={icon} size={22} /><span>{label}</span></button>
        ))}
      </div>
    </div>
  )
}

function Nav() {
  const items: [Tab, NavIcon, string][] = [
    ['today', 'today', t('navToday')], ['chat', 'chat', t('navChat')], ['notes', 'graph', t('navNotes')],
    ['progress', 'chart', t('navProgress')], ['settings', 'gear', t('navSettings')],
  ]
  useEffect(() => {
    if (!quickOpen.value) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') quickOpen.value = false }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [quickOpen.value])
  return (
    <>
      {quickOpen.value ? <QuickActions /> : null}
      <nav class="nav" aria-label="main">
        <div class="dock">
          {items.map(([id, icon, label]) => (
            <button key={id} class={tab.value === id ? 'on' : ''} aria-label={label} title={label} aria-current={tab.value === id ? 'page' : undefined} onClick={() => { tab.value = id; historyOpen.value = false; quickOpen.value = false }}>
              <Icon name={icon} size={23} />
            </button>
          ))}
        </div>
        <button class={`fab ${quickOpen.value ? 'open' : ''}`} aria-label={t('quickActions')} aria-expanded={quickOpen.value} onClick={() => (quickOpen.value = !quickOpen.value)}>
          <Icon name="plus" size={24} />
        </button>
      </nav>
    </>
  )
}

function Screen() {
  switch (tab.value) {
    case 'today': return <TodayView />
    case 'notes': return <NotesView />
    case 'progress': return <ProgressView />
    case 'settings': return <SettingsView />
    default: return <ChatView />
  }
}

export function App() {
  const [ready, setReady] = useState(false)
  useEffect(() => {
    void (async () => {
      await loadSettings()
      // so no preview de desenvolvimento: ?demo pula o onboarding e entra com dados de exemplo
      if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo') && !settings.value.onboarded) await saveSettings({ onboarded: true })
      if (settings.value.onboarded) {
        await initApp()
        if (import.meta.env.DEV) {
          const { autoSeed } = await import('./debug/seed.ts')
          if (await autoSeed()) await initApp()
        }
      }
      await initNative()
      setReady(true)
      hideSplash()
    })()
  }, [])
  if (!ready) return <div class="boot"><div class="logo big" /></div>
  if (!settings.value.onboarded) return <><Onboarding /><Toast /></>
  return (
    <div class="app">
      <main>
        <Screen />
      </main>
      <Nav />
      <Toast />
    </div>
  )
}

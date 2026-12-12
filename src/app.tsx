import { useEffect, useState } from 'preact/hooks'
import { historyOpen, initApp, tab, toast } from './app/state.ts'
import type { Tab } from './app/state.ts'
import { t } from './core/i18n.ts'
import { loadSettings, settings } from './core/settings.ts'
import { hideSplash, initNative } from './native.ts'
import { ChatView } from './ui/ChatView.tsx'
import { Icon } from './ui/icons.tsx'
import { Onboarding } from './ui/Onboarding.tsx'
import { ProgressView } from './ui/Progress.tsx'
import { SettingsView } from './ui/Settings.tsx'
import { Soon } from './ui/Soon.tsx'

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

function Nav() {
  const items: [Tab, NavIcon, string][] = [
    ['today', 'today', t('navToday')], ['chat', 'chat', t('navChat')], ['notes', 'graph', t('navNotes')],
    ['progress', 'chart', t('navProgress')], ['settings', 'gear', t('navSettings')],
  ]
  return (
    <nav class="nav" aria-label="main">
      {items.map(([id, icon, label]) => (
        <button key={id} class={tab.value === id ? 'on' : ''} aria-label={label} aria-current={tab.value === id ? 'page' : undefined} onClick={() => { tab.value = id; historyOpen.value = false }}>
          <Icon name={icon} size={22} />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

function Screen() {
  switch (tab.value) {
    case 'today': return <Soon icon="today" title="todayTitle" body="todaySoon" />
    case 'notes': return <Soon icon="graph" title="notesTitle" body="notesSoon" />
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
      if (settings.value.onboarded) await initApp()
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

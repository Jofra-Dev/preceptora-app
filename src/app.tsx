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

function Nav() {
  const items: [Tab, 'chat' | 'chart' | 'gear', string][] = [['chat', 'chat', t('navChat')], ['progress', 'chart', t('navProgress')], ['settings', 'gear', t('navSettings')]]
  return (
    <nav class="nav" aria-label="main">
      {items.map(([id, icon, label]) => (
        <button key={id} class={tab.value === id ? 'on' : ''} aria-label={label} title={label} aria-current={tab.value === id ? 'page' : undefined} onClick={() => { tab.value = id; historyOpen.value = false }}>
          <Icon name={icon} size={26} />
        </button>
      ))}
    </nav>
  )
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
        {tab.value === 'chat' ? <ChatView /> : tab.value === 'progress' ? <ProgressView /> : <SettingsView />}
      </main>
      <Nav />
      <Toast />
    </div>
  )
}

import { useEffect, useRef, useState } from 'preact/hooks'
import { historyOpen, immersive, initApp, keyReady, notesIntent, practiceRequest, quickOpen, send, showToast, tab, toast } from './app/state.ts'
import type { Tab } from './app/state.ts'
import { blocked, neighbour, slideDirection, swipeDirection } from './app/swipe.ts'
import type { Point } from './app/swipe.ts'
import { t } from './core/i18n.ts'
import { loadSettings, saveSettings, settings } from './core/settings.ts'
import { hideSplash, initNative } from './native.ts'
import { ChatView } from './ui/ChatView.tsx'
import { Icon } from './ui/icons.tsx'
import { NotesView } from './ui/Notes.tsx'
import { Onboarding } from './ui/Onboarding.tsx'
import { ProgressView } from './ui/Progress.tsx'
import { SessionHost } from './ui/Session.tsx'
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
  // praticas que funcionam sem IA: abrem na aba Hoje, com o mesmo motor das estacoes da trilha
  const practice = (kind: NonNullable<typeof practiceRequest.value>) => go(() => { tab.value = 'today'; practiceRequest.value = kind })
  const ask = (prompt: string) => go(() => {
    if (!keyReady.value) { showToast(t('needsAi')); tab.value = 'settings'; return }
    tab.value = 'chat'
    void send(prompt)
  })
  const items: [NavIcon | 'note' | 'repeat' | 'headphones' | 'mic' | 'target', string, () => void][] = [
    ['note', t('qaNote'), () => go(() => { notesIntent.value = 'new'; tab.value = 'notes' })],
    ['repeat', t('qaReview'), () => practice('review')],
    ['chat', t('conversation'), () => ask(t('promptConversation'))],
    ['headphones', t('dictation'), () => practice('dictation')],
    ['mic', t('pronunciation'), () => practice('pronunciation')],
    ['target', t('qaAssess'), () => practice('level')],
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
        <div class="brand"><span class="logo" aria-hidden="true" /><b>{t('appName')}</b></div>
        <div class="dock">
          {items.map(([id, icon, label]) => (
            <button key={id} class={tab.value === id ? 'on' : ''} aria-label={label} title={label} aria-current={tab.value === id ? 'page' : undefined} onClick={() => { tab.value = id; historyOpen.value = false; quickOpen.value = false }}>
              <Icon name={icon} size={23} /><span class="nl">{label}</span>
            </button>
          ))}
        </div>
        <button class={`fab ${quickOpen.value ? 'open' : ''}`} aria-label={t('quickActions')} aria-expanded={quickOpen.value} onClick={() => (quickOpen.value = !quickOpen.value)}>
          <Icon name="plus" size={24} /><span class="nl">{t('quickActions')}</span>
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

  // deslizar entre as abas; a animacao entra pelo lado de onde a nova aba "vem"
  const swipeFrom = useRef<Point | null>(null)
  const shownTab = useRef(tab.value)
  const slide = useRef<'fwd' | 'back' | ''>('')
  if (shownTab.current !== tab.value) {
    slide.current = slideDirection(shownTab.current, tab.value)
    shownTab.current = tab.value
  }
  const begin = (target: EventTarget | null, x: number, y: number) => {
    swipeFrom.current = blocked(target as Element | null) || matchMedia('(min-width: 900px)').matches ? null : { x, y, t: Date.now() }
  }
  // `mouse`: no preview de desenvolvimento arrastar o mouse tambem seleciona texto; la o deslize vale e a selecao e limpa
  const finish = (x: number, y: number, mouse = false) => {
    const from = swipeFrom.current
    swipeFrom.current = null
    if (!from || quickOpen.value || (!mouse && window.getSelection()?.toString())) return
    const dir = swipeDirection(from, { x, y, t: Date.now() })
    const next = dir ? neighbour(tab.value, dir) : null
    if (next) {
      historyOpen.value = false
      tab.value = next
      if (mouse) window.getSelection()?.removeAllRanges()
    }
  }
  const swipeProps = {
    onTouchStart: (e: TouchEvent) => (e.touches.length === 1 ? begin(e.target, e.touches[0].clientX, e.touches[0].clientY) : (swipeFrom.current = null)),
    onTouchEnd: (e: TouchEvent) => finish(e.changedTouches[0].clientX, e.changedTouches[0].clientY),
    // no computador (so no preview de desenvolvimento) o mouse tambem desliza, para dar para testar
    ...(import.meta.env.DEV
      ? { onMouseDown: (e: MouseEvent) => begin(e.target, e.clientX, e.clientY), onMouseUp: (e: MouseEvent) => finish(e.clientX, e.clientY, true) }
      : {}),
  }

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
      <main {...swipeProps}>
        <div key={tab.value} class={`tabview ${slide.current}`}><Screen /></div>
      </main>
      {immersive.value ? null : <Nav />}
      <SessionHost />
      <Toast />
    </div>
  )
}

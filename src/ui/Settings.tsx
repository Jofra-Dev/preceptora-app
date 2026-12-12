import { useRef, useState } from 'preact/hooks'
import type { ComponentChildren } from 'preact'
import { initApp, keyReady, openChat, showToast } from '../app/state.ts'
import { makeBackup, parseBackup, restoreBackup, saveFile, wipeAll } from '../core/backup.ts'
import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { LANGUAGES, langByCode } from '../core/langs.ts'
import { providerConfig, saveSettings, settings } from '../core/settings.ts'
import { speak, ttsAvailable, voicesFor } from '../voice/tts.ts'
import { Icon } from './icons.tsx'
import { BrainSettings } from './BrainSettings.tsx'
import { DebugPage } from './DebugPage.tsx'
import { ProviderPicker } from './ProviderPicker.tsx'

export const APP_VERSION = '0.1.0'
const REPO = 'https://github.com/Jofra-Dev/preceptora-app'

type Section = 'study' | 'tutor' | 'ai' | 'brain' | 'data' | 'app' | 'debug'

function LanguageSelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}>
      {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
    </select>
  )
}

/** Pagina de uma secao: seta de voltar e o titulo no topo. */
function Page({ title, onBack, children }: { title: Key; onBack: () => void; children: ComponentChildren }) {
  return (
    <section class="screen">
      <header class="top">
        <button class="ic" aria-label={t('back')} onClick={onBack}><Icon name="back" /></button>
        <div class="title"><b>{t(title)}</b></div>
        <div class="gap" />
      </header>
      <div class="scroll pad-x"><div class="form">{children}</div></div>
    </section>
  )
}

export function SettingsView() {
  const s = settings.value
  const [section, setSection] = useState<Section | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const back = () => setSection(null)

  const testVoice = async () => {
    const loc = langByCode(s.target).locale
    if (!ttsAvailable() || !(await voicesFor(loc)).length) return showToast(t('noVoice'))
    await speak(sample(s.target), loc, { rate: s.tts.rate }).catch((e: Error) => showToast(e.message))
  }
  const exportData = async () => {
    try {
      await saveFile(`preceptora-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await makeBackup()))
      showToast(t('exported'))
    } catch (e) {
      showToast((e as Error).message)
    }
  }
  const importData = async (f: File) => {
    try {
      await restoreBackup(parseBackup(await f.text()))
      await initApp()
      showToast(t('imported'))
    } catch {
      showToast(t('badBackup'))
    }
  }
  const deleteAll = async () => {
    if (!confirm(t('confirmDeleteAll'))) return
    await wipeAll()
    await openChat(null)
    await initApp()
    showToast(t('deleted'))
  }

  if (section === 'study') {
    return (
      <Page title="secStudy" onBack={back}>
        <label class="field"><span>{t('iStudy')}</span><LanguageSelect value={s.target} onChange={(c) => void saveSettings({ target: c })} /></label>
        <label class="field"><span>{t('myLanguage')}</span><LanguageSelect value={s.native} onChange={(c) => void saveSettings({ native: c })} /></label>
        <label class="field"><span>{t('myGoal')}</span><input value={s.goal} placeholder={t('goalPlaceholder')} onChange={(e) => void saveSettings({ goal: (e.currentTarget as HTMLInputElement).value.trim() })} /></label>
      </Page>
    )
  }
  if (section === 'tutor') {
    return (
      <Page title="secTutorVoice" onBack={back}>
        <label class="field"><span>{t('tutorName')}</span><input value={s.assistantName} onChange={(e) => void saveSettings({ assistantName: (e.currentTarget as HTMLInputElement).value.trim() || 'Preceptora' })} /></label>
        <label class="field">
          <span>{t('speechSpeed')} · {s.tts.rate.toFixed(1)}×</span>
          <input type="range" min="0.5" max="1.5" step="0.1" value={s.tts.rate} onChange={(e) => void saveSettings({ tts: { ...s.tts, rate: Number((e.currentTarget as HTMLInputElement).value) } })} />
        </label>
        <div class="row-actions"><button class="ghost" onClick={() => void testVoice()}>{t('testVoice')}</button></div>
      </Page>
    )
  }
  if (section === 'ai') {
    return <Page title="secProvider" onBack={back}><ProviderPicker /></Page>
  }
  if (section === 'brain') return <BrainSettings onBack={back} />
  if (section === 'data') {
    return (
      <Page title="secData" onBack={back}>
        <p class="muted">{t('dataBody')}</p>
        <div class="row-actions wrap">
          <button class="ghost" onClick={() => void exportData()}>{t('exportData')}</button>
          <button class="ghost" onClick={() => file.current?.click()}>{t('importData')}</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; if (f) void importData(f); (e.currentTarget as HTMLInputElement).value = '' }} />
        </div>
        <div class="row-actions wrap"><button class="ghost danger" onClick={() => void deleteAll()}>{t('deleteAll')}</button></div>
      </Page>
    )
  }
  if (section === 'app') {
    return (
      <Page title="secApp" onBack={back}>
        <label class="field">
          <span>{t('appLanguage')}</span>
          <select value={s.uiLang} onChange={(e) => void saveSettings({ uiLang: (e.currentTarget as HTMLSelectElement).value as 'pt-BR' | 'en' })}>
            <option value="pt-BR">Português (Brasil)</option><option value="en">English</option>
          </select>
        </label>
        <p class="muted">{t('aboutBody')}</p>
        <div class="row-actions wrap">
          <a class="ghost link" href={REPO} target="_blank" rel="noopener noreferrer">{t('sourceCode')} ↗</a>
          <a class="ghost link" href={`${REPO}/blob/main/PRIVACY.md`} target="_blank" rel="noopener noreferrer">{t('privacy')} ↗</a>
        </div>
        <p class="muted small">{t('version')} {APP_VERSION}</p>
      </Page>
    )
  }

  if (import.meta.env.DEV && section === 'debug') return <DebugPage onBack={back} />

  const rows: [Section,Parameters<typeof Icon>[0]['name'], Key, string][] = [
    ['study', 'book', 'secStudy', [langByCode(s.target).native, s.goal].filter(Boolean).join(' · ')],
    ['tutor', 'mic', 'secTutorVoice', s.assistantName],
    ['ai', 'key', 'secProvider', keyReady.value ? providerConfig().label : t('notConnected')],
    ['brain', 'graph', 'secBrain', s.embeddings.on ? t('brainValueOn') : t('brainValueOff')],
    ['data', 'download', 'secData', ''],
    ['app', 'gear', 'secApp', s.uiLang === 'en' ? 'English' : 'Português (Brasil)'],
  ]
  return (
    <section class="screen">
      <header class="top"><div class="title"><b>{t('settingsTitle')}</b></div></header>
      <div class="scroll pad-x">
        <div class="menu">
          {rows.map(([id, icon, label, value]) => (
            <button key={id} class="menu-row" onClick={() => setSection(id)}>
              <Icon name={icon} size={20} />
              <span class="ml">{t(label)}</span>
              {value ? <span class="mv">{value}</span> : null}
              <Icon name="chev" size={18} />
            </button>
          ))}
          {import.meta.env.DEV ? (
            <button class="menu-row" onClick={() => setSection('debug')}>
              <Icon name="alert" size={20} />
              <span class="ml">Debug</span>
              <span class="mv">dev only</span>
              <Icon name="chev" size={18} />
            </button>
          ) : null}
        </div>
      </div>
    </section>
  )
}

function sample(code: string): string {
  const m: Record<string, string> = {
    en: 'Hello! If you can hear this, the voice is working.', es: '¡Hola! Si me oyes, la voz funciona.', fr: 'Bonjour ! Si vous m’entendez, la voix fonctionne.',
    de: 'Hallo! Wenn du mich hörst, funktioniert die Stimme.', it: 'Ciao! Se mi senti, la voce funziona.', 'pt-BR': 'Olá! Se você está me ouvindo, a voz está funcionando.',
    ja: 'こんにちは。この声が聞こえていれば、音声は動いています。', ko: '안녕하세요! 이 소리가 들리면 음성이 작동하는 것입니다.', zh: '你好！如果你能听到这句话，语音就正常了。',
    ru: 'Привет! Если вы это слышите, голос работает.',
  }
  return m[code] ?? m.en
}

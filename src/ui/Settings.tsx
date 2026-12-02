import { useRef } from 'preact/hooks'
import { initApp, openChat, showToast, tab } from '../app/state.ts'
import { makeBackup, parseBackup, restoreBackup, saveFile, wipeAll } from '../core/backup.ts'
import { t } from '../core/i18n.ts'
import { LANGUAGES, langByCode } from '../core/langs.ts'
import { saveSettings, settings } from '../core/settings.ts'
import { speak, ttsAvailable, voicesFor } from '../voice/tts.ts'
import { ProviderPicker } from './ProviderPicker.tsx'

export const APP_VERSION = '0.1.0'
const REPO = 'https://github.com/Jofra-Dev/preceptora-app'

function LanguageSelect({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange((e.currentTarget as HTMLSelectElement).value)}>
      {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
    </select>
  )
}

export function SettingsView() {
  const s = settings.value
  const file = useRef<HTMLInputElement>(null)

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

  return (
    <section class="screen">
      <header class="top"><div class="title"><b>{t('settingsTitle')}</b></div></header>
      <div class="scroll pad-x">
        <h3 class="sec">{t('secLanguages')}</h3>
        <div class="form">
          <label class="field"><span>{t('iStudy')}</span><LanguageSelect value={s.target} onChange={(c) => void saveSettings({ target: c })} /></label>
          <label class="field"><span>{t('myLanguage')}</span><LanguageSelect value={s.native} onChange={(c) => void saveSettings({ native: c })} /></label>
          <label class="field">
            <span>{t('appLanguage')}</span>
            <select value={s.uiLang} onChange={(e) => void saveSettings({ uiLang: (e.currentTarget as HTMLSelectElement).value as 'pt-BR' | 'en' })}>
              <option value="pt-BR">Português (Brasil)</option><option value="en">English</option>
            </select>
          </label>
        </div>

        <h3 class="sec">{t('secTutor')}</h3>
        <div class="form">
          <label class="field"><span>{t('tutorName')}</span><input value={s.assistantName} onChange={(e) => void saveSettings({ assistantName: (e.currentTarget as HTMLInputElement).value.trim() || 'Preceptora' })} /></label>
          <label class="field"><span>{t('myGoal')}</span><input value={s.goal} placeholder={t('goalPlaceholder')} onChange={(e) => void saveSettings({ goal: (e.currentTarget as HTMLInputElement).value.trim() })} /></label>
        </div>

        <h3 class="sec">{t('secProvider')}</h3>
        <ProviderPicker />

        <h3 class="sec">{t('secVoice')}</h3>
        <div class="form">
          <label class="field">
            <span>{t('speechSpeed')} · {s.tts.rate.toFixed(1)}×</span>
            <input type="range" min="0.5" max="1.5" step="0.1" value={s.tts.rate} onChange={(e) => void saveSettings({ tts: { ...s.tts, rate: Number((e.currentTarget as HTMLInputElement).value) } })} />
          </label>
          <div class="row-actions"><button class="ghost" onClick={() => void testVoice()}>{t('testVoice')}</button></div>
        </div>

        <h3 class="sec">{t('secData')}</h3>
        <p class="muted">{t('dataBody')}</p>
        <div class="row-actions wrap">
          <button class="ghost" onClick={() => void exportData()}>{t('exportData')}</button>
          <button class="ghost" onClick={() => file.current?.click()}>{t('importData')}</button>
          <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; if (f) void importData(f); (e.currentTarget as HTMLInputElement).value = '' }} />
          <button class="ghost danger" onClick={() => void deleteAll()}>{t('deleteAll')}</button>
        </div>

        <h3 class="sec">{t('secAbout')}</h3>
        <p class="muted">{t('aboutBody')}</p>
        <div class="row-actions wrap">
          <a class="ghost link" href={REPO} target="_blank" rel="noopener noreferrer">{t('sourceCode')} ↗</a>
          <a class="ghost link" href={`${REPO}/blob/main/PRIVACY.md`} target="_blank" rel="noopener noreferrer">{t('privacy')} ↗</a>
        </div>
        <p class="muted small">{t('version')} {APP_VERSION}</p>
        <div class="spacer" onClick={() => (tab.value = 'chat')} />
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

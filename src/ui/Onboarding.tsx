import { useState } from 'preact/hooks'
import { initApp } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { LANGUAGES } from '../core/langs.ts'
import { saveSettings, settings } from '../core/settings.ts'
import { ProviderPicker } from './ProviderPicker.tsx'

export function Onboarding() {
  const [step, setStep] = useState(0)
  const s = settings.value
  const finish = async () => {
    await saveSettings({ onboarded: true })
    await initApp()
  }
  const dots = [0, 1, 2]
  return (
    <section class="onboard">
      <div class="ob-top">
        <div class="logo big" />
        <h1>{step === 0 ? t('welcome') : step === 1 ? t('stepGoal') : t('stepProvider')}</h1>
        {step === 0 ? <p>{t('welcomeSub')}</p> : null}
        {step === 2 ? <p>{t('providerHelp')}</p> : null}
      </div>

      <div class="ob-body">
        {step === 0 ? (
          <div class="form">
            <label class="field">
              <span>{t('appLanguage')}</span>
              <select value={s.uiLang} onChange={(e) => void saveSettings({ uiLang: (e.currentTarget as HTMLSelectElement).value as 'pt-BR' | 'en', native: (e.currentTarget as HTMLSelectElement).value })}>
                <option value="pt-BR">Português (Brasil)</option><option value="en">English</option>
              </select>
            </label>
            <label class="field">
              <span>{t('iStudy')}</span>
              <select value={s.target} onChange={(e) => void saveSettings({ target: (e.currentTarget as HTMLSelectElement).value })}>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
              </select>
            </label>
            <label class="field">
              <span>{t('myLanguage')}</span>
              <select value={s.native} onChange={(e) => void saveSettings({ native: (e.currentTarget as HTMLSelectElement).value })}>
                {LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.native}</option>)}
              </select>
            </label>
          </div>
        ) : null}
        {step === 1 ? (
          <div class="form">
            <label class="field">
              <span>{t('myGoal')}</span>
              <textarea rows={3} value={s.goal} placeholder={t('goalPlaceholder')} onInput={(e) => void saveSettings({ goal: (e.currentTarget as HTMLTextAreaElement).value })} />
            </label>
          </div>
        ) : null}
        {step === 2 ? <ProviderPicker /> : null}
      </div>

      <div class="ob-foot">
        <div class="dots">{dots.map((d) => <i key={d} class={d === step ? 'on' : ''} />)}</div>
        <div class="ob-actions">
          {step > 0 ? <button class="ghost" onClick={() => setStep(step - 1)}>{t('back')}</button> : <span />}
          {step < 2 ? <button class="primary" onClick={() => setStep(step + 1)}>{t('next')}</button> : (
            <button class="primary" onClick={() => void finish()}>{t('start')}</button>
          )}
        </div>
      </div>
    </section>
  )
}

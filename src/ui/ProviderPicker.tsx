// Escolha do provedor de IA + chave propria + modelo. Usado no primeiro acesso e nos ajustes.

import { useEffect, useState } from 'preact/hooks'
import { refreshKeyState, showToast } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { OAuthError, finishOpenRouterLogin, hasPendingLogin, startOpenRouterLogin } from '../core/oauth.ts'
import { getKey, maskKey, secureVault, setKey } from '../core/secrets.ts'
import { providerConfig, saveSettings, settings } from '../core/settings.ts'
import { PRESETS, makeProvider } from '../llm/presets.ts'
import { ChatGptPicker } from './ChatGptPicker.tsx'
import { Icon } from './icons.tsx'

export function ProviderPicker() {
  const id = settings.value.providerId
  const cfg = providerConfig(id)
  const [stored, setStored] = useState('')
  const [draft, setDraft] = useState('')
  const [show, setShow] = useState(false)
  const [state, setState] = useState<{ kind: 'idle' | 'busy' | 'ok' | 'fail'; msg?: string }>({ kind: 'idle' })

  useEffect(() => {
    setDraft('')
    setShow(false)
    setState({ kind: 'idle' })
    void getKey(id).then(setStored)
  }, [id])

  // login por OAuth (OpenRouter): abre o navegador, a pessoa volta com o codigo e cola aqui
  const [waiting, setWaiting] = useState(false)
  const [code, setCode] = useState('')
  const [oauthBusy, setOauthBusy] = useState(false)
  useEffect(() => {
    void hasPendingLogin().then(setWaiting)
  }, [id])
  const startLogin = async () => {
    try {
      await startOpenRouterLogin()
      setWaiting(true)
    } catch (e) {
      showToast((e as Error).message)
    }
  }
  const pasteCode = async () => {
    try {
      setCode(await navigator.clipboard.readText())
    } catch {
      /* sem permissao de area de transferencia: a pessoa cola no campo */
    }
  }
  const finishLogin = async () => {
    setOauthBusy(true)
    try {
      const key = await finishOpenRouterLogin(code)
      await setKey('openrouter', key)
      setStored(key)
      setCode('')
      setWaiting(false)
      await refreshKeyState()
      showToast(t('oauthConnected'))
    } catch (e) {
      const m = e instanceof OAuthError ? e.message : ''
      if (m === 'no-pending') setWaiting(false)
      showToast(m === 'rejected' ? t('oauthRejected') : m === 'no-pending' ? t('oauthRestart') : t('oauthFailed'))
    }
    setOauthBusy(false)
  }

  const patch = (p: Partial<typeof cfg>) => saveSettings({ providers: { ...settings.value.providers, [id]: { ...settings.value.providers[id], ...p } } })

  const saveKey = async () => {
    await setKey(id, draft)
    setStored(draft.trim())
    setDraft('')
    setShow(false)
    await refreshKeyState()
    showToast(draft.trim() ? t('keySaved') : t('keyRemoved'))
  }
  const removeKey = async () => {
    await setKey(id, '')
    setStored('')
    await refreshKeyState()
    showToast(t('keyRemoved'))
  }

  const probe = async () => {
    setState({ kind: 'busy' })
    try {
      const models = await makeProvider(cfg, draft.trim() || stored).listModels()
      await patch({ models })
      setState({ kind: 'ok', msg: `${t('testOk')} · ${t('modelsLoaded', { n: models.length })}` })
    } catch (e) {
      setState({ kind: 'fail', msg: (e as Error).message })
    }
  }

  const keyProps = {
    value: draft, autocomplete: 'off', autocapitalize: 'off' as const, spellcheck: false, placeholder: stored ? maskKey(stored) : t('pasteKey'),
    onInput: (e: Event) => setDraft((e.currentTarget as HTMLInputElement).value),
  }
  const models = cfg.models ?? []
  const needsUrl = id === 'local' || id === 'custom'
  return (
    <div class="form">
      <label class="field">
        <span>{t('provider')}</span>
        <select value={id} onChange={async (e) => { await saveSettings({ providerId: (e.currentTarget as HTMLSelectElement).value }); await refreshKeyState() }}>
          {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </select>
        {cfg.note ? <small class="hint">{cfg.note}</small> : null}
      </label>

      {id === 'chatgpt' ? <ChatGptPicker cfg={cfg} patch={patch} /> : (
        <>
      {needsUrl ? (
        <label class="field">
          <span>{t('baseUrl')}</span>
          <input value={cfg.baseUrl} inputMode="url" autocapitalize="off" spellcheck={false} onChange={(e) => void patch({ baseUrl: (e.currentTarget as HTMLInputElement).value.trim() })} />
        </label>
      ) : null}

      {id === 'openrouter' ? (
        <div class="oauth">
          <button type="button" class="primary full" onClick={() => void startLogin()}>{t('signInOpenRouter')}</button>
          {waiting ? (
            <>
              <small class="hint">{t('oauthHint')}</small>
              <div class="keyrow">
                <input value={code} placeholder={t('oauthPasteCode')} autocomplete="off" autocapitalize="off" spellcheck={false} onInput={(e) => setCode((e.currentTarget as HTMLInputElement).value)} />
                <button type="button" class="ghost" onClick={() => void pasteCode()}>{t('paste')}</button>
              </div>
              <button type="button" class="primary full" disabled={!code.trim() || oauthBusy} onClick={() => void finishLogin()}>{oauthBusy ? '…' : t('oauthFinish')}</button>
            </>
          ) : null}
          <small class="hint center">{t('orPasteKey')}</small>
        </div>
      ) : null}

      <div class="field">
        <span>{t('apiKey')}{cfg.keyOptional ? <em class="opt"> · {t('optional')}</em> : null}</span>
        <div class="keyrow">
          {show ? <input type="text" {...keyProps} /> : <input type="password" {...keyProps} />}
          <button type="button" class="ic" aria-label={show ? t('hide') : t('show')} onClick={() => setShow(!show)}><Icon name="eye" size={18} /></button>
        </div>
        <div class="row-actions">
          <button class="primary" disabled={!draft.trim()} onClick={() => void saveKey()}>{t('save')}</button>
          {stored ? <button class="ghost danger" onClick={() => void removeKey()}>{t('remove')}</button> : null}
          {cfg.keyUrl ? <a class="ghost link" href={cfg.keyUrl} target="_blank" rel="noopener noreferrer">{t('getKey')} ↗</a> : null}
        </div>
        <small class="hint">{secureVault() ? t('keySecure') : t('keyBrowser')}</small>
      </div>

      <label class="field">
        <span>{t('model')}</span>
        {models.length ? (
          <select value={cfg.model} onChange={(e) => void patch({ model: (e.currentTarget as HTMLSelectElement).value })}>
            {!models.includes(cfg.model) && cfg.model ? <option value={cfg.model}>{cfg.model}</option> : null}
            {models.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        ) : (
          <input value={cfg.model} autocapitalize="off" spellcheck={false} onChange={(e) => void patch({ model: (e.currentTarget as HTMLInputElement).value.trim() })} />
        )}
      </label>

      <div class="row-actions">
        <button class="ghost" disabled={state.kind === 'busy' || (!stored && !draft.trim() && !cfg.keyOptional)} onClick={() => void probe()}>
          {state.kind === 'busy' ? '…' : models.length ? t('testConnection') : t('loadModels')}
        </button>
        {state.msg ? <span class={`probe ${state.kind}`}>{state.msg}</span> : null}
      </div>
        </>
      )}
    </div>
  )
}

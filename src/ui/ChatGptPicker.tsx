// Entrar com ChatGPT (plano Plus/Pro): botao, estado da conexao e escolha do modelo.

import { useEffect, useState } from 'preact/hooks'
import { refreshKeyState, showToast } from '../app/state.ts'
import { ChatGptAuthError, cancelSignIn, chatgptState, disconnect, loadState, signIn, tokenSource } from '../core/chatgptAuth.ts'
import { t } from '../core/i18n.ts'
import type { Key } from '../core/i18n.ts'
import { makeProvider } from '../llm/presets.ts'
import type { ProviderConfig } from '../llm/types.ts'

const ERRORS: Record<string, Key> = {
  loopback_unavailable: 'chatgptNativeOnly', bridge_unavailable: 'chatgptBackendUnavailable', popup_blocked: 'chatgptPopupBlocked',
  access_denied: 'chatgptDenied', sharing_not_granted: 'chatgptSharing', timeout: 'chatgptTimeout',
  reauth_required: 'chatgptExpired',
}

export function ChatGptPicker({ cfg, patch }: { cfg: ProviderConfig; patch: (p: Partial<ProviderConfig>) => Promise<void> }) {
  const st = chatgptState.value
  const [busy, setBusy] = useState(false)
  const [loading, setLoading] = useState(false)
  useEffect(() => {
    void loadState()
  }, [])

  const loadModels = async () => {
    setLoading(true)
    try {
      const models = await makeProvider(cfg, '', tokenSource).listModels()
      await patch({ models, model: models.includes(cfg.model) ? cfg.model : (models[0] ?? '') })
    } catch (e) {
      showToast((e as Error).message)
    }
    setLoading(false)
  }

  const login = async () => {
    setBusy(true)
    try {
      await signIn()
      await refreshKeyState()
      showToast(t('chatgptConnected'))
      await loadModels()
    } catch (e) {
      const code = e instanceof ChatGptAuthError ? e.code : ''
      if (code !== 'cancelled') showToast(ERRORS[code] ? t(ERRORS[code]) : `${t('oauthFailed')}${code ? ` (${code})` : ''}`)
    }
    setBusy(false)
  }

  const logout = async () => {
    const { revoked } = await disconnect()
    await refreshKeyState()
    showToast(revoked ? t('keyRemoved') : t('chatgptRevokeFail'))
  }

  const connected = st.status === 'connected'
  const models = cfg.models ?? []
  return (
    <>
      <div class="oauth">
        {connected ? (
          <>
            <div class="who"><span class="dot ok" />{t('chatgptAs', { who: st.identity?.email ?? st.identity?.name ?? 'ChatGPT' })}</div>
            <button type="button" class="ghost danger" onClick={() => void logout()}>{t('disconnect')}</button>
          </>
        ) : (
          <>
            {st.status === 'reauth_required' ? <small class="hint warn">{t('chatgptExpired')}</small> : null}
            <button type="button" class="primary full" disabled={busy} onClick={() => void login()}>{busy ? t('chatgptWaiting') : t('chatgptSignIn')}</button>
            {busy ? <button type="button" class="ghost" onClick={() => cancelSignIn()}>{t('cancel')}</button> : <small class="hint">{t('chatgptHow')}</small>}
          </>
        )}
      </div>

      {connected ? (
        <label class="field">
          <span>{t('model')}</span>
          {models.length ? (
            <select value={cfg.model} onChange={(e) => void patch({ model: (e.currentTarget as HTMLSelectElement).value })}>
              {!models.includes(cfg.model) && cfg.model ? <option value={cfg.model}>{cfg.model}</option> : null}
              {models.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          ) : <small class="hint">{t('chatgptNoModels')}</small>}
          <div class="row-actions"><button type="button" class="ghost" disabled={loading} onClick={() => void loadModels()}>{loading ? '…' : t('loadModels')}</button></div>
        </label>
      ) : null}
      <small class="hint">{t('chatgptLimits')}</small>
    </>
  )
}

import { useEffect, useState } from 'preact/hooks'
import { showToast } from '../app/state.ts'
import { t } from '../core/i18n.ts'
import { hasKey } from '../core/secrets.ts'
import { providerConfig, saveSettings, settings } from '../core/settings.ts'
import { EMBED_PROVIDERS, clearEmbeddings, embeddingStats, syncEmbeddings } from '../knowledge/embed.ts'
import type { SyncStats } from '../knowledge/embed.ts'
import { PRESETS } from '../llm/presets.ts'
import { Icon } from './icons.tsx'

const label = (id: string) => PRESETS.find((p) => p.id === id)?.label ?? id

/** Ajustes da busca por significado: desligada por padrao, com o aviso do que e enviado e para quem, antes e depois de ligar. */
export function BrainSettings({ onBack }: { onBack: () => void }) {
  const e = settings.value.embeddings
  const [stats, setStats] = useState<SyncStats | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [keyOk, setKeyOk] = useState(true)
  const [error, setError] = useState('')
  const [model, setModel] = useState(e.model)
  const provider = providerConfig(e.providerId)

  const refresh = async () => setStats(await embeddingStats())
  useEffect(() => {
    void refresh()
    void hasKey(e.providerId).then((ok) => setKeyOk(ok || !!provider.keyOptional))
  }, [e.on, e.providerId, e.model])

  const index = async () => {
    setBusy(true)
    setError('')
    setProgress(null)
    try {
      await syncEmbeddings({ onProgress: (done, total) => setProgress([done, total]) })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
      setProgress(null)
      await refresh()
    }
  }

  /** Troca de provedor ou de modelo: os vetores antigos nao servem mais; refaz so se a busca esta ligada. */
  const change = async (patch: Partial<typeof e>) => {
    await saveSettings({ embeddings: { ...e, ...patch } })
    await clearEmbeddings()
    if (settings.value.embeddings.on) await index()
    else await refresh()
  }

  const toggle = async () => {
    if (e.on) {
      setError('')
      await saveSettings({ embeddings: { ...e, on: false } })
      await clearEmbeddings() // desligar tambem apaga os vetores guardados
      await refresh()
      showToast(t('brainOff'))
      return
    }
    await saveSettings({ embeddings: { ...e, on: true } })
    await index()
  }

  const defaultModel = EMBED_PROVIDERS[e.providerId] ?? ''
  return (
    <section class="screen">
      <header class="top">
        <button class="ic" aria-label={t('back')} onClick={onBack}><Icon name="back" /></button>
        <div class="title"><b>{t('secBrain')}</b></div>
        <div class="gap" />
      </header>
      <div class="scroll pad-x">
        <div class="form">
          <p class="muted">{t('brainIntro')}</p>

          <button class={`switch ${e.on ? 'on' : ''}`} role="switch" aria-checked={e.on} disabled={busy} onClick={() => void toggle()}>
            <span>{t('brainToggle')}</span><i aria-hidden="true" />
          </button>

          <label class="field">
            <span>{t('brainProvider')}</span>
            <select value={e.providerId} onChange={(ev) => void change({ providerId: (ev.currentTarget as HTMLSelectElement).value, model: '' }).then(() => setModel(''))}>
              {Object.keys(EMBED_PROVIDERS).map((id) => <option key={id} value={id}>{label(id)}</option>)}
            </select>
            <span class="hint">{t('brainNoEmbed')}</span>
          </label>

          <label class="field">
            <span>{t('brainModel')}</span>
            <input
              value={model} placeholder={defaultModel} spellcheck={false} autocapitalize="off"
              onInput={(ev) => setModel((ev.currentTarget as HTMLInputElement).value)}
              onChange={() => { if (model.trim() !== e.model) void change({ model: model.trim() }) }}
            />
          </label>

          <div class="notice"><Icon name="alert" size={16} /><span>{t('brainPrivacy', { provider: label(e.providerId) })}</span></div>
          {e.on && !keyOk ? <div class="notice error"><Icon name="alert" size={16} />{t('brainNoKey', { provider: label(e.providerId) })}</div> : null}
          {error && keyOk ? <div class="notice error"><Icon name="alert" size={16} />{error}</div> : null}

          <p class="muted">
            {!e.on ? t('brainOff') : busy && progress ? t('brainIndexing', { done: progress[0], total: progress[1] }) : stats ? t('brainIndexed', { n: stats.embedded, total: stats.total }) : ''}
          </p>
          {e.on ? <div class="row-actions"><button class="ghost" disabled={busy} onClick={() => void index()}>{t('brainIndexNow')}</button></div> : null}
        </div>
      </div>
    </section>
  )
}

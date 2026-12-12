// Configuracoes (sem segredos): idiomas, provedor escolhido, voz. Persistidas em Preferences (localStorage no navegador).

import { Preferences } from '@capacitor/preferences'
import { signal } from '@preact/signals'
import { PRESETS } from '../llm/presets.ts'
import type { ProviderConfig } from '../llm/types.ts'
import { setLang } from '../learning/service.ts'
import { langByCode } from './langs.ts'

export interface Settings {
  onboarded: boolean
  uiLang: 'pt-BR' | 'en'
  native: string // codigo do idioma das explicacoes
  target: string // codigo do idioma estudado
  goal: string
  assistantName: string
  providerId: string
  /** Alteracoes feitas pela pessoa sobre os provedores prontos (endereco, modelo, lista de modelos). */
  providers: Record<string, Partial<Pick<ProviderConfig, 'baseUrl' | 'model' | 'models'>>>
  tts: { engine: 'device'; rate: number }
  /** Busca por significado (opcional, desligada por padrao): manda o texto das notas ao provedor escolhido para calcular os vetores. */
  embeddings: { on: boolean; providerId: string; model: string }
}

export const DEFAULTS: Settings = {
  onboarded: false, uiLang: 'pt-BR', native: 'pt-BR', target: 'en', goal: '', assistantName: 'Preceptora',
  providerId: 'openrouter', providers: {}, tts: { engine: 'device', rate: 1 }, embeddings: { on: false, providerId: 'openai', model: '' },
}

const KEY = 'preceptora.settings'
export const settings = signal<Settings>({ ...DEFAULTS })

function apply(s: Settings): void {
  const t = langByCode(s.target)
  const n = langByCode(s.native)
  setLang({ target: t.code, targetName: t.name, native: n.code, nativeName: n.name })
}

export async function loadSettings(): Promise<Settings> {
  try {
    const { value } = await Preferences.get({ key: KEY })
    if (value) {
      const saved = JSON.parse(value)
      settings.value = { ...DEFAULTS, ...saved, tts: { ...DEFAULTS.tts, ...(saved.tts ?? {}) }, embeddings: { ...DEFAULTS.embeddings, ...(saved.embeddings ?? {}) } }
    }
  } catch {
    /* primeira vez ou dado corrompido: usa os padroes */
  }
  apply(settings.value)
  return settings.value
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  settings.value = { ...settings.value, ...patch }
  apply(settings.value)
  await Preferences.set({ key: KEY, value: JSON.stringify(settings.value) })
}

/** Configuracao efetiva de um provedor: o pronto + o que a pessoa alterou. */
export function providerConfig(id: string = settings.value.providerId): ProviderConfig {
  const base = PRESETS.find((p) => p.id === id) ?? PRESETS[0]
  return { ...base, ...settings.value.providers[base.id] }
}

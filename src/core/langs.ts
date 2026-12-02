// Idiomas que a pessoa pode estudar (e usar para as explicacoes). `locale` e usado pela voz do aparelho.

export interface Language {
  code: string
  name: string // nome em ingles, usado no prompt
  native: string // nome no proprio idioma, mostrado na lista
  locale: string // para fala/reconhecimento (BCP 47)
}

export const LANGUAGES: Language[] = [
  { code: 'en', name: 'English', native: 'English', locale: 'en-US' },
  { code: 'pt-BR', name: 'Brazilian Portuguese', native: 'Português (Brasil)', locale: 'pt-BR' },
  { code: 'es', name: 'Spanish', native: 'Español', locale: 'es-ES' },
  { code: 'fr', name: 'French', native: 'Français', locale: 'fr-FR' },
  { code: 'de', name: 'German', native: 'Deutsch', locale: 'de-DE' },
  { code: 'it', name: 'Italian', native: 'Italiano', locale: 'it-IT' },
  { code: 'ja', name: 'Japanese', native: '日本語', locale: 'ja-JP' },
  { code: 'ko', name: 'Korean', native: '한국어', locale: 'ko-KR' },
  { code: 'zh', name: 'Mandarin Chinese', native: '中文', locale: 'zh-CN' },
  { code: 'ru', name: 'Russian', native: 'Русский', locale: 'ru-RU' },
  { code: 'ar', name: 'Arabic', native: 'العربية', locale: 'ar-SA' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी', locale: 'hi-IN' },
  { code: 'nl', name: 'Dutch', native: 'Nederlands', locale: 'nl-NL' },
  { code: 'pl', name: 'Polish', native: 'Polski', locale: 'pl-PL' },
  { code: 'tr', name: 'Turkish', native: 'Türkçe', locale: 'tr-TR' },
  { code: 'sv', name: 'Swedish', native: 'Svenska', locale: 'sv-SE' },
]

export const langByCode = (code: string): Language => LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0]

// Fala: usa as vozes do proprio aparelho (gratis, funciona sem internet na maioria dos celulares).

let voicesReady: Promise<SpeechSynthesisVoice[]> | null = null

export const ttsAvailable = (): boolean => typeof speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined'

/** As vozes carregam de forma assincrona: espera um pouco antes de desistir. */
export function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  if (!ttsAvailable()) return Promise.resolve([])
  voicesReady ??= new Promise((resolve) => {
    const now = speechSynthesis.getVoices()
    if (now.length) return resolve(now)
    const done = () => resolve(speechSynthesis.getVoices())
    speechSynthesis.addEventListener('voiceschanged', done, { once: true })
    setTimeout(done, 1500)
  })
  return voicesReady
}

const norm = (s: string) => s.toLowerCase().replace('_', '-')

/** Vozes do idioma: primeiro o locale exato (en-US), depois qualquer variante (en-GB, en-AU...). */
export async function voicesFor(locale: string): Promise<SpeechSynthesisVoice[]> {
  const all = await loadVoices()
  const want = norm(locale)
  const lang = want.split('-')[0]
  const exact = all.filter((v) => norm(v.lang) === want)
  const loose = all.filter((v) => norm(v.lang).split('-')[0] === lang && norm(v.lang) !== want)
  return [...exact, ...loose]
}

/** Escolhe uma voz de forma estavel a partir de uma semente (cada frase do ditado ganha uma voz, sempre a mesma). */
export async function pickVoice(locale: string, seed: string): Promise<SpeechSynthesisVoice | undefined> {
  const list = await voicesFor(locale)
  if (!list.length) return undefined
  let h = 7
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return list[h % list.length]
}

let current: SpeechSynthesisUtterance | null = null

export function stopSpeaking(): void {
  if (ttsAvailable()) speechSynthesis.cancel()
  current = null
}

/** Fala o texto e resolve quando termina (ou e interrompido). */
export async function speak(text: string, locale: string, opts: { rate?: number; voice?: SpeechSynthesisVoice } = {}): Promise<void> {
  if (!ttsAvailable()) throw new Error('Speech is not available on this device.')
  stopSpeaking()
  const voice = opts.voice ?? (await voicesFor(locale))[0]
  return new Promise((resolve, reject) => {
    const u = new SpeechSynthesisUtterance(text)
    u.lang = voice?.lang ?? locale
    if (voice) u.voice = voice
    u.rate = opts.rate ?? 1
    u.onend = () => resolve()
    u.onerror = (e) => (e.error === 'canceled' || e.error === 'interrupted' ? resolve() : reject(new Error(`speech error: ${e.error}`)))
    current = u
    speechSynthesis.speak(u)
  })
}

export const isSpeaking = (): boolean => current !== null && ttsAvailable() && speechSynthesis.speaking

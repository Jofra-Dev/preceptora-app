// Reconhecimento de fala: no Android usa o reconhecedor nativo (plugin); no navegador, a Web Speech API.
// O resultado e so o texto reconhecido: a correcao da pronuncia compara esse texto com a frase certa.

import { Capacitor } from '@capacitor/core'
import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import type { Heard } from '../learning/service.ts'

interface WebRec {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start(): void
  stop(): void
  abort(): void
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string; confidence: number }>> }) => void) | null
  onerror: ((e: { error: string }) => void) | null
  onend: (() => void) | null
}
const webCtor = (): (new () => WebRec) | null => {
  const w = globalThis as unknown as { SpeechRecognition?: new () => WebRec; webkitSpeechRecognition?: new () => WebRec }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export class SttError extends Error {
  code: 'denied' | 'unavailable' | 'nospeech' | 'other'
  constructor(code: SttError['code'], message: string) {
    super(message)
    this.code = code
  }
}

export async function sttAvailable(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      return (await SpeechRecognition.available()).available
    } catch {
      return false
    }
  }
  return webCtor() !== null
}

let webActive: WebRec | null = null

/** Escuta uma fala (ate o silencio ou ate `stopListening`) e devolve o texto. */
export async function listenOnce(locale: string): Promise<Heard> {
  if (Capacitor.isNativePlatform()) {
    const perm = await SpeechRecognition.requestPermissions()
    if (perm.speechRecognition !== 'granted') throw new SttError('denied', 'microphone permission denied')
    try {
      const r = await SpeechRecognition.start({ language: locale, maxResults: 3, prompt: '', partialResults: false, popup: false })
      const text = (r.matches?.[0] ?? '').trim()
      if (!text) throw new SttError('nospeech', 'no speech heard')
      return { text }
    } catch (e) {
      if (e instanceof SttError) throw e
      const msg = e instanceof Error ? e.message : String(e)
      throw new SttError(/permission|denied/i.test(msg) ? 'denied' : /no match|no speech|error 7|error 6/i.test(msg) ? 'nospeech' : 'other', msg)
    }
  }
  const Ctor = webCtor()
  if (!Ctor) throw new SttError('unavailable', 'speech recognition unavailable')
  return new Promise<Heard>((resolve, reject) => {
    const rec = new Ctor()
    webActive = rec
    rec.lang = locale
    rec.interimResults = false
    rec.continuous = false
    rec.maxAlternatives = 1
    let text = ''
    let words: Heard['words']
    rec.onresult = (e) => {
      const alt = e.results[0]?.[0]
      if (alt) {
        text = alt.transcript.trim()
        // o navegador so da uma confianca geral: usa em todas as palavras
        words = text.split(/\s+/).map((w) => ({ word: w, confidence: alt.confidence || 1 }))
      }
    }
    rec.onerror = (e) => {
      webActive = null
      reject(new SttError(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : e.error === 'no-speech' ? 'nospeech' : 'other', e.error))
    }
    rec.onend = () => {
      webActive = null
      if (text) resolve({ text, words })
      else reject(new SttError('nospeech', 'no speech heard'))
    }
    try {
      rec.start()
    } catch (e) {
      reject(new SttError('other', String(e)))
    }
  })
}

export async function stopListening(): Promise<void> {
  if (Capacitor.isNativePlatform()) await SpeechRecognition.stop().catch(() => {})
  else webActive?.stop()
}

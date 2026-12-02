// Correcao palavra a palavra (ditado e pronuncia): alinha o texto certo com o que a pessoa escreveu/falou.

import type { AlignOp } from './types.ts'

const EN_CONTRACTIONS: Record<string, string> = {
  "i'm": 'i am', "you're": 'you are', "we're": 'we are', "they're": 'they are', "it's": 'it is', "that's": 'that is',
  "don't": 'do not', "doesn't": 'does not', "didn't": 'did not', "can't": 'cannot', "won't": 'will not',
  "isn't": 'is not', "aren't": 'are not', "i've": 'i have', "we've": 'we have', "i'll": 'i will', "we'll": 'we will',
  "let's": 'let us', "there's": 'there is', "what's": 'what is', "i'd": 'i would', "you'll": 'you will',
  // sem apostrofo (comum ao digitar rapido), quando nao vira outra palavra
  im: 'i am', dont: 'do not', doesnt: 'does not', didnt: 'did not', cant: 'cannot', isnt: 'is not', arent: 'are not',
  ive: 'i have', youre: 'you are', theyre: 'they are', thats: 'that is', whats: 'what is', theres: 'there is',
  lets: 'let us', wouldnt: 'would not', shouldnt: 'should not', couldnt: 'could not',
}

const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u

const stripMarks = (s: string) => s.normalize('NFKD').replace(/\p{M}/gu, '')

/** Divide em palavras comparaveis. `lang` e o codigo do idioma estudado (en, pt, es, ja...). */
export function words(text: string, lang = 'en'): string[] {
  const t = String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/(?<=\p{L})-(?=\p{L})/gu, '') // stand-up = standup
    .replace(/[^\p{L}\p{N}\p{M}' ]+/gu, ' ')
  if (NO_SPACES.test(t)) return [...t.replace(/[\s']+/g, '')] // idiomas sem espaco: compara caractere a caractere
  const out: string[] = []
  for (const raw of t.split(/\s+/)) {
    const w = raw.replace(/^'+|'+$/g, '')
    if (!w) continue
    if (lang.startsWith('en')) out.push(...(EN_CONTRACTIONS[w] ?? w).split(' '))
    else out.push(w)
  }
  return out
}

/** Erro pequeno de digitacao: 1 letra a mais/menos/trocada, ou duas letras vizinhas trocadas (palavras com 5+ letras). */
export function near(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur.push(Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] !== b[j - 1] ? 1 : 0)))
    }
    prev = cur
  }
  if (prev[b.length] <= 1) return true
  if (a.length !== b.length) return false
  const diffs: number[] = []
  for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) diffs.push(k)
  return diffs.length === 2 && diffs[1] === diffs[0] + 1 && a[diffs[0]] === b[diffs[1]] && a[diffs[1]] === b[diffs[0]]
}

/** Quanto vale o par: 1 igual, 0.5 quase (digitacao ou so o acento), 0 diferente. */
function hit(t: string, a: string): number {
  if (t === a) return 1
  if (stripMarks(t) === stripMarks(a) || near(t, a)) return 0.5
  return 0
}

/** Duas palavras digitadas separadas que formam uma palavra da frase certa ("stand up" -> "standup") viram uma. */
function mergeSplit(a: string[], t: string[]): string[] {
  const out: string[] = []
  for (let i = 0; i < a.length; i++) {
    if (i + 1 < a.length && !t.includes(a[i]) && t.includes(a[i] + a[i + 1])) {
      out.push(a[i] + a[i + 1])
      i++
    } else out.push(a[i])
  }
  return out
}

export interface Alignment {
  score: number // 0 a 1
  ops: AlignOp[]
}

/** Alinhamento pela maior subsequencia comum. Palavras a mais descontam um pouco. */
export function align(target: string, attempt: string, lang = 'en'): Alignment {
  const t = words(target, lang)
  const a = mergeSplit(words(attempt, lang), t)
  const n = t.length
  const m = a.length
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      const h = hit(t[i], a[j])
      dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1], h ? dp[i + 1][j + 1] + h : 0)
    }
  }
  const ops: AlignOp[] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    const h = hit(t[i], a[j])
    if (h && dp[i][j] === dp[i + 1][j + 1] + h) {
      ops.push({ w: t[i], got: a[j], s: h === 1 ? 'ok' : 'typo' })
      i++
      j++
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      ops.push({ w: t[i], s: 'missing' })
      i++
    } else {
      ops.push({ got: a[j], s: 'extra' })
      j++
    }
  }
  for (; i < n; i++) ops.push({ w: t[i], s: 'missing' })
  for (; j < m; j++) ops.push({ got: a[j], s: 'extra' })
  const extras = ops.filter((o) => o.s === 'extra').length
  const score = n === 0 ? (m === 0 ? 1 : 0) : dp[0][0] / n - (0.5 * extras) / (n + extras)
  return { score: Math.max(0, Math.min(1, score)), ops }
}

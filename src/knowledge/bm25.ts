// Busca lexical (BM25) em memoria. Funciona sem internet, sem chave e sem custo; com milhares de trechos e instantanea.

const STOP = new Set(
  ('a an and are as at be but by do does did for from has have he her him i if in is it its me my no not of on or our she so that the their them then ' +
    'there they this to was we were what when why how will with would you your can could should ' +
    'de da do das dos e o os as um uma uns umas que em no na nos nas para por com se como ao eu voce ele ela nao ou mas ja').split(' '),
)

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Raiz simples: tira plural, -ing, -ed e o "e" final, para "reviewing", "reviewed" e "reviews" se encontrarem. */
export function stem(w: string): string {
  if (w.length > 4 && w.endsWith('ies')) w = `${w.slice(0, -3)}y`
  else if (w.length > 5 && w.endsWith('ing')) w = w.slice(0, -3)
  else if (w.length > 4 && w.endsWith('ed')) w = w.slice(0, -2)
  else if (w.length > 4 && w.endsWith('es')) w = w.slice(0, -2)
  else if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1)
  if (w.length > 4 && w.endsWith('e')) w = w.slice(0, -1)
  return w
}

export function tokens(text: string): string[] {
  return fold(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2 && !STOP.has(w))
    .map(stem)
}

/**
 * Fracao minima dos termos da pergunta que o trecho precisa conter. Escolhida por varredura (E09/E09h): sem corte, 37% das perguntas fora do
 * dominio devolvem um guia sem relacao; com 0,40 a recuperacao de parafrase cai demais. 0,30 devolve nada fora do dominio e mantem a maior parte da parafrase.
 */
export const MIN_COVERAGE = 0.3

export interface Doc {
  id: string
  text: string
}

export class Bm25 {
  private tf: Map<string, number>[] = []
  private len: number[] = []
  private df = new Map<string, number>()
  private avg = 0
  private docs: Doc[]
  private k1: number
  private b: number

  constructor(docs: Doc[], k1 = 1.4, b = 0.75) {
    this.docs = docs
    this.k1 = k1
    this.b = b
    for (const d of docs) {
      const counts = new Map<string, number>()
      const toks = tokens(d.text)
      for (const w of toks) counts.set(w, (counts.get(w) ?? 0) + 1)
      for (const w of counts.keys()) this.df.set(w, (this.df.get(w) ?? 0) + 1)
      this.tf.push(counts)
      this.len.push(toks.length)
    }
    this.avg = docs.length ? this.len.reduce((a, b2) => a + b2, 0) / docs.length : 0
  }

  get size(): number {
    return this.docs.length
  }

  /**
   * Os `k` melhores documentos para a consulta, com nota maior que zero e que casem com pelo menos `minCoverage` dos termos da pergunta
   * (no minimo 1). Sem isso, um unico termo fraco em comum ("values", "news") devolvia um guia sem relacao, que a tutora citaria como fonte.
   */
  search(query: string, k = 10, minCoverage = MIN_COVERAGE): { id: string; score: number }[] {
    const q = [...new Set(tokens(query))]
    if (!q.length || !this.docs.length) return []
    const n = this.docs.length
    const need = Math.max(1, Math.ceil(q.length * minCoverage))
    const out: { id: string; score: number }[] = []
    for (let i = 0; i < n; i++) {
      let score = 0
      let matched = 0
      for (const w of q) {
        const f = this.tf[i].get(w)
        if (!f) continue
        matched++
        const df = this.df.get(w) ?? 0
        const idf = Math.log(1 + (n - df + 0.5) / (df + 0.5))
        score += (idf * f * (this.k1 + 1)) / (f + this.k1 * (1 - this.b + (this.b * this.len[i]) / (this.avg || 1)))
      }
      if (score > 0 && matched >= need) out.push({ id: this.docs[i].id, score })
    }
    return out.sort((a, b2) => b2.score - a.score).slice(0, k)
  }
}

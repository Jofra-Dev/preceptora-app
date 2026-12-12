// Le evals/results/*.json e atualiza a tabela gerada em docs/EVALS.md (entre os marcadores). O texto fora deles e escrito a mao.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(import.meta.url), '..', '..')
const dir = join(root, 'evals', 'results')
const doc = join(root, 'docs', 'EVALS.md')
const START = '<!-- evals:start -->'
const END = '<!-- evals:end -->'

if (!existsSync(dir)) { console.error('sem resultados: rode npm run evals'); process.exit(1) }
const natural = (a, b) => a.localeCompare(b, 'en', { numeric: true })
const rows = readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8'))).sort((a, b) => natural(a.card.id, b.card.id))
const LABEL = { pass: 'passou', fail: 'REPROVOU', gap: 'lacuna conhecida', skipped: 'pulada' }
const cell = (s) => String(s).replace(/\|/g, '\|').replace(/\r?\n/g, ' ')

const count = (s) => rows.filter((r) => r.status === s).length
let out = `Gerado por \`npm run evals\` em ${new Date().toISOString().slice(0, 10)}: ${rows.length} avaliacoes, ${count('pass')} passaram, ${count('gap')} lacunas conhecidas, ${count('skipped')} puladas, ${count('fail')} reprovadas.\n\n`
out += '| Id | Avaliacao | Area | Resultado |\n|---|---|---|---|\n'
for (const r of rows) out += `| ${r.card.id} | ${cell(r.card.title)} | ${r.card.area} | ${LABEL[r.status]} |\n`
out += '\n'
for (const r of rows) {
  const c = r.card
  out += `### ${c.id}. ${c.title}\n\n**Resultado: ${LABEL[r.status]}**\n\n`
  if (c.studies.length) out += `**Estudos:**\n${c.studies.map((s) => `- ${s.cite}${s.url ? ` <${s.url}>` : ''}`).join('\n')}\n\n`
  out += `**O que se espera:** ${c.claim}\n\n**Como medimos:** ${c.method}\n\n**Criterio de aprovacao (fixado antes):** ${c.pass}\n\n`
  const m = Object.entries(r.metrics)
  if (m.length) out += `**Medidas:**\n${m.map(([k, v]) => `- ${k}: ${v}`).join('\n')}\n\n`
  if (r.status === 'skipped' && r.detail) out += `**Por que foi pulada:** ${r.detail}\n\n`
  if (r.status === 'gap') out += `**Lacuna conhecida:** ${c.knownGap}\n\n`
  out += `**O que nao prova:** ${c.limits}\n\n`
}

const text = existsSync(doc) ? readFileSync(doc, 'utf8') : `# Avaliacoes\n\n${START}\n${END}\n`
const a = text.indexOf(START), b = text.indexOf(END)
if (a < 0 || b < 0) { console.error('marcadores nao encontrados em docs/EVALS.md'); process.exit(1) }
writeFileSync(doc, text.slice(0, a + START.length) + '\n' + out + text.slice(b))
console.log(`docs/EVALS.md atualizado (${rows.length} avaliacoes)`)

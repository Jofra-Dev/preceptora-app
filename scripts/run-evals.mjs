// Roda as avaliacoes e gera docs/EVALS.md. Uso: npm run evals
import { spawnSync } from 'node:child_process'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(fileURLToPath(import.meta.url), '..', '..')
rmSync(join(root, 'evals', 'results'), { recursive: true, force: true }) // resultados velhos nao podem enganar

const run = spawnSync('npx', ['vitest', 'run', '-c', 'vitest.evals.config.ts', ...process.argv.slice(2)], { cwd: root, stdio: 'inherit', shell: true })
const report = spawnSync('node', ['scripts/evals-report.mjs'], { cwd: root, stdio: 'inherit', shell: true })
process.exit(run.status || report.status || 0)

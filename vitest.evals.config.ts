import preact from '@preact/preset-vite'
import { defineConfig } from 'vitest/config'

// Avaliacoes (evals): rodam a parte, com `npm run evals`. Nao entram em `npm test`.
export default defineConfig({
  plugins: [preact()],
  test: { include: ['evals/**/*.eval.ts'], testTimeout: 180_000, hookTimeout: 60_000 },
})

# Contributing

Thanks for helping! The project is small on purpose: TypeScript, Preact, Capacitor, no backend.

## Setup

```bash
npm install
npm run dev                 # browser preview
node scripts/mock-llm.mjs   # fake AI on :8787 (no key needed)
npm test && npm run typecheck
```

## Ground rules

- **The learning logic must stay testable.** Anything in `src/learning` and `src/agent` is pure TypeScript with unit tests (`*.test.ts`). Add a test with every change there.
- **The app grades; the model teaches.** Scores, scheduling and diffs are computed in code, never by the model.
- **A topic the user struggles with is never spaced out.** There are tests for this; keep them green.
- **No network calls except to the user's configured AI provider.** No analytics, no remote config, no ads.
- **Keys never touch the database, logs or backups.** Use `src/core/secrets.ts`.
- Keep the UI usable one-handed on a phone: touch targets >= 44px, respect safe areas, support reduced motion.

## Adding a language to the UI

Add the keys to `src/core/i18n.ts` (English is the reference, TypeScript will tell you what is missing). Learnable languages live in `src/core/langs.ts`.

## Adding an AI provider

If it speaks the OpenAI chat-completions API, just add a preset to `src/llm/presets.ts`. Otherwise write an adapter next to `openai.ts` / `anthropic.ts` and add a test with a mocked stream (see `src/llm/llm.test.ts`).

## Pull requests

Small and focused, with tests. Describe what changed and why.

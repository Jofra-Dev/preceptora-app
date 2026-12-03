# Preceptora

<p align="center"><img src="assets/icon-only.png" width="120" alt="Preceptora logo"></p>

A free, open-source **language tutor** for your phone. It talks with you, remembers what you know and what is hard for you, and brings things back for review **at the right time**: a topic you still struggle with is never pushed away.

You bring your own AI key. The app has **no servers, no accounts, no ads and no tracking**: your chats and progress never leave your phone, except for the messages sent to the AI provider *you* choose.

## Download

**[Download the Android app (v0.1.0)](https://github.com/Jofra-Dev/preceptora-app/releases/tag/v0.1.0)**: get `preceptora-0.1.0.apk` from the *Assets* list.

1. Open the link on your phone and download the APK.
2. Open the file. If Android asks, allow installs from this source (Settings, "Install unknown apps").
3. Open Preceptora, choose your languages and connect an AI (sign in with ChatGPT or OpenRouter, or paste an API key).

This is a debug-signed build for testing; a Google Play version is planned. Prefer to build it yourself? See [Android](#android).

## Watch the 75-second film

**[docs/media/preceptora-launch.mp4](docs/media/preceptora-launch.mp4)** shows the whole app in action: connecting an AI, the level quiz, memory and progress, dictation, pronunciation and a role-play conversation. (On GitHub, click the file and press play.)

## What it does

- **Learning memory**: every topic you study is saved with a level, strengths and difficulties. The tutor reads it before each reply and builds exercises from it.
- **Spaced repetition on a real memory model (FSRS-6)**: each topic has a stability and a difficulty, so a review lands when you are about to forget, not on a fixed ladder. A topic you still struggle with is never spaced out, a lapse brings it back the same day, and the app **calibrates itself to you** (if you forget more than the model predicts, intervals shrink). Intervals are capped at 120 days and can never jump past 2.5x what you have already proven you remember.
- **Initial assessment** at the start of every new chat, adapted to what the memory says you already know. It searches for your edge like a binary search instead of climbing from the basics.
- **Study methods built in** (see [How it studies](#how-it-studies-with-you)): confidence ratings that catch misconceptions, an interleaved practice plan, retesting of every miss, and a one-step-at-a-time teaching style.
- **Interactive exercises inside the chat**
  - *Quizzes*: tap to answer, instant grading and explanations.
  - *Writing*: translate / write / explain / fix. The tutor grades by **intended meaning**, not only exact form.
  - *Dictation*: sentences are spoken by a different voice each, you type what you hear; word-by-word colour diff (typos, accents, missing words).
  - *Pronunciation*: listen, record yourself, see which words were recognised, missing or unclear.
  - *Conversation sessions*: the tutor stays in character and speaks only the target language. No hints, no help, no off-topic answers until you end the session; then terms and corrections are explained.
- **Any language**: 16 languages to learn, explanations in the language you choose. App UI in English and Portuguese (Brazil).
- **Bring your own AI**: OpenRouter, OpenAI, Anthropic (Claude), Google Gemini, Groq, DeepSeek, OpenCode, or any OpenAI-compatible server (Ollama, LM Studio...). Keys live in the Android secure vault.

## How it studies with you

These are tested in code (`npm test`), not only written in a prompt:

| Method | What the app does | Why |
|---|---|---|
| **Confidence rating** | Under each quiz question you can say *Guess / I think so / Sure*. | A confident miss is a **misconception**: it counts as a lapse, comes back today and is saved as a difficulty. A correct guess is **fragile** and cannot lengthen the interval. |
| **Interleaved practice plan** | The tutor gets an ordered plan (weakest first, never the same topic twice in a row). | Switching topics forces you to retrieve the idea instead of re-reading it. |
| **Recall → discrimination → composition** | Each topic tracks which layer you have shown recently; the next exercise trains the cheapest layer you have not. | You cannot tell two ideas apart if you cannot recall them, and you cannot combine what you cannot tell apart. |
| **~85% difficulty band** | Difficulty (1 to 5) rises after clean successes and drops after a miss. | Learning comes from retrieval that succeeds with effort. |
| **Retest before ending** | Every miss comes back, with new sentences, until a later hit. | A miss that is never retested is a gap that stays. |
| **Teach one step, check, repair** | The tutor teaches one reasoning step at a time, checks it, starts from foundations and explains why a rule exists. | Errors surface where they happen, and rules that feel discovered stick. |

The scheduler was compared with the previous heuristic in a 180-day simulation of a virtual learner (24 topics, 8 random seeds; `src/learning/simulation.test.ts`). With the same learner recalling about 94% in both cases, the FSRS version needed **about 8% fewer reviews** (309 vs 335), and its calibration is what keeps it honest: without calibration, the default FSRS parameters let the simulated learner forget noticeably more. This is a model of a learner, not a study of real people; treat it as a regression test for the scheduler, not as proof of results.

## Signing in with your accounts

| Provider | How you connect | Status |
|---|---|---|
| OpenRouter | **Sign in with OpenRouter** (OAuth PKCE, no server) or paste a key. Reaches Claude, GPT, Gemini and many more, pay per use. | Implemented |
| OpenAI, Anthropic, Gemini, Groq, DeepSeek, own server | Paste an API key | Implemented |
| ChatGPT plan ("Sign in with ChatGPT") | OpenAI's official open-source plan-usage flow (OAuth + PKCE, uses your Plus/Pro allowance, no API key). A tiny native listener on `127.0.0.1` receives the redirect. | Implemented (Android app only). Needs a real-account test. |
| Claude Free/Pro/Max login | **Not supported on purpose.** Anthropic's terms allow those tokens only in Claude Code and claude.ai; use an API key (directly or through OpenRouter). | Won't do |

## Run it

```bash
npm install
npm run dev            # http://localhost:5173 (browser preview)
node scripts/mock-llm.mjs   # optional: a fake AI on :8787 so you can try everything without a key
npm test               # tests (scheduler, simulation, study methods): spaced repetition, grading, providers, agent loop, backup privacy
npm run typecheck
```

In the preview, choose provider **Other (OpenAI-compatible)**, address `http://127.0.0.1:8787/v1`, no key.

### Android

Requirements: JDK 21, Android SDK (API 35+), Node 20+.

```bash
npm run build && npx cap sync android
cd android && ./gradlew assembleDebug        # android/app/build/outputs/apk/debug/app-debug.apk
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Release builds and Play Store publishing: see [docs/PLAY_STORE.md](docs/PLAY_STORE.md).

## How it works

```
src/
  learning/   memory, spaced repetition, grading, exercises (pure TypeScript, fully tested)
  agent/      tutor prompt, tools the model can call, the agent loop
  llm/        OpenAI-compatible and Anthropic adapters (streaming + tool calling)
  voice/      device text-to-speech and speech recognition
  core/       local database (IndexedDB), settings, secure key storage, backup
  ui/         screens and the interactive exercise cards
```

The tutor is an LLM with tools (`learn_quiz`, `learn_record`, `learn_dictation`...). The *app* does the grading and the scheduling, so the numbers are deterministic and the model only decides what to teach next.

## Privacy

See [PRIVACY.md](PRIVACY.md). In short: everything is stored on the device; the only network traffic is to the AI provider you configured.

## Status

Early release (v0.1.0), built for Android with Capacitor. A Google Play listing is planned. Until then, install the APK from [Releases](https://github.com/Jofra-Dev/preceptora-app/releases) or build it yourself (above). The ChatGPT sign-in still needs testing with more real accounts: please open an issue if it fails for you.

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

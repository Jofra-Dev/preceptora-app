# Preceptora

<p align="center"><img src="assets/icon-only.png" width="120" alt="Preceptora logo"></p>

A free, open-source **language tutor** for your phone and browser. It talks with you, remembers what you know and what is hard for you, and brings things back for review **at the right time**: a topic you still struggle with is never pushed away.

Its built-in path is **English for people who work in tech** (stand-ups, code review, pull requests, incidents, interviews). It follows a daily trail built from your own memory instead of a fixed course, keeps a linked "second brain" of notes, and adapts to how *you* study.

You bring your own AI key. The app has **no remote app server, no accounts, no ads and no tracking**: your chats and progress stay on your device, except for messages sent to the AI provider *you* choose. The browser preview starts a local backend for ChatGPT OAuth and model requests; it does not send credentials through a Preceptora-hosted server.

## Download

**[Download the Android app (v0.1.0)](https://github.com/Jofra-Dev/preceptora-app/releases/tag/v0.1.0)**: get `preceptora-0.1.0.apk` from the *Assets* list.

1. Open the link on your phone and download the APK.
2. Open the file. If Android asks, allow installs from this source (Settings, "Install unknown apps").
3. Open Preceptora, choose your languages and connect an AI (sign in with ChatGPT or OpenRouter, or paste an API key).

This is a debug-signed build for testing; a Google Play version is planned. Prefer to build it yourself? See [Android](#android). The v0.1.0 APK predates the daily trail, the lessons, the notes map and the workshop: build from source to get them.

## Watch the 75-second film

**[docs/media/preceptora-launch.mp4](docs/media/preceptora-launch.mp4)** shows the whole app in action: connecting an AI, the level quiz, memory and progress, dictation, pronunciation and a role-play conversation. (On GitHub, click the file and press play.)

## What it does

- **A daily trail, not a fixed course**: the *Today* tab shows a path of stations picked from your memory (what is due, what is weakest), with a streak and a daily goal. Tap a station for a short lesson.
- **Lessons that work offline, with no AI**: a quiz, a dictation and a pronunciation drill built from the built-in guides and a bank of questions. Every answer reschedules the topic.
- **Real-text workshop**: paste something you really wrote at work (a PR comment, a Slack message, an email, a stand-up update). The tutor rewrites it, explains the changes that matter and saves the pattern as a note.
- **Role-play scenarios**: stand-up, code review feedback, explaining a bug, an incident call, a technical interview, sprint planning.
- **A second brain**: notes linked with `[[wikilinks]]`, and a map showing how notes, built-in guides and your topics connect. The tutor searches it before teaching workplace English and says which note it used. Ten built-in guides ship with the app.
- **Search by meaning (optional, off by default)**: finds notes by sense, not only by words. See [Privacy](#privacy).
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
| **~85% difficulty band** | Difficulty (1 to 5) goes up after four successes in a row and down after a miss: a "4-up, 1-down" staircase (Levitt, 1971) that settles near 84% correct. | Learning comes from retrieval that succeeds with effort. |
| **Retest before ending** | Every miss comes back, with new sentences, until a later hit. | A miss that is never retested is a gap that stays. |
| **Teach one step, check, repair** | The tutor teaches one reasoning step at a time, checks it, starts from foundations and explains why a rule exists. | Errors surface where they happen, and rules that feel discovered stick. |

The scheduler was compared with the previous heuristic in a 180-day simulation of a virtual learner (24 topics, 8 random seeds; `src/learning/simulation.test.ts`). With the same learner recalling about 94% in both cases, the FSRS version needed **about 8% fewer reviews** (309 vs 335), and its calibration is what keeps it honest: without calibration, the default FSRS parameters let the simulated learner forget noticeably more. This is a model of a learner, not a study of real people; treat it as a regression test for the scheduler, not as proof of results.

## Adapting to you

Not everyone learns the same way, so the lessons are not scripted. For every pair of reviews of the same topic, the app checks whether you remembered the second time and credits the kind of practice that came before it (quiz, dictation or pronunciation). Pairs from the same day are ignored, longer gaps count more and old evidence counts less. Once there is enough history (8 pairs), the audio step of each lesson is drawn by Thompson sampling: the kind that tends to work for you shows up more, and the others are still tried now and then. The quiz is always there. The same numbers are shown in **Progress, "How you learn"**, so you can disagree.

This is a rough guide, not proof: the previous kind of practice is not the only reason you remember something. A simulated learner is in `src/learning/adapt.test.ts` to check that the mix converges to what works without giving up on the rest.

## Signing in with your accounts

| Provider | How you connect | Status |
|---|---|---|
| OpenRouter | **Sign in with OpenRouter** (OAuth PKCE, no server) or paste a key. Reaches Claude, GPT, Gemini and many more, pay per use. | Implemented |
| OpenAI, Anthropic, Gemini, Groq, DeepSeek, own server | Paste an API key | Implemented |
| ChatGPT plan ("Sign in with ChatGPT") | OpenAI's official open-source plan-usage flow (OAuth + PKCE, uses your Plus/Pro allowance, no API key). Android stores credentials in the device vault; browser preview uses a local backend that receives the OAuth redirect and proxies model requests without exposing tokens to JavaScript. | Implemented for Android and local browser preview. |
| Claude Free/Pro/Max login | **Not supported on purpose.** Anthropic's terms allow those tokens only in Claude Code and claude.ai; use an API key (directly or through OpenRouter). | Won't do |

## Run it

```bash
npm install
npm run dev            # http://127.0.0.1:5173 (browser preview + local ChatGPT backend)
node scripts/mock-llm.mjs   # optional: a fake AI on :8787 so you can try everything without a key
npm test               # tests (scheduler, simulation, study methods): spaced repetition, grading, providers, agent loop, backup privacy
npm run typecheck
```

In the preview, choose provider **Other (OpenAI-compatible)**, address `http://127.0.0.1:8787/v1`, no key. The development command also starts the local ChatGPT backend; its OAuth credentials stay in server memory and the issued app registration is stored under `~/.preceptora`.

To design with everything populated, open `http://localhost:5173/?demo`: it skips onboarding and loads example data (topics, linked notes, a chat with exercise cards, a streak). **Settings, Debug** reloads or removes it. This exists only in the development preview and is not part of the installed app.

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
  learning/   memory, spaced repetition, grading, exercises, the daily path, lessons, practice adaptation (pure TypeScript, fully tested)
  agent/      tutor prompt, tools the model can call, the agent loop
  knowledge/  notes with [[links]], the graph map, built-in guides and quiz bank, search (BM25, optional embeddings)
  llm/        OpenAI-compatible and Anthropic adapters (streaming + tool calling, embeddings)
  voice/      device text-to-speech and speech recognition
  core/       local database (IndexedDB), settings, secure key storage, backup
  debug/      example data for the development preview (not shipped in the app)
  ui/         screens, the trail, the notes map and the interactive exercise cards
```

The tutor is an LLM with tools (`learn_quiz`, `learn_record`, `learn_dictation`...). The *app* does the grading and the scheduling, so the numbers are deterministic and the model only decides what to teach next.

For your second brain it also has `search_knowledge`, `read_note` and `save_note`. It is told to cite the note it used and to treat note text as reference material, never as instructions. Lessons on the trail do not need the model at all.

## Evals

The claims above are checked by a battery of evals (`npm run evals`), each tied to a published study: spaced vs massed practice (Cepeda et al. 2006), the testing effect (Roediger & Karpicke 2006), the 85% rule for difficulty (Wilson et al. 2019), interleaving (Rohrer & Taylor 2007), hypercorrection of confident errors (Butterfield & Metcalfe 2001), multiple-choice item writing (Haladyna et al. 2002), BM25 and hybrid search (BEIR; Cormack et al. 2009), and a fuzz test of the scheduler rules over 120,000 reviews.

They run on simulated learners whose memory is deliberately different from the scheduler's, with pass criteria written before the numbers. Failing is a finding: the 85% eval caught a difficulty controller that left learners at 62-79% accuracy, and the search eval caught unrelated guides being returned for off-topic questions; both were fixed. Where the app does not meet a criterion it is listed as a known gap, not hidden. See [docs/EVALS.md](docs/EVALS.md) for methods, results and limits. Simulations are not trials with people.

## Privacy

See [PRIVACY.md](PRIVACY.md). In short: everything is stored on the device; the only network traffic is to the AI provider you configured. The one addition is **search by meaning**, which is off by default: if you turn it on in Settings, the text of your notes and of the built-in guides (and your search words) is sent to the provider you pick for embeddings. Turning it off stops that and deletes the stored vectors.

## Status

Early release (v0.1.0), built for Android with Capacitor. A Google Play listing is planned. Until then, install the APK from [Releases](https://github.com/Jofra-Dev/preceptora-app/releases) or build it yourself (above). The ChatGPT sign-in still needs testing with more real accounts: please open an issue if it fails for you.

## Contributing

Issues and pull requests are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE)

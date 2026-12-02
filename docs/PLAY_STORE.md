# Publishing on Google Play

## 0. Before you start

- A Google Play developer account (one-time fee).
- **New personal accounts** (created after 13 Nov 2023) must run a **closed test with at least 12 testers, opted in continuously for 14 days**, before they can apply for production access. Open testing does not count. See [Google's help article](https://support.google.com/googleplay/android-developer/answer/14151465). Organisation accounts are reported to be exempt; check the current rules in the Play Console.
- A public **privacy policy URL**: publish `PRIVACY.md` from the repository (e.g. its GitHub page) and use that link.

## 1. Pick the final identity

`appId` (package name) is **permanent** after the first upload. The placeholder is `app.preceptora.mobile` in `capacitor.config.ts`. Change it now, before the first release, to a domain/handle you control (for example `io.github.<you>.preceptora`), then:

```bash
npx cap sync android
```

and update the package under `android/app/src/main/java/...` if you rename it (`npx cap` does not move Java packages for you).

## 2. Create the upload key (once)

```bash
keytool -genkeypair -v -keystore preceptora-upload.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
```

Store the `.jks` (here: next to `package.json`) and its passwords **safely, with a backup outside the repository** (they are git-ignored; if you lose the upload key you must ask Google to reset it). Create `android/keystore.properties`:

```properties
storeFile=../preceptora-upload.jks
storePassword=...
keyAlias=upload
keyPassword=...
```

Use **Play App Signing** (default): Google holds the real signing key; this is only the upload key, which can be reset if lost.

## 3. Build the release bundle

```bash
npm run build && npx cap sync android
cd android && ./gradlew bundleRelease
# -> app/build/outputs/bundle/release/app-release.aab
```

Bump `versionCode` (integer, must increase each upload) and `versionName` in `android/app/build.gradle` for every release.

## 4. Store listing (suggested text)

**Title**: Preceptora: AI Language Tutor
**Short description (80)**: Free, open-source tutor that remembers what you know and when to review it.
**Full description**:

> Preceptora is a free, open-source language tutor that learns how you learn.
>
> • It remembers what you know, what is hard for you and what you are good at.
> • Spaced repetition that never buries a topic you still struggle with.
> • A quick assessment at the start of every session, adapted to you.
> • Quizzes, writing practice graded by meaning, dictation with different voices, pronunciation feedback and in-character conversation sessions.
> • 16 languages to learn, explanations in your language.
> • Bring your own AI: OpenRouter, OpenAI, Claude, Gemini, Groq, DeepSeek or your own server. Your key stays in the Android secure vault.
> • No accounts, no ads, no tracking. Your chats and progress never leave your phone, except to the AI provider you choose.

Graphics needed: 512x512 icon (`assets/icon-only.png` resized), 1024x500 feature graphic, 2 to 8 phone screenshots (take them from the app).

## 5. Play Console forms

- **App access**: all functionality available without login (the user adds their own API key; provide a test key to reviewers or explain it, otherwise they cannot get past the first chat).
- **Ads**: none.
- **Data safety**: the app itself collects nothing and shares nothing with the developer. Chat content is sent to the AI provider the *user* configures. Declare it accordingly ("data is processed on-device; user-directed transfers to a third-party service the user configures") and link the privacy policy.
- **Permissions**: `INTERNET`, `RECORD_AUDIO` (voice input and pronunciation; used only when the user taps the microphone).
- **Content rating**: educational; the tutor is an AI chatbot, so answer the questionnaire for AI-generated content honestly.
- **Target audience**: 13+ (the app talks to a general-purpose AI model chosen by the user).

## 6. Release path

1. Internal testing (immediately, up to 100 testers).
2. Closed test with 12+ testers for 14 days (new personal accounts).
3. Apply for production access, then roll out gradually.

## Checklist before every release

- [ ] `npm run typecheck && npm test`
- [ ] test the debug build on a real phone: onboarding, key entry, one quiz, one dictation (sound), one pronunciation (microphone), one conversation, backup export/import
- [ ] `versionCode` increased
- [ ] `PRIVACY.md` still matches what the app does

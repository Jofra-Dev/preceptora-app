# Privacy Policy

_Last updated: 2026-12-12_

Preceptora is a free, open-source language-learning app. This policy explains what happens to your data.

## What the app stores, and where

Everything stays **on your device**:

- your chats and the tutor's replies;
- your learning memory (topics, levels, strengths, difficulties, review schedule) and exercise results;
- your **notes** (the "second brain"), the built-in guides, and, only if you turn on search by meaning, the numeric vectors computed from them;
- your settings;
- your **API keys**, which are kept in the Android secure vault (Keystore-backed storage).

We (the developers) run **no servers**, have **no accounts**, and receive **none** of this data. The app contains **no analytics, no advertising and no trackers**.

## What leaves your device

The app only talks to the **AI provider that you choose and configure** (for example OpenRouter, OpenAI, Anthropic, Google Gemini, Groq, DeepSeek, or a server of your own). When you chat, the app sends to that provider, using your own API key:

- the messages of the current chat;
- a short summary of your learning memory, so the tutor can adapt to you;
- the results of your exercises.

What the provider does with this data is governed by **its** terms and privacy policy; please read them. If you want nothing to leave your network, use a model running on your own computer (Ollama, LM Studio) as the provider.

If you choose **Sign in with OpenRouter**, the app opens openrouter.ai in your browser. You sign in there (OpenRouter's own page, under its own privacy policy); OpenRouter then gives the app an API key for your account, which is stored in the Android secure vault like any other key. The app never sees your OpenRouter password.

If you choose **Sign in with ChatGPT**, the app opens OpenAI's sign-in page in your browser and, after you approve, receives tokens that let it use your ChatGPT plan. They are stored in the Android secure vault and sent only to OpenAI. To receive the sign-in result the app briefly listens on `127.0.0.1` (your phone only, never the network) on a random port. You can disconnect in Settings (which also asks OpenAI to revoke the token) or remove the app in your ChatGPT settings. Preceptora is not affiliated with or endorsed by OpenAI, Anthropic or OpenRouter.

**Search by meaning (optional, off by default).** In Settings, "Second brain", you can turn on a search that finds notes by meaning rather than by exact words. When it is on, the app sends the **text of your notes and of the built-in guides** (in short passages) to the provider you pick for this feature (OpenAI, OpenRouter, Google Gemini, or a server of your own), using that provider's embeddings API and your own API key, and stores the numeric vectors it receives on your device. Each time you search, the search words are sent too. Turning the feature off stops all of this and deletes the stored vectors. The vectors are never included in backups. Providers without an embeddings API (Anthropic, Groq, DeepSeek, the ChatGPT plan) cannot be used for it. Without this feature, search works by words only, entirely on your device.

Speech features use the speech engines built into your phone (text-to-speech and speech recognition). Depending on your device, the speech recognition service may process audio online, according to your phone manufacturer's or Google's policy. The app does not record or store audio.

## Permissions

- **Internet**: to reach the AI provider you configured.
- **Microphone**: only when you tap the microphone button (voice input and pronunciation exercises).

## Your control

- **Export / import** a backup of your data from Settings. The backup never contains your API keys.
- **Delete all my data** in Settings removes chats, progress, settings and keys from the device. Uninstalling the app does the same.
- Android auto-backup is disabled for this app.

## Children

The app is a general-audience tool and does not knowingly collect any personal information from anyone, including children.

## Changes

If this policy changes, the new version will be published in the source repository with a new date.

## Contact

Open an issue in the source repository.

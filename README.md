# SpeakUp

Voice-first English conversation practice that runs in the browser. You pick a topic and a level, speak with your own voice, hear a spoken reply, get your mistakes corrected after every turn, and keep a list of the mistakes you keep repeating.

This is a free, open-source stand-in for paid speaking apps such as Pingo AI. Nothing here costs money.

## The brain

Replies come from, in order:

1. **A free Google Gemini key** you paste once in Settings (`aistudio.google.com/apikey`, free tier). Instant replies, no waiting. Stored in your browser only.
2. **A keyless public endpoint** that needs no setup but allows about **one reply every 45 seconds** per network.
3. **Puter.js**, if a Puter session exists.

Voice needs nothing: speaking uses the browser's own speech recognition, and the tutor speaks with the browser's speech synthesis.

## What it does

- **Topics and levels** — 10 situations (small talk, coffee shop, job interview, airport, doctor, university, travel, tech talk, opinion, free talk) at A2 to C1.
- **Voice in** — tap the mic and speak. Recognition runs in the browser (Chrome on Android), no key.
- **Voice out** — the tutor answers out loud with the browser's speech synthesis.
- **Corrections** — every turn comes back with the fixed sentence and a short reason, shown under the chat and never spoken over the conversation.
- **Repeated mistakes** — each correction is stored in `localStorage` with a count. The Mistakes page sorts them, and "Practise your repeated mistakes" starts a session built from them.
- **Session debrief** — when you end a session the coach says what went well and the two fixes that matter most.
- **Type mode** — the same loop works without a microphone.

## Run it

Any static server works; there is no build step.

```bash
cd src/speakup
npm run dev          # serves on http://localhost:5173
```

Or open the deployed copy: <https://sweilem716-jpg.github.io/speakup/>

Microphone access needs `https://` or `localhost`.

## Files

| Path | What it holds |
| --- | --- |
| `index.html` | Shell, loads Puter.js and the module |
| `src/main.js` | Views, session loop, events |
| `src/tutor.js` | Chat calls and JSON parsing |
| `src/voice.js` | Recording, transcription, speech |
| `src/store.js` | Level, mistakes, stats in `localStorage` |
| `src/topics.js` | Topics, levels, prompts |

## Notes

- The tutor asks for JSON so the reply, corrections and hint arrive separately. If a model answers in prose, the app still shows the text and simply skips the correction card.
- Everything is client-side: no server, no database, no keys.

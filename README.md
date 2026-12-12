# PULSE

PULSE is a live operations layer for festivals, built around queue signals from sensors and people in the crowd.
It connects lineup changes to one tap phone questions, an organizer assistant that explains each queue and its cause, and follow up with reporters.
Its public reward wheel and organizer dashboard show how crowd feedback can improve the next event.

## Quick start

Requires Node.js 20.12 or newer and npm.

```bash
npm install
npm run dev        # server on :3000, web app on http://localhost:5173
```

Other commands:

````bash
npm run build      # production build into dist/
npm start          # serve the build on http://localhost:3000
npm run typecheck  # TypeScript check
npm test           # unit tests (vitest)
npm run tunnel     # public URL for the jury QR code (cloudflared)
```

## Run

- Development: `npm run dev` then open http://localhost:5173. The server runs on port 3000.
- Demo or production: `npm run build && npm start`, then open http://localhost:3000.
- Jury QR URL: run `npm run tunnel`, set `PUBLIC_URL` to the tunnel URL, and restart the server. For Render, use build command `npm ci && npm run build` and start command `npm start`.

## Environment

- `PORT`: server port, default `3000`.
- `PUBLIC_URL`: public origin used in QR codes; defaults to the request origin.
- `LLM_API_KEY`: optional key for the organizer assistant (any OpenAI-compatible API). Without it the assistant answers from RO/EN templates.
- `LLM_BASE_URL`: default `https://api.deepseek.com`. `LLM_MODEL`: default `deepseek-flash`. See `.env.example` for Groq and OpenRouter.
- `LLM_THINKING`: `on` turns on the model's reasoning mode (slower, off by default).
- `LLM_PRICE_IN`, `LLM_PRICE_CACHED`, `LLM_PRICE_OUT`: USD per million tokens, only for the cost line in the demo panel.
- `AI_MOCK`: `1` uses a fake model built from the templates, for tests and offline rehearsals.
- `DEMO_LENIENT`: human reports validate by default for the demo; set `false` to disable.
- `OPS_KEY`: optional key required for organizer socket access.

## Organizer assistant

The assistant sits on the Live view (docked on wide screens, `A` opens it elsewhere, a floating button on phones).
It explains what is happening, where, why, and what the schedule says comes next, and answers questions about the live data.
It never recommends fixes: organizers decide. Every answer is built from a fact sheet the code computes, then checked by a guard
(place names, minutes and percentages must exist in the facts, no advice wording). If the model is slow, offline or rejected,
the same answer comes from the RO/EN templates.

To use a model, copy `.env.example` to `.env` and set `LLM_API_KEY`. The server reads `.env` on start (Node 20.12+).

## Presenter controls

- `D`: open the demo panel.
- `E`: end the next set now.
- `Q`: send a question to the crowd.
- `W`: toggle the Wi-Fi outage simulation.
- `R`: reset the demo (confirmation required).

## Demo script

1. Open `/ops`; jurors scan the QR code and open `/p`.
2. Complete phone onboarding and show the live map and next set.
3. End a set and answer the lock screen queue question.
4. Open the incident, press "De ce?" or ask the assistant, then mark it "Preluat" and "Rezolvat".
5. Show the reporter's loop closure message.
6. Collect five validated reports and spin the reward wheel.
7. Run the A/B headliner wave comparison.
8. Run a Plan B artist delay or gate move and approve its notices.
9. Toggle Wi-Fi down, show SIM mode and offline reporting, restore connectivity, then reset.

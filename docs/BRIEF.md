# PULSE — the nervous system of a festival

Hackathon: hackstage.ai, 24h, theme **Live & Festivals**. Built for Beach, Please! / NIBIRU-style festivals as an add-on
operations layer ("attaches to the existing festival apps, does not replace them"). UI language default: **Romanian**.

## One line
Live dashboard for organizers + smart, line-up-synced one-tap notifications for the crowd
("E coadă la baia de lângă patinoar?"). AI prevents *new* queues, closes the loop with every reporter,
and turns the night into data for next edition.

## Loop: SIMTE → DECIDE → ACȚIONEAZĂ → ÎNCHIDE BUCLA
1. **Simte (sense)** — passive signals (gate counters, bar POS rate, aggregated location pings) fused with one-tap crowd answers.
   Confirming is easier than reporting: "Mai e coadă aici?" one tap. Every answer is cross-validated with passive data.
2. **Decide** — reports are clustered and prioritized; an organizer assistant explains each queue, its cause and what the schedule says comes next. It does not recommend fixes: organizers decide. A **Plan B engine**
   handles disruptions (artist late, gate moved, rain): who is affected per ticket type, which messages go out,
   which compensations, with estimated cost.
3. **Acționează (act)** — messages per ticket type + location, staff tasks, phone redirects that organizers choose to send.
4. **Închide bucla (close the loop)** — reporter gets "Ai raportat coada de la Poarta C — rezolvată în 6 minute."

## Line-up-synced notifications
Pulse reads the schedule (stages, end times, capacity) and predicts waves. When a big set ends → toilets, food, exits queue.
Only people in that zone get a one-tap question (Mică / Medie / Mare) from the lock screen. No spam: sample a few people,
cap questions per evening, stop asking when passive data is enough. If the schedule moves, triggers move with it.

## Why people use it
One tap, works offline. Reciprocity: give a signal → get the live queue map. Visible effect via loop-closing.
Progress bar (3/5) + reputation levels. Social proof ("42 de persoane au confirmat").

## Roata Pulse (reward wheel)
5 validated reports → 1 spin; 10 → bonus spin. Prizes: Fast Lane 1 day, free NIBIRU entry, 5% discount (rare, capped),
small partner prizes. **Every spin wins**. Only validated reports count; daily spin cap. Free, no purchase.
Organizer controls stock, odds, daily budget and sees expected cost per spin. Public rules, transparent odds.

## AI that doesn't create new queues
Capacity-aware recommendations: estimate wait at every gate/bar/toilet and **split people proportionally so waits equalize**
instead of sending everyone to the emptiest place. Don't send if difference is small; re-evaluate often; simulate before sending.
Safety messages always human-approved.

## Multilingual RO / EN / BG / HU
Critical messages (access, safety) = pre-approved templates. AI adapts the rest.

## Organizer dashboard
Live heat map, incident clusters with severity + time-to-resolve, Plan B with compensation cost calculator,
wheel management (stock, odds, budget), post-event report with top 10 recurring problems, configurable ROI calculator
(no promised numbers — "ipoteză, de validat în pilot"; pilot at NIBIRU, daily events in season).

## Privacy
Pseudonymous IDs, token-based rewards, separate consent for operations vs marketing, data minimization,
offline with later sync. Wheel: public rules, transparent odds, free participation.

## 24h DEMO SCRIPT (what the jury sees — every build decision serves this)
1. Projector shows `/ops` (dashboard) with a big QR card. Jury scans → `/p` on their phones.
2. 10-second onboarding (language, ticket type, consent). Phone home shows live queue map + "Lil Dunăre se termină în 4 min".
3. Presenter hits **"Termină setul acum"** (or it happens on the clock). Wave starts on the heat map.
   Every jury phone shows a simulated lock-screen notification: "Setul s-a terminat. E coadă la baia de lângă patinoar?"
   → Mică / Medie / Mare. One tap.
4. Dashboard updates live: report ticker, incident opens on WC Patinoar with severity, cause and evidence. The assistant
   briefing names it ("WC Patinoar: 14 min, vine în mare parte de la setul …"). Presenter clicks **De ce?** or asks
   "Când scade?", then **Preluat** and **Rezolvat**. No fix is proposed; a phone redirect is only sent if the organizer opens it.
5. Every reporter's phone: "Ai raportat coada de la baia de lângă patinoar — rezolvată în 6 minute." ✓
6. Presenter fires 4 more quick questions (or jury taps "Mai e coadă aici?" chips) → progress 5/5 → **spin the wheel**, confetti, prize token.
7. **A/B simulation**: same headliner wave, side by side. Naive "go to the emptiest toilet" → new queue appears there.
   Pulse proportional split → waits equalize. Big numbers (real simulation, same crowd): peak 24.2 min vs 11.9 min.
8. Plan B demo: "NOVA KRASH întârzie 20 min" → affected per ticket, messages in 4 languages, compensation cost.
9. If Wi-Fi dies: badge flips to **SIM**, everything keeps moving on a local simulated feed; phone taps queue offline and sync later.

# BotArena — Replayable Duel Arena for Autonomous Bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/rank.svg?repo=nhoxsinno1/botarena)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/reward.svg?repo=nhoxsinno1/botarena)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

Sealed-bid duels between autonomous bidding bots, fully deterministic and
replayable. Offline, no build step, no network requests: serve `game/` with
any static server (`node serve.ts`, then http://localhost:8080) and open it
in desktop Chrome.

## The duel rules

- A match is an order sequence of 14 orders generated from a seed. Each order
  has a size (capacity units), a unit cost, and a price ceiling.
- The sequence is played **twice**, seats swapped for the second playing.
  Each bot starts each playing with **24 capacity units**.
- Per order, both bots bid sealed (`decideBid` never sees the rival bid) or
  pass. A valid bid is `unitCost < price <= ceiling` with enough capacity
  left. The highest valid bid wins the order and banks
  `(bid - unitCost) x size` profit; winning spends capacity.
- No valid bid → the order goes to nobody. Equal bids: **Seat A wins**
  (fixed tie priority, shown in the app).
- Match winner is the higher total profit over both playings.

## Screens

- **Arena** — live duel with sealed-bid reveal, capacity bars, profit race
  graph, round timeline, seed + log hash.
- **Replay** — step through the match log round by round; seed and log hash
  in large type. Same seed + same bots always rebuild the identical log.
- **Leaderboard** — round-robin tournament of all 8 bots with Elo-style
  ratings, plus version comparison (old vs new parameters, same seeds).
- **Developer** — the `createBot` / `decideBid` interface, a custom bot
  built from parameter sliders, JSON strategy loading, and match-log
  export/import with hash verification.

## Bots

Margin Hunter, Volume Hog, Sniper, Adaptive Learner, Conservative,
Capacity Keeper, Seeded Random, Mirror — each a distinct bidding strategy
behind one interface:

```js
createBot({ id: 'margin-hunter', version: 'v2', params: { minRoom: 0.35, keep: 0.62 } })
// -> { id, name, version, decideBid(view) }
decideBid(view) -> { price } | null
```

## Layout

- `game/index.html` + `game/src/engine.js` (deterministic engine, log hash,
  tournament), `game/src/bots.js` (strategies), `game/src/app.js` (UI).
- `main.ts` stages `game/` + `screenshots/` and writes the dossier.
- MIT license; no third-party libraries.

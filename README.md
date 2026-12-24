# BotArena — sealed-bid duel arena for autonomous bots

[![make.fun](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=bounty-readme)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/gregorionainggolan8-tech/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b-r2/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=bounty-readme)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/gregorionainggolan8-tech/makefun-u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b-r2/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=bounty-readme)

Two autonomous bot strategies duel over delivery orders. Watch a duel live, replay a loss
order by order from its seed, run the round-robin league, and compare two versions of your
own bot on identical opponents and seeds.

The look is a two-sided auction floor: amber Seat A against teal Seat B, the order card in
the middle, capacity bars and sealed bids revealed per order — so the winner of every order
reads at a glance, and the seed + log hash strip under the duel is the determinism receipt.

## Open the app

No build step, no network requests. Serve `game/` with any static server:

```sh
node serve.ts          # http://localhost:8080
```

(or `python3 -m http.server -d game`). Desktop Chrome recommended.

## The duel

- 30 delivery orders, each 1–5 capacity units with a price ceiling of 8–28 points.
- Each bot starts each playing with 24 capacity units; the same orders are played twice
  with the seats swapped, capacity reset. Higher total wins, equal totals draw.
- On every order both bots hand in one hidden whole-number bid, or pass. A bid counts only
  above cost (3 points per unit), at or under the ceiling, with capacity to spare.
- Lowest valid bid wins the order and earns bid − cost. Equal bids go to **Seat A**
  (fixed seat priority, shown in the app). No valid bid → the order goes to nobody.
- Same seed + same two bots always produce exactly the same duel log; the replay screen
  shows the seed and a short hash of the log.

## Screens

1. **Arena** — pick bot A, bot B and a seed; play, pause, step forward/back through both
   playings with bids, winner, capacity and running score visible.
2. **Replay** — reopen any finished duel from its seed and step every order, with a plain
   sentence on why each order was won, lost, void or taken by nobody.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both seat orders):
   wins, draws, losses, league points (3/1/0), average score, head-to-head matrix.
4. **Compare versions** — version X vs version Y against the same three opponents on the
   same seeds: score difference per opponent and every order whose result changed.
5. **Developer** — the bot interface plus JSON export/import of a full duel log
   (import re-checks the log hash and refuses a tampered log).

Built-in bots: **Sprint** (volume), **Marge** (margin), **Taktik** (adapts to capacity and
orders left; a tuned v2 for comparisons), **Zufall-fix** (seeded pseudo-random), **Geiz**
(picky), **Endspurt** (dear early, all-in late). All deterministic.

## The bot interface

A bot is a JavaScript object with a `bid(state)` function (`game/bots.js`):

```js
import { defineBot } from "./bots.js";

export const myBot = defineBot(
  "my-bot", "MyBot", "Bids cost+3 on rich orders.",
  (state) => {
    if (state.size > state.capacityLeft) return null;      // pass
    if (state.ceiling - state.cost < 3 * state.size) return null;
    return state.cost + 3;
  },
);
```

`state` holds `size`, `ceiling`, `cost`, `capacityLeft` (your own), `orderIndex`,
`ordersLeft`, `playing`, `seat`, and `random()` — a seeded stream in [0, 1) that repeats
exactly for the same seed. Return a whole-number bid or `null` to pass.

**Add a bot:** define it in `game/bots.js` and add it to `BOT_ROSTER`; it appears in the
Arena, the league and (via `BOT_VERSIONS`) the version comparison.

## Files

- `game/engine.js` — duel rules, seeded orders, log hash, `exportDuelLogJson` / `importDuelLogJson`
- `game/bots.js` — bot interface and roster
- `game/league.js` — `roundRobinLeaderboard`, `compareBotVersions`
- `game/app.js`, `game/index.html`, `game/style.css` — the five screens
- `main.ts` — writes `game/`, `screenshots/` and `dossier.json` to `/output` (make.fun kit)
- `serve.ts` — tiny static server for local play

MIT licensed; see `LICENSE`. No third-party libraries.

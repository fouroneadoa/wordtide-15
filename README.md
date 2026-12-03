[![make.fun · u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

[![rank](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/fouroneadoa/wordtide-15/rank.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

[![reward](https://make.fun/badge/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01/fouroneadoa/wordtide-15/reward.svg)](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01?utm_source=github&utm_medium=readme&utm_campaign=u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)


# WORDTIDE v1.5


make.fun bounty [`u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01`](https://make.fun/bounty/u-janzen-madsen-2-build-a-word-game-people-want-to-1f4a2f01)

— $100 pool, top 10 paid. Deadline 03:00 Bangkok, 7 December 2026.


## The game

WORDTIDE — the tide brings letters, build words before they sink.
7 tides, 45 seconds each, 3,066 words, 12 letters a tide,
3 priced decisions a tide.

You are a sailor on a raft in a rising sea. The tide washes letters
onto your rack as wooden buoys, and they sink by weight: vowels float
20 seconds, consonants 12, rare J/Q/X/Z only 6. Build a word from the
letters afloat before they go under — every word must share a letter
with the last, so the chain climbs x1, x2, x3… and the words ride a
tide-rope across the water.

The twist is that sinking COSTS. A sunk letter subtracts its value
from the tide score, and if the letter that linked your chain goes
under, the rope snaps and the chain is back to x1. So every rare tile
going under is a real priced choice, right on the rack:
GRAB it (+its value, −5s of clock) or LET IT SINK (−its value lost).

Three real tide kinds change the game in code: CALM tides sink
20s/12s/6s at score x1, ROUGH tides 14s/9s/4s at x1.5, STORM tides
10s/6s/3s at x2. Tides 5–7 are ROUGH and STORM. At the end of each
tide you choose BANK ($0), DOUBLE (x2 — keep it only if the next tide
scores 100+) or SWAP (−50, 3 fresh letters wash in next tide).

A full 7-tide game was simulated with the real scorer (seed 11,
`sim.mjs`): 66 words, raw 155,100, sunk −10,850, banked 174,730.
The receipt adds up exactly — every column sums on screen.


## The frames

1. **Cover** — tide 7, STORM, clock 00:07, chain x10, three rare
   letters sinking, GRAB Q +300 vs LET IT SINK on the rack.
2. **Hard** — tide 6, STORM, clock 00:04, the chain BROKEN
   ("PLUG shares no letter with CAME — chain broken, back to x1"),
   Q and J already sunk, SWAP chosen at −50.
3. **How to play** — the rules on a calm sea: sink times,
   grab-vs-sink, the chain rule, the three tide kinds.
4. **Receipt** — the 7-tide table that adds up (raw 155,100 −
   sunk 10,850 = banked 174,730), the TIDE LOG of the five best
   tides, and the BEST RUN redrawn as a tide-rope (11 words, x11).


## Play

Serve `game/` with any static server and open `index.html`
in desktop Chrome. Keyboard and mouse, no network, no build step.
Type a word, Enter to play it. G grabs a sinking rare, L lets it
sink. At tide end, click BANK, DOUBLE or SWAP.

`?shot=cover|hard|howto|receipt&seed=11` renders the four staged
frames exactly as submitted. `node sim.mjs` re-runs the full
7-tide simulation and regenerates `game/src/simlog.js`.
`node render-shots.mjs` re-renders the four screenshots.


## Files

- `game/src/words.js` — dictionary lookup, letter values
  (J/Q/X/Z 250–300, vowels 10, common 10–20)
- `game/src/words-data.js` — the 3,066-word dictionary
- `game/src/config.js` — view, tides, tide kinds, decisions, colours
- `game/src/random.js` — seeded RNG (mulberry32)
- `game/src/tide.js` — rack, sinking, drip, top-up, tide kinds
- `game/src/chain.js` — word validation, chain, scoring, breaks
- `game/src/decisions.js` — BANK/DOUBLE/SWAP, grab-vs-sink
- `game/src/input.js` — keyboard
- `game/src/audio.js` — WebAudio bleeps
- `game/src/render.js` — the sea world: sky, lighthouse, sea,
  raft, tide-rope, buoys, rack, receipt, how-to
- `game/src/shots.js` — the four staged frames, from the simlog
- `game/src/main.js` — the live game
- `sim.mjs` — full 7-tide simulation + seed search + verification
- `render-shots.mjs` — renders the four screenshots (Playwright)

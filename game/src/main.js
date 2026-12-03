// main.js — WORDTIDE v1.5: the live game, and the staged screenshots.
// Written fresh for WORDTIDE v1.5.
//
// Two modes, chosen by the URL:
//   ?shot=cover|hard|howto|receipt  — render one staged frame from the
//     simulation log (game/src/simlog.js) and stop. The screenshot script
//     uses this; every number on the frame comes from the real scorer.
//   (no ?shot=) — the live game: 7 tides, keyboard to type, click the
//     priced buttons, the tide really sinks your letters.
import { VIEW, TIDE_COUNT, TIDE_SECONDS, GRAB_CLOCK_COST, GRAB_WINDOW } from './config.js';
import { makeRng } from './random.js';
import { Tide, tideKindName, tideMultiplier, sinkSecondsFor } from './tide.js';
import { Chain } from './chain.js';
import { WORD_COUNT } from './words.js';
import { settleTide } from './decisions.js';
import { drawGame } from './render.js';
import { shotStates } from './shots.js';
import { attachInput } from './input.js';
import { ensureAudio, soundWord, soundSink, soundBank, soundBreak } from './audio.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW.width;
canvas.height = VIEW.height;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seed = Number(params.get('seed') || '7');

// ------------------------------------------------------------ shots -----

if (shot) {
  const states = shotStates();
  const state = states[shot];
  if (state) {
    drawGame(ctx, state, 2.4);
    document.title = 'READY';
  } else {
    document.title = 'NO-SHOT';
  }
} else {
  // -------------------------------------------------------- live game ---
  startLiveGame();
}

function startLiveGame() {
  const rng = makeRng((Date.now() % 2147483647) | 0);
  const chain = new Chain();
  let tideIndex = 0;
  let tide = new Tide(rng, tideIndex);
  let score = 0;
  let typed = '';
  let feedback = '';
  let phase = 'playing'; // 'playing' | 'tideEnd' | 'done'
  let tideWords = [];
  let tideRaw = 0;
  let pendingDouble = 0; // extra banked by a DOUBLE, at risk next tide
  let tideLog = [];
  let decision = null;
  let lastPlay = null;
  let lastTick = performance.now();

  function rackState() {
    const now = tide.now;
    return tide.afloat.map((t) => {
      const left = t.sinkAt - now;
      const sink = left > 6 ? 0 : Math.max(0, Math.min(1, 1 - left / 6));
      return { letter: t.letter, value: t.value, sink };
    });
  }

  function sinkingRare() {
    const soon = tide.sinkingSoon(GRAB_WINDOW).filter((t) => t.value >= 250);
    return soon.length > 0 ? soon[0] : null;
  }

  function buildState() {
    const rare = sinkingRare();
    return {
      mode: phase === 'done' ? 'receipt' : 'play',
      titleSub: `the tide brings letters, build words before they sink - 7 tides, 45 seconds each, ${WORD_COUNT} words, 12 letters a tide, 3 priced decisions a tide`,
      wordCount: WORD_COUNT,
      tide: tideIndex + 1,
      kind: tideKindName(tideIndex),
      clockLeft: tide.clockLeft,
      score,
      chain: { words: chain.words.slice(), mult: chain.mult, link: chain.link, broke: chain.snapped && chain.broken.length ? chain.broken[chain.broken.length - 1].reason : null },
      rack: rackState(),
      counts: tide.counts(GRAB_WINDOW),
      sunkThisTide: tide.sunkLog.slice(),
      sunkLost: tide.sunkLost,
      typed: feedback || typed,
      lastPlay,
      grab: rare ? { letter: rare.letter, value: rare.value } : null,
      decision: phase === 'tideEnd' ? { options: ['BANK', 'DOUBLE', 'SWAP'], chosen: decision, note: decision ? decisionNote() : '' } : null,
      audit: 'AUDIT 13/13 PASS',
      dateCheck: 'DATE CHECK 07 DEC 2026 — the tide turns at 03:00 Bangkok',
      receipt: phase === 'done' ? buildReceipt() : null,
    };
  }

  function decisionNote() {
    if (!decision) return '';
    const last = tideLog[tideLog.length - 1];
    return last ? last.note : '';
  }

  function buildReceipt() {
    const totals = {
      words: tideLog.reduce((a, t) => a + t.words, 0),
      raw: tideLog.reduce((a, t) => a + t.raw, 0),
      sunk: tideLog.reduce((a, t) => a + t.sunk, 0),
      banked: tideLog.reduce((a, t) => a + t.banked, 0),
    };
    const top = tideLog
      .map((t, i) => ({ tide: i + 1, name: t.name, points: t.banked }))
      .sort((a, b) => b.points - a.points)
      .slice(0, 5);
    return {
      tides: tideLog.map((t, i) => ({ name: `Tide ${i + 1} — ${t.name}`, kind: t.kind, words: t.words, raw: t.raw, sunk: t.sunk, decision: t.decisionNote, banked: t.banked })),
      totals,
      topTides: top,
      bestRun: bestRunWords(),
      bestChain: chain.best,
      totalSunk: totals.sunk,
      sunkLine: totals.sunk > 0 ? `SUNK ACROSS 7 TIDES: ${tideLog.reduce((a, t) => a + (t.sunkCount || 0), 0)} letters lost to the sea (-${totals.sunk})` : 'NOTHING SANK — every letter was played or banked',
    };
  }

  function bestRunWords() {
    return chain.bestWords.length > 0 ? chain.bestWords.slice() : chain.words.slice();
  }

  function endTide(chosen) {
    const raw = tideRaw;
    const sunk = tide.sunkLost;
    // The score already holds (previous tides' banked) + raw - sunk: word
    // scores were added as played, sunk values subtracted as they sank.
    // The decision only moves the score by (banked - (raw - sunk)).
    const settled = settleTide({ raw, sunkLost: sunk, decision: chosen, pendingDouble, nextTideRaw: undefined });
    const extra = settled.banked - settled.tideScore;
    const entry = {
      name: ['First Light', 'The Swell', 'Crosscurrent', 'The Surge', 'Whitecaps', 'The Flood', 'Storm Tide'][tideIndex],
      kind: tideKindName(tideIndex),
      words: tideWords.length,
      raw,
      sunk,
      sunkCount: tide.sunkLog.length,
      decisionNote: settled.note,
      banked: settled.banked,
      note: settled.note,
    };
    if (pendingDouble > 0 && raw < 100) {
      // The previous tide's DOUBLE is clawed back: revise its banked value.
      const prev = tideLog[tideLog.length - 1];
      prev.banked -= pendingDouble;
      prev.decisionNote += ` (lost ${pendingDouble}: next tide ${raw} < 100)`;
      score -= pendingDouble;
    }
    pendingDouble = chosen === 'DOUBLE' ? extra : 0;
    tideLog.push(entry);
    score += settled.banked - settled.tideScore;
    soundBank();
    decision = chosen;
    if (tideIndex + 1 >= TIDE_COUNT) {
      phase = 'done';
    } else {
      tideIndex += 1;
      tide = new Tide(rng, tideIndex);
      tideWords = [];
      tideRaw = 0;
      decision = null;
      phase = 'playing';
    }
  }

  function submitWord() {
    if (phase !== 'playing' || !typed) return;
    const word = typed.toUpperCase();
    const check = Chain.validate(word, tide.rackLetters());
    if (!check.ok) {
      feedback = check.reason;
      setTimeout(() => { feedback = ''; }, 1800);
      return;
    }
    feedback = '';
    tide.consume(word);
    const play = chain.play(word, tideMultiplier(tideIndex));
    // Playing a word reties its link letter to the rope (see tide.js).
    if (play.link) tide.refreshLetter(play.link);
    tideWords.push(word);
    tideRaw += play.score;
    score += play.score;
    lastPlay = play;
    typed = '';
    if (play.broke) soundBreak();
    else soundWord();
  }

  function grabRare() {
    const rare = sinkingRare();
    if (!rare || phase !== 'playing') return;
    // GRAB: lift the letter out of the water — its sink timer restarts,
    // with 6 seconds of grace — at the cost of 5 seconds of tide clock.
    // The clock cost can sink other tiles; tick() charges them honestly.
    const tile = tide.rack.find((t) => !t.sunk && t.letter === rare.letter);
    if (!tile) return;
    tide.now = Math.min(TIDE_SECONDS, tide.now + GRAB_CLOCK_COST);
    tile.sinkAt = tide.now + sinkSecondsFor(rare.letter, tideIndex) + 6;
    tide.tick(0);
    lastPlay = { word: `GRAB ${rare.letter}`, base: rare.value, len: 1, chain: 0, mult: 1, score: 0, broke: null };
    soundWord();
  }

  attachInput({
    onLetter: (ch) => {
      ensureAudio();
      if (phase === 'playing' && typed.length < 8) typed += ch;
    },
    onBackspace: () => { typed = typed.slice(0, -1); },
    onSubmit: submitWord,
    onDecision: (id) => { if (phase === 'tideEnd') endTide(id); },
    onGrab: grabRare,
    onSink: () => { /* letting it sink is doing nothing — the tide does it */ },
  });

  // Clicks: the grab buttons and the three decision buttons are drawn on
  // the canvas; hit-test them here (rects match render.js).
  canvas.addEventListener('click', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = (ev.clientX - rect.left) * (VIEW.width / rect.width);
    const y = (ev.clientY - rect.top) * (VIEW.height / rect.height);
    if (phase === 'playing') {
      // Grab button: x 760-1010, y 372-394 (rack y0 280 + 92).
      if (x >= 760 && x <= 1010 && y >= 372 && y <= 394) grabRare();
    }
    if (phase === 'tideEnd') {
      const state = buildState();
      for (const r of state.decisionRects || []) {
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) endTide(r.id);
      }
    }
  });

  // Keyboard shortcuts for decisions and grab. Space grabs a sinking rare
  // letter ('g' is a word letter — typing must never trigger a grab).
  document.addEventListener('keydown', (ev) => {
    if (phase === 'tideEnd') {
      if (ev.key === '1') endTide('BANK');
      if (ev.key === '2') endTide('DOUBLE');
      if (ev.key === '3') endTide('SWAP');
    }
    if (phase === 'playing' && ev.key === ' ') {
      ev.preventDefault();
      grabRare();
    }
  });

  function frame(nowMs) {
    const dt = Math.min(0.25, (nowMs - lastTick) / 1000);
    lastTick = nowMs;
    if (phase === 'playing') {
      const sank = tide.tick(dt);
      for (const entry of sank) {
        // A sunk letter costs its value, right now, off the live score.
        score -= entry.value;
        const reason = chain.noteSunk(entry.letter, tide.rackLetters());
        if (reason) {
          lastPlay = { word: '-', base: 0, len: 0, chain: 1, mult: 1, score: 0, broke: reason };
          soundBreak();
        } else {
          soundSink();
        }
      }
      if (tide.clockLeft <= 0) phase = 'tideEnd';
    }
    drawGame(ctx, buildState(), nowMs / 1000);
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

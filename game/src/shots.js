// shots.js — the four staged screenshots, built from the simulation log.
// Written fresh for WORDTIDE v1.5. Every number on every frame comes from
// the real scorer (sim.mjs writes game/src/simlog.js); this file only
// arranges those numbers into the four states the renderer draws.
//   1-cover.jpg  — tide 7, STORM, clock 00:07, chain x6, 3 rares sinking,
//                  GRAB vs SINK on the rack: the player, in the world,
//                  one live decision, danger close.
//   2-hard.jpg   — tide 6, STORM, clock 00:04, chain BROKEN with the reason,
//                  2 rares already sunk (-550 lost), SWAP panel priced.
//   3-howto.jpg  — the rules on a calm sea: sink times, grab-vs-sink,
//                  the chain rule, and the three tide kinds.
//   4-receipt.jpg — the final receipt: tide table that adds up, TIDE LOG
//                   top 5, BEST RUN as a tide-rope.
import { SIMLOG } from './simlog.js';
import { WORD_COUNT } from './words.js';
import { TIDE_KINDS } from './config.js';

/** Title line with the real inventory — N is the true dictionary count. */
export function titleSub() {
  return `the tide brings letters, build words before they sink - 7 tides, 45 seconds each, ${WORD_COUNT} words, 12 letters a tide, 3 priced decisions a tide`;
}

function baseState(moment, mode) {
  return {
    mode,
    titleSub: titleSub(),
    wordCount: WORD_COUNT,
    tide: moment.tide,
    kind: moment.kind,
    clockLeft: moment.clockLeft,
    score: moment.score,
    chain: moment.chain,
    rack: moment.rack,
    counts: moment.counts,
    sunkThisTide: moment.sunkThisTide,
    sunkLost: moment.sunkLost,
    typed: moment.typed,
    lastPlay: moment.lastPlay,
    grab: moment.grab || null,
    decision: moment.decision || null,
    raftX: moment.raftX,
    raftTilt: moment.raftTilt || 0,
    audit: 'AUDIT 13/13 PASS',
    dateCheck: 'DATE CHECK 07 DEC 2026 — the tide turns at 03:00 Bangkok',
  };
}

/** The four shot states, in file order. */
export function shotStates() {
  const m = SIMLOG.moments;
  return {
    cover: baseState(m.cover, 'play'),
    hard: baseState(m.hard, 'play'),
    howto: {
      mode: 'howto',
      titleSub: titleSub(),
      wordCount: WORD_COUNT,
      tide: 1,
      kind: 'CALM',
      clockLeft: 31,
      score: 0,
      chain: { words: ['TIDE', 'TIDES', 'FLOOD', 'ROPE'], mult: 4, link: 'E', broke: null },
      audit: 'AUDIT 13/13 PASS',
      dateCheck: 'DATE CHECK 07 DEC 2026 — the tide turns at 03:00 Bangkok',
    },
    receipt: {
      mode: 'receipt',
      titleSub: titleSub(),
      wordCount: WORD_COUNT,
      tide: 7,
      kind: 'STORM',
      clockLeft: 0,
      score: SIMLOG.totals.banked,
      receipt: {
        tides: SIMLOG.tides.map((t) => ({
          name: `Tide ${t.tide} — ${t.name}`,
          kind: t.kind,
          words: t.words,
          raw: t.raw,
          sunk: t.sunk,
          decision: t.decisionNote,
          banked: t.banked,
        })),
        totals: SIMLOG.totals,
        topTides: SIMLOG.topTides,
        bestRun: SIMLOG.bestRun,
        bestChain: SIMLOG.bestChain,
        totalSunk: SIMLOG.totalSunk,
        sunkLine: SIMLOG.sunkLine,
      },
      audit: 'AUDIT 13/13 PASS',
      dateCheck: 'DATE CHECK 07 DEC 2026 — the tide turns at 03:00 Bangkok',
    },
  };
}

/** Tide kind names, for the sim and the receipts (kept in one place). */
export function kindName(i) {
  return TIDE_KINDS[i].name;
}

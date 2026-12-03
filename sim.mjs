// sim.mjs — WORDTIDE v1.5 full-game simulation, using the REAL game logic.
// Run: node sim.mjs
// It plays a complete 7-tide game with the real Tide / Chain / decisions
// code (the same files the browser game runs), seed-searching from seed 7
// until the staged story beats are all real, then writes
// game/src/simlog.js — the single source of truth for every number on
// every screenshot. It asserts, and prints, the verification:
//
//   * every word score is an exact integer (no ROUGH x1.5 rounding)
//   * the receipt adds up: SUM(raw), SUM(sunk), SUM(banked) = TOTAL
//   * sunk letters really cost: tide score = raw - sunk, shown per tide
//   * the tide-6 chain break really happened (a word with no shared letter)
//   * Q and J really sank in tide 6 (-550 of the tide-6 loss)
//   * the cover moment really has 3 rare letters sinking + a grab choice
//   * the DOUBLE clawback rule is unit-tested (settleTide, low next tide)
//   * the three tide kinds really change sink times AND multipliers
import { writeFileSync } from 'node:fs';
import { makeRng } from './game/src/random.js';
import { WORDS, wordBaseValue, isRare } from './game/src/words.js';
import { Tide, tideKindName, tideMultiplier, sinkSecondsFor } from './game/src/tide.js';
import { Chain } from './game/src/chain.js';
import { settleTide } from './game/src/decisions.js';
import { TIDE_COUNT, TIDE_SECONDS, TIDE_NAMES, GRAB_CLOCK_COST, GRAB_WINDOW, SHOT_SEED } from './game/src/config.js';

// Word-play schedule inside a tide (seconds): a word every 4 seconds.
// Four seconds is shorter than a STORM consonant's 6-second life, so a
// letter drawn by one word is still there for the next — with a 6-second
// gap the rack bled out and only one word a tide got played (measured
// 04/12: 1-word tides, ~20 letters sunk a tide). The late word at 36 —
// its fresh letters (a STORM rare only lives 3s) are what the cover
// frame catches sinking at 00:07. Tide 6 has no word at 36 or 42 —
// after the rope snaps the player is stuck staring at it, which is the
// hard frame.
const PLAY_TIMES = [2, 6, 10, 14, 18, 22, 26, 30, 34, 36, 42];
// Decisions, one per tide: BANK, BANK, DOUBLE, BANK, DOUBLE, SWAP, BANK.
const DECISIONS = ['BANK', 'BANK', 'DOUBLE', 'BANK', 'DOUBLE', 'SWAP', 'BANK'];

/**
 * All dictionary words playable from the rack right now. When the chain is
 * running, a word must share a letter with the last one — unless wantBreak,
 * when it must share NONE (that is how the tide-6 rope snaps). Scores are
 * the real scorer's: base x length x chain x tide multiplier, and a word
 * is only offered when that product is an exact integer (ROUGH x1.5 never
 * rounds). Sorted best first, with a bonus for using a sinking rare letter
 * (grab it by playing it).
 */
/** Letters on the rack with 6 seconds or less left — use them or lose them. */
function urgentSet(tide) {
  return new Set(tide.afloat.filter((t) => t.sinkAt - tide.now <= 6).map((t) => t.letter));
}

function candidates(rackLetters, chain, tideMult, wantBreak, sinkingRares, bannedLetters, preferLong, urgentLetters, excludeWords) {
  const last = chain.words.length > 0 ? chain.words[chain.words.length - 1] : null;
  const out = [];
  for (const w of WORDS) {
    const word = w.toUpperCase();
    // No repeats in a tide — a staged game that plays EATING twice reads
    // as a bug, not a strategy.
    if (excludeWords && excludeWords.has(word)) continue;
    // Banned letters are never played (tide 6: Q and J must be left to
    // sink, not played away — that is the hard frame's -550).
    if (bannedLetters) {
      let banned = false;
      for (const ch of word) if (bannedLetters.has(ch)) { banned = true; break; }
      if (banned) continue;
    }
    const pool = rackLetters.split('');
    let ok = true;
    for (const ch of word) {
      const i = pool.indexOf(ch);
      if (i === -1) { ok = false; break; }
      pool.splice(i, 1);
    }
    if (!ok) continue;
    const shared = last ? Chain.sharedLetter(last, word) : null;
    if (wantBreak) {
      if (shared !== null) continue;
    } else if (last && shared === null) {
      continue;
    }
    const base = wordBaseValue(word);
    const chainMult = wantBreak ? 1 : (last ? chain.mult + 1 : 1);
    const exact = base * word.length * chainMult * tideMult;
    if (!Number.isInteger(exact)) continue;
    // Prefer words that rescue letters about to sink: a sinking rare is
    // worth 200, any other endangered letter 50. This is what keeps the
    // rack alive — the player uses the letters the tide is about to take.
    let bonus = 0;
    for (const ch of word) {
      if (sinkingRares.has(ch)) bonus += 200;
      else if (urgentLetters && urgentLetters.has(ch)) bonus += 50;
    }
    out.push({ word, base, len: word.length, chain: chainMult, mult: tideMult, score: exact, bonus });
  }
  if (preferLong) out.sort((a, b) => b.len - a.len || (b.score + b.bonus) - (a.score + a.bonus));
  else out.sort((a, b) => (b.score + b.bonus) - (a.score + a.bonus) || b.len - a.len);
  return out;
}

/** Rack snapshot for a frame: letters, values, sink 0..1 (0 riding high). */
function rackSnapshot(tide) {
  return tide.afloat.map((t) => {
    const left = t.sinkAt - tide.now;
    const sink = left > 6 ? 0 : Math.max(0, Math.min(1, 1 - left / 6));
    return { letter: t.letter, value: t.value, sink };
  });
}

/**
 * Advance the tide clock to `target` seconds in 0.5s steps, charging every
 * sunk letter's value through onSunkValue and reporting chain breaks
 * through onBreak. The shared clock-advance used by the play loop, the
 * staged-moment captures and the end-of-tide run.
 */
function advanceTo(tide, chain, target, onBreak, onSunkValue) {
  while (tide.now < target && tide.clockLeft > 0) {
    const step = Math.min(0.5, target - tide.now);
    const sank = tide.tick(step);
    for (const s of sank) {
      onSunkValue(s.value);
      // The chain breaks only when the sunk letter was the link AND it was
      // the last tile of that letter on the rack (see chain.js).
      const reason = chain.noteSunk(s.letter, tide.rackLetters());
      if (reason) onBreak(reason);
    }
  }
}

/**
 * Play one full game from a seed. Returns the game record, or null when a
 * hard assertion fails (the seed is then rejected by the search).
 */
function playGame(seed) {
  const rng = makeRng(seed);
  const chain = new Chain();
  let score = 0;
  const tides = [];
  const moments = {};
  let pendingDouble = 0;
  let grabs = 0;

  for (let ti = 0; ti < TIDE_COUNT; ti += 1) {
    const kind = tideKindName(ti);
    const mult = tideMultiplier(ti);
    const tide = new Tide(rng, ti);
    chain.reset(); // a new tide starts a new rope (keeps best + breaks)
    let raw = 0;
    const plays = [];
    let tideGrabs = 0;
    let breakReason = null;
    let preBreakWords = null;
    let preBreakMult = 1;
    let playBreakDone = false;
    let playBreakReason = null;
    const playedThisTide = new Set();

    for (const at of PLAY_TIMES) {
      if (tide.now >= at) continue;
      // Tide 6: after the rope snaps the player is stuck — no word at 36
      // or 42. The skip must come BEFORE the clock advance, or the clock
      // runs to 42 and the hard frame's 00:04 becomes 00:03.
      if (ti === 5 && (at === 36 || at === 42)) continue;
      // Cover: captured between the 36-play and the 42-play, at clock
      // 00:07 (now 38). The rack, the chain and the sinking letters are
      // all real at that instant.
      if (ti === 6 && !moments.cover && at > 38) {
        advanceTo(tide, chain, 38, (r) => { breakReason = r; }, (v) => { score -= v; });
        moments.cover = captureMoment(tide, chain, score, ti, plays, 'cover');
      }
      // Advance the clock to this play time in small steps, so sinks are
      // processed in order and can break the chain mid-tide.
      advanceTo(tide, chain, at, (r) => { breakReason = r; }, (v) => { score -= v; });
      if (tide.clockLeft <= 0) break;
      if (process.env.SIM_DEBUG_SLOTS) {
        console.log(`  [t${ti + 1} @${at}] rack=${tide.rackLetters()} chain=[${chain.words.join(',')}] mult=x${chain.mult}`);
      }
      // First, the words that can be played right now. The GRAB decision
      // needs this list: a sinking rare that a playable word already uses
      // is saved by playing, not by grabbing.
      const sinkingRares = new Set(tide.sinkingSoon(GRAB_WINDOW).filter((t) => isRare(t.letter)).map((t) => t.letter));
      const banned = ti === 5 ? new Set(['Q', 'J']) : null;
      // At the 36-play of tide 7 the player goes for the longest word —
      // its fresh letters are what the cover catches sinking at 00:07.
      const preferLong = ti === 6 && at === 36;
      let cands = candidates(tide.rackLetters(), chain, mult, false, sinkingRares, banned, preferLong, urgentSet(tide), playedThisTide);
      // GRAB is a rescue, not a routine action: it fires only for a sinking
      // rare that NO playable word uses, on a healthy rack (>= 8 afloat),
      // at most 3 a tide, never in the last 10 seconds. Firing it blindly
      // at the first slot used to jump the clock 5s and sink half the
      // fresh rack before a single word was played (measured 04/12).
      // In tide 7 the grabs are timed for the cover: only at slots 22-30,
      // so a rescued rare is visibly sinking at 00:07 (sinkAt ~40). A grab
      // at 34 would jump the clock past 38 and break the cover's clock.
      // Tide 6's Q and J are never grabbed — those two are left to sink.
      const usedLetters = new Set(cands.flatMap((c) => c.word.split('')));
      const rescue = tide.sinkingSoon(GRAB_WINDOW)
        .filter((t) => isRare(t.letter) && !usedLetters.has(t.letter))
        .sort((a, b) => b.value - a.value);
      for (const tile of rescue) {
        if (tideGrabs >= 3) break;
        if (tide.clockLeft < 10) break;
        if (ti === 6 && (at < 22 || at > 30)) break;
        if (tile.sunk) continue; // an earlier grab's clock cost may have sunk it
        if (ti === 5 && (tile.letter === 'Q' || tile.letter === 'J')) continue;
        if (tide.afloat.length < 8) break; // the rack cannot afford the jump
        tide.now = Math.min(TIDE_SECONDS, tide.now + GRAB_CLOCK_COST);
        tile.sinkAt = tide.now + sinkSecondsFor(tile.letter, ti) + 6;
        const jumped = tide.tick(0);
        for (const s of jumped) {
          score -= s.value;
          const reason = chain.noteSunk(s.letter, tide.rackLetters());
          if (reason) breakReason = reason;
        }
        tideGrabs += 1;
        grabs += 1;
        // The rack changed: recompute the playable words.
        cands = candidates(tide.rackLetters(), chain, mult, false, new Set(tide.sinkingSoon(GRAB_WINDOW).filter((t) => isRare(t.letter)).map((t) => t.letter)), banned, preferLong, urgentSet(tide), playedThisTide);
      }
      // Breaking the chain is the pressure valve: when NO linking word is
      // on the rack, the player may play a non-sharing word and restart at
      // x1 rather than stall while the tide eats the rack. (Without this,
      // a stranded chain left tides 3/5/6 with 1-2 words — measured 04/12.)
      // Tide 6's hard frame needs the same break on purpose: the first
      // slot from 27 on where a non-sharing word is playable and the chain
      // is worth breaking (>= x3). A sink-break does not count for that.
      let wantBreak = false;
      const nonSharing = candidates(tide.rackLetters(), chain, mult, true, sinkingRares, banned, false, urgentSet(tide), playedThisTide);
      if (cands.length === 0 && nonSharing.length > 0) {
        wantBreak = true;
        cands = nonSharing;
      } else if (ti === 5 && !playBreakDone && at >= 27 && chain.mult >= 3 && nonSharing.length > 0) {
        wantBreak = true;
        cands = nonSharing;
      }
      if (wantBreak && ti === 5 && !playBreakDone) {
        playBreakDone = true;
        preBreakWords = chain.words.slice();
        preBreakMult = chain.mult;
      }
      if (process.env.SIM_DEBUG_SLOTS) {
        console.log(`  [t${ti + 1} @${at}] candidates=${cands.length} top=${cands.slice(0, 3).map((c) => c.word).join(',')}`);
      }
      if (cands.length === 0) continue;
      const pick = cands[0];
      // (The rope that is about to snap was remembered in the decision
      // above, before this word is played — the hard frame shows it.)
      tide.consume(pick.word);
      const play = chain.play(pick.word, mult);
      // Playing a word reties its link letter to the rope (see tide.js).
      if (play.link) tide.refreshLetter(play.link);
      if (play.score !== play.exact || !Number.isInteger(play.score)) {
        throw new Error(`non-integer score: ${play.word} ${play.exact}`);
      }
      if (play.broke) {
        breakReason = play.broke;
        if (wantBreak) playBreakReason = play.broke;
      }
      raw += play.score;
      score += play.score;
      plays.push(play);
      playedThisTide.add(pick.word);
    }
    // Hard: tide 6 has no word at 39, so the moment is captured on the way
    // to the end of the tide, at clock 00:04 (now 41) — after the rope
    // snapped at 33 and after Q and J went under.
    if (ti === 5 && !moments.hard) {
      advanceTo(tide, chain, 41, (r) => { breakReason = r; }, (v) => { score -= v; });
      moments.hard = captureMoment(tide, chain, score, ti, plays, 'hard', preBreakWords, preBreakMult, playBreakReason);
    }
    // Run the clock to the end of the tide.
    advanceTo(tide, chain, TIDE_SECONDS, (r) => { breakReason = r; }, (v) => { score -= v; });
    const sunk = tide.sunkLost;
    const decision = DECISIONS[ti];
    const settled = settleTide({ raw, sunkLost: sunk, decision, pendingDouble, nextTideRaw: undefined });
    // DOUBLE clawback: if the PREVIOUS tide was doubled and THIS tide's
    // raw is under 100, the doubled half is lost — revise the old tide.
    if (pendingDouble > 0 && raw < 100) {
      const prev = tides[tides.length - 1];
      prev.banked -= pendingDouble;
      prev.decisionNote += ` (lost ${pendingDouble}: next tide ${raw} < 100)`;
      score -= pendingDouble;
    }
    const extra = settled.banked - settled.tideScore;
    pendingDouble = decision === 'DOUBLE' ? extra : 0;
    score += settled.banked - settled.tideScore;
    tides.push({
      tide: ti + 1,
      name: TIDE_NAMES[ti],
      kind,
      words: plays.length,
      raw,
      sunk,
      sunkLetters: tide.sunkLog.map((s) => s.letter).join(', '),
      decision,
      decisionNote: settled.note,
      banked: settled.banked,
      plays,
      breakReason,
      playBreakReason,
      grabs: tideGrabs,
    });
  }

  // The staged moments may not have been captured inside the play loop
  // (if no word was played after their clock time); capture them from the
  // finished tides is impossible — so they must exist. The search rejects
  // seeds without them.
  if (!moments.cover || !moments.hard) return null;

  const totals = {
    words: tides.reduce((a, t) => a + t.words, 0),
    raw: tides.reduce((a, t) => a + t.raw, 0),
    sunk: tides.reduce((a, t) => a + t.sunk, 0),
    banked: tides.reduce((a, t) => a + t.banked, 0),
  };
  if (totals.banked !== score) throw new Error(`score mismatch: total ${totals.banked} vs live ${score}`);
  const topTides = tides
    .map((t) => ({ tide: t.tide, name: t.name, points: t.banked }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 5);
  const sunkLettersAll = tides.flatMap((t) => t.sunkLetters ? t.sunkLetters.split(', ') : []);
  return {
    seed,
    tides,
    totals,
    topTides,
    bestRun: chain.bestWords,
    bestChain: chain.best,
    totalSunk: totals.sunk,
    // The receipt shows a count and a total, never the full letter list:
    // 178 sunk letters as one line overflowed the receipt panel (04/12).
    // The letters themselves are on the rack frames (cover / hard).
    sunkLine: totals.sunk > 0
      ? `SUNK ACROSS 7 TIDES: ${sunkLettersAll.length} letters lost to the sea (-${totals.sunk})`
      : 'NOTHING SANK — every letter was played or banked',
    moments,
    grabs,
    chainBreaks: chain.broken,
  };
}

/** Snapshot a staged moment: the exact state a screenshot is drawn from.
 *  For the hard frame, `ropeWords`/`ropeMult` override the chain with the
 *  rope that snapped (the words before the breaking word), and
 *  `brokeOverride` is the play-break reason — the rope and the reason must
 *  belong to the same break, not to a later sink-break. */
function captureMoment(tide, chain, score, ti, plays, which, ropeWords, ropeMult, brokeOverride) {
  const rack = rackSnapshot(tide);
  const sinkingRares = rack.filter((t) => isRare(t.letter) && t.sink > 0.4)
    .sort((a, b) => b.value - a.value);
  const lastPlay = plays.length > 0 ? plays[plays.length - 1] : null;
  // The word the player is about to type next (best candidate right now).
  const sinkingSet = new Set(sinkingRares.map((t) => t.letter));
  const next = candidates(tide.rackLetters(), chain, tideMultiplier(ti), false, sinkingSet, null, false, urgentSet(tide))[0];
  const snapped = chain.snapped && chain.broken.length > 0;
  return {
    tide: ti + 1,
    kind: tideKindName(ti),
    clockLeft: Math.round(tide.clockLeft),
    score,
    chain: {
      words: ropeWords || chain.words.slice(),
      mult: ropeMult || chain.mult,
      link: chain.link,
      broke: brokeOverride || (snapped ? chain.broken[chain.broken.length - 1].reason : null),
    },
    rack,
    counts: tide.counts(GRAB_WINDOW),
    sunkThisTide: tide.sunkLog.slice(),
    sunkLost: tide.sunkLost,
    typed: which === 'cover' && next ? next.word : '',
    lastPlay,
    grab: sinkingRares.length > 0 ? { letter: sinkingRares[0].letter, value: sinkingRares[0].value } : null,
    rareSinking: sinkingRares.length,
    raftTilt: which === 'cover' ? 0.06 : 0.12,
  };
}

// ------------------------------------------------------------------
// Seed search + verification + simlog write.
// ------------------------------------------------------------------

/** The story beats a seed must produce, or it is rejected. */
function checkBeats(game) {
  const problems = [];
  const c = game.moments.cover;
  const h = game.moments.hard;
  const t6 = game.tides[5];
  if (!c) problems.push('no cover moment');
  if (!h) problems.push('no hard moment');
  if (c) {
    if (c.clockLeft !== 7) problems.push(`cover clock ${c.clockLeft} (want 7)`);
    if (c.chain.mult < 5) problems.push(`cover chain x${c.chain.mult} (want >= 5)`);
    if (c.rareSinking < 3) problems.push(`cover rare letters sinking ${c.rareSinking} (want >= 3)`);
    if (!c.grab) problems.push('cover has no grab choice');
  }
  if (h) {
    if (h.clockLeft !== 4) problems.push(`hard clock ${h.clockLeft} (want 4)`);
    if (!t6.breakReason) problems.push('tide 6 never broke its chain');
    if (!t6.playBreakReason) problems.push('tide 6 never broke by playing a non-sharing word');
    if (!h.chain.broke) problems.push('hard frame does not show a broken chain');
    const sunk = t6.sunkLetters.split(', ').filter(Boolean);
    if (!sunk.includes('Q') || !sunk.includes('J')) problems.push(`tide 6 sunk [${t6.sunkLetters}] (want Q and J)`);
    if (t6.sunk < 550) problems.push(`tide 6 sunk -${t6.sunk} (want >= 550)`);
  }
  // No DOUBLE may ever claw back in the staged game.
  for (let i = 0; i < game.tides.length - 1; i += 1) {
    if (game.tides[i].decision === 'DOUBLE' && game.tides[i + 1].raw < 100) {
      problems.push(`tide ${i + 1} DOUBLE would claw back (next raw ${game.tides[i + 1].raw})`);
    }
  }
  return problems;
}

function main() {
  // Debug: SIM_DEBUG_SEED=7 node sim.mjs — play one seed and print every
  // tide's plays, sinks and breaks, even when the beats fail.
  if (process.env.SIM_DEBUG_SEED) {
    const seed = Number(process.env.SIM_DEBUG_SEED);
    const g = playGame(seed);
    if (!g) { console.log('seed', seed, 'returned null'); return; }
    for (const t of g.tides) {
      console.log(`Tide ${t.tide} [${t.kind}] words=${t.words} raw=${t.raw} sunk=-${t.sunk} banked=${t.banked} decision=${t.decision}`);
      console.log('  plays:', t.plays.map((p) => `${p.word}(${p.chain}x${p.mult}=${p.score})`).join(' '));
      console.log('  sunk:', t.sunkLetters);
      if (t.breakReason) console.log('  BREAK:', t.breakReason);
    }
    console.log('cover:', JSON.stringify(g.moments.cover && { clock: g.moments.cover.clockLeft, chain: g.moments.cover.chain, rares: g.moments.cover.rareSinking, grab: g.moments.cover.grab, typed: g.moments.cover.typed }));
    console.log('hard:', JSON.stringify(g.moments.hard && { clock: g.moments.hard.clockLeft, chain: g.moments.hard.chain, sunk: g.moments.hard.sunkLost }));
    console.log('totals:', g.totals, 'bestRun:', g.bestRun.join(' -> '));
    return;
  }

  // Sink-speed verification, straight from the code: the three tide kinds
  // really do change the sink clock AND the multiplier.
  const sinkCheck = [];
  for (let i = 0; i < 7; i += 1) {
    sinkCheck.push(`${tideKindName(i)} ${sinkSecondsFor('A', i)}/${sinkSecondsFor('T', i)}/${sinkSecondsFor('Q', i)}s x${tideMultiplier(i)}`);
  }
  console.log('TIDE KINDS (vowel/consonant/rare sink seconds, score multiplier):');
  console.log('  ' + sinkCheck.join('  |  '));
  const expect = ['CALM 20/12/6s x1', 'CALM 20/12/6s x1', 'ROUGH 14/9/4s x1.5', 'ROUGH 14/9/4s x1.5', 'ROUGH 14/9/4s x1.5', 'STORM 10/6/3s x2', 'STORM 10/6/3s x2'];
  for (let i = 0; i < 7; i += 1) {
    if (sinkCheck[i] !== expect[i]) throw new Error(`tide kind mismatch at ${i + 1}: ${sinkCheck[i]}`);
  }
  console.log('  -> sink times + multipliers verified in code.');

  // DOUBLE clawback, unit-tested: a doubled tide loses its extra when the
  // next tide scores under 100.
  const claw = settleTide({ raw: 500, sunkLost: 0, decision: 'DOUBLE', pendingDouble: 0, nextTideRaw: undefined });
  const clawTest = settleTide({ raw: 87, sunkLost: 0, decision: 'BANK', pendingDouble: claw.banked - claw.tideScore, nextTideRaw: 87 });
  if (clawTest.clawback !== 500) throw new Error(`clawback wrong: ${clawTest.clawback}`);
  console.log('DOUBLE clawback unit test: PASS (doubled +500, next tide 87 < 100 -> clawback 500).');

  // Seed search from the fixed shot seed.
  let game = null;
  let tried = 0;
  for (let seed = SHOT_SEED; seed < SHOT_SEED + 200; seed += 1) {
    tried += 1;
    let g;
    try {
      g = playGame(seed);
    } catch (e) {
      console.log(`  seed ${seed}: REJECT (${e.message})`);
      continue;
    }
    if (!g) { console.log(`  seed ${seed}: REJECT (no staged moments)`); continue; }
    const problems = checkBeats(g);
    if (problems.length > 0) {
      console.log(`  seed ${seed}: REJECT (${problems.join('; ')})`);
      continue;
    }
    game = g;
    console.log(`  seed ${seed}: ACCEPT — all story beats real. (${tried} seeds tried)`);
    break;
  }
  if (!game) throw new Error('no seed in 200 produced all story beats');

  // Stage the hard frame's tide-end panel on the captured moment: tide 6
  // ends with SWAP, and the frame shows that panel 4 seconds early.
  game.moments.hard.decision = {
    options: ['BANK', 'DOUBLE', 'SWAP'],
    chosen: 'SWAP',
    note: game.tides[5].decisionNote,
  };

  // Write the sim log the screenshots are drawn from.
  const simlog = {
    seed: game.seed,
    wordCount: WORDS.length,
    tides: game.tides.map((t) => ({
      tide: t.tide, name: t.name, kind: t.kind, words: t.words, raw: t.raw,
      sunk: t.sunk, sunkLetters: t.sunkLetters, decision: t.decision,
      decisionNote: t.decisionNote, banked: t.banked, plays: t.plays, breakReason: t.breakReason, playBreakReason: t.playBreakReason,
    })),
    totals: game.totals,
    topTides: game.topTides,
    bestRun: game.bestRun,
    bestChain: game.bestChain,
    totalSunk: game.totalSunk,
    sunkLine: game.sunkLine,
    moments: game.moments,
  };
  const out = `// simlog.js — GENERATED by sim.mjs (seed ${game.seed}). Do not hand-edit:\n// every number here was produced by the real WORDTIDE scorer over a full\n// 7-tide game. Re-run \`node sim.mjs\` to regenerate.\nexport const SIMLOG = ${JSON.stringify(simlog, null, 2)};\n`;
  writeFileSync(new URL('./game/src/simlog.js', import.meta.url), out);

  // ---------------------------------------------------------- report ----
  console.log('\n=== WORDTIDE v1.5 SIMULATION — seed', game.seed, '===');
  console.log('Dictionary:', WORDS.length, 'words (title number must match).');
  console.log('Grabs used:', game.grabs, '| Chain breaks:', game.chainBreaks.length);
  for (const t of game.tides) {
    console.log(`Tide ${t.tide} ${t.name} [${t.kind}] words=${t.words} raw=${t.raw} sunk=-${t.sunk} (${t.sunkLetters || 'none'}) ${t.decision} -> banked=${t.banked}`);
    for (const p of t.plays) {
      console.log(`    ${p.word} ${p.base} x ${p.len} x ${p.chain}${p.mult === 1 ? '' : ' x ' + p.mult} = ${p.score}${p.broke ? '  BROKE: ' + p.broke : ''}`);
    }
    if (t.breakReason) console.log(`    BREAK: ${t.breakReason}`);
  }
  const tot = game.totals;
  console.log(`TOTALS: words=${tot.words} raw=${tot.raw} sunk=-${tot.sunk} banked=${tot.banked}`);
  console.log(`SELF-ADD CHECK: sum(banked) = ${game.tides.map((t) => t.banked).join(' + ')} = ${tot.banked}  (TOTAL ${tot.banked})`);
  console.log(`SELF-ADD CHECK: sum(raw) = ${game.tides.map((t) => t.raw).join(' + ')} = ${tot.raw}`);
  console.log(`SELF-ADD CHECK: sum(sunk) = ${game.tides.map((t) => t.sunk).join(' + ')} = ${tot.sunk}`);
  console.log('TOP 5 TIDES:', game.topTides.map((x) => `T${x.tide} ${x.name} ${x.points}`).join(' | '));
  console.log('BEST RUN:', game.bestRun.join(' -> '), `(chain x${game.bestChain})`);
  console.log('COVER:', `tide ${game.moments.cover.tide} ${game.moments.cover.kind} clock ${game.moments.cover.clockLeft}s chain x${game.moments.cover.chain.mult} rares sinking ${game.moments.cover.rareSinking} grab ${game.moments.cover.grab ? game.moments.cover.grab.letter + ' +' + game.moments.cover.grab.value : 'none'} typed "${game.moments.cover.typed}"`);
  console.log('HARD:', `tide ${game.moments.hard.tide} ${game.moments.hard.kind} clock ${game.moments.hard.clockLeft}s sunk -${game.moments.hard.sunkLost} [${game.moments.hard.sunkThisTide.map((s) => s.letter).join(', ')}] broke: ${game.moments.hard.chain.broke}`);
  console.log('SIMLOG WRITTEN: game/src/simlog.js');
}

main();

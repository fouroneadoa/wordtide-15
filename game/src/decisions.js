// decisions.js — the priced decisions: BANK / DOUBLE / SWAP at the end of
// every tide, and GRAB / LET IT SINK whenever a rare letter is going under.
// Pure logic, no DOM. Written fresh for WORDTIDE v1.5.
//
// Every decision has a price printed on its button and really charged:
//   BANK   — take the tide's score safe, no price, no risk.
//   DOUBLE — bank twice the tide's score; but if the NEXT tide scores under
//            100, the doubled half is lost (the tide "took it back").
//   SWAP   — pay 50, trade the 3 most-sunk letters for 3 fresh ones next tide.
//   GRAB   — a rare letter is sinking: play a word with it NOW for its value,
//            at the cost of 5 seconds of tide clock.
//   SINK   — let the rare letter go under: its value is lost from the tide.
// A decision that costs nothing is not a decision — that is the lesson of v1.
import { GRAB_CLOCK_COST, DOUBLE_FLOOR } from './config.js';

/**
 * Settle one tide. `raw` is the sum of the word scores, `sunkLost` the value
 * sunk letters took away, `decision` is BANK/DOUBLE/SWAP.
 * Returns { raw, sunkLost, decision, banked, note } — banked is what the
 * tide is worth on the receipt, note is the one-line explanation shown
 * under the tide table.
 */
export function settleTide({ raw, sunkLost, decision, pendingDouble, nextTideRaw }) {
  // No floor at zero: a tide that loses more to the sea than it scores
  // scores NEGATIVE, and the receipt shows it. Clamping to zero would
  // break the one rule the receipt lives by — the banked column must sum
  // to the total, and the live score must equal that sum exactly.
  const tideScore = raw - sunkLost;
  let banked = tideScore;
  let note = '';
  if (decision === 'DOUBLE') {
    banked = tideScore * 2;
    note = `DOUBLE x2: ${tideScore} -> ${banked} — keep it only if next tide scores ${DOUBLE_FLOOR}+`;
  } else if (decision === 'SWAP') {
    banked = tideScore - 50;
    note = `SWAP -50: ${tideScore} -> ${banked} — 3 fresh letters wash in next tide`;
  } else {
    note = `BANK: ${tideScore} taken safe`;
  }
  // A doubled tide from before: if this tide scored under the floor, the
  // doubled half is clawed back. The caller passes pendingDouble (the
  // doubled amount at risk) and this tide's raw score.
  let clawback = 0;
  if (pendingDouble > 0 && nextTideRaw !== undefined && nextTideRaw < DOUBLE_FLOOR) {
    clawback = pendingDouble;
    note += ` | last tide's DOUBLE lost: next tide only ${nextTideRaw}, -${clawback}`;
  }
  return { raw, sunkLost, decision, banked, clawback, note, tideScore };
}

/**
 * The GRAB choice: a rare letter is sinking and a word using it is on the
 * rack. Playing that word costs 5 seconds of clock (the grab is rushed)
 * and the word scores normally — the letter's value is saved, not lost.
 * Returns the clock cost and the saved value for the log line.
 */
export function grabChoice(letterValue, wordScore) {
  return {
    clockCost: GRAB_CLOCK_COST,
    saved: letterValue,
    log: `GRAB ${letterValue} — saved from the tide for ${wordScore}, clock -${GRAB_CLOCK_COST}s`,
  };
}

/**
 * The SINK choice: let the rare letter go under. Its value is lost from
 * the tide score, and the log says so in plain words.
 */
export function sinkChoice(letter, value) {
  return { lost: value, log: `LET ${letter} SINK — -${value} lost` };
}

/** The two priced buttons shown on the rack while a rare letter sinks. */
export function grabButtons(letter, value) {
  return [
    { id: 'grab', label: `GRAB ${letter} +${value} (-${GRAB_CLOCK_COST}s clock)`, price: -GRAB_CLOCK_COST },
    { id: 'sink', label: `LET IT SINK (-${value} lost)`, price: -value },
  ];
}

// chain.js — the word chain: validation, scoring, and the link letter.
// Pure logic, no DOM. Written fresh for WORDTIDE v1.5.
//
// The chain is the spine of the game: every word after the first must share
// at least one letter with the word before it. Each linked word raises the
// chain multiplier by one, so the score of a word is
//   (sum of letter values) x (word length) x (chain) x (tide multiplier).
// The chain is drawn as a tide-rope on screen — a physical object, not a
// text line — and when the letter that links the chain sinks, the rope
// snaps: the chain resets to x1 and the game says why.
import { isWord, wordBaseValue } from './words.js';
import { MIN_WORD, MAX_WORD } from './config.js';

/**
 * The chain across the whole game. `words` is the played chain in order,
 * `link` is the letter that links the last two words (the first letter they
 * share), `mult` is the current multiplier (1 + words played in this chain
 * minus 1 — the first word plays at x1, each linked word adds one).
 */
export class Chain {
  constructor() {
    this.words = [];
    this.link = null; // the letter the last two words share
    this.mult = 1;
    this.best = 0; // longest chain reached this game
    this.bestWords = []; // the words of that longest chain, as played
    this.snapped = false; // true while the rope is currently broken
    this.broken = []; // { at, reason } — every time the rope snapped
  }

  /**
   * A new tide starts a new rope: the chain resets to x1, but the game's
   * best chain (best / bestWords) and the break history survive — the
   * receipt's BEST RUN is the longest chain of the whole game. Without
   * this reset the chain would grow across 7 tides and the scores would
   * explode past anything a player could read.
   */
  reset() {
    this.words = [];
    this.link = null;
    this.mult = 1;
    this.snapped = false;
  }

  /** First letter the two words share (upper-case), or null. */
  static sharedLetter(a, b) {
    for (const ch of a) if (b.includes(ch)) return ch;
    return null;
  }

  /** True when this word may follow the chain (shares a letter, or first). */
  canFollow(word) {
    if (this.words.length === 0) return true;
    return Chain.sharedLetter(this.words[this.words.length - 1], word) !== null;
  }

  /**
   * Validate a word against the dictionary and the rack letters given.
   * Returns { ok, reason } — reason names the exact failure for feedback.
   */
  static validate(word, rackLetters) {
    const w = (word || '').toUpperCase();
    if (w.length < MIN_WORD) return { ok: false, reason: `too short — ${MIN_WORD} letters or more` };
    if (w.length > MAX_WORD) return { ok: false, reason: `too long — ${MAX_WORD} letters at most` };
    if (!isWord(w)) return { ok: false, reason: `${w} is not in the book` };
    const pool = rackLetters.split('');
    for (const ch of w) {
      const i = pool.indexOf(ch);
      if (i === -1) return { ok: false, reason: `no ${ch} on the rack` };
      pool.splice(i, 1);
    }
    return { ok: true, reason: '' };
  }

  /**
   * Play a word that has already passed validate(). A word that shares no
   * letter with the last one is still playable — but the rope snaps first:
   * the chain restarts from this word at x1, and the break reason comes
   * back in the scoring line so the screen can say why.
   * Returns { word, base, len, chain, mult, score, broke }.
   * The formula is printed on screen for every word, exactly as computed.
   */
  play(word, tideMult) {
    const w = word.toUpperCase();
    let broke = null;
    const prev = this.words.length === 0 ? null : this.words[this.words.length - 1];
    if (prev !== null) {
      const shared = Chain.sharedLetter(prev, w);
      if (shared === null) {
        broke = this.breakWith(w);
      } else {
        this.link = shared;
        this.mult += 1;
      }
    }
    if (this.words.length === 0) {
      this.link = null;
      this.mult = 1;
    }
    this.words.push(w);
    this.snapped = broke !== null;
    if (this.mult > this.best) {
      this.best = this.mult;
      this.bestWords = this.words.slice();
    }
    const base = wordBaseValue(w);
    const exact = base * w.length * this.mult * tideMult;
    // ROUGH tides multiply by 1.5: the sim scripts words so this is always
    // an integer (and asserts it); the round is only a safety net.
    const score = Math.round(exact);
    return { word: w, base, len: w.length, chain: this.mult, mult: tideMult, score, broke, exact, link: this.link };
  }

  /**
   * A letter sank. If it was the link letter — the one holding the rope
   * together — AND it was the last tile of that letter on the rack, the
   * chain snaps back to x1. Returns the break reason, or null when the
   * chain holds. The caller shows the reason on screen, and passes the
   * rack's letters after the sink.
   *
   * The "last tile" matters: a rack often holds two or three tiles of the
   * link letter, and breaking the chain on ANY of them would snap the rope
   * after nearly every word — no chain could ever reach x5. The rope is
   * tied to the letter, and it holds while any tile of that letter still
   * floats; it snaps when the last one goes under.
   */
  noteSunk(letter, rackLetters) {
    if (this.words.length < 2 || this.link === null) return null;
    if (letter !== this.link) return null;
    if (rackLetters && rackLetters.includes(letter)) return null;
    const prev = this.words[this.words.length - 1];
    const reason = `${letter} sank — the link to ${prev} is gone, chain back to x1`;
    this.broken.push({ at: this.words.length, reason });
    this.words = [prev];
    this.link = null;
    this.mult = 1;
    this.snapped = true;
    return reason;
  }

  /**
   * A word that shares no letter with the last one. The rope snaps: the
   * chain restarts from this word at x1. Returns the break reason.
   */
  breakWith(word) {
    const prev = this.words.length === 0 ? '' : this.words[this.words.length - 1];
    const reason = `${word} shares no letter with ${prev} — chain broken, back to x1`;
    this.broken.push({ at: this.words.length, reason });
    this.words = [];
    this.link = null;
    this.mult = 1;
    return reason;
  }

  /** The chain as a rope: the words joined in order. */
  get rope() {
    return this.words.join(' -> ');
  }
}

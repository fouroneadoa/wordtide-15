// tide.js — the tide itself: the rack, the sink clock, the three tide kinds.
// Pure logic, no DOM: the browser game and the simulation both drive it.
// Written fresh for WORDTIDE v1.5.
//
// A tide is 45 seconds. The rack holds 12 letter buoys floating on the
// water. Every buoy has a sink timer set by its weight and by the tide kind:
// vowels float longest, rare letters (J/Q/X/Z) sink in seconds. When a
// timer runs out the buoy goes under — and its value is SUBTRACTED from the
// tide score (v1.5 fix #1: sinking costs). Letters still afloat when the
// tide ends simply drift away with it; they are not charged.
import { weightedPick } from './random.js';
import { drawWeight, isRare, isVowel, letterValue } from './words.js';
import { TIDE_KINDS, TIDE_SECONDS, RACK_SIZE } from './config.js';

/** All 26 letters, for the rack draw. */
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

/** Seconds a letter of this kind stays afloat in this tide kind. */
export function sinkSecondsFor(letter, kindIndex) {
  const kind = TIDE_KINDS[kindIndex];
  if (isRare(letter)) return kind.sink.rare;
  if (isVowel(letter)) return kind.sink.vowel;
  return kind.sink.consonant;
}

/** Score multiplier of this tide kind (CALM x1, ROUGH x1.5, STORM x2). */
export function tideMultiplier(kindIndex) {
  return TIDE_KINDS[kindIndex].mult;
}

/** Name of this tide kind: CALM, ROUGH or STORM. */
export function tideKindName(kindIndex) {
  return TIDE_KINDS[kindIndex].name;
}

/** Draw one fresh letter from a given set, weighted by kind (storm tides
 *  wash in more rare letters — rareBoost is part of the kind, not a label). */
export function drawFrom(rng, letters, kindIndex) {
  const kind = TIDE_KINDS[kindIndex];
  const weights = letters.map((ch) => {
    const base = drawWeight(ch);
    return isRare(ch) ? base * kind.rareBoost : base;
  });
  return weightedPick(rng, letters, weights);
}

/** Draw one fresh letter for the rack, weighted by kind (storm tides wash
 *  in more rare letters — rareBoost is part of the kind, not a label). */
export function drawLetter(rng, kindIndex) {
  return drawFrom(rng, ALPHABET, kindIndex);
}

/**
 * A tide in progress. `now` is seconds since the tide started (0..45).
 * A tile is { letter, value, born, sinkAt, sunk, sunkAt } — born/sinkAt are
 * tide times; a tile drawn mid-tide gets a fresh timer from its born time.
 */
export class Tide {
  constructor(rng, kindIndex) {
    this.rng = rng;
    this.kindIndex = kindIndex;
    this.kind = TIDE_KINDS[kindIndex];
    this.now = 0;
    this.seconds = TIDE_SECONDS;
    this.rack = [];
    this.sunkLog = []; // { letter, value, at } in sink order
    this.sunkLost = 0; // total value lost to sinking this tide
    this.topUps = 0; // low-rack top-ups used this tide (max 1)
    this.dripAt = 5; // the tide brings a fresh letter every 5 seconds
    for (let i = 0; i < RACK_SIZE; i += 1) {
      const tile = this.makeTile(0);
      // Stagger: the opening rack has been floating for different lengths,
      // so its letters sink across the first half of their sink time, not
      // all at once. Without this, every consonant sinks at 12s together
      // and the rack collapses before the player can use it (measured).
      const span = sinkSecondsFor(tile.letter, kindIndex);
      tile.born = -span * rng() * 0.5;
      tile.sinkAt = tile.born + span;
      this.rack.push(tile);
    }
  }

  /**
   * A fresh tile: letter drawn now, sink timer from now. The draw is
   * BALANCED: the rack always keeps at least 4 vowels and never more
   * than 8, or no English word is formable at all — a rack of twelve
   * consonants (measured 04/12: YNTGGFDGNTBW) stalls the game outright,
   * and no sink rule can save it. This is a stated rule of the game.
   */
  makeTile(born) {
    const vowels = this.rack.filter((t) => !t.sunk && isVowel(t.letter)).length;
    let letter;
    if (vowels < 4) {
      letter = drawFrom(this.rng, ['A', 'E', 'I', 'O', 'U'], this.kindIndex);
    } else if (vowels > 8) {
      letter = drawFrom(this.rng, ALPHABET.filter((ch) => !isVowel(ch)), this.kindIndex);
    } else {
      letter = drawLetter(this.rng, this.kindIndex);
    }
    return {
      letter,
      value: letterValue(letter),
      born,
      sinkAt: born + sinkSecondsFor(letter, this.kindIndex),
      sunk: false,
      sunkAt: null,
    };
  }

  /** Seconds left on the tide clock. */
  get clockLeft() {
    return Math.max(0, this.seconds - this.now);
  }

  /** Tiles still floating (not sunk, not played). */
  get afloat() {
    return this.rack.filter((t) => !t.sunk);
  }

  /** Tiles in their last 3 seconds — grabbable rare ones show the buttons. */
  sinkingSoon(windowSeconds) {
    return this.afloat.filter((t) => t.sinkAt - this.now <= windowSeconds);
  }

  /**
   * Counts for the HUD: afloat / sinking-soon / sunk so far. "Afloat" is
   * the tiles riding high; "sinking" are the ones below the waterline in
   * their last seconds — the two always add up to the 12 on the rack.
   */
  counts(windowSeconds) {
    const afloat = this.afloat;
    const sinking = afloat.filter((t) => t.sinkAt - this.now <= windowSeconds).length;
    return { afloat: afloat.length - sinking, sinking, sunk: this.sunkLog.length };
  }

  /**
   * Advance the clock by dt seconds. Any tile whose timer expires sinks:
   * it leaves the rack, its value is charged to sunkLost, and the event is
   * returned so the game can show it (and break the chain if it was the
   * link letter). Returns the sunk log entries { letter, value, at }.
   */
  tick(dt) {
    this.now = Math.min(this.seconds, this.now + dt);
    const sank = [];
    for (const tile of this.rack) {
      if (!tile.sunk && this.now >= tile.sinkAt) {
        tile.sunk = true;
        tile.sunkAt = tile.sinkAt;
        const entry = { letter: tile.letter, value: tile.value, at: tile.sinkAt };
        this.sunkLog.push(entry);
        this.sunkLost += tile.value;
        sank.push(entry);
      }
    }
    // The tide brings a fresh letter every 5 seconds (up to 12 afloat).
    // This is a stated rule of the game — it keeps the rack alive between
    // words. It does NOT refund sunk letters: their value is already lost.
    while (this.now >= this.dripAt && this.dripAt <= this.seconds) {
      if (this.afloat.length < RACK_SIZE) this.rack.push(this.makeTile(this.now));
      this.dripAt += 5;
    }
    // Sunk tiles leave the rack and are NOT replaced: the rack shrinks as
    // the tide takes its letters. Only played letters are refilled
    // (consume()). That is what makes sinking cost — a letter you let go
    // is a letter you never get back this tide.
    if (sank.length > 0) {
      this.rack = this.rack.filter((t) => !t.sunk);
      // The tide never leaves you with nothing to play: once per tide,
      // when the rack runs below 4 letters, fresh ones wash in (up to 6).
      // Capped at once — an uncapped top-up would quietly refill the
      // rack forever and the sunk cost would stop meaning anything.
      if (this.rack.length < 4 && this.topUps < 1) {
        this.topUps += 1;
        while (this.rack.length < 6) this.rack.push(this.makeTile(this.now));
      }
    }
    return sank;
  }

  /**
   * Play a word: remove one tile per letter from the rack (the letters the
   * word uses), then wash fresh tiles in to refill the rack. The caller
   * must have validated the word against the rack first (chain.js does).
   * Returns the tiles that were played.
   */
  consume(word) {
    const used = [];
    for (const ch of word) {
      const index = this.rack.findIndex((t) => !t.sunk && t.letter === ch);
      if (index === -1) throw new Error(`rack has no ${ch} for ${word}`);
      used.push(this.rack.splice(index, 1)[0]);
    }
    while (this.rack.length < RACK_SIZE) this.rack.push(this.makeTile(this.now));
    return used;
  }

  /** The rack's letters, afloat only, as a string (for debugging / tests). */
  rackLetters() {
    return this.afloat.map((t) => t.letter).join('');
  }

  /**
   * Retie a letter to the rope: every afloat tile of this letter gets a
   * fresh sink timer from now. Playing a word reties its link letter —
   * the rope holds that letter up — so the chain only snaps when the
   * player stalls and lets the link letter's time run out. Without this,
   * the link letter's tiles sink between ordinary plays and no chain can
   * ever reach x5 (measured 04/12).
   */
  refreshLetter(letter) {
    for (const tile of this.rack) {
      if (!tile.sunk && tile.letter === letter) {
        tile.sinkAt = this.now + sinkSecondsFor(letter, this.kindIndex);
      }
    }
  }
}

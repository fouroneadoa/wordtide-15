// random.js — a tiny seeded RNG (mulberry32) so every staged game is
// byte-identical every run, and the live game can be re-seeded per play.
// Written fresh for WORDTIDE v1.5; no library, no Math.random in game code.

/** Make a deterministic RNG from an integer seed. */
export function makeRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, n). */
export function intBelow(rng, n) {
  return Math.floor(rng() * n);
}

/** Pick one item from an array with weights (weights[i] > 0). */
export function weightedPick(rng, items, weights) {
  let total = 0;
  for (const w of weights) total += w;
  let roll = rng() * total;
  for (let i = 0; i < items.length; i += 1) {
    roll -= weights[i];
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
}

/** Fisher-Yates shuffle, in place, driven by the seeded RNG. */
export function shuffle(rng, arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = intBelow(rng, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

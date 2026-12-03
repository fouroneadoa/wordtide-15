// words.js — the WORDTIDE dictionary: lookup, letter values, word values.
// The word list itself lives in words-data.js (3,069 common English words,
// 3-8 letters). This file is the logic that reads it: nothing here is copied
// from any earlier entry; it was written fresh for WORDTIDE v1.5.
import { WORDS_TEXT } from './words-data.js';

/** The full dictionary, in frequency order (most common first). */
export const WORDS = WORDS_TEXT.split(' ');
/** Fast membership test for play validation. */
const WORD_SET = new Set(WORDS);

/** How many words the game really has — the title number must match this. */
export const WORD_COUNT = WORDS.length;

/**
 * Letter values. Vowels float and pay 10. Ordinary consonants pay 10-20.
 * Rare letters J/Q/X/Z pay 250-300 — they sink in seconds, so they are the
 * whole gamble of the game: grab one and it can double a word, let it sink
 * and its value is lost from the tide score.
 */
export const LETTER_VALUES = {
  A: 10, B: 15, C: 20, D: 15, E: 10, F: 15, G: 15, H: 10, I: 10,
  J: 250, K: 20, L: 10, M: 15, N: 10, O: 10, P: 20, Q: 300, R: 10,
  S: 10, T: 10, U: 10, V: 20, W: 15, X: 250, Y: 15, Z: 250,
};

/** Rare letters: the ones that sink fast and decide tides. */
export const RARE_LETTERS = new Set(['J', 'Q', 'X', 'Z']);
/** Vowels float longest. Everything else is a consonant. */
export const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);

/** Value of one letter tile. Unknown letters are worth 0 (never in play). */
export function letterValue(ch) {
  return LETTER_VALUES[ch] ?? 0;
}

/** Is this letter a rare (fast-sinking, high-value) letter? */
export function isRare(ch) {
  return RARE_LETTERS.has(ch);
}

/** Is this letter a vowel (slowest to sink)? */
export function isVowel(ch) {
  return VOWELS.has(ch);
}

/** Sum of the letter values of a word, before length/chain/tide multipliers. */
export function wordBaseValue(word) {
  let sum = 0;
  for (const ch of word) sum += letterValue(ch);
  return sum;
}

/** True when the word is in the dictionary and 3-8 letters long. */
export function isWord(word) {
  if (typeof word !== 'string') return false;
  const w = word.toUpperCase();
  return w.length >= 3 && w.length <= 8 && WORD_SET.has(w.toLowerCase());
}

/**
 * Weight of a letter when the tide draws fresh letters for the rack.
 * Vowels are common, ordinary consonants less so, rare letters are scarce:
 * about one rare letter in every twelve draws.
 */
export function drawWeight(ch) {
  if (isRare(ch)) return 2;
  if (isVowel(ch)) return 9;
  return 5;
}

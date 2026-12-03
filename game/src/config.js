// config.js — every tuned number in WORDTIDE v1.5, in one place.
// Nothing here is copied from an earlier entry: these numbers were chosen
// for this build from the v1.5 brief (sinking must cost, tide kinds must be
// real, rare letters must matter every tide).

/** Canvas size for the game and for every screenshot. */
export const VIEW = { width: 1280, height: 480 };

/** Fixed seed for the staged screenshots (seed 7, as in v1). */
export const SHOT_SEED = 7;

/** A game is 7 tides of 45 seconds each. */
export const TIDE_COUNT = 7;
export const TIDE_SECONDS = 45;

/** Letters on the rack at any moment. */
export const RACK_SIZE = 12;

/** Words must be 3-8 letters (the dictionary's own range). */
export const MIN_WORD = 3;
export const MAX_WORD = 8;

/**
 * The three real tide kinds. Each one changes the sink clock AND the score
 * multiplier AND how often rare letters wash in — the kind is a mechanic,
 * not a label. Tides 1-2 are CALM, 3-5 ROUGH, 6-7 STORM.
 */
export const TIDE_KINDS = [
  { name: 'CALM',  sink: { vowel: 20, consonant: 12, rare: 6 }, mult: 1,   rareBoost: 1 },
  { name: 'CALM',  sink: { vowel: 20, consonant: 12, rare: 6 }, mult: 1,   rareBoost: 1 },
  { name: 'ROUGH', sink: { vowel: 14, consonant: 9,  rare: 4 }, mult: 1.5, rareBoost: 1.5 },
  { name: 'ROUGH', sink: { vowel: 14, consonant: 9,  rare: 4 }, mult: 1.5, rareBoost: 1.5 },
  { name: 'ROUGH', sink: { vowel: 14, consonant: 9,  rare: 4 }, mult: 1.5, rareBoost: 1.5 },
  { name: 'STORM', sink: { vowel: 10, consonant: 6,  rare: 3 }, mult: 2,   rareBoost: 3 },
  { name: 'STORM', sink: { vowel: 10, consonant: 6,  rare: 3 }, mult: 2,   rareBoost: 3 },
];

/** Tide names for the TIDE LOG — each tide is a place on the shore. */
export const TIDE_NAMES = [
  'First Light', 'The Swell', 'Crosscurrent', 'The Surge',
  'Whitecaps', 'The Flood', 'Storm Tide',
];

/**
 * The three priced decisions at the end of every tide. The price is printed
 * on the button and really charged.
 */
export const DECISIONS = {
  BANK:   { label: 'BANK',   price: 0,   note: 'Take the tide safe' },
  DOUBLE: { label: 'DOUBLE', price: 0,   note: 'Double this tide — lose it if next tide is under 100' },
  SWAP:   { label: 'SWAP',   price: -50, note: 'Trade 3 sunk letters for 3 fresh ones' },
};

/** Grabbing a sinking rare letter costs 5 seconds of tide clock. */
export const GRAB_CLOCK_COST = 5;
/** A rare letter counts as "sinking" (grabbable) in its last 3 seconds. */
export const GRAB_WINDOW = 3;

/** A doubled tide is lost when the next tide scores under this. */
export const DOUBLE_FLOOR = 100;

/** Colours: a storm dusk sea — deep indigo sky, burnt-orange horizon,
 *  teal water, warm wood for the buoys, gold for the score. */
export const COLORS = {
  skyTop: '#1b1440',
  skyMid: '#3a2a63',
  horizon: '#e07b39',
  seaDeep: '#0a3a44',
  seaMid: '#0f5a66',
  seaLight: '#1899a8',
  foam: '#d8f4f0',
  wood: '#c98f4e',
  woodDark: '#8a5a28',
  rope: '#a97a45',
  cream: '#f5ecd7',
  ink: '#101827',
  gold: '#f2c14e',
  green: '#3fae6a',
  red: '#e05252',
  pink: '#ff7fa5',
  panel: 'rgba(8, 20, 32, 0.82)',
  panelLine: '#2e5a6b',
};

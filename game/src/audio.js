// audio.js — tiny WebAudio bleeps for the live game: a soft plip when a
// word lands, a low gurgle when a letter sinks, a bell when a tide banks.
// Everything is guarded: no audio context is created until the player
// first interacts, and a failed context never breaks the game.
// Written fresh for WORDTIDE v1.5; no assets, no files.

let ctx = null;

/** Create (or reuse) the audio context, only after a user gesture. */
export function ensureAudio() {
  if (ctx) return ctx;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  } catch (e) {
    ctx = null;
  }
  return ctx;
}

/** One short tone: frequency in Hz, seconds long, 'sine'|'triangle'. */
function blip(freq, seconds, type = 'sine', when = 0) {
  const ac = ensureAudio();
  if (!ac) return;
  try {
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ac.currentTime + when);
    gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + when + seconds);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(ac.currentTime + when);
    osc.stop(ac.currentTime + when + seconds + 0.02);
  } catch (e) {
    /* audio is decoration — never break the game */
  }
}

/** A word landed: two rising plips. */
export function soundWord() {
  blip(660, 0.12);
  blip(880, 0.16, 'sine', 0.09);
}

/** A letter sank: a low falling gurgle. */
export function soundSink() {
  blip(220, 0.25, 'triangle');
  blip(150, 0.3, 'triangle', 0.08);
}

/** A tide banked: a small bell. */
export function soundBank() {
  blip(1046, 0.2);
  blip(1318, 0.3, 'sine', 0.1);
}

/** The chain broke: a dull thud. */
export function soundBreak() {
  blip(110, 0.3, 'triangle');
}

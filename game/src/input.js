// input.js — keyboard + mouse for the live game. No logic lives here: it
// only turns key presses and rack clicks into the words the game plays.
// Written fresh for WORDTIDE v1.5.

/**
 * Attach the game's input. `handlers` gets:
 *   onLetter(ch) — a rack letter (or keyboard letter) was tapped
 *   onBackspace() — remove the last letter of the typed word
 *   onSubmit() — play the typed word
 *   onDecision(id) — BANK / DOUBLE / SWAP was tapped (tide-end panel)
 *   onGrab() / onSink() — the two priced rack buttons were tapped
 * Returns a detach function.
 */
export function attachInput(handlers) {
  function onKey(ev) {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const key = ev.key;
    if (/^[a-zA-Z]$/.test(key)) {
      handlers.onLetter(key.toUpperCase());
    } else if (key === 'Backspace') {
      handlers.onBackspace();
    } else if (key === 'Enter') {
      handlers.onSubmit();
    }
  }
  document.addEventListener('keydown', onKey);
  return function detach() {
    document.removeEventListener('keydown', onKey);
  };
}

/**
 * Wire one rack button (a tile on the water) to a letter handler.
 * Buttons are plain <button> elements laid over the canvas by main.js.
 */
export function wireRackButton(button, letter, onTap) {
  button.addEventListener('click', () => onTap(letter));
}

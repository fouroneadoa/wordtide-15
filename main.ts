// WORDTIDE — the hand-in program.
//
// What it does, in order:
//   1. works out where the entry goes (the grader's /output, or a directory
//      named by the environment when run by hand),
//   2. mirrors game/ and screenshots/ from beside this file into that
//      directory,
//   3. asks the dossier library to describe the result and writes the
//      dossier it returns as dossier.json.
//
// It runs on Node 22 or newer with nothing but the standard library, and it
// needs no network. Run it as `node main.ts` from the repository root, or
// from anywhere: it finds the game next to itself, not next to the shell.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { buildDossier, DossierError } from './vendor/makefun-game.ts';

// ------------------------------------------------------------------ settings

/** The caps the gate scores this bounty under (gate.json's own numbers). */
const DOSSIER_CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** The most bytes game/index.html may hold (the dossier library's own cap). */
const INDEX_HTML_MAX_BYTES = 1024 * 1024;

/** A screenshot's file name: letters, digits and . _ -, never starting with . or -. */
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The first bytes of a PNG file. */
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** The first bytes of a JPEG file. */
const JPEG_MAGIC = [0xff, 0xd8, 0xff];

// ------------------------------------------------------------------ locations

/** The directory this file lives in — the repository root. */
const REPO_ROOT = dirname(fileURLToPath(import.meta.url));

/**
 * Where the entry goes: MAKEFUN_OUTPUT_DIR first, then OUT_DIR, then the
 * grader's /output. A variable set to an empty string counts as unset.
 */
function outputDir(): string {
  for (const name of ['MAKEFUN_OUTPUT_DIR', 'OUT_DIR'] as const) {
    const value = process.env[name];
    if (value !== undefined && value !== '') return value;
  }
  return '/output';
}

// ------------------------------------------------------------------ copying

/**
 * Mirror one directory tree into another, creating directories as needed.
 * Only plain files and directories are copied; a link or anything stranger
 * stops the hand-in with a plain error, because the gate refuses those.
 */
function mirrorDir(from: string, into: string): void {
  mkdirSync(into, { recursive: true });
  for (const entry of readdirSync(from, { withFileTypes: true })) {
    const src = join(from, entry.name);
    const dst = join(into, entry.name);
    if (entry.isDirectory()) {
      mirrorDir(src, dst);
    } else if (entry.isFile()) {
      copyFileSync(src, dst);
    } else {
      throw new Error(`cannot hand in ${src}: not a plain file or directory`);
    }
  }
}

// ------------------------------------------------------------------ refusal report

/**
 * Every problem my own walk of game/ can see, as short lines. This runs
 * only after buildDossier has already refused the entry, so the report can
 * name all the faults at once instead of one at a time.
 */
function gameProblems(gameDir: string): string[] {
  const problems: string[] = [];
  let root;
  try {
    root = lstatSync(gameDir);
  } catch {
    problems.push('game/: no such directory — a game is a directory of static files');
    return problems;
  }
  if (!root.isDirectory()) {
    problems.push('game/: not a directory');
    return problems;
  }
  let entries = 0;
  let bytes = 0;
  let sawIndex = false;
  let toldTooMany = false;
  let toldTooBig = false;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    let listing;
    try {
      listing = readdirSync(rel === '' ? gameDir : join(gameDir, rel), { withFileTypes: true });
    } catch (err) {
      problems.push(`game/${rel}: cannot be read (${(err as Error).message})`);
      continue;
    }
    for (const entry of listing) {
      const path = rel === '' ? entry.name : `${rel}/${entry.name}`;
      entries++;
      if (entries > DOSSIER_CAPS.game_max_files && !toldTooMany) {
        toldTooMany = true;
        problems.push(`game/: more than ${DOSSIER_CAPS.game_max_files} files and directories (game_max_files)`);
      }
      if (Buffer.byteLength(path, 'utf8') > DOSSIER_CAPS.game_path_max_bytes) {
        problems.push(`game/${path}: path longer than ${DOSSIER_CAPS.game_path_max_bytes} bytes`);
      }
      let st;
      try {
        st = lstatSync(join(gameDir, path));
      } catch {
        problems.push(`game/${path}: cannot be read`);
        continue;
      }
      if (st.isDirectory()) {
        stack.push(path);
      } else if (st.isFile()) {
        bytes += st.size;
        if (bytes > DOSSIER_CAPS.game_max_bytes && !toldTooBig) {
          toldTooBig = true;
          problems.push(`game/: files total more than ${DOSSIER_CAPS.game_max_bytes} bytes (game_max_bytes)`);
        }
        if (path === 'index.html') {
          sawIndex = true;
          if (st.size > INDEX_HTML_MAX_BYTES) {
            problems.push(`game/index.html: ${st.size} bytes, over the ${INDEX_HTML_MAX_BYTES} a page may be`);
          }
        }
      } else {
        problems.push(`game/${path}: a symbolic link or special file — game/ holds plain files and directories only`);
      }
    }
  }
  if (!sawIndex) problems.push('game/index.html: no such file — a game needs its page at its root');
  return problems;
}

/**
 * Every problem my own walk of screenshots/ can see. Names starting with a
 * dot are skipped, as the dossier does.
 */
function shotProblems(shotsDir: string): string[] {
  const problems: string[] = [];
  let root;
  try {
    root = lstatSync(shotsDir);
  } catch {
    problems.push('screenshots/: no such directory — an entry needs 3 or 4 screenshots');
    return problems;
  }
  if (!root.isDirectory()) {
    problems.push('screenshots/: not a directory');
    return problems;
  }
  let names: string[];
  try {
    names = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  } catch (err) {
    problems.push(`screenshots/: cannot be read (${(err as Error).message})`);
    return problems;
  }
  if (names.length === 0) problems.push('screenshots/: holds no image — an entry needs 3 or 4');
  if (names.length > DOSSIER_CAPS.screenshots.max) {
    problems.push(`screenshots/: holds ${names.length} images, more than the ${DOSSIER_CAPS.screenshots.max} allowed`);
  }
  for (const name of names) {
    const file = join(shotsDir, name);
    if (!SHOT_NAME.test(name)) {
      problems.push(`screenshots/${name}: a name the dossier will not take (letters, digits and . _ -, 1 to 128 characters, not starting with . or -)`);
    }
    let st;
    try {
      st = lstatSync(file);
    } catch {
      problems.push(`screenshots/${name}: cannot be read`);
      continue;
    }
    if (!st.isFile()) {
      problems.push(`screenshots/${name}: not a regular file`);
      continue;
    }
    if (st.size > DOSSIER_CAPS.screenshots.max_bytes) {
      problems.push(`screenshots/${name}: ${st.size} bytes, over the ${DOSSIER_CAPS.screenshots.max_bytes} an image may be`);
    }
    let head: Buffer;
    try {
      head = readFileSync(file).subarray(0, 8);
    } catch (err) {
      problems.push(`screenshots/${name}: cannot be read (${(err as Error).message})`);
      continue;
    }
    const isPng = PNG_MAGIC.every((b, i) => head[i] === b);
    const isJpeg = JPEG_MAGIC.every((b, i) => head[i] === b);
    if (!isPng && !isJpeg) {
      problems.push(`screenshots/${name}: neither a PNG nor a JPEG (its first bytes match neither format)`);
    }
  }
  return problems;
}

// ------------------------------------------------------------------ the hand-in

/** Copy the game and its screenshots into `out`, then write the dossier. */
function handIn(out: string): void {
  mkdirSync(out, { recursive: true });
  mirrorDir(join(REPO_ROOT, 'game'), join(out, 'game'));
  const shots = join(REPO_ROOT, 'screenshots');
  if (existsSync(shots)) mirrorDir(shots, join(out, 'screenshots'));
  const dossier = buildDossier(out, DOSSIER_CAPS);
  writeFileSync(join(out, 'dossier.json'), dossier);
  reportHandIn(out, dossier.length);
}

/**
 * One line saying what went in: the dossier's size and how many game files
 * and screenshots the output holds. Nothing here affects the dossier's
 * bytes — it only reads the output back for the count.
 */
function reportHandIn(out: string, dossierBytes: number): void {
  const countFiles = (dir: string): number => {
    let n = 0;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      n += entry.isDirectory() ? countFiles(join(dir, entry.name)) : 1;
    }
    return n;
  };
  const gameFiles = countFiles(join(out, 'game'));
  const shots = existsSync(join(out, 'screenshots'))
    ? readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.')).length
    : 0;
  console.log(`handed in: ${out} — dossier.json ${dossierBytes} bytes, ${gameFiles} game files, ${shots} screenshots`);
}

// ------------------------------------------------------------------ entry point

const out = outputDir();
try {
  handIn(out);
} catch (err) {
  if (err instanceof DossierError) {
    // The dossier library refused the entry: say why, every reason at
    // once, then stop with a failure instead of handing in a bad dossier.
    console.error(`dossier refused: ${err.message}`);
    const reasons = [...gameProblems(join(out, 'game')), ...shotProblems(join(out, 'screenshots'))];
    if (reasons.length === 0) reasons.push('(no separate fault found — see the refusal above)');
    for (const reason of reasons) console.error(`  - ${reason}`);
    process.exit(1);
  }
  throw err;
}

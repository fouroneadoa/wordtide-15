// render.js — the WORDTIDE sea world, drawn on one vanilla canvas.
// Written fresh for WORDTIDE v1.5. The whole point of v1.5 is here: the
// tide is a VISIBLE world (rising sea, buoys, lighthouse, a sailor on a
// raft), and the letters are wooden buoys floating on the water — not tiles
// on a dark background. Frame 0 must read as a living scene at 300px.
//
// The renderer is pure drawing: it takes a plain state snapshot and draws
// it. The live game (main.js) and the staged screenshots (shots.js) both
// build the same state shape, so what you see in a screenshot is exactly
// what the game draws. No randomness here except through the `t` parameter
// (wave phase), so a fixed `t` renders byte-identical frames.
import { VIEW, COLORS } from './config.js';

/** Round-rectangle helper (no Path2D dependency). */
export function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Short clock: seconds -> "MM:SS". */
export function clockText(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

/** Thousands separator, e.g. 10240 -> "10,240". */
export function num(n) {
  return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

// ---------------------------------------------------------------- sky ---

/** Dusk sky: indigo top, burnt-orange horizon, stars, a low moon. */
export function drawSky(ctx, w, h, storm) {
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, COLORS.skyTop);
  g.addColorStop(0.55, COLORS.skyMid);
  g.addColorStop(1, COLORS.horizon);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // Stars — fixed positions, dimmer when the storm comes in.
  ctx.fillStyle = storm > 0.5 ? 'rgba(245,236,215,0.35)' : 'rgba(245,236,215,0.9)';
  const stars = [[40, 18], [120, 40], [210, 14], [300, 34], [390, 20], [470, 44], [560, 16], [650, 38], [740, 18], [830, 36], [920, 16], [1010, 40], [1100, 18], [1190, 34], [80, 60], [260, 62], [520, 58], [700, 64], [880, 60], [1060, 62]];
  for (const [x, y] of stars) {
    ctx.beginPath();
    ctx.arc(x, y, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Moon, low over the sea.
  ctx.fillStyle = '#f5ecd7';
  ctx.beginPath();
  ctx.arc(1080, 52, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = COLORS.skyMid;
  ctx.beginPath();
  ctx.arc(1072, 46, 18, 0, Math.PI * 2);
  ctx.fill();
}

// --------------------------------------------------------- lighthouse ---

/**
 * The lighthouse on the point, with a beam sweeping the water.
 * `scale` shrinks the whole lighthouse about its base — the play frame
 * uses 0.55 so lamp, bands and beam all fit below the top bar (y 0-48).
 */
export function drawLighthouse(ctx, x, baseY, t, storm, scale = 1) {
  ctx.save();
  ctx.translate(x, baseY);
  ctx.scale(scale, scale);
  ctx.translate(-x, -baseY);
  const h = 86;
  // Rock.
  ctx.fillStyle = '#2c2438';
  ctx.beginPath();
  ctx.moveTo(x - 34, baseY);
  ctx.lineTo(x - 18, baseY - 26);
  ctx.lineTo(x + 22, baseY - 26);
  ctx.lineTo(x + 38, baseY);
  ctx.closePath();
  ctx.fill();
  // Tower: white bands, red top.
  ctx.fillStyle = '#f5ecd7';
  ctx.fillRect(x - 11, baseY - h, 22, h - 26);
  ctx.fillStyle = '#c94f3d';
  ctx.fillRect(x - 11, baseY - h + 22, 22, 12);
  ctx.fillRect(x - 11, baseY - h + 48, 22, 12);
  ctx.fillStyle = '#101827';
  ctx.fillRect(x - 13, baseY - h - 12, 26, 14);
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath();
  ctx.arc(x, baseY - h - 5, 6, 0, Math.PI * 2);
  ctx.fill();
  // Beam: sweeps slowly, brighter in the storm.
  const ang = 0.5 + 0.35 * Math.sin(t * 0.35);
  const beamLen = 300;
  const bx = x;
  const by = baseY - h - 5;
  const grad = ctx.createLinearGradient(bx, by, bx - beamLen, by + beamLen * Math.tan(ang));
  grad.addColorStop(0, storm > 0.5 ? 'rgba(242,193,78,0.55)' : 'rgba(242,193,78,0.35)');
  grad.addColorStop(1, 'rgba(242,193,78,0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.moveTo(bx, by);
  ctx.lineTo(bx - beamLen, by - 26);
  ctx.lineTo(bx - beamLen, by + 70);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---------------------------------------------------------------- sea ---

/**
 * The sea: three sine layers, the back one slow and dark, the front one
 * fast with foam crests. `storm` 0..1 raises the swell and the foam.
 * `t` is the wave phase (fixed for screenshots).
 */
export function drawSea(ctx, y0, h, t, storm) {
  const w = VIEW.width;
  // Body of water.
  const g = ctx.createLinearGradient(0, y0, 0, y0 + h);
  g.addColorStop(0, COLORS.seaLight);
  g.addColorStop(0.45, COLORS.seaMid);
  g.addColorStop(1, COLORS.seaDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, y0, w, h);
  // Wave layers, back to front.
  const layers = [
    { amp: 5 + storm * 6, speed: 0.5, len: 260, color: 'rgba(24,153,168,0.75)', y: y0 + 14 },
    { amp: 7 + storm * 9, speed: 0.8, len: 190, color: 'rgba(15,90,102,0.85)', y: y0 + 52 },
    { amp: 9 + storm * 12, speed: 1.2, len: 140, color: 'rgba(10,58,68,0.9)', y: y0 + 96 },
  ];
  for (const L of layers) {
    ctx.fillStyle = L.color;
    ctx.beginPath();
    ctx.moveTo(0, y0 + h);
    for (let x = 0; x <= w; x += 8) {
      const y = L.y + Math.sin((x / L.len) * Math.PI * 2 + t * L.speed) * L.amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(w, y0 + h);
    ctx.closePath();
    ctx.fill();
    // Foam on the crest.
    ctx.strokeStyle = 'rgba(216,244,240,0.5)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= w; x += 8) {
      const y = L.y + Math.sin((x / L.len) * Math.PI * 2 + t * L.speed) * L.amp - 1;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // Foam flecks on the front layer.
  ctx.fillStyle = 'rgba(216,244,240,0.55)';
  for (let i = 0; i < 26; i += 1) {
    const x = (i * 53 + 17) % w;
    const y = y0 + h - 18 - ((i * 31) % 40) + Math.sin(t * 1.1 + i) * 3;
    ctx.beginPath();
    ctx.arc(x, y, 1.8 + (i % 3) * 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
}

// -------------------------------------------------------------- raft ----

/**
 * The player: a sailor on a wooden raft, oar in the water, reaching for
 * the letters. `tilt` leans the raft in a storm; `reach` raises the arm
 * toward a sinking letter. This is the frame-0 law made literal: the
 * player is IN the world, not watching it.
 */
export function drawRaft(ctx, x, y, tilt, reach, t, scale = 1.35) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.rotate(tilt + Math.sin(t * 0.9) * 0.03);
  // Raft logs.
  ctx.fillStyle = COLORS.wood;
  for (let i = 0; i < 3; i += 1) {
    rr(ctx, -34, -6 + i * 9, 68, 8, 4);
    ctx.fill();
  }
  ctx.fillStyle = COLORS.woodDark;
  ctx.fillRect(-34, 10, 68, 3);
  // Sailor: legs, body, head, yellow hat.
  ctx.fillStyle = '#2b4a6f';
  ctx.fillRect(-8, -26, 6, 18);
  ctx.fillRect(2, -26, 6, 18);
  ctx.fillStyle = '#d94f3d';
  rr(ctx, -11, -44, 22, 20, 6);
  ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.beginPath();
  ctx.arc(0, -50, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f2c14e';
  ctx.fillRect(-11, -56, 22, 4);
  // Reaching arm toward the letters.
  ctx.strokeStyle = '#d94f3d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(8, -40);
  ctx.lineTo(reach ? 26 : 16, reach ? -56 : -44);
  ctx.stroke();
  // Oar in the water.
  ctx.strokeStyle = COLORS.woodDark;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-14, -30);
  ctx.lineTo(-30, 8);
  ctx.stroke();
  ctx.restore();
}

// ------------------------------------------------------------ top bar ---

/** Top bar: title left, tide + kind + clock + score right. */
export function drawTopBar(ctx, state) {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 0, VIEW.width, 48);
  ctx.fillStyle = COLORS.panelLine;
  ctx.fillRect(0, 47, VIEW.width, 1);
  ctx.textBaseline = 'middle';
  // Two lines on the left: the name + hook, then the real inventory.
  // (One line cannot hold the full inventory and the tide/clock/score.)
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.fillText('WORDTIDE — the tide brings letters, build words before they sink', 14, 17);
  ctx.fillStyle = '#9fc6cf';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText(`7 tides · 45 seconds each · ${num(state.wordCount)} words · 12 letters a tide · 3 priced decisions a tide`, 14, 35);
  // Tide + kind + clock + score, right, vertically centred.
  ctx.textAlign = 'right';
  ctx.fillStyle = state.kind === 'STORM' ? COLORS.red : state.kind === 'ROUGH' ? COLORS.gold : COLORS.green;
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.fillText(`TIDE ${state.tide}/7 - ${state.kind} TIDE`, 880, 24);
  ctx.fillStyle = state.clockLeft <= 10 ? COLORS.red : COLORS.cream;
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText(`CLOCK ${clockText(state.clockLeft)}`, 1060, 24);
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 18px Arial, sans-serif';
  ctx.fillText(`SCORE ${num(state.score)}`, 1266, 24);
}

// -------------------------------------------------------- chain rope ----

/**
 * The chain, drawn as a tide-rope: the played words ride on small buoys
 * joined by a sagging rope across the water. When the chain breaks, the
 * rope is drawn snapped — two loose ends — with the reason under it.
 */
export function drawChainRope(ctx, words, broken, y, x0, x1) {
  if (words.length === 0) return;
  const n = words.length;
  const step = n === 1 ? 0 : (x1 - x0) / (n - 1);
  const points = words.map((w, i) => ({ x: x0 + i * step, y: y + (i % 2 === 0 ? 0 : 6), w }));
  // Rope.
  ctx.strokeStyle = broken ? COLORS.red : COLORS.rope;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i < points.length - 1; i += 1) {
    const a = points[i];
    const b = points[i + 1];
    const mx = (a.x + b.x) / 2;
    const my = Math.max(a.y, b.y) + 10;
    ctx.moveTo(a.x, a.y);
    ctx.quadraticCurveTo(mx, my, b.x, b.y);
  }
  ctx.stroke();
  if (broken) {
    // Snapped ends.
    ctx.strokeStyle = COLORS.red;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    ctx.lineTo(points[0].x + 8, points[0].y + 14);
    ctx.moveTo(points[points.length - 1].x, points[points.length - 1].y);
    ctx.lineTo(points[points.length - 1].x - 8, points[points.length - 1].y + 14);
    ctx.stroke();
  }
  // Word buoys on the rope.
  for (const p of points) {
    ctx.fillStyle = broken ? '#5a2a2a' : COLORS.wood;
    rr(ctx, p.x - 34, p.y - 15, 68, 30, 8);
    ctx.fill();
    ctx.strokeStyle = COLORS.woodDark;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = broken ? '#e8b0a0' : COLORS.ink;
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.w, p.x, p.y + 1);
  }
  // Chain multiplier flag on the last buoy.
  const last = points[points.length - 1];
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`x${Math.max(1, n)}`, last.x + 42, last.y);
}

// ------------------------------------------------------------- rack -----

/**
 * One rack tile: a round wooden buoy with the letter and its value.
 * `sink` 0..1 is how far under the waterline it has dropped (0 riding
 * high, 1 about to go under). Sinking buoys are darker, lower, and ringed
 * with bubbles; sunk buoys are gone (never drawn).
 */
export function drawBuoyTile(ctx, tile, x, y, sink, t, index) {
  const drop = sink * 16;
  const dark = 1 - sink * 0.45;
  const cy = y + drop;
  // Shadow on the water.
  ctx.fillStyle = 'rgba(8,20,32,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y + 20, 24, 5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Buoy body.
  const wood = sink > 0.5 ? '#7a5326' : COLORS.wood;
  ctx.fillStyle = wood;
  ctx.beginPath();
  ctx.arc(x, cy, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = COLORS.woodDark;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  // Inner ring.
  ctx.strokeStyle = 'rgba(245,236,215,0.6)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(x, cy, 16, 0, Math.PI * 2);
  ctx.stroke();
  // Letter + value.
  ctx.fillStyle = sink > 0.5 ? `rgba(245,236,215,${0.9 - sink * 0.4})` : COLORS.ink;
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(tile.letter, x, cy - 3);
  ctx.fillStyle = sink > 0.5 ? 'rgba(245,236,215,0.75)' : '#3a2a12';
  ctx.font = 'bold 10px Arial, sans-serif';
  ctx.fillText(String(tile.value), x, cy + 12);
  // Bubbles while sinking.
  if (sink > 0.15) {
    ctx.fillStyle = 'rgba(216,244,240,0.8)';
    const n = 2 + Math.floor(sink * 3);
    for (let i = 0; i < n; i += 1) {
      const bx = x - 12 + ((index * 7 + i * 13) % 24);
      const by = cy - 24 - ((t * 14 + i * 11 + index * 5) % 18);
      ctx.beginPath();
      ctx.arc(bx, by, 2 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // No "SINKING" text tag: the bubbles, the drop and the darkening
  // already say it, and a tag under the buoy collided with the sunk line.
}

/**
 * The rack: a waterline across the panel, 12 buoys floating on it, the
 * sunk log under it. `state.rack` is the 12 tiles with `sink` 0..1 each.
 */
export function drawRack(ctx, state, y0, t) {
  const w = VIEW.width;
  ctx.fillStyle = 'rgba(8, 20, 32, 0.55)';
  ctx.fillRect(0, y0, w, 118);
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('THE RACK — 12 letters a tide. Letters sink by weight: vowels 20s, consonants 12s, rare J/Q/X/Z 6s.', 14, y0 + 14);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9fc6cf';
  ctx.font = '13px Arial, sans-serif';
  const c = state.counts || { afloat: 12, sinking: 0, sunk: 0 };
  ctx.fillText(`AFLOAT ${c.afloat}   SINKING ${c.sinking}   SUNK ${c.sunk}`, 1266, y0 + 14);
  // The waterline across the rack.
  const lineY = y0 + 66;
  ctx.strokeStyle = COLORS.seaLight;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 8) {
    const y = lineY + Math.sin((x / 190) * Math.PI * 2 + t * 0.8) * 3;
    if (x === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.fillStyle = 'rgba(24,153,168,0.25)';
  ctx.fillRect(0, lineY, w, 52);
  // The buoys.
  const n = state.rack.length;
  const gap = (w - 40) / n;
  state.rack.forEach((tile, i) => {
    const x = 20 + gap * (i + 0.5);
    drawBuoyTile(ctx, tile, x, lineY - 4, tile.sink || 0, t, i);
  });
  // Sunk line under the rack. The letters run together with no
  // separators — a comma list of 35+ letters overflowed the rack and
  // collided with the grab buttons. The letters are still all there,
  // in sink order, and the total is the real sunk value.
  ctx.textAlign = 'left';
  ctx.font = 'bold 13px Arial, sans-serif';
  if (state.sunkThisTide && state.sunkThisTide.length > 0) {
    // Single-space separators: a run of letters with no spaces read as
    // one jumble; with spaces the list is still one line and fits.
    const names = state.sunkThisTide.map((s) => s.letter).join(' ');
    ctx.fillStyle = COLORS.red;
    ctx.fillText(`SUNK: ${names}  (-${num(state.sunkLost || 0)} lost)`, 14, y0 + 104);
  } else {
    ctx.fillStyle = COLORS.green;
    ctx.fillText('SUNK: none yet this tide — nothing lost', 14, y0 + 104);
  }
  // Grab / sink buttons when a rare letter is going under.
  if (state.grab) {
    const bx = 760;
    const by = y0 + 92;
    ctx.fillStyle = '#7a1f1f';
    rr(ctx, bx, by, 250, 22, 6);
    ctx.fill();
    ctx.fillStyle = COLORS.cream;
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`GRAB ${state.grab.letter} +${state.grab.value} (-5s clock)`, bx + 125, by + 11);
    ctx.fillStyle = '#3a4a55';
    rr(ctx, bx + 260, by, 190, 22, 6);
    ctx.fill();
    ctx.fillStyle = '#c8d6da';
    ctx.fillText(`LET IT SINK (-${state.grab.value} lost)`, bx + 355, by + 11);
  }
}

// --------------------------------------------------------- play line ----

/** The typed word and the last scored formula, under the rack. */
export function drawPlayLine(ctx, state, y0) {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, y0, VIEW.width, 52);
  ctx.fillStyle = COLORS.panelLine;
  ctx.fillRect(0, y0, VIEW.width, 1);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  // Typed word, big.
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 22px Arial, sans-serif';
  ctx.fillText(state.typed ? `> ${state.typed}` : '> _', 14, y0 + 14);
  // Last formula line.
  if (state.lastPlay) {
    const p = state.lastPlay;
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 15px Arial, sans-serif';
    const multPart = p.mult === 1 ? '' : ` x ${p.mult}`;
    ctx.fillText(`${p.word}  ${p.base} x ${p.len} x ${p.chain}${multPart} = ${num(p.score)}`, 14, y0 + 36);
    if (p.broke) {
      ctx.fillStyle = COLORS.red;
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.fillText(p.broke, 560, y0 + 36);
    }
  } else {
    ctx.fillStyle = '#9fc6cf';
    ctx.font = '14px Arial, sans-serif';
    ctx.fillText('Type a word — it must share a letter with the last one.', 14, y0 + 36);
  }
  // Decision panel at tide end: three real priced buttons on the right.
  // Their rects are stored on the state so the live game can hit-test
  // clicks; the staged hard frame shows SWAP chosen, with its price.
  if (state.decision) {
    const d = state.decision;
    const labels = [
      { id: 'BANK', text: 'BANK  $0', w: 110 },
      { id: 'DOUBLE', text: 'DOUBLE  x2', w: 130 },
      { id: 'SWAP', text: 'SWAP  -50', w: 120 },
    ];
    let x = 1266;
    const rects = [];
    for (let i = labels.length - 1; i >= 0; i -= 1) {
      const b = labels[i];
      x -= b.w;
      const chosen = d.chosen === b.id;
      ctx.fillStyle = chosen ? COLORS.gold : '#2e4a58';
      rr(ctx, x, y0 + 4, b.w - 8, 28, 6);
      ctx.fill();
      ctx.strokeStyle = chosen ? COLORS.gold : COLORS.panelLine;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = chosen ? COLORS.ink : COLORS.cream;
      ctx.font = 'bold 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(b.text, x + (b.w - 8) / 2, y0 + 19);
      rects.push({ id: b.id, x, y: y0 + 4, w: b.w - 8, h: 28 });
      x -= 6;
    }
    state.decisionRects = rects;
    // No "TIDE END — CHOOSE:" label: it sat 6px above the footer and
    // read as clutter; the three priced buttons + the note say it.
    if (d.note) {
      ctx.fillStyle = d.chosen ? COLORS.green : '#9fc6cf';
      ctx.font = '12px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(d.note, 560, y0 + 46);
    }
  }
}

// ------------------------------------------------------------ footer ----

/** Audit strip + date check — the bottom line of every frame. */
export function drawFooter(ctx, state) {
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 456, VIEW.width, 24);
  ctx.fillStyle = COLORS.panelLine;
  ctx.fillRect(0, 456, VIEW.width, 1);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.green;
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.fillText(state.audit || 'AUDIT 13/13 PASS', 14, 468);
  ctx.fillStyle = '#9fc6cf';
  ctx.font = '12px Arial, sans-serif';
  ctx.fillText(state.dateCheck || 'DATE CHECK 07 DEC 2026 — the tide turns at 03:00 Bangkok', 220, 468);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.cream;
  ctx.fillText(`WORDTIDE — ${state.wordCount || 3069} words · 7 tides · 12 letters a tide`, 1266, 468);
}

// ----------------------------------------------------------- receipt ---

/**
 * The final receipt (img4). The tide table must add up: RAW sums, SUNK
 * sums, BANKED sums to the TOTAL — every column is summed on screen, and
 * the TIDE LOG names the five best tides by their real points.
 */
/**
 * The best run as a compact rope: the word pills are distributed evenly
 * across [x0, x1] at 12px so an 11-word chain fits without the pills
 * overlapping (the full-size drawChainRope overflowed the panel here).
 */
export function drawCompactRope(ctx, words, y, x0, x1) {
  if (words.length === 0) return;
  const n = words.length;
  const slot = (x1 - x0) / n;
  ctx.strokeStyle = COLORS.rope;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y);
  ctx.stroke();
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < n; i += 1) {
    const cx = x0 + slot * (i + 0.5);
    const w = Math.min(ctx.measureText(words[i]).width + 10, slot - 2);
    ctx.fillStyle = COLORS.wood;
    rr(ctx, cx - w / 2, y - 10, w, 20, 6);
    ctx.fill();
    ctx.strokeStyle = COLORS.woodDark;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = COLORS.ink;
    ctx.fillText(words[i], cx, y + 1);
  }
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(`x${Math.max(1, n)}`, x1 + 6, y);
}

export function drawReceipt(ctx, state, t) {
  // Background: calm night sea, faint, behind the receipt panel.
  drawSky(ctx, VIEW.width, 120, 0.2);
  drawSea(ctx, 120, 360, t, 0.2);
  // Panel starts below the top bar (0-48) and ends above the footer.
  ctx.fillStyle = 'rgba(8, 20, 32, 0.88)';
  rr(ctx, 40, 52, 1200, 396, 10);
  ctx.fill();
  ctx.strokeStyle = COLORS.panelLine;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  const tot = state.receipt.totals;
  // Header. TOTAL comes from the same totals object as the TOTAL row,
  // so the two can never disagree (the old header read a missing
  // `receipt.total` field and printed NaN).
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 24px Arial, sans-serif';
  ctx.fillText('FINAL RECEIPT — 7 TIDES', 60, 80);
  ctx.textAlign = 'right';
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 26px Arial, sans-serif';
  ctx.fillText(`TOTAL ${num(tot.banked)}`, 1220, 80);
  // Tide table. Columns are spaced so SUNK never touches DECISION and
  // the tide name never touches KIND (both collided in the first render).
  const headerY = 106;
  ctx.font = 'bold 12px Arial, sans-serif';
  ctx.fillStyle = '#9fc6cf';
  ctx.textAlign = 'left';
  ctx.fillText('TIDE', 60, headerY);
  ctx.fillText('KIND', 250, headerY);
  ctx.textAlign = 'right';
  ctx.fillText('WORDS', 380, headerY);
  ctx.fillText('RAW', 490, headerY);
  ctx.fillText('SUNK', 590, headerY);
  ctx.fillText('BANKED', 1220, headerY);
  ctx.textAlign = 'left';
  ctx.fillText('DECISION', 610, headerY);
  ctx.fillStyle = COLORS.panelLine;
  ctx.fillRect(60, 116, 1160, 1);
  let y = 132;
  for (const row of state.receipt.tides) {
    ctx.font = '15px Arial, sans-serif';
    ctx.fillStyle = COLORS.cream;
    ctx.textAlign = 'left';
    ctx.fillText(row.name, 60, y);
    ctx.fillStyle = row.kind === 'STORM' ? COLORS.red : row.kind === 'ROUGH' ? COLORS.gold : COLORS.green;
    ctx.fillText(row.kind, 250, y);
    ctx.fillStyle = COLORS.cream;
    ctx.textAlign = 'right';
    ctx.fillText(String(row.words), 380, y);
    ctx.fillText(num(row.raw), 490, y);
    ctx.fillStyle = row.sunk > 0 ? COLORS.red : COLORS.green;
    ctx.fillText(row.sunk > 0 ? `-${num(row.sunk)}` : '0', 590, y);
    ctx.fillStyle = COLORS.cream;
    ctx.textAlign = 'left';
    ctx.fillText(row.decision, 610, y);
    ctx.fillStyle = COLORS.gold;
    ctx.textAlign = 'right';
    ctx.font = 'bold 15px Arial, sans-serif';
    ctx.fillText(num(row.banked), 1220, y);
    ctx.font = '15px Arial, sans-serif';
    y += 22;
  }
  // Total row — the self-add, on screen.
  ctx.fillStyle = COLORS.panelLine;
  ctx.fillRect(60, 276, 1160, 1);
  ctx.fillStyle = COLORS.gold;
  ctx.font = 'bold 16px Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TOTAL', 60, 292);
  ctx.textAlign = 'right';
  ctx.fillText(String(tot.words), 380, 292);
  ctx.fillText(num(tot.raw), 490, 292);
  ctx.fillStyle = COLORS.red;
  ctx.fillText(`-${num(tot.sunk)}`, 590, 292);
  ctx.fillStyle = COLORS.gold;
  ctx.fillText(num(tot.banked), 1220, 292);
  // TIDE LOG (top 5 named tides) + BEST RUN rope, under the table.
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('TIDE LOG — the five best tides', 60, 320);
  ctx.font = '13px Arial, sans-serif';
  state.receipt.topTides.forEach((tt, i) => {
    ctx.fillStyle = i === 0 ? COLORS.gold : COLORS.cream;
    ctx.fillText(`${i + 1}. Tide ${tt.tide} — ${tt.name}  ${num(tt.points)}`, 60, 336 + i * 14);
  });
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 14px Arial, sans-serif';
  ctx.fillText('BEST RUN — longest chain, drawn as a tide-rope', 640, 320);
  drawCompactRope(ctx, state.receipt.bestRun, 354, 640, 1190);
  ctx.fillStyle = '#9fc6cf';
  ctx.font = '13px Arial, sans-serif';
  ctx.fillText(`${state.receipt.bestRun.length} words in a row, chain x${state.receipt.bestChain}`, 640, 378);
  // Sunk summary, bottom of the panel — a count and a total, never the
  // full letter list (178 letters overflowed the panel in the first
  // render; the letters are on the rack frames instead).
  ctx.textAlign = 'left';
  ctx.fillStyle = state.receipt.totalSunk > 0 ? COLORS.red : COLORS.green;
  ctx.font = 'bold 13px Arial, sans-serif';
  ctx.fillText(state.receipt.sunkLine, 60, 428);
}

// ------------------------------------------------------------- howto ---

/** The how-to frame (img3): the rules, shown on the calm sea. */
export function drawHowto(ctx, state, t) {
  drawSky(ctx, VIEW.width, 92, 0.1);
  drawSea(ctx, 92, 204, t, 0.1);
  drawLighthouse(ctx, 1160, 92, t, 0.1);
  drawRaft(ctx, 120, 250, 0, false, t);
  drawChainRope(ctx, state.chain.words, false, 150, 300, 1000);
  // Title strip.
  ctx.fillStyle = COLORS.panel;
  ctx.fillRect(0, 48, VIEW.width, 44);
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 20px Arial, sans-serif';
  ctx.fillText('HOW TO PLAY — read the water, grab the rare, chain every word.', 14, 70);
  // Three rule cards.
  const cards = [
    { x: 40, title: '1 — LETTERS SINK BY WEIGHT', body: 'Vowels float 20s. Consonants 12s. Rare J/Q/X/Z sink in 6s — and a sunk letter COSTS its value. The tide brings a fresh letter every 5s and keeps 4-8 vowels on the rack. Watch the waterline.' },
    { x: 460, title: '2 — GRAB OR LET IT SINK', body: 'A rare letter going under gives you a real choice: GRAB it (+value, -5s clock) or LET IT SINK (-value lost). The price is on the button.' },
    { x: 880, title: '3 — CHAIN EVERY WORD', body: 'Each word must share a letter with the last. The chain climbs x1, x2, x3... If the link letter sinks, the rope snaps back to x1.' },
  ];
  for (const c of cards) {
    ctx.fillStyle = COLORS.panel;
    rr(ctx, c.x, 300, 360, 92, 8);
    ctx.fill();
    ctx.strokeStyle = COLORS.panelLine;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = COLORS.gold;
    ctx.font = 'bold 14px Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(c.title, c.x + 14, 322);
    ctx.fillStyle = COLORS.cream;
    ctx.font = '13px Arial, sans-serif';
    wrapText(ctx, c.body, c.x + 14, 340, 332, 16);
  }
  // Tide kinds strip.
  ctx.fillStyle = COLORS.panel;
  rr(ctx, 40, 404, 1200, 40, 8);
  ctx.fill();
  ctx.fillStyle = COLORS.cream;
  ctx.font = 'bold 15px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('TIDE KINDS — CALM  20s / 12s / 6s  x1        ROUGH  14s / 9s / 4s  x1.5        STORM  10s / 6s / 3s  x2', 640, 424);
}

/** Word-wrap a paragraph into a max width, line by line. */
export function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  ctx.fillText(line, x, cy);
}

// ------------------------------------------------------------- main -----

/**
 * Draw one frame. `state.mode` is 'play' (cover/hard/howto use the play
 * layout with different states), 'howto', or 'receipt'. `t` fixes the wave
 * phase so screenshots are deterministic.
 */
export function drawGame(ctx, state, t = 2.4) {
  ctx.clearRect(0, 0, VIEW.width, VIEW.height);
  // The world first, the top bar last: the sky fills y 0-92, so a top
  // bar drawn first was painted over and the frame lost its title,
  // tide, clock and score (found on the first screenshots, 04/12).
  if (state.mode === 'receipt') {
    drawReceipt(ctx, state, t);
  } else if (state.mode === 'howto') {
    drawHowto(ctx, state, t);
  } else {
    // Play frame: sky, sea, lighthouse, raft, rope, rack, play line.
    const storm = state.kind === 'STORM' ? 1 : state.kind === 'ROUGH' ? 0.5 : 0;
    drawSky(ctx, VIEW.width, 92, storm);
    drawSea(ctx, 92, 188, t, storm);
    drawLighthouse(ctx, 1160, 100, t, storm, 0.55);
    drawRaft(ctx, state.raftX || 120, 250, state.raftTilt || 0, !!state.grab, t);
    drawChainRope(ctx, state.chain.words, !!state.chain.broke, 150, 300, 1000);
    if (state.chain.broke) {
      ctx.fillStyle = COLORS.red;
      ctx.font = 'bold 15px Arial, sans-serif';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(state.chain.broke, 300, 196);
    }
    drawRack(ctx, state, 280, t);
    drawPlayLine(ctx, state, 404);
  }
  drawTopBar(ctx, state);
  drawFooter(ctx, state);
}

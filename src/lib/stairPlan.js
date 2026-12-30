// Drawings of a computed stair: a plan (with turning landings) and a section unfolded along
// the walking line. Pure geometry — the stair comes from lib/stairs.js, its levels from
// lib/stairProfile.js.
//
// Everything is in centimetres, x to the right and y up (CAD convention). The output is a list
// of layered primitives that the screen preview, the DXF writer and the SVG writer all draw,
// so the three always match.
//
// Annotation sizes (text, ticks, offsets) follow a drawing scale, e.g. 50 for 1:50, so that
// they come out at a normal size on paper: 2.5 mm text at 1:50 is 12.5 cm in the drawing.

import { stairProfile, profileLine } from "./stairProfile.js";

export const TURNS = ["straight", "left", "right", "uleft", "uright"];
export const TURN_LABELS = {
  straight: "Straight on",
  left: "Turn left",
  right: "Turn right",
  uleft: "U-turn left",
  uright: "U-turn right",
};
export const MIRROR = { straight: "straight", left: "right", right: "left", uleft: "uright", uright: "uleft" };
export const nextTurn = (t) => TURNS[(TURNS.indexOf(t) + 1) % TURNS.length];

export const LAYERS = {
  OUTLINE: "STAIR-OUTLINE",
  RISERS: "STAIR-RISERS",
  WALKLINE: "STAIR-WALKLINE",
  NUMBERS: "STAIR-NUMBERS",
  LEVELS: "STAIR-LEVELS",
  TEXT: "STAIR-TEXT",
  DIM: "STAIR-DIM",
  SECTION: "STAIR-SECTION",
  HIDDEN: "STAIR-HIDDEN", // what a higher part of the stair hides, drawn dashed
  SLOPE: "STAIR-SLOPE", // which way the landings drain, and how much
};

const EPS = 1e-6;
// Headings: east, north, west, south. The left of heading h is heading h + 1.
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

/** Point at distance s along heading h and t to its left, from c. */
const at = (c, h, s, t) => {
  const d = DIRS[h];
  const n = DIRS[(h + 1) % 4];
  return { x: c.x + d[0] * s + n[0] * t, y: c.y + d[1] * s + n[1] * t };
};
const vec = (h) => ({ x: DIRS[h][0], y: DIRS[h][1] });

function rectFrame(c, h, s0, s1, t0, t1) {
  const pts = [at(c, h, s0, t0), at(c, h, s1, t0), at(c, h, s1, t1), at(c, h, s0, t1)];
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  return { pts, box: { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) } };
}

const overlapArea = (a, b) => {
  const w = Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX);
  const h = Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY);
  return w > EPS && h > EPS ? w * h : 0;
};

const fmt2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
/** A site level in metres with its sign, e.g. +0.83 or −0.30. */
export const fmtLevel = (cm) => {
  const v = Math.round(cm) / 100;
  return `${v < 0 ? "−" : "+"}${Math.abs(v).toFixed(2)}`;
};
/** A length as written on dimensions, in the drawing's unit. */
export const fmtLen = (cm, units = "m") =>
  units === "mm" ? `${Math.round(cm * 10)}` : units === "cm" ? `${parseFloat(cm.toFixed(1))}` : fmt2(cm / 100);
const fmtCm = (v) => `${parseFloat((Math.round(v * 10) / 10).toFixed(1))}`;

/**
 * The pieces of the stair in plan, walking up: flights and landings, each an axis-aligned rectangle
 * carrying its levels from the profile. The first flight starts at the origin.
 * Every landing is as long as its length along the walk (at least the stair's width when it turns):
 * a straight landing carries straight on; an L landing is as wide as the flight and the next flight
 * leaves from its side at the far end; a U landing spans both flights, the return flight running
 * back alongside the first. `startHeading` 0 walks up to the east (left to right), 2 to the west.
 */
export function layoutPieces(stair, { width = stair.width, turns = stair.turns, startHeading = 0 } = {}) {
  const w = width;
  const pieces = [];
  let h = startHeading;
  let c = at({ x: 0, y: 0 }, h, -stair.startLength, 0);
  for (const seg of stairProfile(stair)) {
    if (seg.kind === "flight") {
      pieces.push({ ...seg, index: seg.key, c, h, ...rectFrame(c, h, 0, seg.length, -w / 2, w / 2) });
      c = at(c, h, seg.length, 0);
      continue;
    }
    const turn = typeof seg.key === "number" ? (turns[seg.key] ?? "straight") : "straight";
    const a = turn === "straight" ? seg.length : Math.max(seg.length, w);
    const piece = { ...seg, index: seg.key, c, h, turn, depth: a };
    if (turn === "straight") {
      Object.assign(piece, rectFrame(c, h, 0, a, -w / 2, w / 2), { walk: [at(c, h, a, 0)] });
      c = at(c, h, a, 0);
    } else if (turn === "left" || turn === "right") {
      const sgn = turn === "left" ? 1 : -1;
      Object.assign(piece, rectFrame(c, h, 0, a, -w / 2, w / 2));
      const corner = at(c, h, a - w / 2, 0);
      const next = at(c, h, a - w / 2, (sgn * w) / 2);
      piece.walk = [corner, next];
      c = next;
      h = (h + (sgn > 0 ? 1 : 3)) % 4;
    } else {
      const sgn = turn === "uleft" ? 1 : -1;
      const t0 = sgn > 0 ? -w / 2 : -w * 1.5;
      const t1 = sgn > 0 ? w * 1.5 : w / 2;
      Object.assign(piece, rectFrame(c, h, 0, a, t0, t1));
      const p1 = at(c, h, a / 2, 0);
      const p2 = at(c, h, a / 2, sgn * w);
      const next = at(c, h, 0, sgn * w);
      piece.walk = [p1, p2, next];
      c = next;
      h = (h + 2) % 4;
    }
    pieces.push(piece);
  }
  return pieces;
}

/** Unit vector in plan of where water runs on a landing piece. */
export function flowVector(piece) {
  const a = (piece.flow * Math.PI) / 180;
  const o = at({ x: 0, y: 0 }, piece.h, -Math.cos(a), Math.sin(a));
  return { x: o.x, y: o.y };
}

/** Level of a landing's surface at a point of the plan (cm above the bottom). */
export function landingLevel(piece, pt) {
  const f = flowVector(piece);
  return piece.z0 - (piece.slope / 100) * ((pt.x - piece.c.x) * f.x + (pt.y - piece.c.y) * f.y);
}

/** Pairs of pieces that are not next to each other in the walk but overlap in plan. */
export function findOverlaps(pieces) {
  const out = [];
  for (let i = 0; i < pieces.length; i++) {
    for (let j = i + 2; j < pieces.length; j++) {
      if (overlapArea(pieces[i].box, pieces[j].box) > 1) out.push([pieces[i], pieces[j]]);
    }
  }
  return out;
}

const boundsOf = (boxes) => ({
  minX: Math.min(...boxes.map((b) => b.minX)),
  maxX: Math.max(...boxes.map((b) => b.maxX)),
  minY: Math.min(...boxes.map((b) => b.minY)),
  maxY: Math.max(...boxes.map((b) => b.maxY)),
});

/** Annotation sizes for a drawing scale (e.g. 50 for 1:50), in cm of the drawing. */
export const annotationSizes = (scale) => ({
  text: 0.25 * scale, // 2.5 mm on paper
  small: 0.18 * scale, // 1.8 mm
  tick: 0.15 * scale,
  gap: 0.8 * scale, // dimension line offset from the object
  ext: 0.15 * scale, // extension line overshoot
  extGap: 0.1 * scale, // gap between the object and an extension line
  level: 0.18 * scale, // level triangle size
  dot: 0.12 * scale,
  arrow: 0.35 * scale,
});

// ---- primitive builders ----

function makeKit(prims, A) {
  const line = (layer, a, b, tag) => prims.push({ t: "line", layer, a, b, tag });
  const poly = (layer, pts, closed, tag) => prims.push({ t: "poly", layer, pts, closed, tag });
  const text = (layer, p, str, h, opts = {}) =>
    prims.push({ t: "text", layer, p, text: str, h, rot: opts.rot ?? 0, align: opts.align ?? "center", valign: opts.valign ?? "middle", tag: opts.tag });

  /** Upright angle (deg) for text running along u, and the "up" direction of that text. */
  const readable = (u) => {
    let ang = (Math.atan2(u.y, u.x) * 180) / Math.PI;
    if (ang > 90 + EPS) ang -= 180;
    if (ang <= -90 + EPS) ang += 180;
    const r = (ang * Math.PI) / 180;
    return { ang, up: { x: -Math.sin(r), y: Math.cos(r) } };
  };

  /** Dimension from p1 to p2, drawn on the `side` (unit vector) at distance `off`, with architectural ticks. */
  const dim = (p1, p2, side, off, label, tag) => {
    const q1 = { x: p1.x + side.x * off, y: p1.y + side.y * off };
    const q2 = { x: p2.x + side.x * off, y: p2.y + side.y * off };
    const len = Math.hypot(q2.x - q1.x, q2.y - q1.y);
    if (len < EPS) return;
    const u = { x: (q2.x - q1.x) / len, y: (q2.y - q1.y) / len };
    const ext = (p, q) =>
      line(LAYERS.DIM, { x: p.x + side.x * A.extGap, y: p.y + side.y * A.extGap }, { x: q.x + side.x * A.ext, y: q.y + side.y * A.ext }, tag);
    if (off > A.extGap + EPS) {
      ext(p1, q1);
      ext(p2, q2);
    }
    // the dimension line runs a little past each extension line, as on drawings
    line(LAYERS.DIM, { x: q1.x - u.x * A.ext, y: q1.y - u.y * A.ext }, { x: q2.x + u.x * A.ext, y: q2.y + u.y * A.ext }, tag);
    const tv = { x: ((u.x + side.x) * A.tick) / 2, y: ((u.y + side.y) * A.tick) / 2 };
    for (const q of [q1, q2]) line(LAYERS.DIM, { x: q.x - tv.x, y: q.y - tv.y }, { x: q.x + tv.x, y: q.y + tv.y }, tag);
    const { ang, up } = readable(u);
    const outward = up.x * side.x + up.y * side.y > 0;
    const g = A.small * 0.35;
    const m = { x: (q1.x + q2.x) / 2 + side.x * g, y: (q1.y + q2.y) / 2 + side.y * g };
    text(LAYERS.DIM, m, label, A.small, { rot: ang, valign: outward ? "baseline" : "top", tag });
  };

  /** Level mark: a small solid triangle pointing at the spot, the level written beside it. */
  const level = (p, value, opts = {}) => {
    const s = A.level;
    prims.push({ t: "solid", layer: LAYERS.LEVELS, pts: [p, { x: p.x - s * 0.6, y: p.y + s }, { x: p.x + s * 0.6, y: p.y + s }], tag: opts.tag });
    line(LAYERS.LEVELS, { x: p.x - s * 0.6, y: p.y + s }, { x: p.x + s * 2.2 + A.text * 2.2, y: p.y + s }, opts.tag);
    text(LAYERS.LEVELS, { x: p.x + s, y: p.y + s + A.small * 0.35 }, `${opts.prefix ?? ""}${fmtLevel(value)}`, A.small, { align: "left", valign: "baseline", tag: opts.tag });
  };

  return { line, poly, text, dim, level, readable };
}

/** Is the strip just beyond side `sgn` (±1, left/right) of a piece free of other pieces? */
function sideIsFree(piece, sgn, pieces, w, probe) {
  const t0 = sgn > 0 ? w / 2 : -w / 2 - probe;
  const t1 = sgn > 0 ? w / 2 + probe : -w / 2;
  const { box } = rectFrame(piece.c, piece.h, 0, Math.max(piece.length ?? piece.depth, 1), t0, t1);
  return pieces.every((o) => o === piece || overlapArea(o.box, box) <= 1);
}

/** The parts of segment a→b inside and outside an axis-aligned box. */
function splitByBox(a, b, box) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const clip = (pp, q) => {
    if (Math.abs(pp) < 1e-12) return q >= -EPS;
    const r = q / pp;
    if (pp < 0) {
      if (r > t1) return false;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return false;
      if (r < t1) t1 = r;
    }
    return true;
  };
  const m = 0.5; // half a centimetre: edges shared with the box stay visible
  const inside =
    clip(-dx, a.x - (box.minX + m)) && clip(dx, box.maxX - m - a.x) && clip(-dy, a.y - (box.minY + m)) && clip(dy, box.maxY - m - a.y) && t1 - t0 > 1e-6;
  const P = (t) => ({ x: a.x + dx * t, y: a.y + dy * t });
  if (!inside) return [{ a, b, hidden: false }];
  const out = [];
  if (t0 > 1e-6) out.push({ a, b: P(t0), hidden: false });
  out.push({ a: P(t0), b: P(t1), hidden: true });
  if (t1 < 1 - 1e-6) out.push({ a: P(t1), b, hidden: false });
  return out;
}

const insideBox = (p, box) => p.x > box.minX + EPS && p.x < box.maxX - EPS && p.y > box.minY + EPS && p.y < box.maxY - EPS;

/** Cut lines away under text boxes, so labels read cleanly (CAD's text mask, in plain lines). */
function cutUnder(prims, masks) {
  if (masks.length === 0) return;
  const cuttable = new Set([LAYERS.OUTLINE, LAYERS.RISERS, LAYERS.WALKLINE, LAYERS.HIDDEN]);
  const out = [];
  for (const p of prims) {
    if (!cuttable.has(p.layer) || (p.t !== "line" && p.t !== "poly")) {
      out.push(p);
      continue;
    }
    const pts = p.t === "line" ? [p.a, p.b] : p.closed ? [...p.pts, p.pts[0]] : p.pts;
    let parts = pts.slice(1).map((b, i) => ({ a: pts[i], b, hidden: false }));
    for (const m of masks) parts = parts.flatMap((s) => (s.hidden ? [s] : splitByBox(s.a, s.b, m)));
    if (parts.every((s) => !s.hidden)) out.push(p);
    else parts.filter((s) => !s.hidden).forEach((s) => out.push({ t: "line", layer: p.layer, a: s.a, b: s.b, tag: p.tag }));
  }
  prims.splice(0, prims.length, ...out);
}

/**
 * Seen from above, a lower piece is hidden where a higher one passes over it: its lines there move
 * to the HIDDEN layer, its text and marks there are left out. The walking line follows suit.
 */
function hideUnder(prims, crossings, walk, walkOwner) {
  const under = {}; // lower piece id -> regions it is hidden in
  for (const c of crossings) (under[c.lower.id] ??= []).push(c.region);
  const segments = (p) => {
    if (p.t === "line") return [{ a: p.a, b: p.b }];
    const pts = p.closed ? [...p.pts, p.pts[0]] : p.pts;
    return pts.slice(1).map((b, i) => ({ a: pts[i], b }));
  };
  const out = [];
  for (const p of prims) {
    const boxes = p.tag === "walk" ? null : under[p.tag];
    if (p.tag === "walk") {
      // the walking line, segment by segment, each against the regions over its own piece
      walk.slice(1).forEach((b, i) => {
        let parts = [{ a: walk[i], b, hidden: false }];
        for (const box of under[walkOwner[i + 1]] ?? []) parts = parts.flatMap((s) => (s.hidden ? [s] : splitByBox(s.a, s.b, box)));
        parts.forEach((s) => out.push({ t: "line", layer: s.hidden ? LAYERS.HIDDEN : p.layer, a: s.a, b: s.b, tag: p.tag }));
      });
      continue;
    }
    if (!boxes) {
      out.push(p);
      continue;
    }
    if (p.t === "line" || p.t === "poly") {
      // a level mark's leader goes with its mark
      if (p.layer === LAYERS.LEVELS && boxes.some((bx) => insideBox(p.a ?? p.pts[0], bx))) continue;
      let parts = segments(p).map((s) => ({ ...s, hidden: false }));
      for (const box of boxes) parts = parts.flatMap((s) => (s.hidden ? [s] : splitByBox(s.a, s.b, box)));
      if (parts.every((s) => !s.hidden)) out.push(p);
      else parts.forEach((s) => out.push({ t: "line", layer: s.hidden ? LAYERS.HIDDEN : p.layer, a: s.a, b: s.b, tag: p.tag }));
    } else {
      const at0 = p.t === "text" ? p.p : p.t === "circle" ? p.c : p.pts[0];
      if (!boxes.some((bx) => insideBox(at0, bx))) out.push(p);
    }
  }
  prims.splice(0, prims.length, ...out);
}

/**
 * Plan and unfolded section of a stair.
 * @param stair     result of buildStair()
 * @param opts      { startHeading, baseLevel (cm), scale (e.g. 50), units ('m'|'cm'|'mm') }
 */
export function buildStairDrawing(stair, { startHeading = 0, baseLevel = 0, scale = 50, units = "m" }) {
  const A = annotationSizes(scale);
  const { tread, riser, flights, turns, width: w } = stair;
  const pieces = layoutPieces(stair, { startHeading });
  const h0 = startHeading;
  const origin = { x: 0, y: 0 };
  const overlaps = findOverlaps(pieces);
  const footprint = boundsOf(pieces.map((p) => p.box));
  const hasTurns = turns.some((t) => t !== "straight");
  const sloped = stair.slope > 0;
  const topLevel = pieces[pieces.length - 1].z1;

  // ---------------- PLAN ----------------
  // Seen from above, as in a landscape plan. Lines: the outline, the risers and the walking line.
  // Every text is horizontal and sits on what it describes — a flight's risers in the flight, a
  // landing's level on the landing, BS before the first step, TS after the last, the clear height
  // on a crossing — and the lines under it are cut away so it reads cleanly. Dimensions stay
  // outside the stair.
  const plan = [];
  const P = makeKit(plan, A);
  const probe = A.gap * 2;
  const foot = at(origin, h0, -stair.startLength, 0); // where the walk begins
  const walk = [foot];
  const walkOwner = [null]; // the piece each walking-line segment (ending at walk[i]) runs over
  const flightPieces = pieces.filter((p) => p.kind === "flight");
  const labels = []; // { at, lines: [{ text, h }], tag, piece, layer }
  const lv = (cm) => fmtLevel(baseLevel + cm);
  const flightNote = (risers) => `${risers}R ${fmtCm(riser)}/${fmtCm(tread)}${stair.topTread > 0 ? ` +${fmtCm(stair.topTread)}` : ""}`;
  const textW = (t, h) => t.length * h * 0.75;

  for (const p of pieces) {
    const { c, h, id } = p;
    P.poly(LAYERS.OUTLINE, p.pts, true, id);
    if (p.kind === "flight") {
      const { length: L, risers } = p;
      for (let k = 1; k < risers; k++) P.line(LAYERS.RISERS, at(c, h, k * tread, -w / 2), at(c, h, k * tread, w / 2), id);
      walk.push(at(c, h, L, 0));
      walkOwner.push(id);
      // its length on a free side (right first); a flight boxed in on both sides has none
      const right = sideIsFree(p, -1, pieces, w, probe);
      const left = sideIsFree(p, 1, pieces, w, probe);
      if ((right || left) && L > EPS) {
        const sgn = right ? -1 : 1;
        const n = vec((h + 1) % 4);
        P.dim(at(c, h, 0, (sgn * w) / 2), at(c, h, L, (sgn * w) / 2), { x: n.x * sgn, y: n.y * sgn }, A.gap, fmtLen(L, units), id);
      }
      labels.push({ at: at(c, h, L / 2, 0), lines: [{ text: flightNote(risers), h: A.small }], tag: id, piece: p, layer: LAYERS.TEXT });
    } else {
      const { depth: a, turn } = p;
      walk.push(...p.walk);
      p.walk.forEach(() => walkOwner.push(id));
      if (turn === "straight") {
        const right = sideIsFree(p, -1, pieces, w, probe);
        const sgn = right ? -1 : 1;
        const n = vec((h + 1) % 4);
        P.dim(at(c, h, 0, (sgn * w) / 2), at(c, h, a, (sgn * w) / 2), { x: n.x * sgn, y: n.y * sgn }, A.gap, fmtLen(a, units), id);
      }
      const mid = { x: (p.box.minX + p.box.maxX) / 2, y: (p.box.minY + p.box.maxY) / 2 };
      const level = (text, lines, extra) => labels.push({ at: mid, lines: [{ text, h: lines }], tag: id, piece: p, layer: LAYERS.LEVELS, ...extra });
      if (!sloped) {
        // one level; the landings at the two ends are the stair's own foot and head
        level(`${p.key === "start" ? "BS " : p.key === "end" ? "TS " : ""}${lv(p.z0)}`, A.text);
      } else {
        // two levels: TS where the flight below arrives, BS where the next one starts
        const out = p.walk[p.walk.length - 1];
        const hOut = turn === "straight" ? h : turn === "left" ? (h + 1) % 4 : turn === "right" ? (h + 3) % 4 : (h + 2) % 4;
        const inset = (text, heading) => (DIRS[heading][1] === 0 ? textW(text, A.small) / 2 : A.small * 0.75) + A.small * 0.9;
        if (p.key !== "start") {
          const text = `TS ${lv(p.z0)}`;
          const s = inset(text, h);
          level(text, A.small, { at: at(c, h, s, 0), alts: [at(c, h, s, w / 4), at(c, h, s, -w / 4), at(c, h, s, w / 3), at(c, h, s, -w / 3)], inside: true });
        }
        if (p.key !== "end") {
          const text = `BS ${lv(p.z1)}`;
          const s = -inset(text, hOut);
          level(text, A.small, { at: at(out, hOut, s, 0), alts: [at(out, hOut, s, w / 4), at(out, hOut, s, -w / 4), at(out, hOut, s, w / 3), at(out, hOut, s, -w / 3)], inside: true });
        }
      }
    }
  }

  // Walking line: a dot at the foot, an arrow at the head
  P.poly(LAYERS.WALKLINE, walk, false, "walk");
  plan.push({ t: "circle", layer: LAYERS.WALKLINE, c: walk[0], r: A.dot });
  const last = flightPieces[flightPieces.length - 1];
  const end = walk[walk.length - 1];
  const dEnd = vec(last.h);
  const nEnd = vec((last.h + 1) % 4);
  const base = { x: end.x - dEnd.x * A.arrow, y: end.y - dEnd.y * A.arrow };
  plan.push({
    t: "solid",
    layer: LAYERS.WALKLINE,
    pts: [end, { x: base.x + nEnd.x * A.arrow * 0.3, y: base.y + nEnd.y * A.arrow * 0.3 }, { x: base.x - nEnd.x * A.arrow * 0.3, y: base.y - nEnd.y * A.arrow * 0.3 }],
  });

  // Width across the foot of the stair
  P.dim(at(foot, h0, 0, -w / 2), at(foot, h0, 0, w / 2), vec((h0 + 2) % 4), A.gap, fmtLen(w, units), "width");

  // BS before the first step (beyond the width), TS after the last. A landing at that end carries
  // them instead; when it slopes, its outer edge has a level of its own.
  const hasStart = stair.startLength > 0;
  const hasEnd = stair.endLength > 0;
  const bsText = `${hasStart ? "" : "BS "}${lv(0)}`;
  const bsAt = at(foot, h0, -(A.gap + A.small * 1.8 + A.text * 0.6 + textW(bsText, A.text) / 2), 0);
  const first = flightPieces[0];
  const outside = (f, s, side) => at(f.c, f.h, s, side * (w / 2 + A.text * 1.1));
  if (!hasStart || sloped) labels.push({
    at: bsAt,
    // behind the start; if the stair wraps round behind it, beside the first step, else on it
    alts: hasStart ? [] : [outside(first, tread / 2, 1), outside(first, tread / 2, -1)],
    onStep: hasStart ? null : [at(first.c, first.h, tread / 2, 0), at(first.c, first.h, tread / 2, w / 4), at(first.c, first.h, tread / 2, -w / 4)],
    off: true,
    lines: [{ text: bsText, h: A.text }],
    tag: "foot",
    layer: LAYERS.LEVELS,
  });
  const tsText = `${hasEnd ? "" : "TS "}${lv(topLevel)}`;
  const tsReach = DIRS[last.h][1] === 0 ? textW(tsText, A.text) / 2 : A.text;
  if (!hasEnd || sloped) labels.push({
    at: at(end, last.h, A.text * 0.8 + tsReach, 0),
    alts: hasEnd ? [] : [outside(last, last.length - tread / 2, 1), outside(last, last.length - tread / 2, -1)],
    onStep: hasEnd ? null : [0, w / 4, -w / 4].flatMap((t) => [at(last.c, last.h, Math.max(0, last.length - tread / 2), t), at(last.c, last.h, last.length / 2, t)]),
    off: true,
    lines: [{ text: tsText, h: A.text }],
    tag: "head",
    layer: LAYERS.LEVELS,
  });

  // Overall footprint (only adds information when the stair turns)
  const fw = footprint.maxX - footprint.minX;
  const fh = footprint.maxY - footprint.minY;
  if (hasTurns) {
    const off = A.gap * 2.6;
    P.dim({ x: footprint.minX, y: footprint.minY }, { x: footprint.maxX, y: footprint.minY }, { x: 0, y: -1 }, off, fmtLen(fw, units), "footprint");
    P.dim({ x: footprint.maxX, y: footprint.minY }, { x: footprint.maxX, y: footprint.maxY }, { x: 1, y: 0 }, off, fmtLen(fh, units), "footprint");
  } else if (pieces.length > 1) {
    // A straight stair: the total under the chain of flights and landings
    P.dim(at(foot, h0, 0, -w / 2), at(foot, h0, stair.run, -w / 2), vec((h0 + 3) % 4), A.gap * 2.2, fmtLen(stair.run, units), "run");
  }

  // A stair that passes over itself: the part of a lower piece under a higher one is hidden,
  // drawn dashed on its own layer. A piece mostly covered gives up its dimensions and its label;
  // the crossing carries the clear height and both levels.
  const crossings = findCrossings(pieces);
  const hiddenIn = (pt, id) => crossings.some((x) => x.lower.id === id && insideBox(pt, x.region));
  if (crossings.length > 0) {
    const area = (b) => Math.max(1e-6, (b.maxX - b.minX) * (b.maxY - b.minY));
    const covered = new Set(crossings.filter((x) => area(x.region) / area(x.lower.box) >= 0.5).map((x) => x.lower.id));
    plan.splice(0, plan.length, ...plan.filter((p) => !(covered.has(p.tag) && p.layer === LAYERS.DIM)));
    hideUnder(plan, crossings, walk, walkOwner);
    crossings.forEach((x) => {
      const r = x.region;
      // a landing overhead: the crossing label already gives its level
      const i = sloped ? -1 : labels.findIndex((l) => l.piece === x.upper && l.piece.kind === "landing");
      if (i >= 0) labels.splice(i, 1);
      labels.push({
        at: { x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 },
        lines: [
          { text: `CLR ${fmt2(x.clearance / 100)}`, h: A.text },
          { text: `${lv(x.upperLevel)} / ${lv(x.lowerLevel)}`, h: A.small },
        ],
        tag: "crossing",
        layer: LAYERS.TEXT,
        first: true,
      });
    });
  }

  // Place the labels: crossings and levels first, then the flights, each where it belongs or a
  // little along its own piece; a flight label with nowhere to go is left out.
  const pad = A.small * 0.45;
  const boxOfLabel = (l, ctr) => {
    const bw = Math.max(...l.lines.map((ln) => textW(ln.text, ln.h))) + pad * 2;
    const bh = l.lines.reduce((s, ln) => s + ln.h * 1.5, 0) + pad;
    return { minX: ctr.x - bw / 2, maxX: ctr.x + bw / 2, minY: ctr.y - bh / 2, maxY: ctr.y + bh / 2 };
  };
  const order = [...labels.filter((l) => l.first), ...labels.filter((l) => !l.first && l.layer === LAYERS.LEVELS), ...labels.filter((l) => !l.first && l.layer !== LAYERS.LEVELS)];
  // the walking line's dot and arrowhead stay clear too (they keep text away; they cut nothing)
  const keepOut = [
    { minX: foot.x - A.dot * 2, maxX: foot.x + A.dot * 2, minY: foot.y - A.dot * 2, maxY: foot.y + A.dot * 2 },
    { minX: Math.min(end.x, base.x) - A.arrow * 0.4, maxX: Math.max(end.x, base.x) + A.arrow * 0.4, minY: Math.min(end.y, base.y) - A.arrow * 0.4, maxY: Math.max(end.y, base.y) + A.arrow * 0.4 },
  ];
  // Which way each landing drains: an arrow at its true angle with the fall beside it, on a part
  // of the landing the walking line leaves free
  if (sloped) {
    for (const p of pieces.filter((q) => q.kind === "landing")) {
      const mid = { x: (p.box.minX + p.box.maxX) / 2, y: (p.box.minY + p.box.maxY) / 2 };
      if (hiddenIn(mid, p.id)) continue;
      const f = flowVector(p);
      const n = { x: -f.y, y: f.x };
      const text = `${fmtCm(p.slope)}%`;
      const half = Math.min(0.42 * scale, Math.min(p.box.maxX - p.box.minX, p.box.maxY - p.box.minY) * 0.18 + 0.12 * scale);
      // the fall is written under the arrow, or beside one that runs up or down the sheet
      const beside = Math.abs(f.y) > 0.8;
      const tw = textW(text, A.small);
      const reach = { x: Math.abs(f.x) * half + A.arrow * 0.24, y: Math.abs(f.y) * half + A.small * 0.5 };
      const label = beside ? { x: reach.x + A.small * 0.6 + tw / 2, y: 0 } : { x: 0, y: -Math.abs(f.y) * half - A.small * 1.1 };
      const boxAt = (q) =>
        beside
          ? { minX: q.x - reach.x, maxX: q.x + label.x + tw / 2, minY: q.y - reach.y, maxY: q.y + reach.y }
          : { minX: q.x - Math.max(reach.x, tw / 2 + A.small / 2), maxX: q.x + Math.max(reach.x, tw / 2 + A.small / 2), minY: q.y - reach.y - A.small * 1.3, maxY: q.y + reach.y };
      const spots = [];
      for (const u of [0.5, 0.3, 0.7]) for (const t of [-0.27, 0.27, 0.77, -0.77]) spots.push(at(p.c, p.h, p.depth * u, t * w));
      const legs = p.walk.map((q, k) => [k ? p.walk[k - 1] : p.c, q]);
      const cost = (q) => {
        const b = boxAt(q);
        const off = b.minX < p.box.minX || b.maxX > p.box.maxX || b.minY < p.box.minY || b.maxY > p.box.maxY ? 1 : 0;
        return off * 4 + legs.filter(([a, z]) => splitByBox(a, z, b).some((x) => x.hidden)).length * 2 + (keepOut.some((k) => overlapArea(k, b) > 0) ? 3 : 0);
      };
      const inPiece = spots.filter((q) => insideBox(q, p.box));
      const spot = inPiece.reduce((a, b) => (cost(b) < cost(a) ? b : a));
      const tip = { x: spot.x + f.x * half, y: spot.y + f.y * half };
      const neck = { x: tip.x - f.x * A.arrow * 0.7, y: tip.y - f.y * A.arrow * 0.7 };
      P.line(LAYERS.SLOPE, { x: spot.x - f.x * half, y: spot.y - f.y * half }, neck, p.id);
      plan.push({
        t: "solid",
        layer: LAYERS.SLOPE,
        pts: [tip, { x: neck.x + n.x * A.arrow * 0.24, y: neck.y + n.y * A.arrow * 0.24 }, { x: neck.x - n.x * A.arrow * 0.24, y: neck.y - n.y * A.arrow * 0.24 }],
        tag: p.id,
      });
      P.text(LAYERS.SLOPE, { x: spot.x + label.x, y: spot.y + label.y }, text, A.small, { tag: p.id });
      keepOut.push(boxAt(spot));
    }
  }
  const masks = [...keepOut];
  const pieceBoxes = pieces.map((p) => p.box);
  // dimensions are in the way too: their lines and their text
  const thin = A.small * 0.3;
  const dimBoxes = plan
    .filter((p) => p.layer === LAYERS.DIM)
    .map((p) => {
      if (p.t === "line") return { minX: Math.min(p.a.x, p.b.x) - thin, maxX: Math.max(p.a.x, p.b.x) + thin, minY: Math.min(p.a.y, p.b.y) - thin, maxY: Math.max(p.a.y, p.b.y) + thin };
      if (p.t !== "text") return null;
      const half = (p.text.length * p.h * 0.75) / 2;
      const vertical = Math.abs(Math.abs(p.rot ?? 0) - 90) < 1;
      return vertical ? { minX: p.p.x - p.h * 1.2, maxX: p.p.x + p.h * 1.2, minY: p.p.y - half, maxY: p.p.y + half } : { minX: p.p.x - half, maxX: p.p.x + half, minY: p.p.y - p.h * 1.2, maxY: p.p.y + p.h * 1.2 };
    })
    .filter(Boolean);
  for (const l of order) {
    if (l.piece && hiddenIn(l.at, l.piece.id)) continue; // under a higher piece: the crossing says it
    const tries = [l.at, ...(l.alts ?? [])];
    const step = A.text * 1.6;
    if (l.piece && l.piece.kind === "flight") {
      const { c, h, length: L } = l.piece;
      tries.push(at(c, h, L * 0.25, 0), at(c, h, L * 0.75, 0), at(c, h, L / 2, w / 4), at(c, h, L / 2, -w / 4));
    } else if (!l.alts || l.inside) {
      if (!l.inside) for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [-1, 0], [0, 2], [0, -2]]) tries.push({ x: l.at.x + dx * step * 2, y: l.at.y + dy * step });
    }
    // how much a spot would cover: other labels, the dot and arrow, and — for BS/TS — the stair itself
    const cost = (t, onStair = false) => {
      const b = boxOfLabel(l, t);
      const sum = (list) => list.reduce((acc, m) => acc + overlapArea(m, b), 0);
      return sum(masks) + sum(dimBoxes) * 4 + (l.off && !onStair ? sum(pieceBoxes) : 0);
    };
    const scored = tries.map((t) => ({ t, c: cost(t) }));
    // BS / TS with no clear spot beside the stair go on the first / last step itself
    if (l.onStep && !scored.some((x) => x.c <= 0)) scored.unshift(...l.onStep.map((t) => ({ t, c: cost(t, true) })).sort((a, b) => a.c - b.c));
    const best = scored.find((x) => x.c <= 0) ?? (l.layer === LAYERS.LEVELS || l.first ? scored.reduce((a, b) => (b.c < a.c ? b : a)) : null);
    const spot = best?.t;
    if (!spot) continue;
    const box = boxOfLabel(l, spot);
    masks.push(box);
    let y = box.maxY - pad / 2;
    for (const ln of l.lines) {
      y -= ln.h * 0.75;
      P.text(l.layer, { x: spot.x, y }, ln.text, ln.h, { tag: l.tag });
      y -= ln.h * 0.75;
    }
  }
  cutUnder(plan, masks.slice(keepOut.length));

  // ---------------- SECTION (unfolded along the walking line) ----------------
  const section = [];
  const S = makeKit(section, A);
  const lead = 100;
  const tail = 100;
  const depth = sloped ? Math.max(20, A.small * 3.4) : 20; // room under the lowest landing for its fall
  const profile = stairProfile(stair);
  const line = profileLine(profile);
  const endX = stair.run;
  const footX = 0;
  // a stair that drops on its first landing still stands on a base below its lowest point
  const baseY = Math.min(0, ...line.map((q) => q.y)) - depth;
  S.poly(LAYERS.SECTION, [{ x: -lead, y: 0 }, ...line, { x: endX + tail, y: topLevel }, { x: endX + tail, y: baseY }, { x: -lead, y: baseY }], true);

  // Chain under: each flight and landing, then the total
  for (const s of profile) {
    if (s.s1 - s.s0 > EPS) S.dim({ x: s.s0, y: baseY }, { x: s.s1, y: baseY }, { x: 0, y: -1 }, A.gap, fmtLen(s.s1 - s.s0, units), s.id);
  }
  if (profile.length > 1) S.dim({ x: footX, y: baseY }, { x: endX, y: baseY }, { x: 0, y: -1 }, A.gap * 2.2, fmtLen(endX, units), "run");

  // Heights on the right: each flight's rise, then the total
  const vx = endX + tail;
  const flightSpans = profile.filter((s) => s.kind === "flight");
  flightSpans.forEach((s) => S.dim({ x: vx, y: s.z0 }, { x: vx, y: s.z1 }, { x: 1, y: 0 }, A.gap, fmtLen(s.z1 - s.z0, units), s.id));
  if (profile.length > 1) S.dim({ x: vx, y: 0 }, { x: vx, y: topLevel }, { x: 1, y: 0 }, A.gap * 2.2, fmtLen(topLevel, units), "rise");

  // Levels, falls and flight notes. A sloping landing has a level at each end.
  S.level({ x: -lead * 0.55, y: 0 }, baseLevel, { tag: "bottom", prefix: hasStart ? "" : "BS " });
  const markW = A.level * 2.8 + A.text * 3;
  for (const s of profile) {
    if (s.kind !== "landing") continue;
    const len = s.s1 - s.s0;
    const yAt = (x) => s.z0 + ((x - s.s0) / len) * (s.z1 - s.z0);
    const mark = (x, z, prefix) => S.level({ x, y: yAt(x) }, baseLevel + z, { tag: s.id, prefix });
    if (!sloped) mark((s.s0 + s.s1) / 2, s.z0, s.key === "start" ? "BS " : s.key === "end" ? "TS " : "");
    else if (len > markW * 2.2) {
      if (s.key !== "start") mark(s.s0 + A.level, s.z0, "TS ");
      if (s.key !== "end") mark(s.s1 - markW, s.z1, "BS ");
    } else mark((s.s0 + s.s1) / 2 - markW / 3, s.key === "end" ? s.z0 : s.z1, s.key === "end" ? "TS " : "BS ");
    // the fall along the walk, under the surface; a sideways fall doesn't show in a section
    const along = s.slope * Math.cos((s.flow * Math.PI) / 180);
    if (Math.abs(along) > 0.05) {
      const dir = along > 0 ? -1 : 1;
      const mx = (s.s0 + s.s1) / 2;
      const half = Math.min(0.42 * scale, len * 0.3);
      const y = Math.min(s.z0, s.z1) - A.small * 1.1;
      const tip = { x: mx + dir * half, y };
      S.line(LAYERS.SLOPE, { x: mx - dir * half, y }, { x: tip.x - dir * A.arrow * 0.7, y }, s.id);
      section.push({ t: "solid", layer: LAYERS.SLOPE, pts: [tip, { x: tip.x - dir * A.arrow * 0.7, y: y + A.arrow * 0.24 }, { x: tip.x - dir * A.arrow * 0.7, y: y - A.arrow * 0.24 }], tag: s.id });
      S.text(LAYERS.SLOPE, { x: mx, y: y - A.small * 1.2 }, `${fmtCm(Math.abs(Math.round(along * 100) / 100))}%`, A.small, { tag: s.id });
    }
  }
  S.level({ x: endX + tail * 0.35, y: topLevel }, baseLevel + topLevel, { tag: "top", prefix: hasEnd ? "" : "TS " });
  flightSpans.forEach((s) => {
    const midX = (s.s0 + s.s1) / 2;
    const midY = (s.z0 + s.z1) / 2;
    // above the pitch line of the flight, clear of the nosings
    S.text(LAYERS.TEXT, { x: midX - A.text * 1.2, y: midY + riser + A.text * 1.2 }, flightNote(s.risers), A.text, {
      align: "right",
      valign: "baseline",
      tag: s.id,
    });
  });

  // Walking up to the left: the section climbs to the left too
  if (h0 === 2) mirrorPrims(section);

  const planBounds = primitiveBounds(plan);
  const sectionBounds = primitiveBounds(section);
  return {
    plan: { prims: plan, bounds: planBounds },
    section: { prims: section, bounds: sectionBounds },
    pieces,
    overlaps,
    footprint: { ...footprint, width: fw, height: fh },
    levels: { top: baseLevel + topLevel, base: baseLevel },
    hasTurns,
  };
}

/** Mirror primitives left to right in place, keeping text readable. */
export function mirrorPrims(prims) {
  const m = (p) => ({ x: -p.x, y: p.y });
  const swap = { left: "right", right: "left", center: "center" };
  for (const p of prims) {
    if (p.t === "line") {
      p.a = m(p.a);
      p.b = m(p.b);
    } else if (p.t === "poly" || p.t === "solid") p.pts = p.pts.map(m);
    else if (p.t === "circle") p.c = m(p.c);
    else if (p.t === "text") {
      p.p = m(p.p);
      // a mirrored direction at angle r reads at -r; at -90 it turns round to read upwards
      let rot = -(p.rot ?? 0);
      if (rot <= -90 + EPS) {
        rot += 180;
        p.valign = p.valign === "baseline" ? "top" : p.valign === "top" ? "baseline" : p.valign;
      } else p.align = swap[p.align] ?? p.align;
      p.rot = rot;
    }
  }
  return prims;
}

/** Rough extents of a primitive list, text included (estimated from its height and length). */
export function primitiveBounds(prims) {
  const xs = [];
  const ys = [];
  const addPt = (p) => {
    xs.push(p.x);
    ys.push(p.y);
  };
  for (const p of prims) {
    if (p.t === "line") {
      addPt(p.a);
      addPt(p.b);
    } else if (p.t === "poly" || p.t === "solid") p.pts.forEach(addPt);
    else if (p.t === "circle") {
      addPt({ x: p.c.x - p.r, y: p.c.y - p.r });
      addPt({ x: p.c.x + p.r, y: p.c.y + p.r });
    } else if (p.t === "text") {
      const half = p.text.length * p.h * 0.32 + p.h;
      addPt({ x: p.p.x - half, y: p.p.y - half });
      addPt({ x: p.p.x + half, y: p.p.y + half });
    }
  }
  if (xs.length === 0) return { minX: 0, maxX: 1, minY: 0, maxY: 1 };
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

// ---- Stairs that pass over themselves ----

export const DEFAULT_HEADROOM = 210; // cm of clear height needed under a flight that passes overhead
export const STRUCTURE = 20; // cm assumed between a walking surface and the underside of its slab

/** Lowest and highest walking surface of a piece over a plan region (cm above the bottom). */
function surfaceRange(piece, box) {
  const corners = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.minX, y: box.maxY },
    { x: box.maxX, y: box.maxY },
  ];
  if (piece.kind === "landing") {
    const z = corners.map((q) => landingLevel(piece, q));
    return { min: Math.min(...z), max: Math.max(...z) };
  }
  const d = DIRS[piece.h];
  const s = corners.map((q) => (q.x - piece.c.x) * d[0] + (q.y - piece.c.y) * d[1]);
  const from = Math.min(...s);
  const to = Math.max(...s);
  const z = piece.treads.filter((t) => t.s1 > from + 1e-3 && t.s0 < to - 1e-3).map((t) => t.z);
  if (z.length === 0) return { min: piece.z1, max: piece.z1 };
  return { min: Math.min(...z), max: Math.max(...z) };
}

/**
 * Pieces that overlap in plan, with the clear height between them. Walking up, later pieces are
 * higher, so the later one of a pair is the one overhead. `ok` when the clearance is enough.
 */
export function findCrossings(pieces, { minHeadroom = DEFAULT_HEADROOM } = {}) {
  const out = [];
  for (const [lower, upper] of findOverlaps(pieces)) {
    const region = {
      minX: Math.max(lower.box.minX, upper.box.minX),
      maxX: Math.min(lower.box.maxX, upper.box.maxX),
      minY: Math.max(lower.box.minY, upper.box.minY),
      maxY: Math.min(lower.box.maxY, upper.box.maxY),
    };
    const upperLevel = surfaceRange(upper, region).min;
    const lowerLevel = surfaceRange(lower, region).max;
    const clearance = upperLevel - STRUCTURE - lowerLevel;
    out.push({ lower, upper, region, clearance, upperLevel, lowerLevel, ok: clearance >= minHeadroom - EPS });
  }
  return out;
}

/**
 * Mirror one turning landing at a time; the first change that leaves no crossing short of headroom.
 * `rebuild(turns)` gives the stair with those turns.
 */
export function crossingFix(stair, rebuild, opts = {}) {
  const turns = stair.turns;
  for (let k = turns.length - 1; k >= 0; k--) {
    if (turns[k] === "straight") continue;
    const tryTurns = [...turns];
    tryTurns[k] = MIRROR[turns[k]];
    const next = rebuild(tryTurns);
    if (next && findCrossings(layoutPieces(next, opts), opts).every((c) => c.ok)) return { landing: k, turn: tryTurns[k] };
  }
  return null;
}

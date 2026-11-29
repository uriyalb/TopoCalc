// Drawings of a computed stair: a plan (with turning landings) and a section unfolded along
// the walking line. Pure geometry — the stair itself comes from lib/stairs.js unchanged.
//
// Everything is in centimetres, x to the right and y up (CAD convention). The output is a list
// of layered primitives that the screen preview, the DXF writer and the SVG writer all draw,
// so the three always match.
//
// Annotation sizes (text, ticks, offsets) follow a drawing scale, e.g. 50 for 1:50, so that
// they come out at a normal size on paper: 2.5 mm text at 1:50 is 12.5 cm in the drawing.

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

/** Length of landing i along the walk: its own, else the stair's, else the default. */
const landingLen = (stair, i, landingLength) => stair.landingLengths?.[i] ?? landingLength;

/**
 * The pieces of the stair in plan, walking up: flights and landings, each an axis-aligned rectangle.
 * Every landing is as long as its length along the walk (at least the stair's width when it turns):
 * a straight landing carries straight on; an L landing is as wide as the flight and the next flight
 * leaves from its side at the far end; a U landing spans both flights, the return flight running
 * back alongside the first. `startHeading` 0 walks up to the east (left to right), 2 to the west.
 */
export function layoutPieces(stair, { landingLength, width, turns = [], startHeading = 0 }) {
  const { flights, tread } = stair;
  const w = width;
  const pieces = [];
  let c = { x: 0, y: 0 };
  let h = startHeading;
  flights.forEach((risers, i) => {
    const L = Math.max(0, (risers - 1) * tread);
    pieces.push({ kind: "flight", index: i, id: `f${i}`, c, h, length: L, risers, ...rectFrame(c, h, 0, L, -w / 2, w / 2) });
    c = at(c, h, L, 0);
    if (i < flights.length - 1) {
      const turn = turns[i] ?? "straight";
      const len = landingLen(stair, i, landingLength);
      const a = turn === "straight" ? len : Math.max(len, w);
      const piece = { kind: "landing", index: i, id: `l${i}`, c, h, turn, depth: a };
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
  });
  return pieces;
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
    text(LAYERS.LEVELS, { x: p.x + s, y: p.y + s + A.small * 0.35 }, fmtLevel(value), A.small, { align: "left", valign: "baseline", tag: opts.tag });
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

/** Rough box of a text primitive (rotations here are multiples of 90°). */
function textBox(p) {
  const len = p.text.length * p.h * 0.62;
  const vertical = Math.abs(Math.abs(p.rot ?? 0) - 90) < 1;
  const along = p.align === "left" ? [0, len] : p.align === "right" ? [-len, 0] : [-len / 2, len / 2];
  const flip = (p.rot ?? 0) < 0 || Math.abs((p.rot ?? 0) - 180) < 1;
  const a = flip ? [-along[1], -along[0]] : along;
  const across = p.valign === "baseline" ? [0, p.h] : p.valign === "top" ? [-p.h, 0] : [-p.h / 2, p.h / 2];
  return vertical
    ? { minX: p.p.x - across[1], maxX: p.p.x - across[0], minY: p.p.y + a[0], maxY: p.p.y + a[1] }
    : { minX: p.p.x + a[0], maxX: p.p.x + a[1], minY: p.p.y + across[0], maxY: p.p.y + across[1] };
}

/** Drop flight notes and TS/BS labels that would print over one already kept; later ones win. */
function decollide(prims) {
  const movable = (p) => p.t === "text" && ((p.layer === LAYERS.TEXT && p.tag !== "crossing") || /^(TS|BS) /.test(p.text));
  const kept = [];
  const drop = new Set();
  for (let i = prims.length - 1; i >= 0; i--) {
    const p = prims[i];
    if (!movable(p)) continue;
    const b = textBox(p);
    if (kept.some((k) => overlapArea(k, b) > 0)) drop.add(p);
    else kept.push(b);
  }
  if (drop.size) prims.splice(0, prims.length, ...prims.filter((p) => !drop.has(p)));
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
 * @param opts      { landingLength, width, turns, baseLevel (cm), scale (e.g. 50), units ('m'|'cm'|'mm') }
 */
export function buildStairDrawing(stair, { landingLength, width, turns = [], startHeading = 0, baseLevel = 0, scale = 50, units = "m" }) {
  const A = annotationSizes(scale);
  const w = width;
  const { tread, riser, flights } = stair;
  const pieces = layoutPieces(stair, { landingLength, width: w, turns, startHeading });
  const h0 = startHeading;
  const origin = { x: 0, y: 0 };
  const overlaps = findOverlaps(pieces);
  const footprint = boundsOf(pieces.map((p) => p.box));
  const hasTurns = turns.slice(0, flights.length - 1).some((t) => t && t !== "straight");

  // Levels at the start of each flight, and at the top
  const levels = [];
  let acc = 0;
  flights.forEach((r) => {
    levels.push(acc);
    acc += r * riser;
  });
  const topLevel = acc;

  // ---------------- PLAN ----------------
  const plan = [];
  const P = makeKit(plan, A);
  const probe = A.gap * 2;
  let stepNo = 0;
  const walk = [{ x: 0, y: 0 }];
  const walkOwner = [null]; // the piece each walking-line segment (ending at walk[i]) runs over
  const flightPieces = pieces.filter((p) => p.kind === "flight");
  const landingPieces = pieces.filter((p) => p.kind === "landing");

  for (const p of pieces) {
    if (p.kind === "flight") {
      const { c, h, length: L, risers, id } = p;
      if (L > EPS) P.poly(LAYERS.OUTLINE, p.pts, true, id);
      for (let k = 0; k < risers; k++) P.line(LAYERS.RISERS, at(c, h, k * tread, -w / 2), at(c, h, k * tread, w / 2), id);
      const { ang } = P.readable(vec(h));
      for (let k = 0; k < risers; k++) {
        stepNo++;
        P.text(LAYERS.NUMBERS, at(c, h, k * tread + tread / 2, w / 4), `${stepNo}`, A.small, { rot: ang, tag: id });
      }
      walk.push(at(c, h, L, 0));
      walkOwner.push(id);

      // Dimension on a free side (right first), the note on the other free side or beyond the dimension.
      // A flight boxed in on both sides (the middle of a switchback) gets its note inside and no
      // dimension: the overall dimensions and the run breakdown carry it.
      const right = sideIsFree(p, -1, pieces, w, probe);
      const left = sideIsFree(p, 1, pieces, w, probe);
      const note = `${risers}R ${fmtCm(riser)}/${fmtCm(tread)}`;
      // TS / BS: top and bottom of step, at the head and the foot of the flight, in a row of their own
      let tsbsSide = 1;
      let tsbsOff = 0;
      if (right || left) {
        const dimSide = right ? -1 : 1;
        const n = vec((h + 1) % 4);
        const side = { x: n.x * dimSide, y: n.y * dimSide };
        if (L > EPS) P.dim(at(c, h, 0, (dimSide * w) / 2), at(c, h, L, (dimSide * w) / 2), side, A.gap, fmtLen(L, units), id);
        const noteSide = right && left ? 1 : dimSide;
        const noteOff = right && left ? w / 2 + A.text : w / 2 + A.gap + A.text * 1.6;
        P.text(LAYERS.TEXT, at(c, h, L / 2, noteSide * noteOff), note, A.text, { rot: ang, tag: id });
        tsbsSide = noteSide;
        tsbsOff = noteOff + A.text * 1.4;
      } else {
        P.text(LAYERS.TEXT, at(c, h, L / 2, -w / 4), note, A.small, { rot: ang, tag: id });
      }
      // (a flight boxed in on both sides leaves its levels to the landings around it)
      if (right || left) {
        const forward = Math.abs(ang - (Math.atan2(vec(h).y, vec(h).x) * 180) / Math.PI) < 1; // text reads the way you walk
        const foot = levels[p.index];
        // at the stair's own foot and head the labels point away from it; beside a landing, along the flight
        const first = p.index === 0;
        const last = p.index === flights.length - 1;
        P.text(LAYERS.LEVELS, at(c, h, 0, tsbsSide * tsbsOff), `BS ${fmtLevel(baseLevel + foot)}`, A.small, { rot: ang, align: forward === first ? "right" : "left", tag: id });
        P.text(LAYERS.LEVELS, at(c, h, L, tsbsSide * tsbsOff), `TS ${fmtLevel(baseLevel + foot + risers * riser)}`, A.small, {
          rot: ang,
          align: forward === last ? "left" : "right",
          tag: id,
        });
      }
    } else {
      const { c, h, depth: a, turn, id } = p;
      P.poly(LAYERS.OUTLINE, p.pts, true, id);
      walk.push(...p.walk);
      p.walk.forEach(() => walkOwner.push(id));
      // Level mark inside the landing, clear of the walking line. Its text runs to the right,
      // so it starts at the landing's left edge.
      const lv = levels[p.index + 1];
      const guide =
        turn === "straight" ? at(c, h, a / 2, -w / 4) : turn === "left" ? at(c, h, (a - w / 2) / 2, -w / 4) : turn === "right" ? at(c, h, (a - w / 2) / 2, w / 4) : at(c, h, a / 4, turn === "uleft" ? w / 2 : -w / 2);
      const horizontal = DIRS[h][1] === 0; // walking east or west
      const spot = {
        x: p.box.minX + A.level,
        y: horizontal || turn === "uleft" || turn === "uright" ? guide.y : (p.box.minY + p.box.maxY) / 2,
      };
      P.level(spot, baseLevel + lv, { tag: id });
      if (turn === "straight") {
        const right = sideIsFree(p, -1, pieces, w, probe);
        const sgn = right ? -1 : 1;
        const n = vec((h + 1) % 4);
        P.dim(at(c, h, 0, (sgn * w) / 2), at(c, h, a, (sgn * w) / 2), { x: n.x * sgn, y: n.y * sgn }, A.gap, fmtLen(a, units), id);
      }
    }
  }

  // Walking line: dot at the bottom, arrow at the top, UP beside the start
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
  P.text(LAYERS.WALKLINE, at(origin, h0, Math.min(tread / 2, A.text * 1.5), -w / 4), "UP", A.small, { rot: 0 });

  // Width across the bottom of the first flight
  P.dim(at(origin, h0, 0, -w / 2), at(origin, h0, 0, w / 2), vec((h0 + 2) % 4), A.gap, fmtLen(w, units), "width");
  // Bottom and top levels, just outside the stair (level text runs to the right)
  P.level(h0 === 2 ? { x: A.gap * 1.6, y: 0 } : at(origin, h0, -A.gap * 1.6 - A.text * 3, 0), baseLevel, { tag: "bottom" });
  P.level(at(end, last.h, A.gap * 0.8 + A.text, 0), baseLevel + topLevel, { tag: "top" });

  // Overall footprint (only adds information when the stair turns)
  const fw = footprint.maxX - footprint.minX;
  const fh = footprint.maxY - footprint.minY;
  if (hasTurns) {
    const off = A.gap * 2.6;
    P.dim({ x: footprint.minX, y: footprint.minY }, { x: footprint.maxX, y: footprint.minY }, { x: 0, y: -1 }, off, fmtLen(fw, units), "footprint");
    P.dim({ x: footprint.maxX, y: footprint.minY }, { x: footprint.maxX, y: footprint.maxY }, { x: 1, y: 0 }, off, fmtLen(fh, units), "footprint");
  } else if (flights.length > 1) {
    // A straight stair: the total under the chain of flights and landings
    P.dim(at(origin, h0, 0, -w / 2), at(origin, h0, stair.run, -w / 2), vec((h0 + 3) % 4), A.gap * 2.2, fmtLen(stair.run, units), "run");
  }

  // A stair that passes over itself is seen from above: the part of a lower piece under a higher
  // one is hidden, drawn dashed on its own layer, and its text left out. The clear height and
  // both levels are noted beside the crossing.
  const crossings = findCrossings(pieces, stair, {});
  if (crossings.length > 0) {
    // A piece mostly covered by a higher one gives up its notes and dimensions: they would sit on
    // the higher piece's, and the note at the crossing says what matters about it.
    const area = (b) => Math.max(1e-6, (b.maxX - b.minX) * (b.maxY - b.minY));
    const covered = new Set(crossings.filter((x) => area(x.region) / area(x.lower.box) >= 0.5).map((x) => x.lower.id));
    const annotation = (p) => p.layer === LAYERS.DIM || (p.t === "text" && (p.layer === LAYERS.TEXT || /^(TS|BS) /.test(p.text)));
    plan.splice(0, plan.length, ...plan.filter((p) => !(covered.has(p.tag) && annotation(p))));
    hideUnder(plan, crossings, walk, walkOwner);

    // Notes at each crossing, outside the stair on its nearer free side (top or left), by a leader
    const fp = boundsOf(pieces.map((p) => p.box));
    const reach = A.gap * 1.2 + A.text * 5.5; // beyond the flights' dimensions, notes and TS/BS
    const notes = crossings.map((x) => {
      const r = x.region;
      const c = { x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 };
      return { x, c, side: fp.maxY - c.y <= c.x - fp.minX ? "top" : "left" };
    });
    const labelW = A.text * 6.5;
    const labelH = A.text * 2.6;
    for (const side of ["top", "left"]) {
      const mine = notes.filter((n) => n.side === side).sort((a, b) => (side === "top" ? a.c.x - b.c.x : b.c.y - a.c.y));
      let next = -Infinity;
      for (const n of mine) {
        const { x, c } = n;
        let label;
        let path;
        if (side === "top") {
          const lx = Math.max(c.x, next);
          next = lx + labelW;
          label = { x: lx, y: fp.maxY + reach };
          path = [c, { x: c.x, y: label.y - A.text * 0.6 }, { x: lx, y: label.y - A.text * 0.6 }];
        } else {
          const ly = next === -Infinity ? c.y : Math.min(c.y, next);
          next = ly - labelH;
          label = { x: fp.minX - reach, y: ly };
          path = [c, { x: fp.minX - reach + A.text * 0.6, y: c.y }, { x: fp.minX - reach + A.text * 0.6, y: ly }];
        }
        const align = side === "top" ? "left" : "right";
        const tx = side === "top" ? label.x : label.x;
        P.poly(LAYERS.TEXT, path, false, "crossing");
        plan.push({ t: "circle", layer: LAYERS.TEXT, c, r: A.dot * 0.6, tag: "crossing" });
        P.text(LAYERS.TEXT, { x: tx, y: label.y }, `CLR ${fmt2(x.clearance / 100)}`, A.text, { align, valign: "baseline", tag: "crossing" });
        P.text(LAYERS.TEXT, { x: tx, y: label.y - A.small * 0.5 }, `${fmtLevel(baseLevel + x.upperLevel)} OVER ${fmtLevel(baseLevel + x.lowerLevel)}`, A.small, {
          align,
          valign: "top",
          tag: "crossing",
        });
      }
    }
  }

  // Notes and TS/BS never print on top of each other: the later (higher) piece's stay
  decollide(plan);

  // ---------------- SECTION (unfolded along the walking line) ----------------
  const section = [];
  const S = makeKit(section, A);
  const lead = 100;
  const tail = 100;
  const depth = 20;
  const prof = [
    { x: -lead, y: 0 },
    { x: 0, y: 0 },
  ];
  let x = 0;
  let y = 0;
  const flightSpans = [];
  const landingSpans = [];
  flights.forEach((r, f) => {
    const x0 = x;
    const y0 = y;
    for (let i = 1; i <= r; i++) {
      y += riser;
      prof.push({ x, y });
      if (i < r) {
        x += tread;
        prof.push({ x, y });
      }
    }
    flightSpans.push({ x0, x1: x, y0, y1: y, r, id: `f${f}` });
    if (f < flights.length - 1) {
      const len = landingLen(stair, f, landingLength);
      landingSpans.push({ x0: x, x1: x + len, y, id: `l${f}` });
      x += len;
      prof.push({ x, y });
    }
  });
  const endX = x;
  prof.push({ x: endX + tail, y });
  S.poly(LAYERS.SECTION, [...prof, { x: endX + tail, y: -depth }, { x: -lead, y: -depth }], true);

  // Chain under: each flight and landing, then the total
  const chainY = -depth;
  const pieceDims = [...flightSpans.map((s) => ({ ...s, kind: "f" })), ...landingSpans.map((s) => ({ ...s, kind: "l" }))].sort((a, b) => a.x0 - b.x0);
  for (const s of pieceDims) {
    if (s.x1 - s.x0 > EPS) S.dim({ x: s.x0, y: chainY }, { x: s.x1, y: chainY }, { x: 0, y: -1 }, A.gap, fmtLen(s.x1 - s.x0, units), s.id);
  }
  if (pieceDims.length > 1) S.dim({ x: 0, y: chainY }, { x: endX, y: chainY }, { x: 0, y: -1 }, A.gap * 2.2, fmtLen(endX, units), "run");

  // Heights on the right: each flight's rise, then the total
  const vx = endX + tail;
  flightSpans.forEach((s) => S.dim({ x: vx, y: s.y0 }, { x: vx, y: s.y1 }, { x: 1, y: 0 }, A.gap, fmtLen(s.y1 - s.y0, units), s.id));
  if (flightSpans.length > 1) S.dim({ x: vx, y: 0 }, { x: vx, y: topLevel }, { x: 1, y: 0 }, A.gap * 2.2, fmtLen(topLevel, units), "rise");

  // Levels and flight notes
  S.level({ x: -lead * 0.55, y: 0 }, baseLevel, { tag: "bottom" });
  landingSpans.forEach((s) => S.level({ x: (s.x0 + s.x1) / 2, y: s.y }, baseLevel + s.y, { tag: s.id }));
  S.level({ x: endX + tail * 0.45, y: topLevel }, baseLevel + topLevel, { tag: "top" });
  flightSpans.forEach((s) => {
    const midX = (s.x0 + s.x1) / 2;
    const midY = (s.y0 + s.y1) / 2;
    // above the pitch line of the flight, clear of the nosings
    S.text(LAYERS.TEXT, { x: midX - A.text * 1.2, y: midY + riser + A.text * 1.2 }, `${s.r}R ${fmtCm(riser)}/${fmtCm(tread)}`, A.text, {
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
    levels: { flights: levels.map((l) => baseLevel + l), top: baseLevel + topLevel, base: baseLevel },
    hasTurns,
    landingPieces,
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

/** Mirror one turning landing at a time and return the first change that clears every overlap. */
export function overlapFix(stair, opts) {
  const turns = [...(opts.turns ?? [])];
  for (let k = turns.length - 1; k >= 0; k--) {
    if (!turns[k] || turns[k] === "straight") continue;
    const tryTurns = [...turns];
    tryTurns[k] = MIRROR[turns[k]];
    if (findOverlaps(layoutPieces(stair, { ...opts, turns: tryTurns })).length === 0) return { landing: k, turn: tryTurns[k] };
  }
  return null;
}

// ---- Stairs that pass over themselves ----

export const DEFAULT_HEADROOM = 210; // cm of clear height needed under a flight that passes overhead
export const STRUCTURE = 20; // cm assumed between a walking surface and the underside of its slab

/** Level (cm above the bottom) at the start of each flight. */
export const flightStartLevels = (stair) => {
  const out = [];
  let acc = 0;
  for (const r of stair.flights) {
    out.push(acc);
    acc += r * stair.riser;
  }
  return out;
};

/** Lowest and highest walking surface of a piece over a plan region (cm above the bottom). */
function surfaceRange(piece, box, stair, starts) {
  if (piece.kind === "landing") {
    const l = starts[piece.index + 1];
    return { min: l, max: l };
  }
  const d = DIRS[piece.h];
  const s = [
    [box.minX, box.minY],
    [box.maxX, box.minY],
    [box.minX, box.maxY],
    [box.maxX, box.maxY],
  ].map(([x, y]) => Math.min(piece.length, Math.max(0, (x - piece.c.x) * d[0] + (y - piece.c.y) * d[1])));
  const y0 = starts[piece.index];
  // On tread k (between riser k and k+1) the surface is k+1 risers up; the last riser lands at the flight's end.
  const at = (v) => y0 + stair.riser * Math.min(piece.risers, 1 + Math.floor(v / stair.tread + EPS));
  // the far edge belongs to the tread before it, hence the small step back
  return { min: at(Math.min(...s)), max: at(Math.max(0, Math.max(...s) - 1e-3)) };
}

/**
 * Pieces that overlap in plan, with the clear height between them. Walking up, later pieces are
 * higher, so the later one of a pair is the one overhead. `ok` when the clearance is enough.
 */
export function findCrossings(pieces, stair, { minHeadroom = DEFAULT_HEADROOM } = {}) {
  const starts = flightStartLevels(stair);
  const out = [];
  for (const [lower, upper] of findOverlaps(pieces)) {
    const region = {
      minX: Math.max(lower.box.minX, upper.box.minX),
      maxX: Math.min(lower.box.maxX, upper.box.maxX),
      minY: Math.max(lower.box.minY, upper.box.minY),
      maxY: Math.min(lower.box.maxY, upper.box.maxY),
    };
    const upperLevel = surfaceRange(upper, region, stair, starts).min;
    const lowerLevel = surfaceRange(lower, region, stair, starts).max;
    const clearance = upperLevel - STRUCTURE - lowerLevel;
    out.push({ lower, upper, region, clearance, upperLevel, lowerLevel, ok: clearance >= minHeadroom - EPS });
  }
  return out;
}

/** Mirror one turning landing at a time; the first change that leaves no crossing short of headroom. */
export function crossingFix(stair, opts) {
  const turns = [...(opts.turns ?? [])];
  for (let k = turns.length - 1; k >= 0; k--) {
    if (!turns[k] || turns[k] === "straight") continue;
    const tryTurns = [...turns];
    tryTurns[k] = MIRROR[turns[k]];
    const crossings = findCrossings(layoutPieces(stair, { ...opts, turns: tryTurns }), stair, opts);
    if (crossings.every((c) => c.ok)) return { landing: k, turn: tryTurns[k] };
  }
  return null;
}

// ---- Landing lengths and filling the run ----

/**
 * The stair with a length for every landing, and its run, fit and slope worked out from them.
 * Landings take their own length when one is set, else `base`. With `fill` and a run limit, the
 * landings without their own length share whatever run is left, so the stair ends on the limit.
 * A turning landing is never shorter than the stair is wide.
 */
export function withLandings(stair, { base, overrides = {}, fill = false, availableRun = null, turns = [], width = 0 }) {
  const n = stair.landings;
  const own = (i) => (Number.isFinite(overrides[i]) ? overrides[i] : null);
  const floor = (i) => (turns[i] && turns[i] !== "straight" ? width : 0);
  const lengths = Array.from({ length: n }, (_, i) => Math.max(own(i) ?? base, floor(i)));
  const treadRun = stair.treads * stair.tread;
  const sum = (ls) => ls.reduce((a, b) => a + b, 0);
  const auto = lengths.map((_, i) => i).filter((i) => own(i) == null);
  let filled = 0;
  if (fill && availableRun != null && auto.length > 0) {
    const extra = availableRun - treadRun - sum(lengths);
    if (extra > EPS) {
      // whole centimetres each, any odd bit to the last one, so the stair ends on the limit
      const each = Math.floor(extra / auto.length);
      auto.forEach((i) => (lengths[i] += each));
      lengths[auto[auto.length - 1]] += Math.round((extra - each * auto.length) * 1000) / 1000;
      filled = extra;
    }
  }
  const run = Math.round((treadRun + sum(lengths)) * 1000) / 1000;
  return {
    ...stair,
    landingLengths: lengths,
    landingAuto: lengths.map((_, i) => own(i) == null),
    filled,
    run,
    fits: availableRun == null || run <= availableRun + EPS,
    overBy: availableRun == null ? 0 : Math.round(Math.max(0, run - availableRun) * 1000) / 1000,
    slopePct: run > 0 ? (stair.rise / run) * 100 : null,
    slopeDeg: run > 0 ? (Math.atan2(stair.rise, run) * 180) / Math.PI : null,
  };
}

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion, animate, AnimatePresence } from "framer-motion";
import { fmtLevel, layoutPieces } from "@/lib/stairPlan";
import { landingName } from "@/lib/stairProfile";
import { LandingCard, FlightCard, Floating, MiniStepper, placeCard, useMeasure } from "@/components/StairsLandingCard";
import { FlowArrow, FlowDial, LengthHandle, DIAL_R, GRIP_R, WATER, flowText } from "@/components/StairsHandles";

export { TurnIcon } from "@/components/StairsLandingCard";

const HL = "#c026d3"; // the glossary highlight
const RED = "#dc2626";
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const GHOST_WIDE = 48; // px: the dashed "add a landing" frame at either end
const NARROW = 560; // px: below this the plan turns so the stair climbs up the screen

/**
 * The panel's size. Its height is set by CSS, never by the drawing, so a page that grows
 * (and gains a scrollbar) can't feed back into the drawing's size.
 */
function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 600, h: 420 });
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([entry]) => setSize({ w: Math.max(240, entry.contentRect.width), h: Math.max(200, entry.contentRect.height) }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/**
 * A view of the plan: rotation `theta` (deg, counter-clockwise), scale k (px per cm) and offset.
 * Screen x = tx + k·x', y = ty − k·y', where (x', y') is the plan point turned by theta.
 */
const turn = (p, theta) => {
  const r = (theta * Math.PI) / 180;
  const c = Math.round(Math.cos(r) * 1e9) / 1e9;
  const s = Math.round(Math.sin(r) * 1e9) / 1e9;
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
};
const turnedBox = (b, theta) => {
  const pts = [
    { x: b.minX, y: b.minY },
    { x: b.maxX, y: b.minY },
    { x: b.minX, y: b.maxY },
    { x: b.maxX, y: b.maxY },
  ].map((p) => turn(p, theta));
  return { minX: Math.min(...pts.map((p) => p.x)), maxX: Math.max(...pts.map((p) => p.x)), minY: Math.min(...pts.map((p) => p.y)), maxY: Math.max(...pts.map((p) => p.y)) };
};

function fitView(b, w, h, p, theta) {
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const k = Math.max(0.01, Math.min((w - p.l - p.r) / bw, (h - p.t - p.b) / bh));
  return { k, tx: p.l + (w - p.l - p.r - bw * k) / 2 - b.minX * k, ty: p.t + (h - p.t - p.b - bh * k) / 2 + b.maxY * k, w, h, theta };
}

/** Does the box still sit comfortably in this view? Then the view doesn't need to move. */
function stillFits(v, b, fit, p) {
  const x0 = v.tx + b.minX * v.k;
  const x1 = v.tx + b.maxX * v.k;
  const y0 = v.ty - b.maxY * v.k;
  const y1 = v.ty - b.minY * v.k;
  const inside = x0 >= p.l * 0.8 && x1 <= v.w - p.r * 0.8 && y0 >= p.t * 0.6 && y1 <= v.h - p.b * 0.6;
  return inside && v.theta === fit.theta && v.k >= fit.k / 1.7; // and not left tiny
}

/**
 * A view that stays put while the stair still fits in it, and glides to a new one when it must
 * change — no recentring jump each time a landing turns. While something is dragged it holds the
 * `anchor` ({ x, y } turned plan point, at: screen point) still and doesn't move for anything else.
 */
function useSteadyView(b, w, h, pads, theta, anchor) {
  const fit = fitView(b, w, h, pads, theta);
  const [view, setView] = useState(fit);
  const cur = useRef(fit);
  const key = `${b.minX.toFixed(1)},${b.maxX.toFixed(1)},${b.minY.toFixed(1)},${b.maxY.toFixed(1)},${w},${h},${theta},${pads.l},${pads.r},${pads.t},${pads.b},${Boolean(anchor)}`;
  useLayoutEffect(() => {
    const from = cur.current;
    const set = (v) => {
      cur.current = v;
      setView(v);
    };
    // the panel resized or the drawing turned round: follow at once
    if (from.w !== w || from.h !== h || from.theta !== theta) return set(fit);
    if (anchor) return undefined;
    if (stillFits(from, b, fit, pads)) return set(from);
    const ctl = animate(0, 1, {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (t) => set({ k: from.k + (fit.k - from.k) * t, tx: from.tx + (fit.tx - from.tx) * t, ty: from.ty + (fit.ty - from.ty) * t, w, h, theta }),
    });
    return () => ctl.stop();
  }, [key]);
  const shown = view.w === w && view.h === h && view.theta === theta ? view : fit;
  if (!anchor) return shown;
  const held = { ...shown, tx: anchor.at.x - anchor.x * shown.k, ty: anchor.at.y + anchor.y * shown.k };
  cur.current = held; // let go from here
  return held;
}

const boxOf = (pieces) => ({
  minX: Math.min(...pieces.map((p) => p.box.minX)),
  maxX: Math.max(...pieces.map((p) => p.box.maxX)),
  minY: Math.min(...pieces.map((p) => p.box.minY)),
  maxY: Math.max(...pieces.map((p) => p.box.maxY)),
});

const middle = (p) => ({ x: (p.box.minX + p.box.maxX) / 2, y: (p.box.minY + p.box.maxY) / 2 });

const chipWidth = (text) => String(text).length * 6.6 + 12;

/** A white chip with a black border, as used across the app. */
function Chip({ x, y, children, tone = "white", onClick, label }) {
  const text = String(children);
  const w = chipWidth(text) + (onClick ? 12 : 0);
  const fill = tone === "dark" ? "#1a2e05" : tone === "red" ? RED : "#fff";
  const ink = tone === "white" ? "#000" : tone === "dark" ? "#bef264" : "#fff";
  return (
    <g
      pointerEvents={onClick ? "all" : "none"}
      className={onClick ? "cursor-pointer" : undefined}
      onClick={onClick}
      role={onClick ? "button" : undefined}
      aria-label={label}
    >
      <rect x={x - w / 2} y={y - 10} width={w} height={20} fill={fill} stroke="#000" strokeWidth="2" />
      <text x={x - (onClick ? 6 : 0)} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="900" fill={ink} style={{ fontVariantNumeric: "tabular-nums" }}>
        {text}
      </text>
      {/* a tiny pencil: this one can be changed */}
      {onClick && <path d={`M ${x + w / 2 - 12} ${y + 4} l 6 -6 l 2 2 l -6 6 z`} fill="#000" />}
    </g>
  );
}

/** What a drag is doing, in numbers, beside the handle. */
function Readout({ x, y, w, water, children }) {
  const text = String(children);
  const cw = text.length * 7 + 16;
  const cx = Math.max(cw / 2 + 4, Math.min(w - cw / 2 - 4, x));
  const cy = Math.max(14, y);
  return (
    <g pointerEvents="none" data-readout="">
      <rect x={cx - cw / 2} y={cy - 12} width={cw} height={24} fill={water ? WATER : "#000"} stroke="#000" strokeWidth="2" />
      <text x={cx} y={cy + 4} textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff" style={{ fontVariantNumeric: "tabular-nums" }}>
        {text}
      </text>
    </g>
  );
}

/** Base level as a small input on the drawing. */
function LevelEdit({ x, y, value, onChange, onClose }) {
  return (
    <Floating x={x} y={y} label="Level at the bottom" className="flex items-center gap-1 px-2 py-1">
      <span className="text-[10px] font-black uppercase text-lime-800">Bottom</span>
      <input
        autoFocus
        inputMode="decimal"
        defaultValue={(value / 100).toFixed(2)}
        aria-label="Level at the bottom, in metres"
        onBlur={(e) => {
          const v = parseFloat(e.target.value);
          if (Number.isFinite(v)) onChange(Math.round(v * 100));
          onClose();
        }}
        onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && e.currentTarget.blur()}
        className="w-16 border-2 border-black bg-white px-1 font-mono text-sm font-black outline-none"
      />
      <span className="text-xs font-black text-lime-700">m</span>
    </Floating>
  );
}

/**
 * The stair from above, in the app's own style. Tap a landing for a small card beside it (turns
 * and length); tap the width or the bottom level to change them right there. While a turn is
 * previewed the rest of the stair is drawn dashed where it would go; picking it swings the stair
 * into place under a view that only moves when it has to. On a phone the plan turns so the stair
 * climbs up the screen.
 */
export default function StairsPlan({ stair, rebuild, pieces, crossings, levels, onWidth, onBaseLevel, startHeading = 0, highlight, onHighlight, editor, footprint, showHint, minHeadroom }) {
  const { width } = stair;
  const { piece: sel, tool, landing, flight: flightEdit, select } = editor;
  const [ref, { w, h: height }] = useSize();
  const [preview, setPreview] = useState(null); // turn hovered in the card
  const [editing, setEditing] = useState(null); // "width" | "base"
  const [held, setHeld] = useState(null); // what a drag keeps still: { id, inner, at }
  const side = useRef(null);
  const selId = sel?.id ?? null;
  useEffect(() => {
    setPreview(null);
    side.current = null;
    if (selId != null) setEditing(null);
  }, [selId]);

  const flip = startHeading === 2;
  const narrow = w < NARROW;
  const theta = narrow ? (flip ? -90 : 90) : 0;
  const GHOST = narrow ? 32 : GHOST_WIDE;

  const ghost = useMemo(() => {
    if (sel?.kind !== "landing" || preview == null || preview === sel.turn) return null;
    const turns = [...stair.turns];
    turns[sel.key] = preview;
    const next = rebuild({ turns });
    return next && layoutPieces(next, { startHeading });
  }, [sel, preview, stair, startHeading]);

  // Screen direction of a heading under this view, and room for chips on the side the stair starts from
  const sdir = (hd) => {
    const t = turn({ x: DIRS[hd][0], y: DIRS[hd][1] }, theta);
    return { x: t.x, y: -t.y };
  };
  const u0 = sdir(startHeading);
  const base = w < NARROW ? 40 : 56;
  const pads = { l: base, r: base, t: 46, b: 46 };
  const addStart = editor.addEnds && stair.startLength === 0;
  const addEnd = editor.addEnds && stair.endLength === 0;
  const g0 = addStart ? GHOST + 4 : 0;
  if (u0.x > 0.5) pads.l = 140 + g0;
  else if (u0.x < -0.5) pads.r = 140 + g0;
  else if (u0.y < -0.5) pads.b = 96 + g0;
  else pads.t = 96 + g0;
  const headDir = sdir(pieces[pieces.length - 1].h);
  if (addEnd) {
    if (headDir.x > 0.5) pads.r += GHOST;
    else if (headDir.x < -0.5) pads.l += GHOST;
    else if (headDir.y < -0.5) pads.t += GHOST;
    else pads.b += GHOST;
  }

  // The view follows the stair, not the preview: a hovered turn must never move the card under the pointer
  const b = turnedBox(boxOf(pieces), theta);
  // A dragged landing keeps its inner edge still, so its handle stays under the pointer
  const heldPiece = held && pieces.find((p) => p.id === held.id);
  const inner = (p) => (p.key === "start" ? { x: p.c.x + DIRS[p.h][0] * p.depth, y: p.c.y + DIRS[p.h][1] * p.depth } : p.c);
  const anchor = heldPiece ? { ...turn(held.centre ? middle(heldPiece) : inner(heldPiece), theta), at: held.at } : null;
  const { k, tx, ty } = useSteadyView(b, w, height, pads, theta, anchor);
  const S = (p) => {
    const t = turn(p, theta);
    return { x: tx + t.x * k, y: ty - t.y * k };
  };
  const path = (pts) => `M ${pts.map((p) => S(p)).map((q) => `${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" L ")} Z`;
  const sbox = (bx) => {
    const pts = [S({ x: bx.minX, y: bx.minY }), S({ x: bx.maxX, y: bx.maxY })];
    return { x0: Math.min(pts[0].x, pts[1].x), x1: Math.max(pts[0].x, pts[1].x), y0: Math.min(pts[0].y, pts[1].y), y1: Math.max(pts[0].y, pts[1].y) };
  };
  // Pieces are drawn in cm inside one transformed group, so they can morph while the view glides
  const r = (theta * Math.PI) / 180;
  const c = Math.round(Math.cos(r) * 1e9) / 1e9;
  const s = Math.round(Math.sin(r) * 1e9) / 1e9;
  const matrix = `matrix(${k * c} ${-k * s} ${-k * s} ${-k * c} ${tx} ${ty})`;
  const wpath = (pts) => `M ${pts.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" L ")} Z`;
  const px = (n) => n / k; // n screen pixels in cm
  // the bridge's hard shadow: 6 px right and down on screen, in plan cm
  const shadow = { x: (6 * c - 6 * s) / k, y: (-6 * s - 6 * c) / k };
  const srot = (hd) => {
    const d = sdir(hd);
    return (Math.atan2(d.x, -d.y) * 180) / Math.PI; // CSS rotation of an "up" arrow
  };

  // Which pieces sit on top of another (a bridge), and which crossings are too low
  const bridges = new Set(crossings.filter((x) => x.ok).map((x) => x.upper.id));
  const tooLow = crossings.filter((x) => !x.ok);
  const firstAfter = sel ? pieces.indexOf(sel) : Infinity;
  const moving = (i) => ghost && i >= firstAfter;

  // Walking line: centre of every flight, around the landings
  const foot = pieces[0].c;
  const walk = [foot];
  for (const p of pieces) {
    if (p.kind === "flight") {
      const d = DIRS[p.h];
      walk.push({ x: p.c.x + d[0] * p.length, y: p.c.y + d[1] * p.length });
    } else walk.push(...(p.walk ?? []));
  }
  const dEnd = headDir;
  const ang = Math.atan2(dEnd.y, dEnd.x);
  const tip = S(walk[walk.length - 1]);
  const head = 13;
  const arrow = `M ${tip.x} ${tip.y} L ${tip.x - head * Math.cos(ang) + (head / 1.6) * Math.sin(ang)} ${tip.y - head * Math.sin(ang) - (head / 1.6) * Math.cos(ang)} L ${tip.x - head * Math.cos(ang) - (head / 1.6) * Math.sin(ang)} ${tip.y - head * Math.sin(ang) + (head / 1.6) * Math.cos(ang)} Z`;
  const walkKey = stair.turns.join(",") + pieces.length + startHeading + theta;

  // Grid in plan cm: 1 m, or 5 m when 1 m would be a blur
  const gstep = k * 100 >= 14 ? 100 : k * 500 >= 14 ? 500 : 0;
  const grid = [];
  if (gstep) {
    const inv = (sx, sy) => turn({ x: (sx - tx) / k, y: (ty - sy) / k }, -theta);
    const corners = [inv(0, 0), inv(w, 0), inv(0, height), inv(w, height)];
    const gx0 = Math.floor(Math.min(...corners.map((p) => p.x)) / gstep) * gstep;
    const gx1 = Math.max(...corners.map((p) => p.x));
    const gy0 = Math.floor(Math.min(...corners.map((p) => p.y)) / gstep) * gstep;
    const gy1 = Math.max(...corners.map((p) => p.y));
    for (let gx = gx0; gx <= gx1; gx += gstep) grid.push(<line key={`gx${gx}`} x1={gx} x2={gx} y1={gy0} y2={gy1} />);
    for (let gy = gy0; gy <= gy1; gy += gstep) grid.push(<line key={`gy${gy}`} y1={gy} y2={gy} x1={gx0} x2={gx1} />);
  }

  const spring = held ? { duration: 0 } : { type: "spring", stiffness: 170, damping: 22 };

  const piece = (p, i) => {
    const flight = p.kind === "flight";
    const isSel = sel && sel.id === p.id;
    const lit = !isSel && (highlight === p.id || (highlight === "landing" && !flight));
    const d = wpath(p.pts);
    const fade = moving(i) ? 0.25 : 1;
    const pick =
      flight && !editor.canPickFlight
        ? undefined
        : (e) => {
            e.stopPropagation();
            select(isSel ? null : p.id);
          };
    return (
      <motion.g key={p.id} animate={{ opacity: fade }} transition={{ duration: 0.2 }}>
        {bridges.has(p.id) && <motion.path animate={{ d }} initial={false} transition={spring} transform={`translate(${shadow.x} ${shadow.y})`} fill="#000" />}
        <motion.path
          animate={{ d }}
          initial={false}
          transition={spring}
          fill={flight ? "url(#plan-hatch)" : isSel ? "#bef264" : "#d9f99d"}
          stroke="#000"
          strokeWidth={isSel ? 5 : 3}
          strokeLinejoin="miter"
          vectorEffect="non-scaling-stroke"
          className={pick ? "cursor-pointer" : ""}
          onClick={pick}
          data-piece={p.id}
          onMouseEnter={() => onHighlight?.(p.id)}
          onMouseLeave={() => onHighlight?.(null)}
        />
        {/* a wider, invisible edge so small landings are easy to tap */}
        {!flight && <motion.path animate={{ d }} initial={false} transition={spring} fill="none" stroke="transparent" strokeWidth="18" vectorEffect="non-scaling-stroke" className="cursor-pointer" onClick={pick} />}
        {lit && <path d={d} fill={HL} fillOpacity="0.22" stroke={HL} strokeWidth="3" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
        {/* step lines */}
        {flight &&
          Array.from({ length: Math.max(0, p.risers - (stair.topTread > 0 ? 1 : 2)) }, (_, j) => {
            const st = (j + 1) * stair.tread;
            const dd = DIRS[p.h];
            const n = DIRS[(p.h + 1) % 4];
            const a = { x: p.c.x + dd[0] * st + (n[0] * width) / 2, y: p.c.y + dd[1] * st + (n[1] * width) / 2 };
            const z = { x: p.c.x + dd[0] * st - (n[0] * width) / 2, y: p.c.y + dd[1] * st - (n[1] * width) / 2 };
            return <motion.line key={j} initial={false} animate={{ x1: a.x, y1: a.y, x2: z.x, y2: z.y }} transition={spring} stroke="#000" strokeWidth="1.5" vectorEffect="non-scaling-stroke" pointerEvents="none" />;
          })}
        {/* the top tread, when it is the one being talked about */}
        {flight && highlight === "toptread" && stair.topTread > 0 && (
          <path
            d={wpath(
              [
                [p.length - stair.topTread, -1],
                [p.length, -1],
                [p.length, 1],
                [p.length - stair.topTread, 1],
              ].map(([u, t]) => ({ x: p.c.x + DIRS[p.h][0] * u + (DIRS[(p.h + 1) % 4][0] * t * width) / 2, y: p.c.y + DIRS[p.h][1] * u + (DIRS[(p.h + 1) % 4][1] * t * width) / 2 }))
            )}
            fill={HL}
            fillOpacity="0.35"
            stroke={HL}
            strokeWidth="3"
            vectorEffect="non-scaling-stroke"
            pointerEvents="none"
          />
        )}
      </motion.g>
    );
  };

  // ---- Chips: only the ones that fit; the start and the top always ----
  const o = S(foot);
  const past = { x: tip.x + dEnd.x * (addEnd ? GHOST + 4 : 0), y: tip.y + dEnd.y * (addEnd ? GHOST + 4 : 0) };
  const horizontal = Math.abs(u0.x) > 0.5;
  const halfW = (width / 2) * k;
  const nrm = { x: -u0.y, y: u0.x };
  const bc = { x: o.x - u0.x * (16 + g0), y: o.y - u0.y * (16 + g0) }; // the width bracket, just behind the start
  const widthLabel = horizontal ? { x: o.x - u0.x * (40 + g0), y: o.y } : { x: o.x, y: o.y - u0.y * (32 + g0) };
  const startChip = horizontal ? { x: o.x - u0.x * (100 + g0), y: o.y } : { x: o.x, y: o.y - u0.y * (62 + g0) };
  const topChip = Math.abs(dEnd.x) > 0.5 ? { x: past.x + dEnd.x * (14 + chipWidth(fmtLevel(levels.top)) / 2), y: past.y } : { x: past.x, y: past.y + dEnd.y * 22 };
  const clampX = (x, cw) => Math.max(cw / 2 + 3, Math.min(w - cw / 2 - 3, x));
  const clampY = (y) => Math.max(13, Math.min(height - 13, y));

  const placed = [];
  const fits = (x, y, cw) => !placed.some((q) => Math.abs(q.x - x) < (q.w + cw) / 2 + 2 && Math.abs(q.y - y) < 22);
  const chips = [];
  const put = (chip, must) => {
    const cw = chipWidth(chip.text) + (chip.onClick ? 12 : 0);
    const x = clampX(chip.x, cw);
    const y = clampY(chip.y);
    if (!must && !fits(x, y, cw)) return;
    placed.push({ x, y, w: cw });
    chips.push({ ...chip, x, y });
  };
  const editBase = (e) => {
    e.stopPropagation();
    select(null);
    setEditing("base");
  };
  put({ key: "bottom", ...startChip, text: fmtLevel(levels.base), onClick: editBase, label: "Change the level at the bottom" }, true);
  put({ key: "top", ...topChip, text: fmtLevel(levels.top) }, true);
  crossings.forEach((x) => {
    const bx = sbox(x.region);
    const cx = (bx.x0 + bx.x1) / 2;
    const cy = (bx.y0 + bx.y1) / 2 + 24;
    put({ key: `cl-${x.lower.id}-${x.upper.id}`, x: cx, y: cy, text: `↕ ${(x.clearance / 100).toFixed(2)} m`, tone: x.ok ? "white" : "red" }, true);
    // the two levels that meet here: the one overhead, then the one below it
    put({ key: `cv-${x.lower.id}-${x.upper.id}`, x: cx, y: cy + 22, text: `${fmtLevel(levels.base + x.upperLevel)} / ${fmtLevel(levels.base + x.lowerLevel)}` });
  });
  // Inside the piece when it fits there; else just beside it, step counts on one side and
  // levels on the other, where the drawing is empty.
  const pieceBoxes = pieces.map((p) => sbox(p.box));
  const busy = new Set(sel ? [sel.id] : []); // the piece in hand shows its handles instead of its labels
  const free = (x, y, cw) => pieceBoxes.every((q) => x + cw / 2 < q.x0 - 2 || x - cw / 2 > q.x1 + 2 || y + 10 < q.y0 - 2 || y - 10 > q.y1 + 2);
  const putNear = (p, bx, chip, sideSign) => {
    const cw = chipWidth(chip.text);
    const cx = (bx.x0 + bx.x1) / 2;
    const cy = (bx.y0 + bx.y1) / 2;
    const lift = chip.lift ?? 0; // room left under the level for the flow arrow
    if (bx.x1 - bx.x0 >= cw + 4 && bx.y1 - bx.y0 >= 22 + lift * 2) return put({ ...chip, x: cx, y: cy - lift });
    const n = sdir((p.h + 1) % 4); // the walker's left, on screen
    for (const sg of [sideSign, -sideSign]) {
      const reach = Math.abs(n.x) > 0.5 ? (bx.x1 - bx.x0) / 2 + cw / 2 + 6 : (bx.y1 - bx.y0) / 2 + 16;
      const x = cx + n.x * sg * reach;
      const y = cy + n.y * sg * reach;
      if (x - cw / 2 > 2 && x + cw / 2 < w - 2 && free(x, y, cw) && fits(x, y, cw)) return put({ ...chip, x, y });
    }
    return undefined;
  };
  const back = (p) => {
    const d = sdir(p.h);
    return (Math.atan2(-d.y, -d.x) * 180) / Math.PI;
  };
  // Flow arrows come first and always show; on a roomy landing the level sits above its arrow
  const arrows = [];
  if (stair.slope > 0)
    pieces.forEach((p, i) => {
      if (p.kind !== "landing" || (sel === p && tool === "flow")) return;
      const bx = pieceBoxes[i];
      const m = S(middle(p));
      const least = Math.min(bx.x1 - bx.x0, bx.y1 - bx.y0);
      const roomy = bx.y1 - bx.y0 >= 58 && bx.x1 - bx.x0 >= 48;
      const y = roomy ? m.y + 13 + 6 * Math.abs(Math.sin(((back(p) + p.flow) * Math.PI) / 180)) : m.y;
      const size = Math.max(9, Math.min(15, least * 0.3));
      const text = bx.x1 - bx.x0 >= 118 && roomy ? `${stair.slope}%` : null;
      arrows.push({ p, x: text ? m.x - 14 : m.x, y, size, text, hit: Math.max(20, Math.min(40, least * 0.5)), roomy });
      placed.push({ x: m.x, y, w: text ? 74 : size * 2 + 8 });
    });
  const lifted = new Set(arrows.filter((q) => q.roomy).map((q) => q.p.id));
  // when there is no room for all: levels before step counts
  pieces.forEach((p, i) => {
    if (p.kind === "landing" && !busy.has(p.id)) putNear(p, pieceBoxes[i], { key: `lv-${p.id}`, text: fmtLevel(levels.base + p.z0), lift: lifted.has(p.id) ? 12 : 0 }, 1);
  });
  pieces.forEach((p, i) => {
    if (p.kind === "flight" && !busy.has(p.id)) putNear(p, pieceBoxes[i], { key: `n-${p.id}`, text: `${p.risers}`, tone: "dark" }, -1);
  });

  // ---- Handles: one kind at a time, the same size on screen at any zoom ----
  const dial = sel?.kind === "landing" && tool === "flow" && landing?.tools.includes("flow") ? S(middle(sel)) : null;
  const hold = (id, centre) => ({
    onBegin: () => {
      const p = pieces.find((q) => q.id === id);
      setHeld({ id, centre, at: S(centre ? middle(p) : inner(p)), card });
      landing.drag.onBegin();
    },
    onCommit: () => {
      setHeld(null);
      landing.drag.onCommit();
    },
    onCancel: () => {
      setHeld(null);
      landing.drag.onCancel();
    },
  });
  let grip = null;
  if (sel?.kind === "landing" && !dial && tool !== "turn") {
    const out = sel.key === "start" ? -1 : 1;
    const d = sdir(sel.h);
    const edge = sel.key === "start" ? sel.c : { x: sel.c.x + DIRS[sel.h][0] * sel.depth, y: sel.c.y + DIRS[sel.h][1] * sel.depth };
    const e = S(edge);
    // a U landing's far edge is twice as wide; take its middle
    const m = S(middle(sel));
    grip = { x: Math.abs(d.x) > 0.5 ? e.x : m.x, y: Math.abs(d.x) > 0.5 ? m.y : e.y, dir: { x: d.x * out, y: d.y * out } };
  }

  // ---- The landing card, beside the landing and off the stair ----
  const [cardRef, cardSize] = useMeasure({ w: 240, h: 120 });
  let card = null;
  if (sel) {
    let target = sbox(sel.box);
    const reach = DIAL_R + 4;
    if (dial) target = { x0: Math.min(target.x0, dial.x - reach), x1: Math.max(target.x1, dial.x + reach), y0: Math.min(target.y0, dial.y - reach), y1: Math.max(target.y1, dial.y + reach) };
    // what comes after a landing is what a turn moves: keep that in sight above all
    const weight = (i) => (i === firstAfter + 1 ? 6 : i === firstAfter - 1 ? 1.5 : i > firstAfter ? 3 : 0.6);
    const obstacles = pieces.map((p, i) => ({ ...sbox(p.box), weight: weight(i), p })).filter((q) => q.p !== sel);
    const a = dial && ((back(sel) + sel.flow) * Math.PI) / 180;
    const knob = dial ? { x: dial.x + Math.cos(a) * GRIP_R, y: dial.y + Math.sin(a) * GRIP_R } : grip;
    if (knob) obstacles.push({ x0: knob.x - 24, x1: knob.x + 24, y0: knob.y - 24, y1: knob.y + 24, weight: 20 });
    // on a phone the card is as wide as the drawing: it goes right under it instead of over the stair
    card = narrow ? { x: null, y: null } : (held?.card ?? placeCard(target, obstacles, { w, h: height }, cardSize, side.current));
    side.current = card.side;
  }

  const docked = card && card.x == null;
  let cardEl = null;
  if (sel && landing)
    cardEl = (
      <LandingCard
        key={`card-${sel.id}`}
        ref={cardRef}
        x={card.x}
        y={card.y}
        title={landingName(sel.key)}
        level={fmtLevel(levels.base + sel.z0)}
        edit={landing}
        canTurn={!landing.end}
        iconRot={srot(sel.h)}
        flowRot={back(sel)}
        preview={preview}
        onPreview={setPreview}
        faded={Boolean(held)}
        onClose={() => select(null)}
      />
    );
  else if (sel && flightEdit)
    cardEl = <FlightCard key={`card-${sel.id}`} ref={cardRef} x={card.x} y={card.y} title={`Flight ${sel.key + 1}`} level={`${fmtLevel(levels.base + sel.z0)} → ${fmtLevel(levels.base + sel.z1)}`} edit={flightEdit} onClose={() => select(null)} />;

  // the small editors open beside what they change, off the stair
  const pieceObstacles = pieces.map((p) => ({ ...sbox(p.box), weight: 2 }));
  const editAt = (at, size) => {
    const pl = placeCard({ x0: at.x - 30, x1: at.x + 30, y0: at.y - 10, y1: at.y + 10 }, pieceObstacles, { w, h: height }, size, null, 8);
    return { x: pl.x, y: pl.y };
  };

  return (
    <div className="grid min-w-0 gap-2">
    <div
      className="relative w-full min-w-0 bg-lime-50 border-4 border-black shadow-[4px_4px_0px_#000] overflow-hidden"
      onClick={() => {
        if (sel) select(null);
        setEditing(null);
      }}
    >
      <div ref={ref} className="h-[480px] sm:h-[440px] w-full">
        <svg width={w} height={height} className="block max-w-full" role="img" aria-label="The stair from above">
          <defs>
            {/* hatches in cm, sized so they look the same at any zoom */}
            <pattern id="plan-hatch" width={px(8)} height={px(8)} patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
              <rect width={px(8)} height={px(8)} fill="#84cc16" />
              <rect width={px(3)} height={px(8)} fill="#65a30d" />
            </pattern>
            <pattern id="plan-red" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="#fecaca" />
              <rect width="3" height="8" fill={RED} />
            </pattern>
          </defs>
          <g transform={matrix} stroke="#d9f99d" strokeWidth="1" vectorEffect="non-scaling-stroke">
            {grid.map((g) => React.cloneElement(g, { vectorEffect: "non-scaling-stroke" }))}
          </g>

          <g transform={matrix}>{pieces.map(piece)}</g>

          {/* Crossings that are too low */}
          {tooLow.map((x) => {
            const rg = x.region;
            const pts = [
              { x: rg.minX, y: rg.minY },
              { x: rg.maxX, y: rg.minY },
              { x: rg.maxX, y: rg.maxY },
              { x: rg.minX, y: rg.maxY },
            ];
            return <path key={`low-${x.lower.id}-${x.upper.id}`} d={path(pts)} fill="url(#plan-red)" fillOpacity="0.8" stroke={RED} strokeWidth="3" pointerEvents="none" />;
          })}

          {/* Seen from above, a higher piece hides the one below: its edges there are dashed */}
          {crossings.map((x) => {
            const rb = sbox(x.region);
            const cid = `hid-${x.lower.id}-${x.upper.id}`;
            const lo = x.lower;
            const dd = DIRS[lo.h];
            const n = DIRS[(lo.h + 1) % 4];
            const steps =
              lo.kind === "flight"
                ? Array.from({ length: Math.max(0, lo.risers - 2) }, (_, j) => {
                    const st = (j + 1) * stair.tread;
                    const a = S({ x: lo.c.x + dd[0] * st + (n[0] * width) / 2, y: lo.c.y + dd[1] * st + (n[1] * width) / 2 });
                    const z = S({ x: lo.c.x + dd[0] * st - (n[0] * width) / 2, y: lo.c.y + dd[1] * st - (n[1] * width) / 2 });
                    return `M ${a.x} ${a.y} L ${z.x} ${z.y}`;
                  }).join(" ")
                : "";
            return (
              <g key={cid} pointerEvents="none">
                <clipPath id={cid}>
                  <rect x={rb.x0} y={rb.y0} width={rb.x1 - rb.x0} height={rb.y1 - rb.y0} />
                </clipPath>
                <g clipPath={`url(#${cid})`} fill="none" stroke="#000" strokeDasharray="6 4">
                  <path d={path(lo.pts)} strokeWidth="2.5" />
                  {steps && <path d={steps} strokeWidth="1.5" />}
                </g>
              </g>
            );
          })}

          {/* Walking line, drawn again from the bottom after every turn */}
          <motion.polyline
            key={walkKey}
            points={walk.map((p) => S(p)).map((q) => `${q.x},${q.y}`).join(" ")}
            fill="none"
            stroke="#000"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, ease: "easeInOut" }}
            pointerEvents="none"
          />
          <motion.path key={`head-${walkKey}`} d={arrow} fill="#000" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} pointerEvents="none" />
          <circle cx={o.x} cy={o.y} r="6" fill="#000" pointerEvents="none" />
          {pieces
            .filter((p) => p.kind === "flight" && p.length * k > 26 && !(stair.topTread > 0 && p.length * k < 70))
            .map((p) => {
              const dd = DIRS[p.h];
              const q = S({ x: p.c.x + dd[0] * p.length * 0.78, y: p.c.y + dd[1] * p.length * 0.78 });
              return (
                <path
                  key={`chev-${p.id}`}
                  d="M -5 -6 L 3 0 L -5 6"
                  transform={`translate(${q.x} ${q.y}) rotate(${srot(p.h) - 90})`}
                  fill="none"
                  stroke="#000"
                  strokeWidth="3"
                  strokeLinecap="square"
                  pointerEvents="none"
                />
              );
            })}

          {/* Ghost: where the rest of the stair would go */}
          {ghost &&
            ghost.slice(firstAfter).map((p) => (
              <path key={`g-${p.id}`} d={path(p.pts)} fill="#c026d3" fillOpacity="0.08" stroke={HL} strokeWidth="2.5" strokeDasharray="7 5" pointerEvents="none" />
            ))}

          {/* Room for a landing at either end */}
          {[
            { key: "start", on: addStart, at: o, dir: { x: -u0.x, y: -u0.y } },
            { key: "end", on: addEnd, at: tip, dir: dEnd },
          ]
            .filter((g) => g.on)
            .map((g) => {
              const across = Math.max(36, halfW * 2);
              const flat = Math.abs(g.dir.x) > 0.5;
              const cx = g.at.x + g.dir.x * (GHOST / 2 + 3);
              const cy = g.at.y + g.dir.y * (GHOST / 2 + 3);
              const gw = flat ? GHOST - 2 : across;
              const gh = flat ? across : GHOST - 2;
              return (
                <g
                  key={g.key}
                  role="button"
                  tabIndex={0}
                  aria-label={`Add a landing at the ${g.key}`}
                  className="group cursor-pointer outline-none"
                  data-add={g.key}
                  onClick={(e) => {
                    e.stopPropagation();
                    editor.onAddEnd(g.key);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter" && e.key !== " ") return;
                    e.preventDefault();
                    editor.onAddEnd(g.key);
                  }}
                >
                  <title>{`Add a landing at the ${g.key}`}</title>
                  <rect x={cx - gw / 2} y={cy - gh / 2} width={gw} height={gh} fill="#f7fee7" stroke="#000" strokeWidth="2" strokeDasharray="6 4" className="transition-colors duration-200 group-hover:fill-lime-300 group-focus-visible:fill-lime-300" />
                  <path d={`M ${cx - 7} ${cy} H ${cx + 7} M ${cx} ${cy - 7} V ${cy + 7}`} stroke="#000" strokeWidth="3" />
                </g>
              );
            })}

          {/* Width, across the bottom of the first flight: tap to change it */}
          {(() => {
            const lit = highlight === "width" || editing === "width";
            const col = lit ? HL : "#000";
            const a = { x: bc.x + nrm.x * halfW, y: bc.y + nrm.y * halfW };
            const z = { x: bc.x - nrm.x * halfW, y: bc.y - nrm.y * halfW };
            const tk = { x: u0.x * 5, y: u0.y * 5 };
            const label = (width / 100).toFixed(2);
            const lw = chipWidth(label) + 12;
            return (
              <g>
                <g stroke={col} strokeWidth={lit ? 4 : 2} pointerEvents="none">
                  <line x1={a.x} y1={a.y} x2={z.x} y2={z.y} />
                  <line x1={a.x - tk.x} y1={a.y - tk.y} x2={a.x + tk.x} y2={a.y + tk.y} />
                  <line x1={z.x - tk.x} y1={z.y - tk.y} x2={z.x + tk.x} y2={z.y + tk.y} />
                </g>
                <g
                  className="cursor-pointer"
                  role="button"
                  aria-label="Change the stair's width"
                  onClick={(e) => {
                    e.stopPropagation();
                    select(null);
                    setEditing("width");
                  }}
                  onMouseEnter={() => onHighlight?.("width")}
                  onMouseLeave={() => onHighlight?.(null)}
                >
                  <rect x={widthLabel.x - lw / 2} y={widthLabel.y - 10} width={lw} height={20} fill="#f7fee7" stroke={col} strokeWidth="2" strokeDasharray="3 2" />
                  <text x={widthLabel.x - 6} y={widthLabel.y + 4} textAnchor="middle" fontSize="11" fontWeight="900" fill={col}>
                    {label}
                  </text>
                  <path d={`M ${widthLabel.x + lw / 2 - 12} ${widthLabel.y + 4} l 6 -6 l 2 2 l -6 6 z`} fill={col} />
                </g>
              </g>
            );
          })()}

          {/* Step counts, levels, clearances */}
          {chips.map((ch) => (
            <Chip key={ch.key} x={ch.x} y={ch.y} tone={ch.tone} onClick={ch.onClick} label={ch.label}>
              {ch.text}
            </Chip>
          ))}

          {/* Which way each landing drains: a sign at rest; tap it for the dial */}
          {arrows.map((q) => (
            <FlowArrow
              key={`fl-${q.p.id}`}
              x={q.x}
              y={q.y}
              deg={back(q.p) + q.p.flow}
              size={q.size}
              text={q.text}
              hit={q.hit}
              label={`${landingName(q.p.key)}: water runs ${flowText(q.p.flow).toLowerCase()}`}
              onPick={(e) => {
                e.stopPropagation();
                select(q.p.id, "flow");
              }}
            />
          ))}

          {/* the numbers, live, while a handle moves */}
          {held && landing && (
            <Readout x={(dial ?? grip).x} y={(dial ?? grip).y - (dial ? 90 : 34)} w={w} water={Boolean(dial)}>
              {dial ? `${flowText(landing.flow)} · ${landing.slope}% · ${landing.rise < -0.05 ? "−" : "+"}${Math.abs(landing.rise).toFixed(1)} cm` : landing.goes ? "Let go to remove" : `${(landing.length / 100).toFixed(2)} m`}
            </Readout>
          )}
        </svg>
      </div>

      {grip && landing && (
        <LengthHandle x={grip.x} y={grip.y} dir={grip.dir} cm={landing.length} pxPerCm={k} min={landing.minLength} onLength={landing.onLength} label={landingName(sel.key)} drag={hold(sel.id, false)} />
      )}
      {dial && landing && <FlowDial x={dial.x} y={dial.y} down={back(sel)} angle={landing.flow} onAngle={landing.onFlow} label={landingName(sel.key)} drag={hold(sel.id, true)} />}

      <AnimatePresence>
        {!docked && cardEl}
        {editing === "width" && (
          <Floating key="width" {...editAt(widthLabel, { w: 138, h: 44 })} label="Stair width">
            <MiniStepper label="stair width" cm={width} onChange={onWidth} min={50} />
          </Floating>
        )}
        {editing === "base" && (
          <LevelEdit key="base" {...editAt(startChip, { w: 150, h: 40 })} value={levels.base} onChange={onBaseLevel} onClose={() => setEditing(null)} />
        )}
      </AnimatePresence>

      {/* corner chips: scale, and only when they say something */}
      <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">
        <span className="block h-0.5 bg-black" style={{ width: Math.max(8, 100 * k) }} />1 m
      </div>
      {footprint && (
        <div className="pointer-events-none absolute bottom-2 right-2 border-2 border-black bg-white px-1.5 py-0.5 font-mono text-[10px] font-black">{footprint}</div>
      )}
      {showHint && !sel && !editing && pieces.some((p) => p.kind === "landing") && (
        <div className="pointer-events-none absolute top-2 left-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">{editor.canPickFlight ? "Tap a landing, a flight or a blue arrow" : "Tap a landing"}</div>
      )}
      {minHeadroom != null && crossings.length > 0 && (
        <div className="pointer-events-none absolute top-2 right-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">Headroom ≥ {(minHeadroom / 100).toFixed(2)} m</div>
      )}
    </div>
    <AnimatePresence>{docked && cardEl}</AnimatePresence>
    </div>
  );
}

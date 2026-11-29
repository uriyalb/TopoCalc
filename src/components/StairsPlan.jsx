import React, { useLayoutEffect, useMemo, useRef, useState } from "react";
import { motion, animate } from "framer-motion";
import { fmtLevel, layoutPieces } from "@/lib/stairPlan";

const HL = "#c026d3"; // the glossary highlight
const RED = "#dc2626";
export const DIR_ROT = [90, 0, -90, 180]; // screen rotation of an "up" arrow for headings E, N, W, S
const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
// Room around the stair for chips, in px: most on the start side (bottom level and width)
const padsFor = (flip) => ({ l: flip ? 76 : 124, r: flip ? 124 : 76, t: 46, b: 46 });

/**
 * The panel's size. Its height is set by CSS, never by the drawing, so a page that grows
 * (and gains a scrollbar) can't feed back into the drawing's size.
 */
function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 600, h: 420 });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setSize({ w: Math.max(240, entry.contentRect.width), h: Math.max(200, entry.contentRect.height) }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/** Turn icons drawn walking "up"; the toolbar rotates them to the stair's real direction. */
export function TurnIcon({ turn, className = "w-5 h-5" }) {
  const d = {
    straight: "M12 20V5M6 11l6-6 6 6",
    left: "M16 20v-9a3 3 0 0 0-3-3H5M9 4L5 8l4 4",
    right: "M8 20v-9a3 3 0 0 1 3-3h8M15 4l4 4-4 4",
    uleft: "M17 21V9a5 5 0 0 0-10 0v8M3 14l4 4 4-4",
    uright: "M7 21V9a5 5 0 0 1 10 0v8M13 14l4 4 4-4",
  }[turn];
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="square" strokeLinejoin="miter" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}

const boxOf = (pieces) => ({
  minX: Math.min(...pieces.map((p) => p.box.minX)),
  maxX: Math.max(...pieces.map((p) => p.box.maxX)),
  minY: Math.min(...pieces.map((p) => p.box.minY)),
  maxY: Math.max(...pieces.map((p) => p.box.maxY)),
});

/** A white chip with a black border, as used across the app. */
function Chip({ x, y, children, tone = "white", anchor = "middle" }) {
  const text = String(children);
  const w = text.length * 6.6 + 12;
  const left = anchor === "start" ? x : anchor === "end" ? x - w : x - w / 2;
  const fill = tone === "dark" ? "#1a2e05" : tone === "red" ? RED : "#fff";
  const ink = tone === "white" ? "#000" : tone === "dark" ? "#bef264" : "#fff";
  return (
    <g pointerEvents="none">
      <rect x={left} y={y - 10} width={w} height={20} fill={fill} stroke="#000" strokeWidth="2" />
      <text x={left + w / 2} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="900" fill={ink} style={{ fontVariantNumeric: "tabular-nums" }}>
        {text}
      </text>
    </g>
  );
}

/** Scale and offset that fit a box (cm) into the panel: screen x = tx + k·x, y = ty − k·y. */
function fitView(b, w, h, p) {
  const bw = Math.max(1, b.maxX - b.minX);
  const bh = Math.max(1, b.maxY - b.minY);
  const k = Math.max(0.01, Math.min((w - p.l - p.r) / bw, (h - p.t - p.b) / bh));
  return { k, tx: p.l + (w - p.l - p.r - bw * k) / 2 - b.minX * k, ty: p.t + (h - p.t - p.b - bh * k) / 2 + b.maxY * k, w, h, flip: p.l < p.r };
}

/** Does the box still sit comfortably in this view? Then the view doesn't need to move. */
function stillFits(v, b, fit, p) {
  const x0 = v.tx + b.minX * v.k;
  const x1 = v.tx + b.maxX * v.k;
  const y0 = v.ty - b.maxY * v.k;
  const y1 = v.ty - b.minY * v.k;
  const inside = x0 >= p.l * 0.8 && x1 <= v.w - p.r * 0.8 && y0 >= p.t * 0.6 && y1 <= v.h - p.b * 0.6;
  return inside && v.flip === fit.flip && v.k >= fit.k / 1.7; // and not left tiny
}

/**
 * A view that stays put while the stair still fits in it, and glides to a new one when it must
 * change — no recentring jump each time a landing turns.
 */
function useSteadyView(b, w, h, flip) {
  const p = padsFor(flip);
  const fit = fitView(b, w, h, p);
  const [view, setView] = useState(fit);
  const cur = useRef(fit);
  const key = `${b.minX.toFixed(1)},${b.maxX.toFixed(1)},${b.minY.toFixed(1)},${b.maxY.toFixed(1)},${w},${h},${flip}`;
  useLayoutEffect(() => {
    const from = cur.current;
    const set = (v) => {
      cur.current = v;
      setView(v);
    };
    if (from.w !== w || from.h !== h) return set(fit); // the panel resized: follow it at once
    if (stillFits(from, b, fit, p)) return undefined;
    const ctl = animate(0, 1, {
      duration: 0.45,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (t) => set({ k: from.k + (fit.k - from.k) * t, tx: from.tx + (fit.tx - from.tx) * t, ty: from.ty + (fit.ty - from.ty) * t, w, h }),
    });
    return () => ctl.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return view.w === w && view.h === h ? view : fit;
}

/** Chip positions nudged apart where they would cover each other. */
function spread(chips) {
  const placed = [];
  const hit = (a, b) => Math.abs(a.x - b.x) < (a.w + b.w) / 2 + 2 && Math.abs(a.y - b.y) < 22;
  return chips.map((c) => {
    const w = String(c.text).length * 6.6 + 12;
    const cx = c.anchor === "start" ? c.x + w / 2 : c.anchor === "end" ? c.x - w / 2 : c.x;
    let best = { ...c, cx, w };
    if (c.fixed !== true) {
      for (const [dx, dy] of [[0, 0], [0, 24], [0, -24], [w + 4, 0], [-w - 4, 0], [0, 48], [0, -48]]) {
        const t = { ...c, cx: cx + dx, y: c.y + dy, w };
        if (!placed.some((p) => hit({ x: t.cx, y: t.y, w }, { x: p.cx, y: p.y, w: p.w }))) {
          best = t;
          break;
        }
      }
    }
    placed.push(best);
    return best;
  });
}

/**
 * The stair from above, in the app's own style. Landings are selectable (the landing bar above
 * the drawing turns and sizes them); while a turn is previewed, the rest of the stair is drawn
 * dashed where it would go. Picking it swings the stair into place under a camera that only moves
 * when it has to.
 */
export default function StairsPlan({ stair, pieces, crossings, levels, width, landingLength, turns, startHeading = 0, highlight, onHighlight, selected, onSelect, preview, minHeadroom }) {
  const [ref, { w, h: height }] = useSize();
  const flip = startHeading === 2;

  const ghost = useMemo(() => {
    if (selected == null || preview == null || preview === turns[selected]) return null;
    const next = [...turns];
    next[selected] = preview;
    return layoutPieces(stair, { landingLength, width, turns: next, startHeading });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, preview, stair, turns.join(","), landingLength, width, startHeading]);

  const b = boxOf(ghost ? [...pieces, ...ghost] : pieces);
  const { k, tx, ty } = useSteadyView(b, w, height, flip);
  const X = (x) => tx + x * k;
  const Y = (y) => ty - y * k;
  const path = (pts) => `M ${pts.map((p) => `${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" L ")} Z`;
  // Pieces are drawn in cm inside a scaled group, so they can morph while the view glides
  const wpath = (pts) => `M ${pts.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" L ")} Z`;
  const px = (n) => n / k; // n screen pixels in cm

  // Which pieces sit on top of another (a bridge), and which crossings are too low
  const bridges = new Set(crossings.filter((c) => c.ok).map((c) => c.upper.id));
  const tooLow = crossings.filter((c) => !c.ok);
  const firstAfter = selected == null ? Infinity : pieces.findIndex((p) => p.id === `l${selected}`);
  const moving = (i) => ghost && i >= firstAfter;

  // Walking line: centre of every flight, around the landings
  const walk = [{ x: 0, y: 0 }];
  for (const p of pieces) {
    if (p.kind === "flight") {
      const d = DIRS[p.h];
      walk.push({ x: p.c.x + d[0] * p.length, y: p.c.y + d[1] * p.length });
    } else walk.push(...(p.walk ?? []));
  }
  const last = walk[walk.length - 1];
  const lastFlight = pieces[pieces.length - 1];
  const ang = Math.atan2(-DIRS[lastFlight.h][1], DIRS[lastFlight.h][0]); // screen angle, y down
  const tip = { x: X(last.x), y: Y(last.y) };
  const head = 13;
  const arrow = `M ${tip.x} ${tip.y} L ${tip.x - head * Math.cos(ang) + (head / 1.6) * Math.sin(ang)} ${tip.y - head * Math.sin(ang) - (head / 1.6) * Math.cos(ang)} L ${tip.x - head * Math.cos(ang) - (head / 1.6) * Math.sin(ang)} ${tip.y - head * Math.sin(ang) + (head / 1.6) * Math.cos(ang)} Z`;
  const walkKey = turns.join(",") + pieces.length + startHeading;

  // 1 m grid, aligned to the stair's start, over the whole panel
  const grid = [];
  const gx0 = Math.ceil(-tx / k / 100) * 100;
  for (let gx = gx0; X(gx) <= w; gx += 100) grid.push(<line key={`gx${gx}`} x1={X(gx)} x2={X(gx)} y1={0} y2={height} />);
  const gy0 = Math.floor(ty / k / 100) * 100;
  for (let gy = gy0; Y(gy) <= height; gy -= 100) grid.push(<line key={`gy${gy}`} y1={Y(gy)} y2={Y(gy)} x1={0} x2={w} />);

  const sel = selected != null ? pieces.find((p) => p.id === `l${selected}`) : null;
  const spring = { type: "spring", stiffness: 170, damping: 22 };

  const piece = (p, i) => {
    const flight = p.kind === "flight";
    const lit = highlight === p.id || (highlight === "landing" && !flight);
    const isSel = sel && sel.id === p.id;
    const d = wpath(p.pts);
    const fade = moving(i) ? 0.25 : 1;
    return (
      <motion.g key={p.id} animate={{ opacity: fade }} transition={{ duration: 0.2 }}>
        {bridges.has(p.id) && <motion.path animate={{ d }} initial={false} transition={spring} transform={`translate(${px(6)} ${-px(6)})`} fill="#000" />}
        <motion.path
          animate={{ d }}
          initial={false}
          transition={spring}
          fill={flight ? "url(#plan-hatch)" : isSel ? "#bef264" : "#d9f99d"}
          stroke="#000"
          strokeWidth={isSel ? 5 : 3}
          strokeLinejoin="miter"
          vectorEffect="non-scaling-stroke"
          className={flight ? "" : "cursor-pointer"}
          onClick={
            flight
              ? undefined
              : (e) => {
                  e.stopPropagation();
                  onSelect(isSel ? null : p.index);
                }
          }
          onMouseEnter={() => onHighlight?.(p.id)}
          onMouseLeave={() => onHighlight?.(null)}
        />
        {lit && <path d={d} fill={HL} fillOpacity="0.22" stroke={HL} strokeWidth="3" vectorEffect="non-scaling-stroke" pointerEvents="none" />}
        {/* step lines */}
        {flight &&
          Array.from({ length: Math.max(0, p.risers - 2) }, (_, j) => {
            const s = (j + 1) * stair.tread;
            const dd = DIRS[p.h];
            const n = DIRS[(p.h + 1) % 4];
            const a = { x: p.c.x + dd[0] * s + (n[0] * width) / 2, y: p.c.y + dd[1] * s + (n[1] * width) / 2 };
            const c = { x: p.c.x + dd[0] * s - (n[0] * width) / 2, y: p.c.y + dd[1] * s - (n[1] * width) / 2 };
            return <motion.line key={j} initial={false} animate={{ x1: a.x, y1: a.y, x2: c.x, y2: c.y }} transition={spring} stroke="#000" strokeWidth="1.5" vectorEffect="non-scaling-stroke" pointerEvents="none" />;
          })}
      </motion.g>
    );
  };

  // Chips: step counts and levels, kept from covering each other
  const chips = spread([
    { key: "bottom", x: flip ? X(0) + 62 : X(0) - 62, y: Y(0), anchor: flip ? "start" : "end", text: fmtLevel(levels.base), fixed: true },
    ...pieces.map((p) => {
      const cx = (X(p.box.minX) + X(p.box.maxX)) / 2;
      const cy = (Y(p.box.minY) + Y(p.box.maxY)) / 2;
      return p.kind === "flight"
        ? { key: `n-${p.id}`, x: cx, y: cy, text: `${p.risers}`, tone: "dark", fixed: true }
        : { key: `lv-${p.id}`, x: cx, y: cy, text: fmtLevel(levels.flights[p.index + 1]) };
    }),
    {
      key: "top",
      x: tip.x + 16 * Math.cos(ang),
      y: tip.y + 24 * Math.sin(ang) - (Math.abs(Math.sin(ang)) < 0.5 ? 18 : 0),
      anchor: Math.cos(ang) > 0.5 ? "start" : Math.cos(ang) < -0.5 ? "end" : "middle",
      text: fmtLevel(levels.top),
    },
    ...crossings.map((c) => ({
      key: `cl-${c.lower.id}-${c.upper.id}`,
      x: (X(c.region.minX) + X(c.region.maxX)) / 2,
      y: (Y(c.region.minY) + Y(c.region.maxY)) / 2 + 24,
      text: `↕ ${(c.clearance / 100).toFixed(2)} m`,
      tone: c.ok ? "white" : "red",
    })),
  ]);

  return (
    <div className="relative w-full min-w-0 bg-lime-50 border-4 border-black shadow-[4px_4px_0px_#000] overflow-hidden" onClick={() => selected != null && onSelect(null)}>
      <div ref={ref} className="h-[340px] sm:h-[440px] w-full">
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
          <g stroke="#d9f99d" strokeWidth="1">{grid}</g>

          <g transform={`matrix(${k} 0 0 ${-k} ${tx} ${ty})`}>{pieces.map(piece)}</g>

          {/* Crossings that are too low */}
          {tooLow.map((c) => {
            const r = c.region;
            const pts = [
              { x: r.minX, y: r.minY },
              { x: r.maxX, y: r.minY },
              { x: r.maxX, y: r.maxY },
              { x: r.minX, y: r.maxY },
            ];
            return <path key={`low-${c.lower.id}-${c.upper.id}`} d={path(pts)} fill="url(#plan-red)" fillOpacity="0.8" stroke={RED} strokeWidth="3" pointerEvents="none" />;
          })}

          {/* Walking line, drawn again from the bottom after every turn */}
          <motion.polyline
            key={walkKey}
            points={walk.map((p) => `${X(p.x)},${Y(p.y)}`).join(" ")}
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
          <circle cx={X(0)} cy={Y(0)} r="6" fill="#000" pointerEvents="none" />
          {pieces
            .filter((p) => p.kind === "flight" && p.length > 0)
            .map((p) => {
              const dd = DIRS[p.h];
              const s = p.length * 0.78;
              return (
                <path
                  key={`chev-${p.id}`}
                  d="M -5 -6 L 3 0 L -5 6"
                  transform={`translate(${X(p.c.x + dd[0] * s)} ${Y(p.c.y + dd[1] * s)}) rotate(${DIR_ROT[p.h] - 90})`}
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

          {/* Step counts, levels, clearances */}
          {chips.map((c) => (
            <Chip key={c.key} x={c.cx} y={c.y} tone={c.tone}>
              {c.text}
            </Chip>
          ))}

          {/* Width, across the bottom of the first flight */}
          {(() => {
            const lit = highlight === "width";
            const x = flip ? X(0) + 16 : X(0) - 16;
            const y1 = Y(-width / 2);
            const y2 = Y(width / 2);
            const col = lit ? HL : "#000";
            return (
              <g stroke={col} strokeWidth={lit ? 4 : 2} pointerEvents="none">
                <line x1={x} y1={y1} x2={x} y2={y2} />
                <line x1={x - 5} y1={y1} x2={x + 5} y2={y1} />
                <line x1={x - 5} y1={y2} x2={x + 5} y2={y2} />
                <text x={flip ? x + 8 : x - 8} y={(y1 + y2) / 2 + 4} textAnchor={flip ? "start" : "end"} fontSize="11" fontWeight="900" fill={col} stroke="#f7fee7" strokeWidth="6" strokeLinejoin="round" paintOrder="stroke">
                  {(width / 100).toFixed(2)}
                </text>
              </g>
            );
          })()}
        </svg>
      </div>

      <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">
        <span className="block h-0.5 bg-black" style={{ width: Math.max(8, 100 * k) }} />1 m
      </div>
      {pieces.some((p) => p.kind === "landing") && selected == null && (
        <div className="pointer-events-none absolute top-2 left-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">Tap a landing to turn or resize it</div>
      )}
      {minHeadroom != null && crossings.length > 0 && (
        <div className="pointer-events-none absolute top-2 right-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">Headroom ≥ {(minHeadroom / 100).toFixed(2)} m</div>
      )}
    </div>
  );
}

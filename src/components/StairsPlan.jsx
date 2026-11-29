import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { TURNS, TURN_LABELS, fmtLevel, layoutPieces } from "@/lib/stairPlan";

const HL = "#c026d3"; // the glossary highlight
const RED = "#dc2626";
const DIR_ROT = [90, 0, -90, 180]; // screen rotation of an "up" arrow for headings E, N, W, S

/**
 * The panel's size. Its height is set by CSS, never by the drawing, so a page that grows
 * (and gains a scrollbar) can't feed back into the drawing's size.
 */
function useSize() {
  const ref = useRef(null);
  const [size, setSize] = useState({ w: 600, h: 420 });
  useEffect(() => {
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

/**
 * The stair from above, in the app's own style. Landings are selectable: a selected landing
 * shows a small toolbar of turns (pointing the way you walk); hovering a turn previews it,
 * clicking it swings the rest of the stair into place.
 */
export default function StairsPlan({ stair, pieces, crossings, levels, width, landingLength, turns, highlight, onHighlight, selected, onSelect, onTurn, minHeadroom }) {
  const [ref, { w, h: height }] = useSize();
  const [preview, setPreview] = useState(null); // turn being hovered in the toolbar

  useEffect(() => setPreview(null), [selected]);
  useEffect(() => {
    if (selected == null) return;
    const onKey = (e) => e.key === "Escape" && onSelect(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, onSelect]);

  const opts = { landingLength, width };
  const ghost = useMemo(() => {
    if (selected == null || preview == null || preview === turns[selected]) return null;
    const next = [...turns];
    next[selected] = preview;
    return layoutPieces(stair, { ...opts, turns: next });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, preview, stair, turns.join(","), landingLength, width]);

  // Fit to the panel, with room around for chips. A preview widens the frame so it is seen whole;
  // the turn toolbar sits still at the top, so the view can move under the pointer safely.
  const b = boxOf(ghost ? [...pieces, ...ghost] : pieces);
  const margin = 70; // cm of breathing room in the drawing
  const pad = 34; // px
  const bw = b.maxX - b.minX + 2 * margin;
  const bh = b.maxY - b.minY + 2 * margin;
  const k = Math.min((w - 2 * pad) / bw, (height - 2 * pad) / bh);
  const ox = (w - bw * k) / 2;
  const oy = (height - bh * k) / 2;
  const X = (x) => ox + (x - b.minX + margin) * k;
  const Y = (y) => oy + (b.maxY + margin - y) * k;
  const path = (pts) => `M ${pts.map((p) => `${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join(" L ")} Z`;

  // Which pieces sit on top of another (a bridge), and which crossings are too low
  const bridges = new Set(crossings.filter((c) => c.ok).map((c) => c.upper.id));
  const tooLow = crossings.filter((c) => !c.ok);
  const firstAfter = selected == null ? Infinity : pieces.findIndex((p) => p.id === `l${selected}`);
  const moving = (i) => ghost && i >= firstAfter;

  // Walking line: centre of every flight, around the landings
  const walk = [{ x: 0, y: 0 }];
  for (const p of pieces) {
    if (p.kind === "flight") {
      const d = [
        [1, 0],
        [0, 1],
        [-1, 0],
        [0, -1],
      ][p.h];
      walk.push({ x: p.c.x + d[0] * p.length, y: p.c.y + d[1] * p.length });
    } else walk.push(...(p.walk ?? []));
  }
  const last = walk[walk.length - 1];
  const before = walk[walk.length - 2] ?? { x: last.x - 1, y: last.y };
  const ang = Math.atan2(-(last.y - before.y), last.x - before.x); // screen angle
  const tip = { x: X(last.x), y: Y(last.y) };
  const head = 13;
  const arrow = `M ${tip.x} ${tip.y} L ${tip.x - head * Math.cos(ang) + (head / 1.6) * Math.sin(ang)} ${tip.y - head * Math.sin(ang) - (head / 1.6) * Math.cos(ang)} L ${tip.x - head * Math.cos(ang) - (head / 1.6) * Math.sin(ang)} ${tip.y - head * Math.sin(ang) + (head / 1.6) * Math.cos(ang)} Z`;
  const walkKey = turns.join(",") + pieces.length;

  // 1 m grid, aligned to the stair's start
  const grid = [];
  for (let gx = Math.ceil((b.minX - margin) / 100) * 100; gx <= b.maxX + margin; gx += 100) grid.push(<line key={`gx${gx}`} x1={X(gx)} x2={X(gx)} y1={0} y2={height} />);
  for (let gy = Math.ceil((b.minY - margin) / 100) * 100; gy <= b.maxY + margin; gy += 100) grid.push(<line key={`gy${gy}`} y1={Y(gy)} y2={Y(gy)} x1={0} x2={w} />);

  const sel = selected != null ? pieces.find((p) => p.id === `l${selected}`) : null;

  const piece = (p, i) => {
    const flight = p.kind === "flight";
    const lit = highlight === p.id || (highlight === "landing" && !flight);
    const isSel = sel && sel.id === p.id;
    const d = path(p.pts);
    const fade = moving(i) ? 0.25 : 1;
    return (
      <motion.g key={p.id} animate={{ opacity: fade }} transition={{ duration: 0.2 }}>
        {bridges.has(p.id) && <motion.path animate={{ d }} initial={false} transform="translate(6 6)" fill="#000" />}
        <motion.path
          animate={{ d }}
          initial={false}
          transition={{ type: "spring", stiffness: 170, damping: 22 }}
          fill={flight ? "url(#plan-hatch)" : isSel ? "#bef264" : "#d9f99d"}
          stroke="#000"
          strokeWidth={isSel ? 5 : 3}
          strokeLinejoin="miter"
          className={flight ? "" : "cursor-pointer"}
          onClick={flight ? undefined : (e) => {
            e.stopPropagation();
            onSelect(isSel ? null : p.index);
          }}
          onMouseEnter={() => onHighlight?.(p.id)}
          onMouseLeave={() => onHighlight?.(null)}
        />
        {lit && <path d={d} fill={HL} fillOpacity="0.22" stroke={HL} strokeWidth="3" pointerEvents="none" />}
        {/* step lines */}
        {flight &&
          Array.from({ length: Math.max(0, p.risers - 2) }, (_, j) => {
            const s = (j + 1) * stair.tread;
            const dd = [
              [1, 0],
              [0, 1],
              [-1, 0],
              [0, -1],
            ][p.h];
            const n = [
              [0, 1],
              [-1, 0],
              [0, -1],
              [1, 0],
            ][p.h];
            const a = { x: p.c.x + dd[0] * s + (n[0] * width) / 2, y: p.c.y + dd[1] * s + (n[1] * width) / 2 };
            const c = { x: p.c.x + dd[0] * s - (n[0] * width) / 2, y: p.c.y + dd[1] * s - (n[1] * width) / 2 };
            return <motion.line key={j} initial={false} animate={{ x1: X(a.x), y1: Y(a.y), x2: X(c.x), y2: Y(c.y) }} transition={{ type: "spring", stiffness: 170, damping: 22 }} stroke="#000" strokeWidth="1.5" pointerEvents="none" />;
          })}
      </motion.g>
    );
  };

  return (
    <div className="relative w-full min-w-0 bg-lime-50 border-4 border-black shadow-[4px_4px_0px_#000] overflow-hidden" onClick={() => selected != null && onSelect(null)}>
      <div ref={ref} className="h-[340px] sm:h-[440px] w-full">
      <svg width={w} height={height} className="block max-w-full" role="img" aria-label="The stair from above">
        <defs>
          <pattern id="plan-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#84cc16" />
            <rect width="3" height="8" fill="#65a30d" />
          </pattern>
          <pattern id="plan-red" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#fecaca" />
            <rect width="3" height="8" fill={RED} />
          </pattern>
        </defs>
        <g stroke="#d9f99d" strokeWidth="1">{grid}</g>

        {pieces.map(piece)}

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
            const dd = [
              [1, 0],
              [0, 1],
              [-1, 0],
              [0, -1],
            ][p.h];
            const s = p.length * 0.78;
            const cx = X(p.c.x + dd[0] * s);
            const cy = Y(p.c.y + dd[1] * s);
            return (
              <path
                key={`chev-${p.id}`}
                d="M -5 -6 L 3 0 L -5 6"
                transform={`translate(${cx} ${cy}) rotate(${DIR_ROT[p.h] - 90})`}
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

        {/* Step counts, levels, width, clearances */}
        {pieces.map((p) => {
          const cx = (X(p.box.minX) + X(p.box.maxX)) / 2;
          const cy = (Y(p.box.minY) + Y(p.box.maxY)) / 2;
          if (p.kind === "flight") return <Chip key={`n-${p.id}`} x={cx} y={cy} tone="dark">{`${p.risers}`}</Chip>;
          return <Chip key={`lv-${p.id}`} x={cx} y={cy}>{fmtLevel(levels.flights[p.index + 1])}</Chip>;
        })}
        <Chip x={X(0) - 62} y={Y(0)} anchor="end">{fmtLevel(levels.base)}</Chip>
        <Chip x={tip.x + 14 * Math.cos(ang) + (Math.abs(Math.cos(ang)) < 0.5 ? 0 : 0)} y={tip.y - 22 * Math.sin(ang) - (Math.abs(Math.sin(ang)) < 0.5 ? 20 : 0)} anchor={Math.cos(ang) > 0.5 ? "start" : Math.cos(ang) < -0.5 ? "end" : "middle"}>
          {fmtLevel(levels.top)}
        </Chip>
        {crossings.map((c) => {
          const cx = (X(c.region.minX) + X(c.region.maxX)) / 2;
          const cy = (Y(c.region.minY) + Y(c.region.maxY)) / 2 + 24;
          return <Chip key={`cl-${c.lower.id}-${c.upper.id}`} x={cx} y={cy} tone={c.ok ? "white" : "red"}>{`↕ ${(c.clearance / 100).toFixed(2)} m`}</Chip>;
        })}

        {/* Width, across the bottom of the first flight */}
        {(() => {
          const lit = highlight === "width";
          const x = X(0) - 16;
          const y1 = Y(-width / 2);
          const y2 = Y(width / 2);
          const col = lit ? HL : "#000";
          return (
            <g stroke={col} strokeWidth={lit ? 4 : 2} pointerEvents="none">
              <line x1={x} y1={y1} x2={x} y2={y2} />
              <line x1={x - 5} y1={y1} x2={x + 5} y2={y1} />
              <line x1={x - 5} y1={y2} x2={x + 5} y2={y2} />
              <text x={x - 8} y={(y1 + y2) / 2 + 4} textAnchor="end" fontSize="11" fontWeight="900" fill={col} stroke="#f7fee7" strokeWidth="6" strokeLinejoin="round" paintOrder="stroke">
                {(width / 100).toFixed(2)}
              </text>
            </g>
          );
        })()}
      </svg>
      </div>

      {/* Turn toolbar beside the selected landing */}
      {/* centred by a plain wrapper: framer-motion owns the inner element's transform */}
      <div className="pointer-events-none absolute inset-x-0 top-2 z-10 flex justify-center">
      <AnimatePresence>
        {sel && (
          <motion.div
            key={`tb-${sel.id}`}
            initial={{ opacity: 0, scale: 0.85, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
            className="pointer-events-auto flex flex-col items-center"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 border-2 border-black bg-lime-900 px-1.5 py-0.5 text-[10px] font-black uppercase text-lime-100">Landing {sel.index + 1} · then</div>
            <div role="radiogroup" aria-label={`Landing ${sel.index + 1}: turn`} className="flex border-4 border-black bg-white shadow-[4px_4px_0px_#000]">
              {TURNS.map((t) => {
                const on = turns[sel.index] === t;
                return (
                  <button
                    key={t}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={TURN_LABELS[t]}
                    onMouseEnter={() => setPreview(t)}
                    onMouseLeave={() => setPreview(null)}
                    onFocus={() => setPreview(t)}
                    onBlur={() => setPreview(null)}
                    onClick={() => onTurn(sel.index, t)}
                    className={`h-9 w-9 sm:h-10 sm:w-10 border-r-4 last:border-r-0 border-black flex items-center justify-center transition-transform active:scale-90 ${on ? "bg-lime-900 text-lime-300" : "text-black hover:bg-lime-200"}`}
                  >
                    <span style={{ transform: `rotate(${DIR_ROT[sel.h]}deg)` }} className="flex">
                      <TurnIcon turn={t} />
                    </span>
                  </button>
                );
              })}
            </div>
            <div className="mt-1 h-4 text-[11px] font-black uppercase text-black [text-shadow:0_0_3px_#f7fee7,0_0_3px_#f7fee7]">{TURN_LABELS[preview ?? turns[sel.index]]}</div>
          </motion.div>
        )}
      </AnimatePresence>
      </div>

      <div className="pointer-events-none absolute bottom-2 left-2 flex items-center gap-1.5 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">
        <span className="block h-0.5 bg-black" style={{ width: Math.max(8, 100 * k) }} />1 m
      </div>
      {pieces.some((p) => p.kind === "landing") && selected == null && (
        <div className="pointer-events-none absolute top-2 left-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">Tap a landing to turn</div>
      )}
      {minHeadroom != null && crossings.length > 0 && (
        <div className="pointer-events-none absolute top-2 right-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase">Headroom ≥ {(minHeadroom / 100).toFixed(2)} m</div>
      )}
    </div>
  );
}

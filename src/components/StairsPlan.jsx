import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { RotateCw } from "lucide-react";
import { LAYERS, TURN_LABELS, nextTurn } from "@/lib/stairPlan";

const HL = "#c026d3"; // same highlight as the glossary terms
// Line weights on paper (mm), as in the exported files
const WEIGHT = {
  [LAYERS.OUTLINE]: 0.35,
  [LAYERS.RISERS]: 0.18,
  [LAYERS.WALKLINE]: 0.18,
  [LAYERS.NUMBERS]: 0.13,
  [LAYERS.LEVELS]: 0.18,
  [LAYERS.TEXT]: 0.18,
  [LAYERS.DIM]: 0.13,
};
const INK = (layer) => (layer === LAYERS.WALKLINE ? "#dc2626" : layer === LAYERS.DIM ? "#3f6212" : "#000");

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(240, entry.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/** Does a highlight key light up a primitive with this tag? */
const lit = (highlight, tag) => highlight != null && tag != null && (tag === highlight || (highlight === "landing" && tag.startsWith("l")));

/**
 * The stair in plan, to scale — exactly what the DXF / SVG export writes.
 * Landings are buttons: a click turns them (straight → left → right → U left → U right).
 */
export default function StairsPlan({ drawing, scale, highlight, onHighlight, onTurn }) {
  const [ref, width] = useWidth();
  const { prims, bounds } = drawing.plan;
  const pad = 12;
  const bw = bounds.maxX - bounds.minX;
  const bh = bounds.maxY - bounds.minY;
  const maxH = Math.min(520, Math.max(280, width * 0.75));
  const k = Math.min((width - 2 * pad) / bw, (maxH - 2 * pad) / bh); // px per cm
  const height = bh * k + 2 * pad;
  const ox = (width - bw * k) / 2;
  const X = (x) => ox + (x - bounds.minX) * k;
  const Y = (y) => pad + (bounds.maxY - y) * k;
  const px = (mm) => Math.max(0.75, (mm * scale) / 10 * k); // paper mm -> screen px at this zoom

  const shape = (p, i) => {
    const on = lit(highlight, p.tag);
    const stroke = on ? HL : INK(p.layer);
    const sw = px(WEIGHT[p.layer] ?? 0.18) * (on ? 2 : 1);
    if (p.t === "line") return <line key={i} x1={X(p.a.x)} y1={Y(p.a.y)} x2={X(p.b.x)} y2={Y(p.b.y)} stroke={stroke} strokeWidth={sw} strokeLinecap="round" />;
    if (p.t === "poly") {
      const pts = p.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ");
      return p.closed ? (
        <polygon key={i} points={pts} fill="none" stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
      ) : (
        <polyline key={i} points={pts} fill="none" stroke={stroke} strokeWidth={sw} strokeLinejoin="round" />
      );
    }
    if (p.t === "circle") return <circle key={i} cx={X(p.c.x)} cy={Y(p.c.y)} r={p.r * k} fill={stroke} />;
    if (p.t === "solid") return <polygon key={i} points={p.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill={on ? HL : INK(p.layer)} />;
    if (p.t === "text") {
      const size = p.h * k;
      if (size < 5) return null; // too small to read at this zoom
      const anchor = p.align === "left" ? "start" : p.align === "right" ? "end" : "middle";
      const dy = p.valign === "middle" ? 0.35 : p.valign === "top" ? 0.8 : 0;
      const x = X(p.p.x);
      const y = Y(p.p.y);
      return (
        <text
          key={i}
          x={x}
          y={y + dy * size}
          fontSize={size}
          fontWeight="800"
          textAnchor={anchor}
          transform={p.rot ? `rotate(${-p.rot} ${x} ${y})` : undefined}
          fill={on ? HL : p.layer === LAYERS.DIM ? "#3f6212" : "#000"}
        >
          {p.text}
        </text>
      );
    }
    return null;
  };

  const landings = drawing.pieces.filter((p) => p.kind === "landing");

  return (
    <div ref={ref} className="relative w-full min-w-0 bg-lime-50 border-4 border-black shadow-[4px_4px_0px_#000] overflow-hidden">
      <svg width={width} height={height} className="block max-w-full" role="img" aria-label="Plan of the stair">
        {/* Highlighted piece: a soft fill under the lines */}
        {drawing.pieces.map((p) =>
          lit(highlight, p.id) ? <polygon key={`hl-${p.id}`} points={p.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill={HL} fillOpacity="0.15" /> : null
        )}
        {prims.map(shape)}

        {/* Landings are buttons that turn the stair */}
        {landings.map((l) => {
          const pts = l.pts.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ");
          const cx = (X(l.box.minX) + X(l.box.maxX)) / 2;
          const cy = (Y(l.box.minY) + Y(l.box.maxY)) / 2;
          const label = `Landing ${l.index + 1}: ${TURN_LABELS[l.turn]}. Click to ${TURN_LABELS[nextTurn(l.turn)].toLowerCase()}.`;
          return (
            <g
              key={`btn-${l.id}`}
              role="button"
              tabIndex={0}
              aria-label={label}
              className="group cursor-pointer outline-none"
              onClick={() => onTurn(l.index, nextTurn(l.turn))}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onTurn(l.index, nextTurn(l.turn));
                }
              }}
              onMouseEnter={() => onHighlight?.(l.id)}
              onMouseLeave={() => onHighlight?.(null)}
            >
              <title>{label}</title>
              <polygon points={pts} className="fill-transparent group-hover:fill-lime-300/40 group-focus-visible:fill-lime-300/40 transition-colors" />
              {/* a quick flash when the landing has just turned */}
              <AnimatePresence initial={false}>
                <motion.polygon key={`${l.id}-${l.turn}`} points={pts} fill={HL} initial={{ fillOpacity: 0.45 }} animate={{ fillOpacity: 0 }} transition={{ duration: 0.6 }} />
              </AnimatePresence>
              <g className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity" transform={`translate(${cx - 13} ${cy - 13})`}>
                <rect width="26" height="26" fill="#fff" stroke="#000" strokeWidth="2" />
                <RotateCw x="5" y="5" width="16" height="16" strokeWidth={3} />
              </g>
            </g>
          );
        })}
      </svg>
      {landings.length > 0 && (
        <span className="pointer-events-none absolute top-2 left-2 border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-black">
          Click a landing to turn
        </span>
      )}
    </div>
  );
}

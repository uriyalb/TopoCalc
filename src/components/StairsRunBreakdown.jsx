import React from "react";
import { motion } from "framer-motion";
import { ArrowUp, CornerUpLeft, CornerUpRight, Undo2, Redo2 } from "lucide-react";
import { TURNS, TURN_LABELS, fmtLevel } from "@/lib/stairPlan";
import { fmtCm, fmtM } from "@/lib/stairs";

const TURN_ICONS = { straight: ArrowUp, left: CornerUpLeft, right: CornerUpRight, uleft: Undo2, uright: Redo2 };

/** Five little buttons; the dark marker slides to the chosen one. */
function TurnPicker({ index, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={`Landing ${index + 1} turn`} className="flex border-2 border-black bg-white shadow-[2px_2px_0px_#000]">
      {TURNS.map((t) => {
        const Icon = TURN_ICONS[t];
        const on = value === t;
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={TURN_LABELS[t]}
            title={TURN_LABELS[t]}
            onClick={() => onChange(t)}
            className="relative h-8 w-8 border-r-2 last:border-r-0 border-black flex items-center justify-center hover:bg-lime-100 active:scale-90 transition-transform"
          >
            {on && <motion.span layoutId={`turn-marker-${index}`} className="absolute inset-0 bg-lime-900" transition={{ type: "spring", stiffness: 500, damping: 34 }} />}
            <Icon className={`relative w-4 h-4 ${on ? "text-lime-300" : "text-black"}`} strokeWidth={3} />
          </button>
        );
      })}
    </div>
  );
}

const Cell = ({ label, children, className = "" }) => (
  <div className={`min-w-0 ${className}`}>
    <div className="text-[10px] font-black uppercase tracking-wider text-lime-700">{label}</div>
    <div className="font-mono text-sm font-black text-black tabular-nums whitespace-nowrap">{children}</div>
  </div>
);

/**
 * The stair piece by piece, walking up: each flight with its risers, rise, run and levels,
 * each landing with its size, level and turn. Hovering a row lights it up in the drawings.
 */
export default function StairsRunBreakdown({ stair, drawing, baseLevel, highlight, onHighlight, onTurn, landingLength, width }) {
  const { riser, tread } = stair;
  const levels = drawing.levels.flights;
  const hover = (id) => ({ onMouseEnter: () => onHighlight(id), onMouseLeave: () => onHighlight(null), onFocus: () => onHighlight(id), onBlur: () => onHighlight(null) });

  return (
    <div className="border-4 border-black bg-white shadow-[4px_4px_0px_#000]">
      <div className="flex items-center justify-between gap-2 border-b-4 border-black bg-lime-300 px-3 py-2">
        <h3 className="text-sm font-black uppercase text-black">Run, step by step</h3>
        <span className="text-xs font-bold text-lime-900">
          {stair.flights.length} flight{stair.flights.length > 1 ? "s" : ""} · {stair.landings} landing{stair.landings === 1 ? "" : "s"}
        </span>
      </div>
      <ol>
        {drawing.pieces.map((p) => {
          const on = highlight === p.id;
          const rowClass = `flex flex-wrap items-center gap-x-5 gap-y-1 px-3 py-2 border-b-2 border-black transition-colors ${on ? "bg-fuchsia-100" : p.kind === "landing" ? "bg-lime-100" : "bg-white"}`;
          if (p.kind === "flight") {
            const r = p.risers;
            const lo = levels[p.index];
            return (
              <li key={p.id} tabIndex={0} className={`${rowClass} outline-none`} {...hover(p.id)}>
                <span className={`w-20 shrink-0 text-xs font-black uppercase ${on ? "text-fuchsia-700" : "text-black"}`}>Flight {p.index + 1}</span>
                <Cell label="Steps">
                  {r} × {fmtCm(riser)} / {fmtCm(tread)}
                </Cell>
                <Cell label="Rise">{fmtM(r * riser)} m</Cell>
                <Cell label="Run">{fmtM(p.length)} m</Cell>
                <Cell label="Levels" className="ml-auto text-right">
                  {fmtLevel(lo)} → {fmtLevel(lo + r * riser)}
                </Cell>
              </li>
            );
          }
          const size =
            p.turn === "straight"
              ? `${fmtM(landingLength)} m`
              : p.turn === "left" || p.turn === "right"
                ? `${fmtM(p.depth)} × ${fmtM(p.depth)} m`
                : `${fmtM(p.depth)} × ${fmtM(width * 2)} m`;
          return (
            <li key={p.id} className={rowClass} {...hover(p.id)}>
              <span className={`w-20 shrink-0 text-xs font-black uppercase ${on ? "text-fuchsia-700" : "text-lime-900"}`}>Landing {p.index + 1}</span>
              <Cell label="Size">{size}</Cell>
              <Cell label="Level">{fmtLevel(levels[p.index + 1])}</Cell>
              <div className="ml-auto">
                <TurnPicker index={p.index} value={p.turn} onChange={(t) => onTurn(p.index, t)} />
              </div>
            </li>
          );
        })}
        <li className="flex flex-wrap items-center gap-x-5 gap-y-1 bg-lime-900 px-3 py-2 text-lime-100">
          <span className="w-20 shrink-0 text-xs font-black uppercase">Total</span>
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider text-lime-300">Steps</div>
            <div className="font-mono text-sm font-black tabular-nums">
              {stair.steps} risers · {stair.treads} treads
            </div>
          </div>
          <div>
            <div className="text-[10px] font-black uppercase tracking-wider text-lime-300">Rise / run</div>
            <div className="font-mono text-sm font-black tabular-nums">
              {fmtM(stair.rise)} / {fmtM(stair.run)} m
            </div>
          </div>
          <div className="ml-auto text-right">
            <div className="text-[10px] font-black uppercase tracking-wider text-lime-300">Levels</div>
            <div className="font-mono text-sm font-black tabular-nums">
              {fmtLevel(baseLevel)} → {fmtLevel(drawing.levels.top)}
            </div>
          </div>
        </li>
      </ol>
    </div>
  );
}

import React, { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Minus, Plus, X } from "lucide-react";
import { TURNS, TURN_LABELS } from "@/lib/stairPlan";

/** Turn icons drawn walking "up"; callers rotate them to the stair's real direction. */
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

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const overlap = (a, b) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/**
 * Where a card of `size` goes beside `target` (screen boxes {x0,y0,x1,y1}): inside the panel,
 * covering as little of the drawing as it can, and staying on `prefer`'s side unless that is
 * clearly worse — so it doesn't hop around as the stair changes.
 */
export function placeCard(target, obstacles, panel, size, prefer = null, gap = 12) {
  const { w, h } = panel;
  const cw = Math.min(size.w, w - 8);
  const ch = size.h;
  const cx = (target.x0 + target.x1) / 2;
  const cy = (target.y0 + target.y1) / 2;
  const sides = [
    { side: "top", x: cx - cw / 2, y: target.y0 - ch - gap },
    { side: "bottom", x: cx - cw / 2, y: target.y1 + gap },
    { side: "right", x: target.x1 + gap, y: cy - ch / 2 },
    { side: "left", x: target.x0 - cw - gap, y: cy - ch / 2 },
  ];
  const scored = sides.map((c, order) => {
    const x = clamp(c.x, 4, w - cw - 4);
    const y = clamp(c.y, 4, h - ch - 4);
    const box = { x0: x, y0: y, x1: x + cw, y1: y + ch };
    let score = order * 40 + (Math.abs(x - c.x) + Math.abs(y - c.y)) * 3;
    score += overlap(box, target) * 40; // never on the landing itself
    for (const o of obstacles) score += overlap(box, o) * (o.weight ?? 1);
    return { ...c, x, y, score };
  });
  const best = scored.reduce((a, b) => (b.score < a.score ? b : a));
  const kept = prefer && scored.find((s) => s.side === prefer);
  return kept && kept.score <= best.score * 1.4 + 400 ? kept : best;
}

/** A card's size, measured once it is on screen. */
export function useMeasure(initial) {
  const [size, setSize] = useState(initial);
  const ro = useRef(null);
  // a callback ref: the card comes and goes, and is measured each time it appears
  const ref = useCallback((el) => {
    ro.current?.disconnect();
    if (!el) return;
    const read = () => setSize((s) => (s.w === el.offsetWidth && s.h === el.offsetHeight ? s : { w: el.offsetWidth, h: el.offsetHeight }));
    ro.current = new ResizeObserver(read);
    ro.current.observe(el);
    read();
  }, []);
  return [ref, size];
}

/** − value + for a length kept in cm, shown in m; typing works too. */
export function MiniStepper({ label, cm, onChange, step = 10, min = 0, tag }) {
  const [draft, setDraft] = useState(null);
  const commit = (v) => {
    const n = parseFloat(v);
    if (Number.isFinite(n) && n * 100 >= min) onChange(Math.round(n * 100));
    setDraft(null);
  };
  return (
    <div className="relative flex items-stretch border-2 border-black bg-white">
      <button type="button" aria-label={`Less ${label}`} onClick={() => onChange(Math.max(min, cm - step))} className="flex w-8 items-center justify-center border-r-2 border-black hover:bg-lime-200 active:bg-lime-300">
        <Minus className="h-4 w-4" strokeWidth={3} />
      </button>
      <input
        aria-label={label}
        inputMode="decimal"
        value={draft ?? (cm / 100).toFixed(2)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="h-8 w-14 bg-transparent text-center font-mono text-sm font-black outline-none focus:bg-lime-50"
      />
      <button type="button" aria-label={`More ${label}`} onClick={() => onChange(cm + step)} className="flex w-8 items-center justify-center border-l-2 border-black hover:bg-lime-200 active:bg-lime-300">
        <Plus className="h-4 w-4" strokeWidth={3} />
      </button>
      {tag && <span className="pointer-events-none absolute -top-2 right-8 bg-lime-900 px-1 text-[9px] font-black uppercase leading-3 text-lime-100">{tag}</span>}
    </div>
  );
}

const pop = { initial: { opacity: 0, scale: 0.92 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: 0.92 }, transition: { type: "spring", stiffness: 520, damping: 34 } };

/** A small card floating over a drawing at (x, y). Clicks inside stay inside. */
export const Floating = React.forwardRef(function Floating({ x, y, children, className = "", label }, ref) {
  return (
    <motion.div
      ref={ref}
      {...pop}
      role="dialog"
      aria-label={label}
      style={x == null ? undefined : { left: x, top: y }}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className={`${x == null ? "relative" : "absolute z-10"} border-4 border-black bg-white shadow-[4px_4px_0px_#000] ${className}`}
    >
      {children}
    </motion.div>
  );
});

/**
 * Everything a landing can change, on the landing: which way the stair goes on (plan only) and
 * how long it is — for all landings, or for this one alone.
 */
export const LandingCard = React.forwardRef(function LandingCard(
  { x, y, index, level, turn, iconRot = 0, onTurn, preview, onPreview, length, own, onLength, onOwn, minLength, filling, onClose },
  ref
) {
  return (
    <Floating ref={ref} x={x} y={y} label={`Landing ${index + 1}`} className={x == null ? "w-full" : "w-[15rem]"}>
      <div className="flex items-center gap-2 bg-lime-900 px-2 py-1 text-[11px] font-black uppercase text-lime-100">
        <span>Landing {index + 1}</span>
        <span className="truncate font-mono text-lime-300">{preview ? TURN_LABELS[preview] : level}</span>
        <button type="button" onClick={onClose} aria-label="Close" className="ml-auto -mr-1 flex h-5 w-5 items-center justify-center hover:text-white">
          <X className="h-3.5 w-3.5" strokeWidth={3} />
        </button>
      </div>
      {onTurn && (
        <div role="radiogroup" aria-label={`Landing ${index + 1}: then`} className="flex border-b-2 border-black">
          {TURNS.map((t) => {
            const on = turn === t;
            return (
              <button
                key={t}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={TURN_LABELS[t]}
                title={TURN_LABELS[t]}
                onMouseEnter={() => onPreview?.(t)}
                onMouseLeave={() => onPreview?.(null)}
                onFocus={() => onPreview?.(t)}
                onBlur={() => onPreview?.(null)}
                onClick={() => onTurn(t)}
                className={`relative flex h-9 flex-1 items-center justify-center border-r-2 border-black last:border-r-0 transition-[transform,background-color] duration-200 active:scale-90 ${on ? "bg-lime-900 text-lime-300" : "text-black hover:bg-lime-200"}`}
              >
                {/* arrows point the way you walk on screen */}
                <span style={{ transform: `rotate(${iconRot}deg)` }} className="relative flex">
                  <TurnIcon turn={t} className="h-[18px] w-[18px]" />
                </span>
              </button>
            );
          })}
        </div>
      )}
      <div className="flex items-center gap-2 p-2">
        <MiniStepper label="landing length" cm={length} onChange={onLength} min={minLength} tag={filling && !own ? "fill" : null} />
        <div role="radiogroup" aria-label="Length for" className="ml-auto flex border-2 border-black text-[10px] font-black uppercase">
          {[
            { v: false, label: "All" },
            { v: true, label: "This" },
          ].map((o) => (
            <button
              key={o.label}
              type="button"
              role="radio"
              aria-checked={own === o.v}
              title={o.v ? "Only this landing" : "Every landing"}
              onClick={() => onOwn(o.v)}
              className={`h-8 px-2 border-r-2 border-black last:border-r-0 transition-colors duration-200 ${own === o.v ? "bg-lime-900 text-lime-100" : "hover:bg-lime-100"}`}
            >
              {o.label}
            </button>
          ))}
        </div>
      </div>
    </Floating>
  );
});

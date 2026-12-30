import React, { useCallback, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Minus, Plus, X } from "lucide-react";
import { TURNS, TURN_LABELS } from "@/lib/stairPlan";
import { WATER, flowText, wrapAngle } from "@/components/StairsHandles";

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
export function placeCard(target, obstacles, panel, size, prefer = null, gap = 8) {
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
    if (draft != null && Number.isFinite(n) && n * 100 >= min) onChange(Math.round(n * 100));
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

/** Two or more choices side by side, the chosen one dark. */
function Segments({ label, options, value, onChange, className = "" }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex border-2 border-black text-[11px] font-black uppercase ${className}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`h-8 flex-1 border-r-2 border-black px-2 transition-colors duration-200 last:border-r-0 ${value === o.value ? "bg-lime-900 text-lime-100" : "bg-white hover:bg-lime-100"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const Scope = ({ own, onOwn, what }) => (
  <Segments
    label={`${what} for`}
    value={own}
    onChange={onOwn}
    options={[
      { value: false, label: "All", title: `Every ${what === "Steps" ? "flight" : "landing"}` },
      { value: true, label: "This", title: `Only this ${what === "Steps" ? "flight" : "landing"}` },
    ]}
  />
);

const CardHead = ({ title, note, onClose }) => (
  <div className="flex items-center gap-2 bg-lime-900 px-2 py-1 text-[11px] font-black uppercase text-lime-100">
    <span className="whitespace-nowrap">{title}</span>
    <span className="truncate font-mono text-lime-300">{note}</span>
    <button type="button" onClick={onClose} aria-label="Close" className="ml-auto -mr-1 flex h-6 w-6 shrink-0 items-center justify-center hover:text-white">
      <X className="h-3.5 w-3.5" strokeWidth={3} />
    </button>
  </div>
);

const TOOLS = { length: "Length", turn: "Turn", flow: "Flow" };

/**
 * Everything one landing can change, on the landing. In Basic the turn and the length show
 * together; in Advanced there are three tools, one at a time, and the drawing shows the handle of
 * the chosen one. Each tool applies to all landings or to this one alone.
 */
export const LandingCard = React.forwardRef(function LandingCard({ x, y, title, level, edit, iconRot = 0, flowRot = 0, canTurn, preview, onPreview, onClose, faded }, ref) {
  const { tools, tool, onTool, turn, onTurn, length, lengthOwn, onLength, onLengthOwn, minLength, filling, end, onRemove, flow, flowOwn, onFlow, onFlowOwn, rise, exitFall } = edit;
  const shown = tools.filter((t) => t !== "turn" || canTurn);
  const active = shown.includes(tool) ? tool : "length";
  const tabs = shown.includes("flow");
  const turnRow = canTurn && (!tabs || active === "turn") && (
    <div role="radiogroup" aria-label={`${title}: then`} className="flex border-b-2 border-black">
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
  );
  return (
    <Floating ref={ref} x={x} y={y} label={title} className={x == null ? "w-full" : `${tabs && active === "flow" ? "w-[17.5rem]" : "w-[15rem]"} ${faded ? "invisible" : ""}`}>
      <CardHead title={title} note={preview ? TURN_LABELS[preview] : level} onClose={onClose} />
      {tabs && (
        <div role="tablist" aria-label="Change" className="flex border-b-2 border-black text-[11px] font-black uppercase">
          {shown.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={active === t}
              onClick={() => onTool(t)}
              className={`h-8 flex-1 border-r-2 border-black transition-colors duration-200 last:border-r-0 ${active === t ? "bg-lime-300" : "bg-white hover:bg-lime-100"}`}
              style={t === "flow" ? { color: WATER } : undefined}
            >
              {TOOLS[t]}
            </button>
          ))}
        </div>
      )}
      {turnRow}
      {(!tabs || active === "length") && (
        <div className="flex items-center gap-2 p-2">
          <MiniStepper label="landing length" cm={length} onChange={onLength} min={minLength} tag={filling && !lengthOwn && !end ? "fill" : null} />
          <div className="ml-auto">
            {end ? (
              <button type="button" onClick={onRemove} className="h-8 border-2 border-black bg-white px-2 text-[11px] font-black uppercase hover:bg-lime-100">
                Remove
              </button>
            ) : (
              <Scope own={lengthOwn} onOwn={onLengthOwn} what="Length" />
            )}
          </div>
        </div>
      )}
      {tabs && active === "flow" && (
        <div className="grid gap-1.5 p-1.5">
          <div className="flex items-center gap-1.5">
            <div className="flex flex-1" role="group" aria-label="Water runs">
              {[
                { a: 0, label: "Down the stair" },
                { a: 90, label: "To the left" },
                { a: 180, label: "Up the stair" },
                { a: -90, label: "To the right" },
              ].map((o) => (
                <button
                  key={o.a}
                  type="button"
                  aria-pressed={flow === o.a}
                  aria-label={o.label}
                  title={o.label}
                  onClick={() => onFlow(o.a)}
                  className={`-ml-0.5 flex h-8 flex-1 items-center justify-center border-2 border-black transition-colors duration-200 first:ml-0 ${flow === o.a ? "bg-sky-700 text-white" : "bg-white text-sky-700 hover:bg-sky-100"}`}
                >
                  <svg viewBox="-12 -12 24 24" className="h-5 w-5" style={{ transform: `rotate(${flowRot + o.a}deg)` }} aria-hidden="true">
                    <path d="M -9 0 H 5 M 1 -5 L 7 0 L 1 5" fill="none" stroke="currentColor" strokeWidth="3" />
                  </svg>
                </button>
              ))}
            </div>
            <Scope own={flowOwn} onOwn={onFlowOwn} what="Flow" />
          </div>
          <div className="flex items-center gap-2">
            <div className="flex w-[8.25rem] shrink-0 items-stretch border-2 border-black bg-white">
              <button type="button" aria-label="Turn right 5°" onClick={() => onFlow(wrapAngle(flow - 5))} className="flex w-7 items-center justify-center border-r-2 border-black hover:bg-sky-100">
                <Minus className="h-3.5 w-3.5" strokeWidth={3} />
              </button>
              <AngleInput value={flow} onChange={onFlow} />
              <button type="button" aria-label="Turn left 5°" onClick={() => onFlow(wrapAngle(flow + 5))} className="flex w-7 items-center justify-center border-l-2 border-black hover:bg-sky-100">
                <Plus className="h-3.5 w-3.5" strokeWidth={3} />
              </button>
            </div>
            <span className="text-[11px] font-bold leading-tight text-sky-800">
              {rise > -0.05 ? "Adds" : "Takes"} {Math.abs(rise).toFixed(1)} cm
              {exitFall >= 0.5 && <span className="block" title="The landing falls across the stair, so the riser after it is not even from side to side">First riser varies {exitFall.toFixed(1)} cm</span>}
            </span>
          </div>
        </div>
      )}
    </Floating>
  );
});

/** The flow angle as typed: degrees, positive to the walker's left. */
function AngleInput({ value, onChange }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      aria-label="Flow angle, degrees to the left of down the stair"
      inputMode="numeric"
      value={draft ?? flowText(value)}
      onFocus={(e) => {
        setDraft(String(value));
        const el = e.currentTarget;
        requestAnimationFrame(() => el.select());
      }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const n = parseFloat(draft);
        if (Number.isFinite(n)) onChange(wrapAngle(Math.round(n)));
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className="h-8 w-0 min-w-0 flex-1 bg-transparent text-center font-mono text-xs font-black outline-none focus:bg-sky-50"
    />
  );
}

/** How many steps a flight has: for all flights, or for this one while the others share the rest. */
export const FlightCard = React.forwardRef(function FlightCard({ x, y, title, level, edit, onClose }, ref) {
  const { steps, own, onSteps, onOwn, by, min } = edit;
  return (
    <Floating ref={ref} x={x} y={y} label={title} className={x == null ? "w-full" : "w-[15rem]"}>
      <CardHead title={title} note={level} onClose={onClose} />
      <div className="flex items-center gap-2 p-2">
        <div className="flex items-stretch border-2 border-black bg-white">
          <button type="button" aria-label="Fewer steps" disabled={steps - by < min} onClick={() => onSteps(steps - by)} className="flex w-8 items-center justify-center border-r-2 border-black hover:bg-lime-200 disabled:opacity-30">
            <Minus className="h-4 w-4" strokeWidth={3} />
          </button>
          <span className="flex h-8 w-16 items-center justify-center whitespace-nowrap font-mono text-sm font-black">{steps} steps</span>
          <button type="button" aria-label="More steps" onClick={() => onSteps(steps + by)} className="flex w-8 items-center justify-center border-l-2 border-black hover:bg-lime-200">
            <Plus className="h-4 w-4" strokeWidth={3} />
          </button>
        </div>
        <div className="ml-auto">
          <Scope own={own} onOwn={onOwn} what="Steps" />
        </div>
      </div>
    </Floating>
  );
});

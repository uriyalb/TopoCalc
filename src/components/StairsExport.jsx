import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, Download } from "lucide-react";

const labelClass = "text-lime-800 text-xs font-black uppercase";

// Tiny drawings for the three choices
const PlanIcon = () => (
  <svg viewBox="0 0 24 16" className="h-4 w-6" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="1" y="2" width="22" height="12" />
    <path d="M7 2v12M12 2v12M17 2v12" strokeWidth="1.5" />
  </svg>
);
const SectionIcon = () => (
  <svg viewBox="0 0 24 16" className="h-4 w-6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="miter">
    <path d="M1 15h5v-4h5v-4h5v-4h7" />
  </svg>
);
const BothIcon = () => (
  <span className="flex gap-0.5">
    <svg viewBox="0 0 12 16" className="h-4 w-3" fill="none" stroke="currentColor" strokeWidth="2">
      <rect x="1" y="2" width="10" height="12" />
    </svg>
    <svg viewBox="0 0 14 16" className="h-4 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M1 15h4v-5h4v-5h4" />
    </svg>
  </span>
);

const INCLUDE = [
  { value: "plan", label: "Plan", Icon: PlanIcon },
  { value: "section", label: "Section", Icon: SectionIcon },
  { value: "both", label: "Both", Icon: BothIcon },
];
const SCALES = [20, 50, 100];
const UNITS = ["m", "cm", "mm"];

/** A row of chips with a dark marker that slides to the chosen one. */
function Chips({ id, options, value, onChange, label, small }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex border-4 border-black bg-white shadow-[4px_4px_0px_#000]">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`relative flex items-center gap-1.5 border-r-4 last:border-r-0 border-black font-black uppercase transition-transform active:scale-95 ${small ? "h-8 px-2 text-xs" : "h-10 px-3 text-xs"} ${on ? "text-lime-100" : "text-black hover:bg-lime-100"}`}
          >
            {on && <motion.span layoutId={`chip-${id}`} className="absolute inset-0 bg-lime-900" transition={{ type: "spring", stiffness: 500, damping: 34 }} />}
            <span className="relative flex items-center gap-1.5">
              {o.Icon && <o.Icon />}
              {o.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** A big download button that says "Saved" for a moment after it's pressed. */
function DownloadButton({ title, sub, onClick, children }) {
  const [done, setDone] = useState(false);
  const timer = useRef();
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      onClick={() => {
        onClick();
        setDone(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setDone(false), 1600);
      }}
      className="group relative flex min-w-0 flex-1 items-center gap-3 border-4 border-black bg-lime-500 px-4 py-3 text-left text-black shadow-[4px_4px_0px_#000] transition-all hover:bg-lime-400 active:translate-x-[4px] active:translate-y-[4px] active:shadow-none"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center border-2 border-black bg-white">
        <AnimatePresence mode="wait" initial={false}>
          {done ? (
            <motion.span key="done" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }}>
              <Check className="h-5 w-5" strokeWidth={3} />
            </motion.span>
          ) : (
            <motion.span key="dl" initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 8, opacity: 0 }}>
              <Download className="h-5 w-5 transition-transform group-hover:translate-y-0.5" strokeWidth={3} />
            </motion.span>
          )}
        </AnimatePresence>
      </span>
      <span className="min-w-0">
        <span className="block text-base font-black uppercase leading-tight">{done ? "Saved" : title}</span>
        <span className="block truncate text-xs font-bold text-lime-900">{sub}</span>
      </span>
      {children}
    </button>
  );
}

/** Export the stair for AutoCAD (DXF block) or Illustrator (SVG at scale). */
export default function StairsExport({ include, onInclude, scale, onScale, units, onUnits, baseLevel, onBaseLevel, onDxf, onSvg }) {
  return (
    <div className="border-4 border-black bg-lime-100 shadow-[4px_4px_0px_#000]">
      <div className="flex items-center justify-between gap-2 border-b-4 border-black bg-lime-300 px-3 py-2">
        <h3 className="text-sm font-black uppercase text-black">Export</h3>
        <span className="text-xs font-bold text-lime-900">Layers, levels and dimensions included</span>
      </div>
      <div className="grid gap-4 p-3">
        <div className="flex flex-wrap items-end gap-x-5 gap-y-3">
          <div className="grid gap-1.5">
            <span className={labelClass}>Include</span>
            <Chips id="include" label="Include" options={INCLUDE} value={include} onChange={onInclude} />
          </div>
          <div className="grid gap-1.5">
            <span className={labelClass}>Scale</span>
            <Chips id="scale" label="Scale" options={SCALES.map((s) => ({ value: s, label: `1:${s}` }))} value={scale} onChange={onScale} />
          </div>
          <label className="grid gap-1.5">
            <span className={labelClass}>Level at bottom</span>
            <span className="relative block w-28">
              <input
                type="number"
                step="0.01"
                inputMode="decimal"
                value={baseLevel}
                onChange={(e) => onBaseLevel(e.target.value)}
                placeholder="0.00"
                className="h-10 w-full border-4 border-black bg-white px-2 pr-7 font-mono text-base font-bold text-black shadow-[4px_4px_0px_#000] outline-none focus-visible:bg-lime-50"
              />
              <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-xs font-black text-lime-700">m</span>
            </span>
          </label>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <DownloadButton title="AutoCAD · DXF" sub={`Block, in ${units === "m" ? "metres" : units === "cm" ? "centimetres" : "millimetres"}`} onClick={onDxf} />
          <DownloadButton title="Illustrator · SVG" sub={`Drawn at 1:${scale}, in mm`} onClick={onSvg} />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={labelClass}>DXF units</span>
          <Chips id="units" label="DXF units" small options={UNITS.map((u) => ({ value: u, label: u }))} value={units} onChange={onUnits} />
          <span className="text-xs font-bold text-lime-700">Match your drawing so the block inserts at 1:1</span>
        </div>
      </div>
    </div>
  );
}

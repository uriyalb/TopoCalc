import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Check, ChevronDown, Download } from "lucide-react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";

const labelClass = "text-lime-800 text-[11px] font-black uppercase";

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

/** A row of chips with a dark marker that slides to the chosen one. */
function Chips({ id, options, value, onChange, label }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex border-2 border-black bg-white">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={`relative flex flex-1 items-center justify-center gap-1 border-r-2 last:border-r-0 border-black h-8 px-2 text-xs font-black uppercase transition-transform active:scale-95 ${on ? "text-lime-100" : "text-black hover:bg-lime-100"}`}
          >
            {on && <motion.span layoutId={`chip-${id}`} className="absolute inset-0 bg-lime-900" transition={{ type: "spring", stiffness: 500, damping: 34 }} />}
            <span className="relative flex items-center gap-1">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Download button that flashes a check once the file is on its way. */
function DownloadButton({ title, sub, onClick }) {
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
        timer.current = setTimeout(() => setDone(false), 1500);
      }}
      className="group flex items-center gap-2 border-4 border-black bg-lime-500 px-3 py-2 text-left text-black shadow-[3px_3px_0px_#000] transition-all hover:bg-lime-400 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
    >
      <AnimatePresence mode="wait" initial={false}>
        {done ? (
          <motion.span key="done" initial={{ scale: 0, rotate: -90 }} animate={{ scale: 1, rotate: 0 }} exit={{ scale: 0 }}>
            <Check className="h-5 w-5" strokeWidth={3} />
          </motion.span>
        ) : (
          <motion.span key="dl" initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 6, opacity: 0 }}>
            <Download className="h-5 w-5" strokeWidth={3} />
          </motion.span>
        )}
      </AnimatePresence>
      <span>
        <span className="block text-sm font-black uppercase leading-tight">{done ? "Saved" : title}</span>
        <span className="block text-[11px] font-bold text-lime-900">{sub}</span>
      </span>
    </button>
  );
}

/** Export button and its small popover: what, at which scale, in which units — then download. */
export default function StairsExport({ include, onInclude, scale, onScale, units, onUnits, onDxf, onSvg }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Export"
          className="flex h-9 items-center gap-1 sm:gap-1.5 border-4 border-black bg-lime-500 px-2 sm:px-3 text-xs font-black uppercase text-black shadow-[3px_3px_0px_#000] hover:bg-lime-400 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none data-[state=open]:bg-lime-900 data-[state=open]:text-lime-100"
        >
          <Download className="h-4 w-4" strokeWidth={3} />
          <span className="hidden sm:inline">Export</span>
          <ChevronDown className="h-4 w-4" strokeWidth={3} />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 grid gap-3 border-4 border-black rounded-none shadow-[4px_4px_0px_#000] bg-lime-100 p-3">
        <div className="grid gap-1">
          <span className={labelClass}>Drawing</span>
          <Chips
            id="include"
            label="Drawing"
            value={include}
            onChange={onInclude}
            options={[
              { value: "plan", label: <><PlanIcon />Plan</> },
              { value: "section", label: <><SectionIcon />Section</> },
              { value: "both", label: "Both" },
            ]}
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <span className={labelClass}>Scale</span>
            <Chips id="scale" label="Scale" value={scale} onChange={onScale} options={[20, 50, 100].map((s) => ({ value: s, label: `1:${s}` }))} />
          </div>
          <div className="grid gap-1">
            <span className={labelClass}>Units</span>
            <Chips id="units" label="Units" value={units} onChange={onUnits} options={["m", "cm", "mm"].map((u) => ({ value: u, label: u }))} />
          </div>
        </div>
        <DownloadButton title="AutoCAD · DXF" sub={`Block in ${units}`} onClick={onDxf} />
        <DownloadButton title="Illustrator · SVG" sub={`1:${scale} on paper`} onClick={onSvg} />
      </PopoverContent>
    </Popover>
  );
}

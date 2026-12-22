import React from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { MiniStepper } from "@/components/StairsLandingCard";

/** Basic or Advanced, with one line that says what the choice is for. */
export function ModeSwitch({ mode, onMode }) {
  const still = useReducedMotion();
  return (
    <div>
      <div role="radiogroup" aria-label="Level of detail" className="flex border-4 border-black bg-white">
        {[
          { id: "basic", label: "Basic" },
          { id: "advanced", label: "Advanced" },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            onClick={() => onMode(m.id)}
            className={`relative h-9 flex-1 text-xs font-black uppercase ${mode === m.id ? "text-lime-100" : "text-black hover:bg-lime-100"}`}
          >
            {mode === m.id && <motion.span layoutId="stairs-mode" className="absolute inset-0 bg-lime-900" transition={still ? { duration: 0 } : { duration: 0.2 }} />}
            <span className="relative">{m.label}</span>
          </button>
        ))}
      </div>
      <p className="mt-1 text-xs font-bold text-lime-800">{mode === "basic" ? "Quick sizing" : "Slopes, top treads, end landings"}</p>
    </div>
  );
}

function Switch({ on, onChange, label, water }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 border-2 border-black transition-colors duration-200 before:absolute before:-inset-2.5 before:content-[''] ${on ? (water ? "bg-sky-700" : "bg-lime-600") : "bg-white"}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 border-2 border-black bg-white transition-[left] duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

/** One detail on one line: its name, what it is now and a switch. Opens in place, one at a time. */
function Row({ name, value, on, onToggle, open, onOpen, onHover, water, children }) {
  return (
    <div className="border-t-2 border-lime-700/40 first:border-t-0" onMouseEnter={() => onHover(true)} onMouseLeave={() => onHover(false)}>
      <div className="flex h-10 items-center gap-2">
        <button type="button" onClick={onOpen} aria-expanded={open} className="flex h-full min-w-0 flex-1 items-center gap-1.5 text-left">
          <ChevronRight className={`h-4 w-4 shrink-0 transition-transform duration-200 ${open ? "rotate-90" : ""}`} strokeWidth={3} />
          <span className="text-xs font-black uppercase text-lime-900">{name}</span>
          <span className={`ml-auto whitespace-nowrap font-mono text-sm font-black ${on ? (water ? "text-sky-800" : "text-black") : "text-lime-800"}`}>{on ? value : "Off"}</span>
        </button>
        <Switch on={on} onChange={onToggle} label={name} water={water} />
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
            <div className="pb-3 pl-[22px]">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

const Say = ({ children }) => <p className="mt-2 text-xs font-bold leading-snug text-lime-800">{children}</p>;

/**
 * What a detailed stair adds to every flight and landing. What belongs to a single landing or
 * flight is changed on the drawing.
 */
export default function StairsAdvanced({ topTreadOn, topTread, slopeOn, slope, onChange, onHighlight, open, onOpen }) {
  const toggle = (id) => onOpen(open === id ? null : id);
  return (
    <div>
      <Row name="Top tread" value={`${(topTread / 100).toFixed(2)} m`} on={topTreadOn} onToggle={(v) => onChange({ topTreadOn: v })} open={open === "top"} onOpen={() => toggle("top")} onHover={(h) => onHighlight(h ? "toptread" : null)}>
        <MiniStepper label="top tread" cm={topTread} step={5} min={20} onChange={(v) => onChange({ topTread: v, topTreadOn: true }, "topTread")} />
        <Say>The last step of every flight is this deep, before its landing begins.</Say>
      </Row>
      <Row name="Landing slope" value={`${slope}%`} on={slopeOn} onToggle={(v) => onChange({ slopeOn: v })} open={open === "slope"} onOpen={() => toggle("slope")} onHover={(h) => onHighlight(h ? "landing" : null)} water>
        <div className="flex items-center gap-2">
          <input
            type="range"
            min="1"
            max="2"
            step="0.1"
            value={slope}
            onChange={(e) => onChange({ slope: Math.round(parseFloat(e.target.value) * 10) / 10, slopeOn: true }, "slope")}
            aria-label="Landing slope, percent"
            className="h-3 min-w-0 flex-1 cursor-pointer accent-sky-700"
          />
          <span className="w-12 text-right font-mono text-sm font-black text-sky-800">{slope}%</span>
        </div>
        <Say>Drains the landings and counts in the height. Tap a blue arrow on the plan to turn it.</Say>
      </Row>
    </div>
  );
}

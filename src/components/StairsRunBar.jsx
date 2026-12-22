import React from "react";
import { motion } from "framer-motion";
import { fmtM2 } from "@/lib/stairs";
import { stairProfile, landingName } from "@/lib/stairProfile";

const HATCH = "repeating-linear-gradient(45deg, #65a30d 0 3px, #84cc16 3px 8px)";
const spring = { type: "spring", stiffness: 260, damping: 30 };

/**
 * The run as one bar inside the result: flights, landings and what is left of the run you set.
 * Tapping a landing selects it in the drawing.
 */
export default function StairsRunBar({ stair, availableRun, highlight, onHighlight, selected, canPickFlight, onSelect }) {
  const segs = stairProfile(stair).map((p) => ({ id: p.id, kind: p.kind, key: p.key, len: p.s1 - p.s0, steps: p.risers, own: p.kind === "landing" && typeof p.key === "number" && !stair.landingAuto[p.key] }));
  const total = Math.max(stair.run, availableRun ?? 0) || 1;
  const pct = (cm) => `${(cm / total) * 100}%`;
  const left = availableRun != null ? availableRun - stair.run : null;

  return (
    <div className="relative mt-1.5 flex h-6 border-2 border-lime-950 bg-lime-950" role="list" aria-label="The run, piece by piece">
      {segs.map((s) => {
        const lit = highlight === s.id;
        const common = {
          initial: false,
          animate: { width: pct(s.len) },
          transition: spring,
          onMouseEnter: () => onHighlight(s.id),
          onMouseLeave: () => onHighlight(null),
          role: "listitem",
        };
        const sel = selected === s.id;
        if (s.kind === "flight")
          return (
            <motion.div
              key={s.id}
              {...common}
              style={{ background: HATCH }}
              onClick={canPickFlight ? () => onSelect(sel ? null : s.id) : undefined}
              className={`flex shrink-0 items-center justify-center overflow-hidden ${canPickFlight ? "cursor-pointer" : ""} ${sel ? "outline outline-2 -outline-offset-2 outline-white" : lit ? "outline outline-2 -outline-offset-2 outline-fuchsia-500" : ""}`}
              title={`Flight ${s.key + 1}: ${s.steps} steps, ${fmtM2(s.len)} m`}
            >
              <span className="bg-lime-950 px-0.5 font-mono text-[10px] font-black leading-[14px] text-lime-300">{s.steps}</span>
            </motion.div>
          );
        return (
          <motion.button
            key={s.id}
            type="button"
            {...common}
            onClick={() => onSelect(sel ? null : s.id)}
            aria-pressed={sel}
            title={`${landingName(s.key)}: ${fmtM2(s.len)} m`}
            className={`relative flex shrink-0 items-center justify-center overflow-hidden border-x-2 border-lime-950 font-mono text-[10px] font-black ${sel ? "bg-white text-black" : lit ? "bg-fuchsia-200 text-black" : "bg-lime-200 text-lime-950 hover:bg-white"}`}
          >
            {s.len / total > 0.075 && <span className="truncate px-0.5">{fmtM2(s.len)}</span>}
            {s.own && <span className="absolute right-0.5 top-0.5 h-1 w-1 rounded-full bg-current" aria-hidden="true" />}
          </motion.button>
        );
      })}
      {left != null && left > 0.5 && (
        <motion.div initial={false} animate={{ width: pct(left) }} transition={spring} title={`${fmtM2(left)} m of the run left`} className="flex shrink-0 items-center justify-center overflow-hidden border-l-2 border-dashed border-lime-500 font-mono text-[10px] font-black text-lime-400">
          <span className="truncate px-0.5">+{fmtM2(left)}</span>
        </motion.div>
      )}
      {left != null && left < -0.5 && (
        <>
          <motion.div initial={false} animate={{ left: pct(availableRun) }} transition={spring} className="pointer-events-none absolute inset-y-0 right-0 bg-red-500/50" />
          <motion.div initial={false} animate={{ left: pct(availableRun) }} transition={spring} className="pointer-events-none absolute -bottom-1.5 -top-1.5 w-1 -translate-x-1/2 bg-red-500" />
        </>
      )}
    </div>
  );
}

import React from "react";
import { motion } from "framer-motion";
import { UnfoldHorizontal } from "lucide-react";
import { fmtM } from "@/lib/stairs";

const HATCH = "repeating-linear-gradient(45deg, #65a30d 0 3px, #84cc16 3px 8px)";
const spring = { type: "spring", stiffness: 260, damping: 30 };

/**
 * The run as one strip: flights, landings and whatever is left of the run you set. "Fill" lets the
 * landings stretch to use it all; tapping a landing selects it so its own length can be set.
 */
export default function StairsRunStrip({ stair, availableRun, fill, onFill, highlight, onHighlight, selected, onSelect }) {
  const { tread, landings } = stair;
  const segs = [];
  stair.flights.forEach((r, i) => {
    segs.push({ id: `f${i}`, kind: "flight", index: i, len: Math.max(0, (r - 1) * tread), label: `${r}` });
    if (i < landings) segs.push({ id: `l${i}`, kind: "landing", index: i, len: stair.landingLengths[i], auto: stair.landingAuto[i] });
  });
  const total = Math.max(stair.run, availableRun ?? 0) || 1;
  const pct = (cm) => `${(cm / total) * 100}%`;
  const left = availableRun != null ? availableRun - stair.run : null;
  const canFill = landings > 0;
  const filling = fill && canFill;

  let hint = null;
  if (!canFill) hint = availableRun != null ? "One flight — no landing to stretch." : null;
  else if (filling && availableRun == null) hint = "Set the run to fill it.";
  else if (filling && stair.filled > 0) hint = `Landings stretched to fill ${fmtM(availableRun)} m.`;
  else if (filling && stair.landingAuto.every((a) => !a)) hint = "Every landing has its own length.";
  else if (canFill) hint = "Tap a landing to set its length.";

  return (
    <div className="border-4 border-black bg-white p-2.5 shadow-[4px_4px_0px_#000]">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-xs font-black uppercase text-lime-800">Run</span>
        <span className="font-mono text-sm font-black tabular-nums">
          {fmtM(stair.run)}
          {availableRun != null && <span className="text-lime-700"> / {fmtM(availableRun)}</span>} m
        </span>
        <button
          type="button"
          aria-pressed={filling}
          disabled={!canFill}
          onClick={() => {
            onFill(!fill);
            if (!fill && availableRun == null) document.getElementById("stairs-run")?.focus();
          }}
          title={canFill ? "Stretch the landings to fill the whole run" : "One flight: there is no landing to stretch"}
          className="ml-auto flex h-8 items-center gap-1.5 border-2 border-black bg-lime-300 px-2 text-xs font-black uppercase shadow-[2px_2px_0px_#000] transition-transform hover:bg-lime-400 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-40 aria-pressed:bg-lime-900 aria-pressed:text-lime-100"
        >
          <motion.span animate={{ scaleX: filling ? 1.25 : 1 }} transition={spring} className="flex">
            <UnfoldHorizontal className="h-4 w-4" strokeWidth={3} />
          </motion.span>
          Fill
        </button>
      </div>

      <div className="relative flex h-8 border-2 border-black bg-lime-50" role="list" aria-label="The run, piece by piece">
        {segs.map((s) => {
          const lit = highlight === s.id;
          const sel = s.kind === "landing" && selected === s.index;
          const common = {
            initial: false,
            animate: { width: pct(s.len) },
            transition: spring,
            onMouseEnter: () => onHighlight(s.id),
            onMouseLeave: () => onHighlight(null),
            role: "listitem",
          };
          if (s.kind === "flight")
            return (
              <motion.div key={s.id} {...common} style={{ background: HATCH }} className={`relative flex shrink-0 items-center justify-center overflow-hidden ${lit ? "outline outline-[3px] -outline-offset-[3px] outline-fuchsia-600" : ""}`} title={`Flight ${s.index + 1}: ${s.label} steps, ${fmtM(s.len)} m`}>
                <span className="bg-lime-950 px-1 font-mono text-[10px] font-black leading-4 text-lime-300">{s.label}</span>
              </motion.div>
            );
          return (
            <motion.button
              key={s.id}
              type="button"
              {...common}
              onClick={() => onSelect(sel ? null : s.index)}
              aria-pressed={sel}
              title={`Landing ${s.index + 1}: ${fmtM(s.len)} m${s.auto ? "" : " (set by hand)"}`}
              className={`relative flex shrink-0 items-center justify-center overflow-hidden border-x-2 border-black font-mono text-[10px] font-black ${sel ? "bg-lime-900 text-lime-100" : lit ? "bg-fuchsia-200" : "bg-lime-200 hover:bg-lime-300"}`}
            >
              <span className="truncate px-0.5">{fmtM(s.len)}</span>
              {!s.auto && <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />}
            </motion.button>
          );
        })}
        {left != null && left > 0.5 && (
          <motion.div initial={false} animate={{ width: pct(left) }} transition={spring} className="flex shrink-0 items-center justify-center overflow-hidden border-l-2 border-dashed border-black bg-[repeating-linear-gradient(90deg,transparent_0_6px,#ecfccb_6px_12px)] font-mono text-[10px] font-black text-lime-800">
            <span className="truncate px-0.5">+{fmtM(left)}</span>
          </motion.div>
        )}
        {left != null && left < -0.5 && (
          <>
            <motion.div initial={false} animate={{ left: pct(availableRun) }} transition={spring} className="pointer-events-none absolute -bottom-1.5 -top-1.5 w-1 -translate-x-1/2 bg-red-600" />
            <motion.div initial={false} animate={{ left: pct(availableRun) }} transition={spring} className="pointer-events-none absolute inset-y-0 right-0 bg-red-500/40" />
          </>
        )}
      </div>
      {hint && <p className="mt-1.5 text-[11px] font-bold leading-tight text-lime-800">{hint}</p>}
    </div>
  );
}

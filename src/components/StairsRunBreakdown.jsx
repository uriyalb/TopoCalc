import React, { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ChevronRight } from "lucide-react";
import { TURN_LABELS, fmtLevel } from "@/lib/stairPlan";
import { fmtCm, fmtM2 } from "@/lib/stairs";
import { TurnIcon } from "@/components/StairsPlan";

/**
 * The stair piece by piece, folded to one line until you want it.
 * Hovering a row lights the piece up in the plan.
 */
export default function StairsRunBreakdown({ stair, pieces, levels, highlight, onHighlight }) {
  const [open, setOpen] = useState(false);
  const { riser, tread, width, topTread } = stair;
  const flights = stair.flights.length;

  return (
    <div className="border-4 border-black bg-white shadow-[4px_4px_0px_#000]">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 bg-lime-100 px-3 py-2 text-left hover:bg-lime-200"
      >
        <ChevronRight className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-90" : ""}`} strokeWidth={3} />
        <span className="text-xs font-black uppercase text-black">Step by step</span>
        <span className="ml-auto font-mono text-xs font-bold text-lime-800">
          {stair.flights.join(" + ")} steps · {stair.landings} landing{stair.landings === 1 ? "" : "s"}
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.ol initial={{ height: 0 }} animate={{ height: "auto" }} exit={{ height: 0 }} className="overflow-hidden border-t-4 border-black font-mono text-sm">
            {pieces.map((p) => {
              const on = highlight === p.id;
              const flight = p.kind === "flight";
              return (
                <li
                  key={p.id}
                  onMouseEnter={() => onHighlight(p.id)}
                  onMouseLeave={() => onHighlight(null)}
                  className={`grid grid-cols-[2rem_minmax(0,1fr)_auto] sm:grid-cols-[2rem_minmax(0,1fr)_6rem_7.5rem] items-center gap-2 px-3 py-1.5 border-b-2 border-lime-200 last:border-b-0 ${on ? "bg-fuchsia-100" : flight ? "bg-white" : "bg-lime-50"}`}
                >
                  <span className={`text-xs font-black ${on ? "text-fuchsia-700" : flight ? "text-black" : "text-lime-700"}`}>
                    {flight ? `F${p.key + 1}` : p.key === "start" ? "In" : p.key === "end" ? "Out" : `L${p.key + 1}`}
                  </span>
                  {flight ? (
                    <span className="truncate font-bold">
                      {p.risers} × {fmtCm(riser)}/{fmtCm(tread)}
                      {topTread > 0 && ` +${fmtCm(topTread)}`}
                    </span>
                  ) : (
                    <span className="flex min-w-0 items-center gap-1.5 truncate font-bold" title={TURN_LABELS[p.turn]}>
                      <TurnIcon turn={p.turn} className="h-4 w-4 shrink-0" />
                      <span className="truncate font-sans text-xs uppercase">{TURN_LABELS[p.turn]}</span>
                    </span>
                  )}
                  <span className="whitespace-nowrap text-right font-bold text-lime-800">
                    {flight ? fmtM2(p.length) : p.turn === "straight" ? fmtM2(p.depth) : p.turn.startsWith("u") ? `${fmtM2(p.depth)}×${fmtM2(width * 2)}` : `${fmtM2(p.depth)}×${fmtM2(width)}`} m
                  </span>
                  <span className="hidden sm:block whitespace-nowrap text-right text-xs font-bold">{flight || p.slope > 0 ? `${fmtLevel(levels.base + p.z0)}→${fmtLevel(levels.base + p.z1)}` : fmtLevel(levels.base + p.z0)}</span>
                </li>
              );
            })}
          </motion.ol>
        )}
      </AnimatePresence>
      {/* totals that the folded line does not already say */}
      <span className="sr-only">
        {flights} flights, rise {fmtM2(stair.rise)} m, run {fmtM2(stair.run)} m
      </span>
    </div>
  );
}

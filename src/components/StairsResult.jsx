import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertTriangle, Check, ChevronRight, Minus, Plus } from "lucide-react";
import { fmtCm, fmtM2 } from "@/lib/stairs";

const SETTLE_MS = 200;

/** `value` once it has stopped changing: held while `busy`, and through a quick run of changes. */
function useSettled(value, id, busy) {
  const [shown, setShown] = useState({ value, id });
  useEffect(() => {
    if (busy || shown.id === id) return undefined;
    const timer = setTimeout(() => setShown({ value, id }), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [value, id, busy, shown.id]);
  return shown.id === id ? value : shown.value;
}

/** A number that drops in when it changes. */
const Pop = ({ children }) => (
  <motion.span key={String(children)} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.2 }} className="inline-block">
    {children}
  </motion.span>
);

const stepBtn = "flex h-9 w-7 shrink-0 min-[360px]:w-8 sm:w-9 items-center justify-center border-2 border-lime-300 text-lime-300 transition-colors duration-200 hover:bg-lime-300 hover:text-lime-950 disabled:opacity-25 disabled:hover:bg-transparent disabled:hover:text-lime-300";

/**
 * What comes out, in one line, and under it what needs attention. The line for notes is there even
 * when all is well, so a note never moves anything, and it stays as it was while something is dragged.
 * issues: [{ text, actions?, groups?: [{ label, actions }], onShow? }]
 * action: { label, short? (on a phone), title?, apply, trial?, strong? }. `trial` is drawn while the pointer rests on it.
 */
export default function StairsResult({ stair, faded, odd, over, onLess, onMore, onOpen, fine, issues, busy, onTry }) {
  const groupsOf = (issue) => (issue.groups ?? [{ actions: issue.actions ?? [] }]).filter((g) => g.actions.length > 0);
  const id = JSON.stringify([fine, issues.map((i) => [i.text, groupsOf(i).map((g) => g.actions.map((a) => a.label))])]);
  const shown = useSettled({ issues, fine }, id, busy);
  const list = shown.issues;
  const [page, setPage] = useState(0);
  const at = Math.min(page, Math.max(0, list.length - 1));
  const issue = list[at];
  const trying = useRef(null);
  const attempt = (action) => {
    if (trying.current === (action?.label ?? null)) return;
    trying.current = action?.label ?? null;
    onTry(action?.trial ?? null);
  };
  // the unit sits under its number on a phone and beside it on a wide screen
  const number = "flex flex-col items-center gap-1 whitespace-nowrap font-mono font-black leading-none tabular-nums text-base min-[360px]:text-xl sm:flex-row sm:items-baseline sm:gap-1.5 sm:text-2xl lg:text-4xl";
  const unit = "text-[11px] font-bold leading-none text-lime-300 sm:text-xs lg:text-base";

  return (
    <div className="border-4 border-black shadow-[4px_4px_0px_#000]">
      {stair && (
        <div inert={faded ? "" : undefined} className={`flex items-center justify-between gap-x-1 min-[360px]:gap-x-2 bg-lime-900 px-2 py-2 text-lime-50 transition-opacity duration-200 sm:justify-start sm:gap-x-10 lg:px-4 ${faded ? "opacity-60" : ""}`}>
          <div className="flex items-center gap-1 min-[360px]:gap-2 lg:gap-3">
            <button type="button" onClick={onLess ?? undefined} disabled={!onLess} aria-label="Fewer steps" className={stepBtn}>
              <Minus className="h-4 w-4" strokeWidth={3} />
            </button>
            <span className={number} data-steps="">
              <Pop>{stair.steps}</Pop>
              <span className={unit}>steps</span>
            </span>
            <button type="button" onClick={onMore ?? undefined} disabled={!onMore} aria-label="More steps" className={stepBtn}>
              <Plus className="h-4 w-4" strokeWidth={3} />
            </button>
          </div>
          <button type="button" onClick={() => onOpen("riser")} data-goto="riser" title="Riser / tread. Change them" className={`${number} hover:text-lime-300`}>
            <span>
              <span className={odd ? "text-yellow-300" : ""}>
                <Pop>{fmtCm(stair.riser)}</Pop>
              </span>
              <span className="text-lime-500">/</span>
              <Pop>{fmtCm(stair.tread)}</Pop>
            </span>
            <span className={unit}>cm</span>
          </button>
          <button type="button" onClick={() => onOpen("length")} data-goto="length" title="Length of the stair" className={`${number} hover:text-lime-300 ${over ? "text-yellow-300" : ""}`}>
            <Pop>{fmtM2(stair.run)}</Pop>
            <span className={unit}>m long</span>
          </button>
        </div>
      )}
      <div
        aria-live="polite"
        data-notes=""
        className={`flex h-28 flex-col min-[360px]:h-[5.75rem] justify-center gap-1.5 overflow-hidden px-2.5 text-sm font-bold text-black transition-colors duration-200 md:h-[4.75rem] xl:h-11 xl:flex-row xl:items-center xl:justify-start xl:gap-4 lg:px-4 ${stair ? "border-t-4 border-black" : ""} ${issue ? "bg-yellow-200" : "bg-lime-50"}`}
      >
        <div className="flex min-w-0 items-center gap-2 xl:shrink">
          {issue ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <Check className="h-5 w-5 shrink-0 text-lime-800" strokeWidth={3} />}
          <p className="min-w-0 flex-1 leading-snug">{issue ? issue.text : shown.fine}</p>
          {list.length > 1 && (
            <button type="button" onClick={() => setPage((at + 1) % list.length)} aria-label={`Note ${at + 1} of ${list.length}, show the next`} className="flex h-7 shrink-0 items-center px-1 font-mono text-xs font-black hover:bg-yellow-300">
              {at + 1}/{list.length}
              <ChevronRight className="h-4 w-4" strokeWidth={3} />
            </button>
          )}
        </div>
        {issue && groupsOf(issue).length > 0 && (
          <div className="-mx-2.5 flex shrink-0 items-center gap-x-3 overflow-x-auto px-2.5 pb-1 [scrollbar-width:none] xl:mx-0 xl:shrink xl:px-0">
            {groupsOf(issue).map((group, i) => (
              <div key={group.label ?? i} className="flex shrink-0 items-center gap-1.5">
                {group.label && <span className="text-xs font-bold">{group.label}</span>}
                {group.actions.map((action) => (
                  <button
                    key={action.label}
                    type="button"
                    title={action.title}
                    // a real move, not a button that came back under a resting pointer (after an undo)
                    onPointerMove={(e) => e.pointerType === "mouse" && action.trial && (e.movementX || e.movementY) && attempt(action)}
                    onPointerLeave={() => attempt(null)}
                    onClick={() => {
                      attempt(null);
                      action.apply();
                      issue.onShow?.();
                    }}
                    className={`h-7 whitespace-nowrap border-2 border-black px-2 text-xs font-black shadow-[2px_2px_0px_#000] transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${action.strong ? "bg-lime-900 text-lime-100 hover:bg-lime-800" : "bg-white hover:bg-lime-100"}`}
                  >
                    {action.short ? (
                      <>
                        <span className="sm:hidden">{action.short}</span>
                        <span className="hidden sm:inline">{action.label}</span>
                      </>
                    ) : (
                      action.label
                    )}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

import React, { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronRight } from "lucide-react";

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

/**
 * What needs attention, one note at a time, in a place of its own that is there even when all is
 * well, so a note never moves anything. While something is being dragged it stays as it was.
 * `wide` is the bar over the drawing: the note and its fixes on one line.
 * issues: [{ text, actions?, groups?: [{ label, actions }], onShow? }], action: { label, title?, apply, trial?, strong? }.
 * `trial` is drawn while the pointer rests on the action.
 */
export default function StairsNotes({ issues, busy, wide, onTry }) {
  const groupsOf = (issue) => (issue.groups ?? [{ actions: issue.actions }]).filter((g) => g.actions.length > 0);
  const id = JSON.stringify(issues.map((i) => [i.text, groupsOf(i).map((g) => g.actions.map((a) => a.label))]));
  const list = useSettled(issues, id, busy);
  const [page, setPage] = useState(0);
  const at = Math.min(page, Math.max(0, list.length - 1));
  const issue = list[at];
  const trying = useRef(null);
  const attempt = (action) => {
    if (trying.current === (action?.label ?? null)) return;
    trying.current = action?.label ?? null;
    onTry(action?.trial ?? null);
  };

  return (
    <div className={wide ? "min-h-[4rem]" : "min-h-[7rem]"} aria-live="polite" data-notes="">
      <div
        className={`border-4 border-black text-sm font-bold text-black transition-colors duration-200 ${issue ? "bg-yellow-200" : "bg-lime-100"} ${wide ? "flex min-h-[inherit] flex-wrap items-center gap-x-4 gap-y-1 px-2 py-1" : "grid gap-1.5 p-2 shadow-[4px_4px_0px_#000]"}`}
      >
        <div className={`flex items-center gap-2 ${wide ? "min-w-0" : ""}`}>
          {issue ? <AlertTriangle className="h-4 w-4 shrink-0" /> : <Check className="h-5 w-5 shrink-0 text-lime-900" strokeWidth={3} />}
          <p className={`min-w-0 flex-1 leading-snug ${issue ? "" : "text-lime-900"}`}>{issue ? issue.text : "Comfortable and within the limits"}</p>
          {!wide && list.length > 1 && <Pager at={at} of={list.length} onNext={() => setPage((at + 1) % list.length)} />}
        </div>
        {issue && (
          <div className={`flex flex-wrap items-center gap-x-3 gap-y-1.5 ${wide ? "" : "pl-6"}`}>
            {groupsOf(issue).map((group, i) => (
              <div key={group.label ?? i} className="flex flex-wrap items-center gap-1.5">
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
                    className={`whitespace-nowrap border-2 border-black px-2 py-0.5 text-xs font-black uppercase shadow-[2px_2px_0px_#000] transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none ${action.strong ? "bg-lime-900 text-lime-100 hover:bg-lime-800" : "bg-white hover:bg-lime-100"}`}
                  >
                    {action.label}
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        {wide && list.length > 1 && (
          <div className="ml-auto">
            <Pager at={at} of={list.length} onNext={() => setPage((at + 1) % list.length)} />
          </div>
        )}
      </div>
    </div>
  );
}

function Pager({ at, of, onNext }) {
  return (
    <button type="button" onClick={onNext} aria-label={`Note ${at + 1} of ${of}, show the next`} className="flex h-7 shrink-0 items-center px-1 font-mono text-xs font-black hover:bg-yellow-300">
      {at + 1}/{of}
      <ChevronRight className="h-4 w-4" strokeWidth={3} />
    </button>
  );
}

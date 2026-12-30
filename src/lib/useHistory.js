import { useCallback, useRef, useState } from "react";

const MERGE_MS = 900;
const LIMIT = 100;

/**
 * State with undo. Changes tagged with the same `merge` key in quick succession (typing, holding a
 * stepper) count as one step. A drag is one step too: `begin` it, change with `live`, then `commit`,
 * or `cancel` to put everything back. `holding` is true in between.
 */
export function useHistory(initial) {
  const [state, setState] = useState(initial);
  const now = useRef(state);
  const past = useRef([]);
  const last = useRef({ key: null, at: 0 });
  const held = useRef(null); // the state when a drag began
  const [depth, setDepth] = useState(0);
  const [holding, setHolding] = useState(false);

  const show = (next) => {
    now.current = next;
    setState(next);
  };
  const push = (entry) => {
    past.current = [...past.current.slice(-(LIMIT - 1)), entry];
    setDepth(past.current.length);
  };

  const set = useCallback((change, { merge = null, live = false } = {}) => {
    const prev = now.current;
    const patch = typeof change === "function" ? change(prev) : change;
    if (!patch || Object.keys(patch).every((k) => Object.is(patch[k], prev[k]))) return;
    const next = { ...prev, ...patch };
    if (!live && !held.current) {
      const t = Date.now();
      const joins = merge && last.current.key === merge && t - last.current.at < MERGE_MS;
      if (!joins) push(prev);
      last.current = { key: merge, at: t };
    }
    show(next);
  }, []);

  const begin = useCallback(() => {
    held.current = now.current;
    setHolding(true);
  }, []);
  const commit = useCallback(() => {
    if (held.current && held.current !== now.current) push(held.current);
    held.current = null;
    setHolding(false);
    last.current = { key: null, at: 0 };
  }, []);
  const cancel = useCallback(() => {
    if (held.current) show(held.current);
    held.current = null;
    setHolding(false);
  }, []);
  const undo = useCallback(() => {
    if (held.current || past.current.length === 0) return;
    show(past.current[past.current.length - 1]);
    past.current = past.current.slice(0, -1);
    last.current = { key: null, at: 0 };
    setDepth(past.current.length);
  }, []);

  return [state, set, { begin, commit, cancel, undo, canUndo: depth > 0, holding }];
}

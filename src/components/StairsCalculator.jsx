import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { MoveUp, Minus, Plus, SlidersHorizontal, HelpCircle, RotateCcw, ArrowLeftRight, UnfoldHorizontal, Undo2 } from "lucide-react";
import StairsDiagram, { StepDetail } from "@/components/StairsDiagram";
import StairsPlan from "@/components/StairsPlan";
import StairsRunBar from "@/components/StairsRunBar";
import StairsRunBreakdown from "@/components/StairsRunBreakdown";
import StairsExport from "@/components/StairsExport";
import StairsAdvanced, { ModeSwitch } from "@/components/StairsAdvanced";
import StairsNotes from "@/components/StairsNotes";
// three.js is big: the 3D view loads the first time its tab is opened
const Stairs3D = lazy(() => import("@/components/Stairs3D"));
import { buildStairDrawing, findCrossings, crossingFix, DEFAULT_HEADROOM, TURN_LABELS, MIRROR } from "@/lib/stairPlan";
import { exportDxf, exportSvg, exportFileName, stairCode } from "@/lib/stairExport";
import { landingName } from "@/lib/stairProfile";
import { useHistory } from "@/lib/useHistory";
import { DEFAULT_RULES, WIDE_RANGE, PLAIN, DEFAULT_SLOPE, DEFAULT_TOP_TREAD, MIN_FLIGHT, generateOptions, findFixes, nearHeights, nearStair, bestOption, buildStair, treadRange, minRunFor, fmtCm, fmtM, fmtM2 } from "@/lib/stairs";

const inputClass =
  "h-11 border-4 border-black text-base md:text-lg px-2 font-bold bg-white shadow-[4px_4px_0px_#000] focus-visible:ring-0 focus-visible:ring-offset-0";
const labelClass = "text-lime-800 text-xs md:text-sm font-black uppercase";
const squareBtn =
  "inline-flex items-center justify-center bg-lime-500 hover:bg-lime-600 text-black border-4 border-black shadow-[3px_3px_0px_#000] h-10 w-10 p-0 shrink-0 transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40";
const ghostBtn =
  "inline-flex items-center justify-center gap-1.5 h-10 px-3 bg-lime-300 hover:bg-lime-400 text-black border-4 border-black shadow-[3px_3px_0px_#000] text-xs font-black uppercase transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none aria-expanded:bg-lime-900 aria-expanded:text-lime-100";

const GLOSSARY = {
  rise: "The height to climb, from the lower level to the upper one.",
  flights: "Steps from one landing to the next. Auto splits them evenly; 3 or 5 repeats the same flight all the way up.",
  run: "How long the stair may be, landings included. Leave empty for no limit. Fill (under the result) stretches the landings so the stair is exactly this long.",
  steps: "The number of risers. Leave empty to see every count that works.",
  riser: "The height of one step.",
  tread: "The depth of one step — where the foot lands.",
};

const download = (content, filename, type) => {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

const pieceName = (p) => (p.kind === "flight" ? `flight ${p.key + 1}` : landingName(p.key).toLowerCase());
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/** A number that drops in when it changes. */
function Pop({ children }) {
  return (
    <motion.span key={String(children)} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.2 }} className="inline-block">
      {children}
    </motion.span>
  );
}

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/** A "?" that explains a term and highlights it in the drawings while open. */
function Term({ id, onHighlight }) {
  return (
    <Popover onOpenChange={(open) => onHighlight(open ? id : null)}>
      <PopoverTrigger asChild>
        <button aria-label={`What is ${id}?`} className="inline-flex align-middle ml-1 text-lime-700 hover:text-black">
          <HelpCircle className="w-3.5 h-3.5" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-60 border-4 border-black rounded-none shadow-[4px_4px_0px_#000] bg-white text-sm font-medium text-black">
        {GLOSSARY[id]}
      </PopoverContent>
    </Popover>
  );
}

function Field({ label, unit, term, onHighlight, hint, fix, bad, ...props }) {
  return (
    <div className="min-w-0">
      <label className={`${labelClass} block mb-1.5 truncate`}>
        {label}
        {term && <Term id={term} onHighlight={onHighlight} />}
      </label>
      <div className="relative">
        <Input type="number" min="0" inputMode="decimal" className={`${inputClass} ${unit ? "pr-7" : ""} ${bad ? "bg-red-100" : ""}`} {...props} />
        {unit && <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-lime-700">{unit}</span>}
      </div>
      {/* always one line, so nothing below moves when it changes */}
      <div className={`mt-1.5 h-4 whitespace-nowrap text-xs font-bold leading-4 ${bad ? "text-red-800" : "text-lime-700"}`}>
        {fix ? (
          <button onClick={fix.apply} title={hint} className="underline font-black uppercase">
            Use {fix.label}
          </button>
        ) : (
          hint
        )}
      </div>
    </div>
  );
}

const ROUNDING = [
  { value: 1, label: "1 cm" },
  { value: 0.5, label: "0.5 cm" },
  { value: 0.1, label: "1 mm" },
];

const MODE_KEY = "stairs-mode";
const remembered = (key) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const remember = (key, value) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private window: it just isn't remembered */
  }
};

/** Everything that defines the stair, in one place so that any change can be undone. */
const START = {
  mode: "basic",
  height: "",
  distance: "",
  steps: "",
  rules: DEFAULT_RULES,
  rounding: { basic: 1, advanced: 0.1 }, // slopes make up odd millimetres, so Advanced rounds finer
  repeat: null,
  picked: null, // the option chosen: { steps } for a known height, else { riser }
  tread: null, // a tread set by hand
  width: 120,
  turns: [],
  overrides: {}, // landing index -> its own length
  fill: false,
  flip: false,
  baseLevel: 0, // cm
  // Advanced
  flightSteps: {},
  topTreadOn: true,
  topTread: DEFAULT_TOP_TREAD,
  slopeOn: true,
  slope: DEFAULT_SLOPE,
  flow: 0,
  flows: {},
  startLength: 0,
  endLength: 0,
};
const NEW_END = 150; // cm, a landing just added at either end

const without = (obj, key) => {
  const next = { ...obj };
  delete next[key];
  return next;
};
const mapFlows = (flows, f) => Object.fromEntries(Object.entries(flows).map(([k, v]) => [k, f(v)]));

export default function StairsCalculator() {
  const [cfg, change, history] = useHistory(() => ({ ...START, mode: remembered(MODE_KEY) === "advanced" ? "advanced" : "basic" }));
  const advanced = cfg.mode === "advanced";
  const [showRules, setShowRules] = useState(false);
  const [highlight, setHighlight] = useState(null);
  // Drawings
  const [tab, setTab] = useState("section");
  const [selected, setSelected] = useState(null); // { id, tool }: the piece being changed on the drawing
  const [openRow, setOpenRow] = useState(null); // the detail open on the left; one thing is open at a time
  const [hintSeen, setHintSeen] = useState(() => remembered("stairs-landing-tapped") === "1");
  // Export
  const [include, setInclude] = useState("both");
  const [scale, setScale] = useState(50);
  const [units, setUnits] = useState("m");

  const { height, distance, steps } = cfg;
  const rules = useMemo(() => ({ ...cfg.rules, roundTo: cfg.rounding[cfg.mode] }), [cfg.rules, cfg.rounding, cfg.mode]);
  const detail = useMemo(() => {
    const both = { ...PLAIN, repeat: cfg.repeat, overrides: cfg.overrides, fill: cfg.fill, turns: cfg.turns, width: cfg.width };
    if (!advanced) return both;
    return {
      ...both,
      flightSteps: cfg.flightSteps,
      topTread: cfg.topTreadOn ? cfg.topTread : 0,
      slope: cfg.slopeOn ? cfg.slope : 0,
      flow: cfg.flow,
      flows: cfg.flows,
      startLength: cfg.startLength,
      endLength: cfg.endLength,
    };
  }, [cfg, advanced]);
  const minHeadroom = rules.minHeadroom ?? DEFAULT_HEADROOM;
  const heightCm = num(height) != null ? num(height) * 100 : null;
  const availableRunCm = num(distance) != null ? num(distance) * 100 : null;
  const stepCount = num(steps) != null ? Math.round(num(steps)) : null;
  const asked = useMemo(() => ({ heightCm, steps: stepCount, availableRunCm }), [heightCm, stepCount, availableRunCm]);

  const { options, error } = useMemo(() => (heightCm == null && stepCount == null ? { options: [], error: null } : generateOptions(asked, rules, detail)), [asked, heightCm, stepCount, rules, detail]);
  // Every step count that works for this height, ignoring the other fields — drives the hints.
  const free = useMemo(() => (heightCm == null ? [] : generateOptions({ heightCm }, rules, detail).options), [heightCm, rules, detail]);
  const { holding } = history;

  const byRiser = heightCm == null; // the options walk risers when the height is open
  // When nothing follows the rules, or the step count in hand stops working halfway through a drag,
  // the closest stair is drawn anyway (with a note), so the drawing never goes away.
  const pinned = !byRiser && cfg.picked ? cfg.picked.steps : null;
  const near = useMemo(() => {
    if (byRiser || (options.length > 0 && (pinned == null || options.some((o) => o.steps === pinned)))) return null;
    return (pinned != null && nearStair({ ...asked, steps: pinned }, rules, detail)) || (options.length === 0 ? nearStair(asked, rules, detail) : null);
  }, [byRiser, options, pinned, asked, rules, detail]);
  const fixes = useMemo(() => ((error || near) && !holding ? findFixes(error ? asked : { ...asked, steps: near.steps }, rules, detail) : []), [error, near, holding, asked, rules, detail]);
  // Not even a close one (a flight of 1, say): the last stair stays, faded, until there is one again
  const lastStair = useRef(null);
  const isPicked = (o) => cfg.picked != null && (byRiser ? o.riser === cfg.picked.riser : o.steps === cfg.picked.steps);
  const live = near ?? options.find(isPicked) ?? bestOption(options);
  const base = live ?? (heightCm != null || stepCount != null ? lastStair.current : null);
  const stale = base != null && live == null;
  const choices = near ? [...options, near].sort((a, b) => a.steps - b.steps) : options.length > 0 ? options : base ? [base] : [];
  const range = base ? treadRange(base.riser, rules) : null;
  const tuned = base != null && !stale && cfg.tread != null && cfg.tread !== base.tread;
  const rebuild = (extra = {}, tread = tuned ? cfg.tread : base.tread) =>
    buildStair({ steps: base.steps, riser: base.riser, tread, targetHeight: heightCm, availableRun: availableRunCm }, rules, { ...detail, ...extra });
  const stair = useMemo(
    () => (base && tuned ? rebuild() : base),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, tuned, cfg.tread, heightCm, availableRunCm, rules, detail]
  );

  useEffect(() => {
    if (live) lastStair.current = stair;
    else if (heightCm == null && stepCount == null) lastStair.current = null;
  }, [live, stair, heightCm, stepCount]);

  const startHeading = cfg.flip ? 2 : 0;
  const drawingOpts = { startHeading, baseLevel: cfg.baseLevel, scale };
  const drawing = useMemo(
    () => (stair ? buildStairDrawing(stair, { ...drawingOpts, units: "m" }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stair, startHeading, cfg.baseLevel, scale]
  );
  const crossings = useMemo(() => (drawing ? findCrossings(drawing.pieces, { minHeadroom }) : []), [drawing, minHeadroom]);

  // ---- Changing the stair ----
  // A change made on the drawing keeps the step count on screen, so the stair doesn't re-pick itself
  const keep = () => (base && cfg.picked == null ? { picked: byRiser ? { riser: base.riser } : { steps: base.steps } } : {});
  const setRule = (name, value) => (name === "roundTo" ? change((c) => ({ rounding: { ...c.rounding, [c.mode]: value } })) : change((c) => ({ rules: { ...c.rules, [name]: value } }), { merge: name }));
  const setRuleNum = (name) => (e) => {
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v) && v > 0) setRule(name, v);
  };
  const setMode = (mode) => {
    change({ mode, picked: null, tread: null });
    setSelected(null);
    remember(MODE_KEY, mode);
  };
  const pick = (o) => change({ picked: byRiser ? { riser: o.riser } : { steps: o.steps }, tread: null }, { merge: "pick" });
  const setRepeat = (repeat) => change({ repeat, flightSteps: {}, picked: null });
  const setTurn = (i, t) =>
    change((c) => {
      const turns = [...c.turns];
      turns[i] = t;
      return { turns, ...keep() };
    });
  // Climb the other way: the plan is mirrored, so turns and falls swap sides
  const flipDirection = () =>
    change((c) => ({ flip: !c.flip, turns: c.turns.map((t) => MIRROR[t] ?? t), flow: c.flow === 180 ? 180 : -c.flow || 0, flows: mapFlows(c.flows, (a) => (a === 180 ? 180 : -a || 0)) }));
  const nudgeTread = (dir) => change({ tread: Math.max(range.step, stair.tread + dir * range.step), ...keep() }, { merge: "tread" });
  const clear = () => {
    change({ ...START, mode: cfg.mode, rules: cfg.rules, rounding: cfg.rounding, width: cfg.width, flip: cfg.flip, baseLevel: cfg.baseLevel });
    setSelected(null);
  };

  const select = (id, tool = "length") => {
    setSelected(id == null ? null : { id, tool });
    if (id != null) setOpenRow(null);
    if (id != null && !hintSeen) {
      setHintSeen(true);
      remember("stairs-landing-tapped", "1");
    }
  };
  const selPiece = selected && drawing ? (drawing.pieces.find((p) => p.id === selected.id) ?? null) : null;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setSelected(null);
      const typing = /^(INPUT|TEXTAREA)$/.test(e.target?.tagName ?? "") && e.target.type !== "range";
      if (!typing && (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        history.undo();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- What the piece in hand can change ----
  const filling = cfg.fill && availableRunCm != null;
  const drag = { onBegin: history.begin, onCommit: history.commit, onCancel: history.cancel };
  const landingEdit = (p) => {
    const { key } = p;
    const end = key === "start" || key === "end";
    const lengthField = key === "start" ? "startLength" : "endLength";
    const minLength = end ? 0 : p.turn !== "straight" ? cfg.width : 60;
    const flow = stair.flowAt(key);
    const slopes = stair.slope > 0;
    // across the first riser after the landing, whose level follows the landing's edge
    const a = (flow * Math.PI) / 180;
    const across = p.turn === "left" || p.turn === "right" ? Math.cos(a) : Math.sin(a);
    return {
      end,
      tools: [...(end ? [] : ["turn"]), "length", ...(advanced && slopes ? ["flow"] : [])].sort((x, y) => (x === "length" ? -1 : y === "length" ? 1 : 0)),
      tool: selected?.tool ?? "length",
      onTool: (tool) => setSelected({ id: p.id, tool }),
      turn: p.turn,
      onTurn: (t) => setTurn(key, t),
      length: end ? p.length : stair.landingLengths[key],
      lengthOwn: !end && !stair.landingAuto[key],
      minLength,
      filling,
      onLength: (cm, live = false) => {
        const v = Math.max(minLength, Math.round(cm));
        const opts = { live, merge: `length-${key}` };
        if (end) {
          // dragged to nothing, it goes when it is let go
          change({ [lengthField]: live ? Math.max(10, v) : v < 30 ? 0 : v, ...keep() }, opts);
          if (!live && v < 30) setSelected(null);
        } else if (stair.landingAuto[key]) {
          // taking the shared length in hand stops the stretching
          change((c) => ({ fill: false, rules: { ...c.rules, landingLength: v }, ...keep() }), opts);
        } else change((c) => ({ overrides: { ...c.overrides, [key]: v }, ...keep() }), opts);
      },
      onLengthOwn: (own) => change((c) => ({ overrides: own ? { ...c.overrides, [key]: stair.landingLengths[key] } : without(c.overrides, key), ...keep() })),
      onRemove: () => {
        change({ [lengthField]: 0, ...keep() });
        setSelected(null);
      },
      flow,
      flowOwn: stair.flowOwn(key),
      onFlow: (deg, live = false) => {
        const opts = { live, merge: `flow-${key}` };
        change((c) => ({ ...(c.flows[key] != null ? { flows: { ...c.flows, [key]: deg } } : { flow: deg }), ...keep() }), opts);
      },
      onFlowOwn: (own) => change((c) => ({ flows: own ? { ...c.flows, [key]: flow } : without(c.flows, key), ...keep() })),
      slope: stair.slope,
      rise: p.z1 - p.z0,
      exitFall: key === "end" ? 0 : Math.abs((stair.slope / 100) * across * cfg.width),
      goes: end && p.length < 30,
      drag: {
        ...drag,
        onCommit: () => {
          if (end && p.length < 30) {
            change({ [lengthField]: 0 }, { live: true });
            setSelected(null);
          }
          history.commit();
        },
      },
    };
  };
  const flightEdit = (p) => {
    const by = rules.oddOnly ? 2 : 1;
    return {
      steps: p.risers,
      own: !stair.flightAuto[p.key],
      by,
      min: rules.oddOnly ? MIN_FLIGHT : 1,
      onSteps: (n) =>
        change((c) => (c.flightSteps[p.key] != null ? { flightSteps: { ...c.flightSteps, [p.key]: n }, tread: null } : { repeat: n, flightSteps: {}, picked: null, tread: null }), { merge: `steps-${p.key}` }),
      onOwn: (own) => change((c) => ({ flightSteps: own ? { ...c.flightSteps, [p.key]: p.risers } : without(c.flightSteps, p.key) })),
    };
  };
  const editor = {
    piece: selPiece,
    tool: selected?.tool ?? "length",
    select,
    landing: selPiece?.kind === "landing" ? landingEdit(selPiece) : null,
    flight: selPiece?.kind === "flight" ? flightEdit(selPiece) : null,
    canPickFlight: advanced,
    // landings can be added where there is none
    addEnds: advanced,
    onAddEnd: (key) => {
      change({ [key === "start" ? "startLength" : "endLength"]: NEW_END, ...keep() });
      select(key === "start" ? "ls" : "le");
    },
  };

  const exportFile = (kind) => {
    const code = stairCode(stair);
    if (kind === "dxf") {
      const d = buildStairDrawing(stair, { ...drawingOpts, units });
      download(exportDxf(d, { include, units, code, scale }), exportFileName(code, include, "dxf"), "application/dxf");
    } else {
      download(exportSvg(drawing, { include, scale }), exportFileName(code, include, "svg"), "image/svg+xml");
    }
  };

  // ---- Field hints ----
  let heightHint = null;
  if (heightCm == null && stepCount != null) {
    heightHint = `${fmtM(stepCount * rules.minRiser)}–${fmtM(stepCount * rules.maxRiser)} m`;
  }

  let stepsHint = null;
  let stepsFix = null;
  const stepsBad = Boolean(error && stepCount != null);
  if (free.length > 0) {
    const counts = free.map((o) => o.steps);
    const [lo, hi] = [Math.min(...counts), Math.max(...counts)];
    stepsHint = cfg.repeat ? `${lo === hi ? lo : `${lo}–${hi}`}, by ${cfg.repeat}` : `${lo === hi ? lo : `${lo}–${hi}`} work`;
  }
  if (stepsBad) {
    stepsHint = "Doesn't work";
    const other = fixes.find((f) => f.kind === "steps");
    if (other) stepsFix = { label: `${other.value}`, apply: () => change({ steps: String(other.value) }) };
  }

  let runHint = null;
  let runFix = null;
  let runBad = false;
  const runPool = stepCount != null || heightCm == null ? options : free;
  if (runPool.length > 0) {
    const minRun = Math.min(...runPool.map((o) => minRunFor(o, rules, detail)));
    runHint = `Min ${fmtM2(Math.ceil(minRun))} m`;
    if (availableRunCm != null && availableRunCm < minRun - 1e-6) {
      runBad = true;
      runHint = `Needs ${fmtM2(Math.ceil(minRun))} m.`;
      runFix = { label: `${fmtM2(Math.ceil(minRun))} m`, apply: () => change({ distance: fmtM2(Math.ceil(minRun)) }) };
    }
  }

  // ---- Notes: only what needs attention, each with a way to fix it ----
  const issues = [];
  const setHeight = (cm) => change({ height: fmtM(cm), picked: null, tread: null });
  const heightAction = (dir, cm) => ({ label: `${dir < 0 ? "↓" : "↑"} ${fmtM(cm)} m`, title: `${dir < 0 ? "Round down" : "Round up"}: ${fmtM(cm)} m high`, apply: () => setHeight(cm) });
  if (error || near) {
    const of = (kind) => fixes.filter((f) => f.kind === kind);
    const wide = (c) => ({ ...c.rules, ...WIDE_RANGE });
    const groups = [
      { label: "Height", actions: of("height").map((f) => heightAction(f.dir, f.value)) },
      {
        label: "Riser",
        actions: [
          ...of("riser").map((f) => ({ label: `${fmtCm(f.value)} cm`, title: `Keep the height and allow ${fmtCm(f.value)} cm risers`, apply: () => change((c) => ({ rules: { ...c.rules, [f.dir < 0 ? "minRiser" : "maxRiser"]: f.value }, picked: null })) })),
          ...of("wide").map(() => ({ label: `${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser} cm`, apply: () => change((c) => ({ rules: wide(c) })) })),
        ],
      },
      {
        label: "Steps",
        actions: of("steps").map((f) => ({ label: `${f.value}`, title: `${f.value} steps`, apply: () => (stepCount != null ? change({ steps: String(f.value), picked: null }) : change({ picked: { steps: f.value }, tread: null })) })),
      },
      {
        label: "Flights",
        actions: [
          ...of("repeat").map(() => ({ label: "Auto", title: "Let the flights differ", apply: () => setRepeat(null) })),
          ...of("even").map(() => ({ label: "Allow even", apply: () => setRule("oddOnly", false) })),
          ...of("wide-even").map(() => ({ label: `Allow even, risers ${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser}`, apply: () => change((c) => ({ rules: { ...wide(c), oddOnly: false } })) })),
        ],
      },
    ];
    const limits = rules.minRiser === rules.maxRiser ? `${fmtCm(rules.minRiser)}` : `${fmtCm(rules.minRiser)}–${fmtCm(rules.maxRiser)}`;
    const text = near ? `${fmtM(heightCm)} m needs a ${fmtCm(near.riser)} cm riser. The rules say ${limits}.` : error;
    issues.push({ text, groups });
  }
  if (stair && !stale) {
    const resetTread = { label: `Tread ${fmtCm(base.tread)} cm`, apply: () => change({ tread: null }) };
    const stepsLabel = (o) => (heightCm == null ? `${fmtCm(o.riser)} cm riser` : `${o.steps} steps`);

    if (!stair.fits) {
      const actions = [];
      if (tuned && base.fits) actions.push(resetTread);
      const fitting = bestOption(options.filter((o) => o.fits && o.key !== base.key));
      if (fitting) actions.push({ label: stepsLabel(fitting), apply: () => pick(fitting) });
      const needed = fmtM2(Math.ceil(stair.run));
      actions.push({ label: `Run ${needed} m`, apply: () => change({ distance: needed }) });
      issues.push({ text: `${fmtM2(stair.overBy)} m longer than the run limit.`, actions });
    }
    if (!stair.treadOk) {
      issues.push({
        text: `Tread below ${fmtCm(rules.minTread)} cm.`,
        actions: [{ label: `Tread ${fmtCm(range.min)} cm`, apply: () => change({ tread: range.min }) }],
      });
    } else if (!stair.comfortOk) {
      issues.push({
        text: `Less comfortable: 2 risers + tread = ${fmtCm(stair.comfort)} cm (aim ${rules.comfortMin}–${rules.comfortMax}).`,
        actions: tuned && base.comfortOk ? [resetTread] : [],
      });
    }
    const tall = stair.flights.findIndex((n) => n * stair.riser > rules.maxFlightRise + 1e-6);
    if (tall >= 0) {
      const climb = stair.flights[tall] * stair.riser;
      issues.push({
        text: `Flight ${tall + 1} climbs ${fmtM2(climb)} m — more than ${fmtM2(rules.maxFlightRise)} m.`,
        actions: [
          { label: "Flights: auto", apply: () => setRepeat(null) },
          { label: `Allow ${fmtM2(Math.ceil(climb))} m`, apply: () => setRule("maxFlightRise", Math.ceil(climb)) },
        ],
      });
    }
    // under a centimetre is the riser's own rounding
    const missed = heightCm != null && Math.abs(stair.heightDiff) >= 1 - 1e-6;
    if (missed && !near) {
      const diff = `${fmtCm(Math.abs(stair.heightDiff))} cm ${stair.heightDiff > 0 ? "higher" : "lower"}`;
      const actions = [];
      const exact = bestOption(options.filter((o) => Math.abs(o.heightDiff) < 1 && o.fits));
      if (exact) actions.push({ label: stepsLabel(exact), apply: () => pick(exact) });
      const finer = ROUNDING.find((r) => r.value < rules.roundTo);
      if (finer) actions.push({ label: `Round to ${finer.label}`, apply: () => setRule("roundTo", finer.value) });
      // the nearest heights that come out exactly, one on each side
      const { below, above } = holding ? {} : nearHeights({ heightCm, steps: stepCount, availableRunCm }, rules, detail);
      const heights = [below != null && heightAction(-1, below), above != null && heightAction(1, above)].filter(Boolean);
      issues.push({ text: `Climbs ${fmtM(stair.rise)} m — ${diff} than asked.`, groups: [{ label: "Height", actions: heights }, { actions }] });
    }
    const low = crossings.find((c) => !c.ok);
    if (low) {
      const actions = [];
      const fix = crossingFix(stair, (turns) => rebuild({ turns }), { startHeading, minHeadroom });
      if (fix) actions.push({ label: `Landing ${fix.landing + 1}: ${TURN_LABELS[fix.turn].toLowerCase()}`, apply: () => setTurn(fix.landing, fix.turn) });
      const allow = Math.max(0, Math.floor(low.clearance));
      actions.push({ label: `Allow ${(allow / 100).toFixed(2)} m`, apply: () => setRule("minHeadroom", allow) });
      issues.push({
        text: `${cap(pieceName(low.upper))} passes ${(low.clearance / 100).toFixed(2)} m over ${pieceName(low.lower)} — needs ${(minHeadroom / 100).toFixed(2)} m.`,
        actions,
        onShow: () => setTab("plan"),
      });
    }
  }

  const index = choices.indexOf(base);
  const recommended = bestOption(options);
  const odd = near != null; // the riser on show is outside the rules
  const canFill = availableRunCm != null && stair != null && stair.landings > 0;
  const repeats = [null, 3, 5, ...(cfg.repeat && ![3, 5].includes(cfg.repeat) ? [cfg.repeat] : [])];
  const mixed = advanced && Object.keys(cfg.flightSteps).length > 0;

  const notes = (wide) => <StairsNotes issues={issues} busy={holding} wide={wide} />;

  return (
    <MotionConfig reducedMotion="user">
    <Card className="border-4 border-black shadow-[8px_8px_0px_#000] bg-lime-200 p-4 md:p-6">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
        {/* ---------- Left: what you ask for, and what you get ---------- */}
        <div className="grid gap-3 [&>*]:min-w-0 lg:sticky lg:top-4">
          <div className="flex items-center gap-2">
            <h2 className="flex-1 whitespace-nowrap text-lg md:text-xl font-black text-lime-900 uppercase tracking-tight">Stair builder</h2>
            <button type="button" onClick={history.undo} disabled={!history.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={`${ghostBtn} disabled:opacity-40`}>
              <Undo2 className="w-4 h-4" strokeWidth={3} />
            </button>
            <button type="button" onClick={() => setShowRules((v) => !v)} aria-expanded={showRules} className={ghostBtn} title="Rules" aria-label="Rules">
              <SlidersHorizontal className="w-4 h-4" strokeWidth={3} />
              <span className="hidden sm:inline">Rules</span>
            </button>
            <button type="button" onClick={clear} className={ghostBtn} title="Clear the inputs" aria-label="Clear">
              <RotateCcw className="w-4 h-4" strokeWidth={3} />
            </button>
          </div>

          <ModeSwitch mode={cfg.mode} onMode={setMode} />

          <AnimatePresence initial={false}>
            {showRules && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                <div className="bg-lime-100 border-4 border-black p-3 grid grid-cols-2 gap-x-3 gap-y-1">
                  <div className="col-span-2 mb-2 flex items-center justify-between gap-2">
                    <span className={labelClass}>Round riser</span>
                    <div className="flex border-2 border-black">
                      {ROUNDING.map((r) => (
                        <button
                          key={r.value}
                          onClick={() => setRule("roundTo", r.value)}
                          aria-pressed={rules.roundTo === r.value}
                          className={`px-2 h-8 font-black uppercase text-xs border-r-2 last:border-r-0 border-black ${
                            rules.roundTo === r.value ? "bg-lime-900 text-lime-100" : "bg-white hover:bg-lime-100 text-black"
                          }`}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Field label="Riser min" unit="cm" step="0.5" value={rules.minRiser} onChange={setRuleNum("minRiser")} />
                  <Field label="Riser max" unit="cm" step="0.5" value={rules.maxRiser} onChange={setRuleNum("maxRiser")} />
                  <Field label="Tread min" unit="cm" step="1" value={rules.minTread} onChange={setRuleNum("minTread")} />
                  <Field label="Tread max" unit="cm" step="1" value={rules.maxTread} onChange={setRuleNum("maxTread")} />
                  <Field label="Climb per flight" unit="cm" step="5" value={rules.maxFlightRise} onChange={setRuleNum("maxFlightRise")} />
                  <Field label="Headroom" unit="cm" step="5" value={minHeadroom} onChange={setRuleNum("minHeadroom")} />
                  <label className={`${labelClass} col-span-2 mb-2 flex items-center gap-2 cursor-pointer`}>
                    <input type="checkbox" checked={rules.oddOnly} onChange={(e) => setRule("oddOnly", e.target.checked)} className="w-5 h-5 accent-lime-700" />
                    Odd steps in each flight
                  </label>
                  <div className="col-span-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-lime-800">
                      2 risers + tread = {rules.comfortMin}–{rules.comfortMax} cm
                    </span>
                    <span className="flex gap-3">
                      <button onClick={() => change((c) => ({ rules: { ...c.rules, ...WIDE_RANGE } }))} title={`Risers ${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser} cm, treads from ${WIDE_RANGE.minTread} cm`} className="text-xs font-black uppercase underline text-lime-900">
                        Wide range
                      </button>
                      <button onClick={() => change({ rules: DEFAULT_RULES, rounding: START.rounding })} className="text-xs font-black uppercase underline text-lime-900">
                        Reset
                      </button>
                    </span>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid grid-cols-3 gap-3">
            <Field label="Height" unit="m" term="rise" onHighlight={setHighlight} step="0.01" placeholder="1.20" value={height} onChange={(e) => change({ height: e.target.value, picked: null, tread: null }, { merge: "height" })} hint={heightHint} />
            <Field id="stairs-run" label={filling ? "Run" : "Run limit"} unit="m" term="run" onHighlight={setHighlight} step="0.01" placeholder="—" value={distance} onChange={(e) => change({ distance: e.target.value }, { merge: "distance" })} hint={runHint} fix={runFix} bad={runBad} />
            <Field label="Steps" term="steps" onHighlight={setHighlight} step="1" placeholder="Auto" value={steps} onChange={(e) => change({ steps: e.target.value, picked: null, tread: null }, { merge: "steps" })} hint={stepsHint} fix={stepsFix} bad={stepsBad} />
          </div>

          <div className="flex items-center gap-3">
            <span className={labelClass}>
              Flights
              <Term id="flights" onHighlight={setHighlight} />
            </span>
            <div role="radiogroup" aria-label="Steps in every flight" className="flex flex-1 border-4 border-black bg-white">
              {repeats.map((n) => {
                const on = cfg.repeat === n;
                return (
                  <button
                    key={String(n)}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setRepeat(n)}
                    className={`h-8 flex-1 whitespace-nowrap border-r-4 border-black px-1 text-xs font-black uppercase transition-colors duration-200 last:border-r-0 ${on ? "bg-lime-900 text-lime-100" : "text-black hover:bg-lime-100"}`}
                  >
                    {n == null ? "Auto" : `${n} steps`}
                    {on && mixed && "*"}
                  </button>
                );
              })}
            </div>
          </div>

          {!stair && error && notes(false)}
          {!stair && !error && (
            <div className="bg-lime-100 border-4 border-dashed border-black p-6 text-center text-lime-800 font-bold uppercase">
              <MoveUp className="w-8 h-8 mx-auto mb-2" />
              Enter a height to start
            </div>
          )}

          {stair && (
            <>
              <div inert={stale ? "" : undefined} className={`bg-lime-900 text-lime-100 border-4 border-black shadow-[6px_6px_0px_#000] ${stale ? "opacity-50" : ""}`}>
                <div className="grid grid-cols-3 divide-x-4 divide-lime-700 text-center">
                  {[
                    { label: "Steps", value: stair.steps, unit: "" },
                    { label: "Riser", value: fmtCm(stair.riser), unit: "cm", warn: odd },
                    { label: "Tread", value: fmtCm(stair.tread), unit: "cm" },
                  ].map((c) => (
                    <div key={c.label} className="px-1 py-2.5">
                      <div className="text-[11px] font-black uppercase tracking-widest text-lime-300">{c.label}</div>
                      <div className={`whitespace-nowrap font-mono text-2xl font-black leading-none tabular-nums sm:text-3xl ${c.warn ? "text-yellow-300" : ""}`}>
                        <Pop>{c.value}</Pop>
                        {c.unit && <span className="ml-1 text-sm font-bold">{c.unit}</span>}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="border-t-4 border-lime-700 px-2.5 py-2">
                  <div className="flex items-center gap-x-4 font-mono text-xs font-bold text-lime-300">
                    <span title="Rise" className={stair.heightDiff && Math.abs(stair.heightDiff) >= 1 ? "text-yellow-300" : ""}>↑ {fmtM2(stair.rise)} m</span>
                    <span title="Run">
                      <span className={stair.fits ? "" : "text-yellow-300"}>→ {fmtM2(stair.run)}</span>
                      {availableRunCm != null && <span className="text-lime-500"> / {fmtM2(availableRunCm)}</span>} m
                    </span>
                    {canFill && (
                      <button
                        type="button"
                        aria-pressed={filling}
                        onClick={() => change((c) => ({ fill: !c.fill, ...keep() }))}
                        title="Stretch the landings to fill the whole run"
                        className="ml-auto flex h-6 items-center gap-1 border-2 border-lime-300 px-1.5 font-sans text-[11px] font-black uppercase text-lime-300 transition-transform hover:bg-lime-800 active:scale-95 aria-pressed:bg-lime-300 aria-pressed:text-lime-950"
                      >
                        <motion.span animate={{ scaleX: filling ? 1.3 : 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }} className="flex">
                          <UnfoldHorizontal className="h-3.5 w-3.5" strokeWidth={3} />
                        </motion.span>
                        Fill
                      </button>
                    )}
                  </div>
                  {stair.slope > 0 && (
                    <p className="mt-1 font-mono text-xs font-bold text-lime-300">
                      {fmtM2(stair.stepsRise)} steps {stair.slopeRise >= 0 ? "+" : "−"} <span className="text-sky-300">{(Math.abs(stair.slopeRise) / 100).toFixed(3)} slope</span>
                    </p>
                  )}
                  {(stair.flights.length > 1 || availableRunCm != null || stair.startLength + stair.endLength > 0) && (
                    <StairsRunBar
                      stair={stair}
                      availableRun={availableRunCm}
                      highlight={highlight}
                      onHighlight={setHighlight}
                      selected={selected?.id ?? null}
                      canPickFlight={advanced}
                      onSelect={(id) => {
                        if (id != null && tab === "3d") setTab("plan");
                        select(id);
                      }}
                    />
                  )}
                </div>
              </div>

              {/* always here, so that nothing below it moves when only one count works */}
              <div className="flex items-center gap-2 border-4 border-black bg-lime-100 p-1.5 shadow-[4px_4px_0px_#000]">
                <button onClick={() => pick(choices[index - 1])} disabled={index <= 0} aria-label="Previous option" className={`${squareBtn} !h-8 !w-8`}>
                  <Minus className="w-4 h-4" strokeWidth={3} />
                </button>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, choices.length - 1)}
                  step={1}
                  value={Math.max(0, index)}
                  disabled={choices.length < 2}
                  onPointerDown={() => {
                    // one drag is one undo step, and the notes wait until it is let go
                    history.begin();
                    const done = () => {
                      window.removeEventListener("pointerup", done);
                      window.removeEventListener("pointercancel", done);
                      history.commit();
                    };
                    window.addEventListener("pointerup", done);
                    window.addEventListener("pointercancel", done);
                  }}
                  onChange={(e) => pick(choices[Number(e.target.value)])}
                  aria-label={byRiser ? "Riser height" : "Number of steps"}
                  aria-valuetext={byRiser ? `${fmtCm(base.riser)} cm` : `${base.steps} steps`}
                  className="flex-1 min-w-0 h-3 accent-lime-800 cursor-pointer disabled:cursor-default disabled:opacity-40"
                />
                <button onClick={() => pick(choices[index + 1])} disabled={index >= choices.length - 1} aria-label="Next option" className={`${squareBtn} !h-8 !w-8`}>
                  <Plus className="w-4 h-4" strokeWidth={3} />
                </button>
                <span className="w-[4.5rem] shrink-0 text-right text-xs font-black uppercase leading-tight">
                  {byRiser ? `${fmtCm(base.riser)} cm` : `${base.steps} steps`}
                  <span className="block whitespace-nowrap text-[10px] font-bold text-lime-700">
                    {near || stale ? "Off rules" : choices.length < 2 ? "Only option" : base.key === recommended.key ? "Suggested" : `${index + 1} of ${choices.length}`}
                  </span>
                </span>
              </div>

              {advanced && (
                <StairsAdvanced
                  topTreadOn={cfg.topTreadOn}
                  topTread={cfg.topTread}
                  slopeOn={cfg.slopeOn}
                  slope={cfg.slope}
                  onChange={(patch, merge) => change({ ...patch, ...keep() }, { merge })}
                  onHighlight={setHighlight}
                  open={openRow}
                  onOpen={(id) => {
                    setOpenRow(id);
                    if (id) setSelected(null);
                  }}
                />
              )}

            </>
          )}
        </div>

        {/* ---------- Right: the drawings ---------- */}
        {stair && drawing && (
          <div className="grid gap-3 [&>*]:min-w-0">
            <div inert={stale ? "" : undefined} className={`flex flex-wrap items-center gap-2 ${stale ? "opacity-40" : ""}`}>
              <div role="tablist" aria-label="Drawing" className="flex border-4 border-black bg-white shadow-[3px_3px_0px_#000]">
                {[
                  { id: "section", label: "Section" },
                  { id: "plan", label: "Plan" },
                  { id: "3d", label: "3D" },
                ].map((t) => (
                  <button
                    key={t.id}
                    role="tab"
                    type="button"
                    aria-selected={tab === t.id}
                    onClick={() => {
                      setTab(t.id);
                      if (t.id === "3d") select(null); // nothing to change by hand in 3D
                    }}
                    className={`relative flex h-9 items-center gap-1.5 border-r-4 last:border-r-0 border-black px-2.5 sm:px-4 text-xs font-black uppercase ${tab === t.id ? "text-lime-100" : "text-black hover:bg-lime-100"}`}
                  >
                    {tab === t.id && <motion.span layoutId="stairs-tab" className="absolute inset-0 bg-lime-900" transition={{ type: "spring", stiffness: 500, damping: 34 }} />}
                    <span className="relative">{t.label}</span>
                    {t.id === "plan" && crossings.some((c) => !c.ok) && <span className="relative h-2.5 w-2.5 rounded-full border-2 border-black bg-red-500" aria-label="needs attention" />}
                  </button>
                ))}
              </div>
              <div className="flex-1" />
              <button
                type="button"
                aria-pressed={cfg.flip}
                onClick={flipDirection}
                title={cfg.flip ? "Climbing right to left — flip back" : "Climb right to left"}
                aria-label="Flip: climb the other way"
                className="flex h-9 items-center gap-1.5 border-4 border-black bg-white px-2 text-xs font-black uppercase shadow-[3px_3px_0px_#000] hover:bg-lime-100 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none aria-pressed:bg-lime-900 aria-pressed:text-lime-100"
              >
                <motion.span animate={{ rotateY: cfg.flip ? 180 : 0 }} transition={{ type: "spring", stiffness: 300, damping: 20 }} className="flex">
                  <ArrowLeftRight className="h-4 w-4" strokeWidth={3} />
                </motion.span>
                <span className="hidden sm:inline">Flip</span>
              </button>
              <StairsExport include={include} onInclude={setInclude} scale={scale} onScale={setScale} units={units} onUnits={setUnits} onDxf={() => exportFile("dxf")} onSvg={() => exportFile("svg")} />
            </div>

            <div className="hidden lg:block">{notes(true)}</div>

            <div inert={stale ? "" : undefined} className={`transition-opacity duration-200 ${stale ? "opacity-40" : ""}`}>
            <AnimatePresence mode="wait" initial={false}>
              {tab === "section" ? (
                <motion.div key="section" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.18 }} className="grid gap-3 [&>*]:min-w-0">
                  <StairsDiagram stair={stair} availableRun={availableRunCm} highlight={highlight} baseLevel={cfg.baseLevel} unfolded={Boolean(drawing.hasTurns)} flip={cfg.flip} pieces={drawing.pieces} editor={editor} />
                  {/* one step, close up, with the tread you can tune */}
                  <div className="bg-lime-100 border-4 border-black shadow-[4px_4px_0px_#000] p-3 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-4 items-center">
                    <div className="max-w-xs">
                      <StepDetail riser={stair.riser} tread={stair.tread} highlight={highlight} />
                    </div>
                    <div className="grid gap-2 justify-items-end">
                      <div className="flex items-center gap-2">
                        <span className={labelClass}>
                          Riser
                          <Term id="riser" onHighlight={setHighlight} />
                        </span>
                        <span className="w-20 text-center font-mono text-lg font-black">{fmtCm(stair.riser)} cm</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className={labelClass}>
                          Tread
                          <Term id="tread" onHighlight={setHighlight} />
                        </span>
                        <button onClick={() => nudgeTread(-1)} aria-label="Shorter tread" className={squareBtn}>
                          <Minus className="w-5 h-5" />
                        </button>
                        <span className="w-16 text-center font-mono text-lg font-black">{fmtCm(stair.tread)} cm</span>
                        <button onClick={() => nudgeTread(1)} aria-label="Longer tread" className={squareBtn}>
                          <Plus className="w-5 h-5" />
                        </button>
                      </div>
                      {tuned && (
                        <button onClick={() => change({ tread: null })} className="text-xs font-black uppercase underline text-lime-900">
                          Reset tread
                        </button>
                      )}
                    </div>
                  </div>
                </motion.div>
              ) : tab === "3d" ? (
                <motion.div key="3d" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.18 }} className="grid gap-3 [&>*]:min-w-0">
                  <Suspense
                    fallback={
                      <div className="flex h-[360px] sm:h-[440px] items-center justify-center border-4 border-black bg-lime-50 shadow-[4px_4px_0px_#000]">
                        <div className="h-8 w-8 animate-spin rounded-full border-4 border-lime-400 border-t-black" />
                      </div>
                    }
                  >
                    <Stairs3D stair={stair} pieces={drawing.pieces} crossings={crossings} width={stair.width} />
                  </Suspense>
                </motion.div>
              ) : (
                <motion.div key="plan" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }} className="grid gap-3 [&>*]:min-w-0">
                  <StairsPlan
                    stair={stair}
                    rebuild={rebuild}
                    pieces={drawing.pieces}
                    crossings={crossings}
                    levels={drawing.levels}
                    onWidth={(width) => change({ width, ...keep() }, { merge: "width" })}
                    onBaseLevel={(baseLevel) => change({ baseLevel })}
                    startHeading={startHeading}
                    highlight={highlight}
                    onHighlight={setHighlight}
                    editor={editor}
                    footprint={drawing.hasTurns ? `${fmtM2(drawing.footprint.width)} × ${fmtM2(drawing.footprint.height)} m` : null}
                    showHint={!hintSeen}
                    minHeadroom={minHeadroom}
                  />
                  {drawing.pieces.length > 1 && <StairsRunBreakdown stair={stair} pieces={drawing.pieces} levels={drawing.levels} highlight={highlight} onHighlight={setHighlight} />}
                </motion.div>
              )}
            </AnimatePresence>
            </div>
          </div>
        )}
        {/* on a phone the notes go under the drawing, where they can't push it */}
        {stair && <div className="lg:hidden">{notes(false)}</div>}
      </div>
    </Card>
    </MotionConfig>
  );
}

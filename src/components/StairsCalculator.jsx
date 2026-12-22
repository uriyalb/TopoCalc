import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { MoveUp, Minus, Plus, HelpCircle, RotateCcw, ArrowLeftRight, Undo2 } from "lucide-react";
import StairsDiagram, { StepDetail } from "@/components/StairsDiagram";
import StairsPlan from "@/components/StairsPlan";
import StairsRunBar from "@/components/StairsRunBar";
import StairsRunBreakdown from "@/components/StairsRunBreakdown";
import StairsExport from "@/components/StairsExport";
import ModeSwitch from "@/components/StairsModeSwitch";
import StairsSettings from "@/components/StairsSettings";
import StairsNotes from "@/components/StairsNotes";
// three.js is big: the 3D view loads the first time its tab is opened
const Stairs3D = lazy(() => import("@/components/Stairs3D"));
import { buildStairDrawing, findCrossings, crossingFix, DEFAULT_HEADROOM, TURN_LABELS, MIRROR } from "@/lib/stairPlan";
import { exportDxf, exportSvg, exportFileName, stairCode } from "@/lib/stairExport";
import { landingName } from "@/lib/stairProfile";
import { bottomOf, groupOfPiece, setBottom, setHeight, setTop, settingOf, topIsLow, waitsForBottom } from "@/lib/stairSettings";
import { useHistory } from "@/lib/useHistory";
import { DEFAULT_RULES, WIDE_RANGE, PLAIN, DEFAULT_SLOPE, DEFAULT_TOP_TREAD, MIN_FLIGHT, generateOptions, findFixes, closeGap, nearHeights, nearStair, bestOption, buildStair, treadRange, minRunFor, fmtCm, fmtM, fmtM2 } from "@/lib/stairs";

const inputClass =
  "h-10 border-4 border-black text-base px-1.5 sm:px-2 font-bold bg-white shadow-[4px_4px_0px_#000] focus-visible:ring-0 focus-visible:ring-offset-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";
const labelClass = "text-lime-800 text-xs md:text-sm font-black uppercase";
const squareBtn =
  "inline-flex items-center justify-center bg-lime-500 hover:bg-lime-600 text-black border-4 border-black shadow-[3px_3px_0px_#000] h-10 w-10 p-0 shrink-0 transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40";
const ghostBtn =
  "inline-flex items-center justify-center gap-1.5 h-10 px-3 bg-lime-300 hover:bg-lime-400 text-black border-4 border-black shadow-[3px_3px_0px_#000] text-xs font-black uppercase transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none aria-expanded:bg-lime-900 aria-expanded:text-lime-100";

const GLOSSARY = {
  rise: "The height to climb, from the lower level to the upper one.",
  flights: "Steps from one landing to the next. Auto splits them evenly; 3 or 5 repeats the same flight all the way up.",
  run: "How long the stair may be, landings included. Leave empty for no limit. To use all of it, turn on Stretch, under Landings.",
  steps: "The number of risers. Leave empty to see every count that works.",
  riser: "The height of one step. Leave empty to let it fit the height; type 15 to have every step exactly 15 cm.",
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

function Field({ setting, label, unit, term, onHighlight, hint, fix, bad, pulse, ...props }) {
  return (
    <div className="min-w-0" data-setting={setting}>
      <label htmlFor={`set-${setting}`} className="mb-1 block truncate text-[11px] font-black uppercase text-lime-800 sm:text-xs">
        {label}
        {term && <Term id={term} onHighlight={onHighlight} />}
      </label>
      <div className="relative">
        {pulse?.id === setting && <span key={pulse.n} className="stairs-pulse pointer-events-none absolute inset-0" aria-hidden="true" />}
        <Input id={`set-${setting}`} type="number" inputMode="decimal" className={`${inputClass} ${unit ? "pr-5 sm:pr-7" : ""} ${bad ? "bg-red-100" : ""}`} {...props} />
        {unit && <span className="pointer-events-none absolute right-1.5 sm:right-2.5 top-1/2 -translate-y-1/2 text-xs font-black text-lime-700">{unit}</span>}
      </div>
      {/* always one line, so nothing below moves when it changes */}
      <div className={`mt-1 h-4 whitespace-nowrap text-xs font-bold leading-4 ${bad ? "text-red-800" : "text-lime-700"}`}>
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
  // Levels and height are text, as typed, in metres; `from` says which of top and height is kept
  bottom: "",
  top: "",
  height: "",
  from: "height",
  distance: "",
  steps: "",
  riser: "", // cm; empty lets it fit the height
  rest: null, // "bottom" | "top": where a path takes the height the steps can't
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
const TALLEST = 3000; // cm: more than this is a level typed as a height
const onDesk = () => window.matchMedia("(min-width: 1024px)").matches;

const without = (obj, key) => {
  const next = { ...obj };
  delete next[key];
  return next;
};
const mapFlows = (flows, f) => Object.fromEntries(Object.entries(flows).map(([k, v]) => [k, f(v)]));

// ---- What the engine is given, from what was typed ----
const fixedRiserOf = (c) => {
  const v = num(c.riser);
  return v != null && v >= 5 && v <= 25 ? v : null;
};
const rulesOf = (c) => {
  const roundTo = c.rounding[c.mode];
  const riser = fixedRiserOf(c);
  if (riser == null) return { ...c.rules, roundTo };
  // a riser of 14.5 needs rounding at least that fine
  const fine = [1, 0.5, 0.1].find((r) => Math.abs(riser / r - Math.round(riser / r)) < 1e-6) ?? 0.1;
  return { ...c.rules, minRiser: riser, maxRiser: riser, roundTo: Math.min(roundTo, fine) };
};
const detailOf = (c) => {
  const both = { ...PLAIN, repeat: c.repeat, overrides: c.overrides, fill: c.fill, turns: c.turns, width: c.width };
  if (c.mode !== "advanced") return both;
  return {
    ...both,
    flightSteps: c.flightSteps,
    topTread: c.topTreadOn ? c.topTread : 0,
    slope: c.slopeOn ? c.slope : 0,
    flow: c.flow,
    flows: c.flows,
    startLength: c.startLength,
    endLength: c.endLength,
  };
};
/** From Basic to one setting of Advanced: that one is turned on, and nothing else changes. */
const advancedWith = (c, id) => ({
  mode: "advanced",
  topTreadOn: id === "topTread",
  slopeOn: id === "slope" || id === "flow",
  startLength: id === "start" ? NEW_END : 0,
  endLength: id === "end" ? NEW_END : 0,
  flightSteps: {},
  // a slope adds millimetres, so the riser needs them too
  rounding: { ...c.rounding, advanced: id === "slope" || id === "flow" ? c.rounding.advanced : c.rounding.basic },
});

export default function StairsCalculator() {
  const [saved, change, history] = useHistory(() => ({ ...START, mode: remembered(MODE_KEY) === "advanced" ? "advanced" : "basic" }));
  // A solution under the pointer is drawn before it is chosen
  const [trial, setTrial] = useState(null);
  const cfg = useMemo(() => (trial ? { ...saved, ...trial(saved) } : saved), [saved, trial]);
  const advanced = cfg.mode === "advanced";
  const [highlight, setHighlight] = useState(null);
  // Drawings
  const [tab, setTab] = useState("section");
  const [selected, setSelected] = useState(null); // { id, tool }: the piece being changed on the drawing
  const [openGroup, setOpenGroup] = useState(null); // in the list of settings, one at a time
  const [pulse, setPulse] = useState(null); // { id, n }: the setting something just pointed to
  const [spot, setSpot] = useState(null); // "bottom" | "top" | "width": edited right on a drawing
  const [hintSeen, setHintSeen] = useState(() => remembered("stairs-landing-tapped") === "1");
  // Export
  const [include, setInclude] = useState("both");
  const [scale, setScale] = useState(50);
  const [units, setUnits] = useState("m");

  const { distance, steps } = cfg;
  const fixedRiser = fixedRiserOf(cfg);
  const rules = useMemo(() => rulesOf(cfg), [cfg]);
  const detail = useMemo(() => detailOf(cfg), [cfg]);
  const minHeadroom = rules.minHeadroom ?? DEFAULT_HEADROOM;
  const asking = num(cfg.height) != null ? num(cfg.height) * 100 : null;
  const tooTall = asking != null && asking > TALLEST;
  const siteCm = tooTall ? null : asking; // from the bottom level to the top one
  const siteBase = bottomOf(cfg) * 100;
  const availableRunCm = num(distance) != null ? num(distance) * 100 : null;
  const stepCount = num(steps) != null ? Math.round(num(steps)) : null;
  const { holding } = history;

  // What the steps have to climb: all of it, or the most they can when a path takes the rest
  const heightCm = useMemo(() => {
    if (!cfg.rest || siteCm == null) return siteCm;
    const site = { heightCm: siteCm, steps: stepCount, availableRunCm };
    if (generateOptions(site, rules, detail).options.some((o) => Math.abs(o.heightDiff) < 1 - 1e-6)) return siteCm;
    const pinned = cfg.picked?.steps;
    return (pinned && stepCount == null ? nearHeights({ ...site, steps: pinned }, rules, detail).below : null) ?? nearHeights(site, rules, detail).below ?? siteCm;
  }, [cfg.rest, cfg.picked, siteCm, stepCount, availableRunCm, rules, detail]);
  const asked = useMemo(() => ({ heightCm, steps: stepCount, availableRunCm }), [heightCm, stepCount, availableRunCm]);

  const { options, error } = useMemo(() => (heightCm == null && stepCount == null ? { options: [], error: null } : generateOptions(asked, rules, detail)), [asked, heightCm, stepCount, rules, detail]);
  // Every step count that works for this height, ignoring the other fields — drives the hints.
  const free = useMemo(() => (heightCm == null ? [] : generateOptions({ heightCm }, rules, detail).options), [heightCm, rules, detail]);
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
  // typing a level passes through ones that make no sense: the drawing waits for the next one
  const typing = heightCm != null || stepCount != null || (!waitsForBottom(cfg) && (cfg.top !== "" || cfg.height !== ""));
  const base = live ?? (typing ? lastStair.current : null);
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
    else if (!typing) lastStair.current = null;
  }, [live, stair, typing]);

  const startHeading = cfg.flip ? 2 : 0;
  // the part of the height a path takes, and the level the stair itself starts from
  const left = stair && !stale && cfg.rest && siteCm != null && heightCm !== siteCm ? Math.max(0, siteCm - stair.rise) : 0;
  const stairBase = siteBase + (cfg.rest === "bottom" ? left : 0);
  const drawingOpts = { startHeading, baseLevel: stairBase, scale };
  const drawing = useMemo(
    () => (stair ? buildStairDrawing(stair, { ...drawingOpts, units: "m" }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stair, startHeading, stairBase, scale]
  );
  const crossings = useMemo(() => (drawing ? findCrossings(drawing.pieces, { minHeadroom }) : []), [drawing, minHeadroom]);

  // ---- Changing the stair ----
  // A change made on the drawing keeps the step count on screen, so the stair doesn't re-pick itself
  const keep = () => (base && cfg.picked == null ? { picked: byRiser ? { riser: base.riser } : { steps: base.steps } } : {});
  const setRule = (name, value) => (name === "roundTo" ? change((c) => ({ rounding: { ...c.rounding, [c.mode]: value } })) : change((c) => ({ rules: { ...c.rules, [name]: value } }), { merge: name }));
  const type = (f, merge) => (v) => change((c) => ({ ...f(c, String(v)), picked: null, tread: null }), { merge });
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
    change({ ...START, mode: cfg.mode, rules: cfg.rules, rounding: cfg.rounding, width: cfg.width, flip: cfg.flip });
    setSelected(null);
    setSpot(null);
  };

  const select = (id, tool = "length") => {
    setSelected(id == null ? null : { id, tool });
    if (id != null) setSpot(null);
    // the list shows where this piece's settings are; on a phone it is above the drawing and would push it
    if (id != null && onDesk()) setOpenGroup(groupOfPiece(id));
    if (id != null && !hintSeen) {
      setHintSeen(true);
      remember("stairs-landing-tapped", "1");
    }
  };
  // ---- Getting to a setting: from the list to a piece, and from a drawing to the list ----
  const drawingRef = useRef(null);
  const point = (id) => setPulse((p) => ({ id, n: (p?.n ?? 0) + 1 }));
  const goTo = (id) => {
    const to = settingOf(id);
    point(id);
    if (to.at !== "top") {
      setOpenGroup(to.group);
      return;
    }
    const field = document.getElementById(`set-${id}`);
    field?.focus({ preventScroll: true });
    field?.select?.();
    field?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const jump = (pieceId, tool) => {
    if (tab === "3d" || tool === "turn" || tool === "flow") setTab("plan");
    select(pieceId, tool === "steps" ? "length" : tool);
    if (!onDesk()) drawingRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };
  const goAdvanced = (id) => {
    change((c) => ({ ...advancedWith(c, id), ...keep() }));
    remember(MODE_KEY, "advanced");
    point(id);
  };
  // A level or the width, changed where it is written
  const spots = {
    open: spot,
    onOpen: (id) => {
      setSelected(null);
      setSpot(id);
      point(id);
    },
    onClose: () => setSpot(null),
    bottom: { name: "Bottom level", short: left > 0 && cfg.rest === "bottom" ? "Starts" : "Bottom", value: siteBase, note: left > 0 && cfg.rest === "bottom" ? `The stair starts ${(left / 100).toFixed(2)} m higher, after the path.` : null, onChange: type(setBottom, "bottom") },
    top: { name: "Top level", short: left > 0 && cfg.rest === "top" ? "Ends" : "Top", value: siteBase + (siteCm ?? stair?.rise ?? 0), note: left > 0 && cfg.rest === "top" ? `The stair ends ${(left / 100).toFixed(2)} m lower, before the path.` : null, onChange: type(setTop, "top") },
  };

  const selPiece = selected && drawing ? (drawing.pieces.find((p) => p.id === selected.id) ?? null) : null;
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setSelected(null);
        setSpot(null);
      }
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

  /** The shared landing length. Setting it stops the stretching. */
  const setLandings = (cm) => change((c) => ({ fill: false, rules: { ...c.rules, landingLength: cm }, ...keep() }), { merge: "landings" });
  const setEnd = (key, cm) => change({ [key === "start" ? "startLength" : "endLength"]: cm ?? NEW_END, ...keep() }, { merge: `end-${key}` });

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
    goTo,
    spots,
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
  let heightFix = null;
  if (tooTall) {
    heightHint = "Over 30 m";
    heightFix = { label: "as top", apply: () => change((c) => ({ ...setTop(c, c.height), picked: null, tread: null })) };
  } else if (heightCm == null && stepCount != null) heightHint = `${fmtM(stepCount * rules.minRiser)}–${fmtM(stepCount * rules.maxRiser)}`;
  const lowTop = topIsLow(cfg);
  const wantsBottom = waitsForBottom(cfg);
  const badRiser = cfg.riser !== "" && fixedRiser == null;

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
  // One height instead of the one asked. The top level moves with it.
  const heightTo = (cm) => (c) => ({ ...setHeight(c, fmtM(cm)), picked: null, tread: null });
  const heightAction = (dir, cm) => ({ label: `${dir < 0 ? "↓" : "↑"} ${fmtM(cm)} m`, title: `${dir < 0 ? "Round down" : "Round up"}: ${fmtM(cm)} m high${cfg.bottom !== "" ? `, top level ${((siteBase + cm) / 100).toFixed(2)}` : ""}`, trial: heightTo(cm), apply: () => change(heightTo(cm)) });
  // Ways to keep both levels: the landings take the difference, or a path does
  const closing = (below) => {
    if (holding || heightCm == null) return [];
    const sloped = (c) => (c.mode === "advanced" ? { slopeOn: true } : advancedWith(c, "slope"));
    const plain = { ...cfg, ...sloped(cfg) };
    const gap = closeGap(asked, rulesOf(plain), detailOf(plain));
    const actions = [];
    if (gap) {
      const patch = (c) => ({ ...sloped(c), slope: gap.slope, fill: false, rules: { ...c.rules, landingLength: gap.length }, picked: { steps: gap.steps }, tread: null });
      actions.push({
        strong: true,
        label: `Landings ${fmtM2(gap.length)} m at ${gap.slope}%`,
        title: `Keeps both levels: ${gap.steps} steps, landings ${fmtM2(gap.length)} m long that slope ${gap.slope}%`,
        trial: patch,
        apply: () => {
          change(patch);
          remember(MODE_KEY, "advanced");
        },
      });
    }
    if (below != null && siteCm != null && below < siteCm) {
      const patch = () => ({ rest: "bottom", picked: null, tread: null });
      actions.push({ strong: true, label: `Leave ${fmtM((siteCm - below))} m to the path`, title: `The stair climbs ${fmtM(below)} m, and a path before or after it takes the rest`, trial: patch, apply: () => change(patch) });
    }
    return actions;
  };
  if (error || near) {
    const of = (kind) => fixes.filter((f) => f.kind === kind);
    const wide = (c) => ({ ...c.rules, ...WIDE_RANGE });
    const groups = [
      { label: "Keep the levels", actions: closing(of("height").find((f) => f.dir < 0)?.value) },
      { label: "Height", actions: of("height").map((f) => heightAction(f.dir, f.value)) },
      {
        label: "Riser",
        // a riser that was typed is not up for discussion
        actions: fixedRiser != null ? [] : [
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
          ...(fixedRiser != null ? [] : of("wide-even")).map(() => ({ label: `Allow even, risers ${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser}`, apply: () => change((c) => ({ rules: { ...wide(c), oddOnly: false } })) })),
        ],
      },
    ];
    const limits = rules.minRiser === rules.maxRiser ? `${fmtCm(rules.minRiser)}` : `${fmtCm(rules.minRiser)}–${fmtCm(rules.maxRiser)}`;
    const text = near && fixedRiser != null ? `${fmtM(heightCm)} m doesn't divide into ${fmtCm(fixedRiser)} cm steps${cfg.repeat ? `, ${cfg.repeat} to a flight` : ""}.` : near ? `${fmtM(heightCm)} m needs a ${fmtCm(near.riser)} cm riser. Your limits are ${limits}.` : error;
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
      actions.push({ label: `Allow ${needed} m`, apply: () => change({ distance: needed }) });
      issues.push({ text: `${fmtM2(stair.overBy)} m longer than the max length.`, actions });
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
      const finer = fixedRiser == null && ROUNDING.find((r) => r.value < rules.roundTo);
      if (finer) actions.push({ label: `Round to ${finer.label}`, apply: () => setRule("roundTo", finer.value) });
      // the nearest heights that come out exactly, one on each side
      const { below, above } = holding ? {} : nearHeights({ heightCm, steps: stepCount, availableRunCm }, rules, detail);
      const heights = [below != null && heightAction(-1, below), above != null && heightAction(1, above)].filter(Boolean);
      const which = fixedRiser != null ? `${stair.steps} steps of ${fmtCm(fixedRiser)} cm climb` : "Climbs"; // a typed riser explains itself
      issues.push({ text: `${which} ${fmtM(stair.rise)} m, ${diff} than asked.`, groups: [{ label: "Keep the levels", actions: closing(below) }, { label: "Height", actions: heights }, { actions }] });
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
  const canStretch = availableRunCm != null && stair != null && stair.landings > 0;
  const settings = {
    set: (patch, merge) => change({ ...keep(), ...patch }, { merge }),
    setRule,
    setRules: (f) => change((c) => ({ rules: f(c.rules) })),
    setTread: (v) => change({ tread: v == null ? null : Math.max(range.step, v), ...keep() }, { merge: "tread" }),
    setRepeat,
    setLandings,
    setEnd,
    goAdvanced,
    jump,
    flip: flipDirection,
    headroom: minHeadroom,
  };
  // what is left of the length for the path, and how steep that makes it
  const pathRun = left > 0 && availableRunCm != null ? availableRunCm - stair.run : 0;

  const notes = (wide) => <StairsNotes issues={issues} busy={holding || trial != null} wide={wide} onTry={(f) => setTrial(() => f)} />;

  return (
    <MotionConfig reducedMotion="user">
    <Card className="border-4 border-black shadow-[8px_8px_0px_#000] bg-lime-200 p-4 md:p-6">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
        {/* ---------- Left: what you ask for, and what you get ---------- */}
        <div className="grid gap-3 [&>*]:min-w-0 lg:sticky lg:top-4">
          <div className="flex items-center gap-2">
            <h2 className="sr-only">Stair builder</h2>
            <div className="flex-1">
              <ModeSwitch mode={cfg.mode} onMode={setMode} />
            </div>
            <button type="button" onClick={history.undo} disabled={!history.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={`${ghostBtn} disabled:opacity-40`}>
              <Undo2 className="w-4 h-4" strokeWidth={3} />
            </button>
            <button type="button" onClick={clear} className={ghostBtn} title="Clear the inputs" aria-label="Clear">
              <RotateCcw className="w-4 h-4" strokeWidth={3} />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-x-3 gap-y-1">
            <Field setting="bottom" label="Bottom level" unit="m" step="0.01" placeholder="0.00" value={cfg.bottom} onChange={(e) => type(setBottom, "bottom")(e.target.value)} hint={wantsBottom ? "Type this too" : null} bad={wantsBottom} pulse={pulse} />
            <Field setting="top" label="Top level" unit="m" step="0.01" placeholder="—" value={cfg.top} onChange={(e) => type(setTop, "top")(e.target.value)} hint={lowTop ? "Not above bottom" : null} bad={lowTop} pulse={pulse} />
            <Field setting="height" label="Height" unit="m" term="rise" onHighlight={setHighlight} step="0.01" placeholder="1.20" value={cfg.height} onChange={(e) => type(setHeight, "height")(e.target.value)} hint={heightHint} fix={heightFix} bad={tooTall} pulse={pulse} />
            <Field setting="length" label="Max length" unit="m" term="run" onHighlight={setHighlight} step="0.01" placeholder="Any" value={distance} onChange={(e) => change({ distance: e.target.value }, { merge: "distance" })} hint={runHint} fix={runFix} bad={runBad} pulse={pulse} />
            <Field setting="steps" label="Steps" term="steps" onHighlight={setHighlight} step="1" placeholder="Auto" value={steps} onChange={(e) => change({ steps: e.target.value, picked: null, tread: null }, { merge: "steps" })} hint={stepsHint} fix={stepsFix} bad={stepsBad} pulse={pulse} />
            <Field setting="riser" label="Riser" unit="cm" term="riser" onHighlight={setHighlight} step="0.5" placeholder="Auto" value={cfg.riser} onChange={(e) => change({ riser: e.target.value, picked: null, tread: null }, { merge: "riser" })} hint={badRiser ? "5 to 25 cm" : "Step height"} bad={badRiser} pulse={pulse} />
          </div>

          {!stair && error && notes(false)}
          {!stair && !error && (
            <div className="bg-lime-100 border-4 border-dashed border-black p-6 text-center text-lime-800 font-bold uppercase">
              <MoveUp className="w-8 h-8 mx-auto mb-2" />
              {wantsBottom ? "Now the bottom level" : "Enter two levels, or a height"}
            </div>
          )}

          {stair && (
            <>
              <div inert={stale ? "" : undefined} className={`bg-lime-900 text-lime-100 border-4 border-black shadow-[6px_6px_0px_#000] ${stale ? "opacity-50" : ""}`}>
                <div className="grid grid-cols-3 divide-x-4 divide-lime-700 text-center">
                  {[
                    { id: "steps", label: "Steps", value: stair.steps, unit: "" },
                    { id: "riser", label: "Riser", value: fmtCm(stair.riser), unit: "cm", warn: odd },
                    { id: "tread", label: "Tread", value: fmtCm(stair.tread), unit: "cm" },
                  ].map((c) => (
                    <button key={c.label} type="button" onClick={() => goTo(c.id)} data-goto={c.id} title={`Change the ${c.label.toLowerCase()}`} className="px-1 py-1.5 transition-colors duration-200 hover:bg-lime-800">
                      <div className="text-[11px] font-black uppercase tracking-widest text-lime-300">{c.label}</div>
                      <div className={`whitespace-nowrap font-mono text-2xl font-black leading-none tabular-nums sm:text-3xl ${c.warn ? "text-yellow-300" : ""}`}>
                        <Pop>{c.value}</Pop>
                        {c.unit && <span className="ml-1 text-sm font-bold">{c.unit}</span>}
                      </div>
                    </button>
                  ))}
                </div>
              {/* always here, so that nothing below it moves when only one count works */}
              <div className="flex items-center gap-2 border-t-4 border-lime-700 px-2.5 py-1.5">
                <button onClick={() => pick(choices[index - 1])} disabled={index <= 0} aria-label="Previous option" className={`${squareBtn} !h-7 !w-7 !border-2 !shadow-none`}>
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
                  className="flex-1 min-w-0 h-3 accent-lime-300 cursor-pointer disabled:cursor-default disabled:opacity-40"
                />
                <button onClick={() => pick(choices[index + 1])} disabled={index >= choices.length - 1} aria-label="Next option" className={`${squareBtn} !h-7 !w-7 !border-2 !shadow-none`}>
                  <Plus className="w-4 h-4" strokeWidth={3} />
                </button>
                <span className="w-[4.5rem] shrink-0 text-right text-xs font-black uppercase leading-tight">
                  {byRiser ? `${fmtCm(base.riser)} cm` : `${base.steps} steps`}
                  <span className="block whitespace-nowrap text-[10px] font-bold text-lime-400">
                    {near || stale ? "Off limits" : choices.length < 2 ? "Only option" : base.key === recommended.key ? "Suggested" : `${index + 1} of ${choices.length}`}
                  </span>
                </span>
              </div>
                <div className="border-t-4 border-lime-700 px-2.5 py-1.5">
                  <div className="flex items-center gap-x-3 whitespace-nowrap font-mono text-xs font-bold text-lime-300">
                    <button type="button" onClick={() => goTo("height")} data-goto="height" title="Change the height" className={`hover:underline ${stair.heightDiff && Math.abs(stair.heightDiff) >= 1 ? "text-yellow-300" : ""}`}>
                      ↑ {fmtM2(stair.rise)} m
                    </button>
                    <button type="button" onClick={() => goTo("length")} data-goto="length" title="Change the longest it may be" className="hover:underline">
                      <span className={stair.fits ? "" : "text-yellow-300"}>→ {fmtM2(stair.run)}</span>
                      {availableRunCm != null && <span className="text-lime-500"> / {fmtM2(availableRunCm)}</span>} m
                    </button>
                    {stair.slope > 0 && (
                      <span className="ml-auto" title="Steps, and what the slope of the landings adds">
                        {fmtM2(stair.stepsRise)}
                        {stair.slopeRise >= 0 ? "+" : "−"}
                        <span className="text-sky-300">
                          {(Math.abs(stair.slopeRise) / 100).toFixed(3)}
                          {availableRunCm == null && " slope"}
                        </span>
                      </span>
                    )}
                  </div>
                  {(stair.flights.length > 1 || availableRunCm != null || stair.startLength + stair.endLength > 0) && (
                    <StairsRunBar
                      stair={stair}
                      availableRun={availableRunCm}
                      highlight={highlight}
                      onHighlight={setHighlight}
                      selected={selected?.id ?? null}
                      canPickFlight={advanced}
                      onSelect={(id) => (id == null ? select(null) : jump(id, "length"))}
                    />
                  )}
                  {left > 0 && (
                    <button type="button" onClick={() => goTo("path")} data-goto="path" className="mt-1.5 block text-left font-mono text-xs font-bold text-yellow-200 hover:underline">
                      Path {cfg.rest === "bottom" ? "below" : "above"}: {fmtM(left)} m{pathRun > 1 ? ` over ${fmtM2(pathRun)} m = ${((left / pathRun) * 100).toFixed(1)}%` : ""}
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
          <StairsSettings
            cfg={cfg}
            stair={stair}
            rules={rules}
            open={openGroup}
            onOpen={(id) => {
              setOpenGroup(id);
              setPulse(null);
            }}
            pulse={pulse}
            selected={selected?.id ?? null}
            canStretch={canStretch}
            actions={settings}
            onHighlight={setHighlight}
          />
        </div>

        {/* ---------- Right: the drawings ---------- */}
        {stair && drawing && (
          <div ref={drawingRef} className="grid scroll-mt-2 gap-3 [&>*]:min-w-0">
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
                  <StairsDiagram stair={stair} availableRun={availableRunCm} highlight={highlight} baseLevel={stairBase} unfolded={Boolean(drawing.hasTurns)} flip={cfg.flip} pieces={drawing.pieces} editor={editor} />
                  {/* one step, close up, with the tread you can tune */}
                  <div className="bg-lime-100 border-4 border-black shadow-[4px_4px_0px_#000] px-3 py-1.5 grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-4 items-center">
                    <div className="max-w-xs">
                      <StepDetail riser={stair.riser} tread={stair.tread} highlight={highlight} />
                    </div>
                    <div className="grid gap-2 justify-items-end">
                      <div className="flex items-center gap-2">
                        <span className={labelClass}>
                          Riser
                          <Term id="riser" onHighlight={setHighlight} />
                        </span>
                        <button type="button" onClick={() => goTo("riser")} data-goto="riser" title="Change the riser" className="w-20 text-center font-mono text-lg font-black underline decoration-dotted underline-offset-4 hover:text-fuchsia-700">
                          {fmtCm(stair.riser)} cm
                        </button>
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

import React, { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { motion, AnimatePresence } from "framer-motion";
import { MoveUp, Minus, Plus, SlidersHorizontal, AlertTriangle, Check, HelpCircle, RotateCcw, Pencil, ArrowLeftRight, X } from "lucide-react";
import StairsDiagram, { StepDetail } from "@/components/StairsDiagram";
import StairsPlan, { TurnIcon, DIR_ROT } from "@/components/StairsPlan";
import StairsRunStrip from "@/components/StairsRunStrip";
import StairsRunBreakdown from "@/components/StairsRunBreakdown";
import StairsExport from "@/components/StairsExport";
// three.js is big: the 3D view loads the first time its tab is opened
const Stairs3D = lazy(() => import("@/components/Stairs3D"));
import { buildStairDrawing, findCrossings, crossingFix, fmtLevel, withLandings, DEFAULT_HEADROOM, TURNS, TURN_LABELS, MIRROR } from "@/lib/stairPlan";
import { exportDxf, exportSvg, exportFileName, stairCode } from "@/lib/stairExport";
import { DEFAULT_RULES, generateOptions, bestOption, buildStair, treadRange, minRunFor, fmtCm, fmtM } from "@/lib/stairs";

const inputClass =
  "h-11 border-4 border-black text-base md:text-lg px-2 font-bold bg-white shadow-[4px_4px_0px_#000] focus-visible:ring-0 focus-visible:ring-offset-0";
const labelClass = "text-lime-800 text-xs md:text-sm font-black uppercase";
const squareBtn =
  "inline-flex items-center justify-center bg-lime-500 hover:bg-lime-600 text-black border-4 border-black shadow-[3px_3px_0px_#000] h-10 w-10 p-0 shrink-0 transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40";
const ghostBtn =
  "inline-flex items-center justify-center gap-1.5 h-10 px-3 bg-lime-300 hover:bg-lime-400 text-black border-4 border-black shadow-[3px_3px_0px_#000] text-xs font-black uppercase transition-transform active:translate-x-[3px] active:translate-y-[3px] active:shadow-none aria-expanded:bg-lime-900 aria-expanded:text-lime-100";

const GLOSSARY = {
  rise: "The height to climb, from the lower level to the upper one.",
  run: "How long the stair may be, landings included. Leave empty for no limit. With Fill on, the landings stretch so the stair is exactly this long.",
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

const pieceName = (p) => `${p.kind === "flight" ? "flight" : "landing"} ${p.index + 1}`;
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
      <div className={`mt-1.5 min-h-4 text-xs font-bold leading-tight ${bad ? "text-red-800" : "text-lime-700"}`}>
        {hint}
        {fix && (
          <button onClick={fix.apply} className="ml-1 underline font-black uppercase">
            Use {fix.label}
          </button>
        )}
      </div>
    </div>
  );
}

/** − value + for a length kept in cm, shown in m. */
function Stepper({ label, cm, onChange, step, min, onFocusChange, badge }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? (cm / 100).toFixed(2);
  const commit = (v) => {
    const n = parseFloat(v);
    if (Number.isFinite(n) && n * 100 >= min) onChange(Math.round(n * 100));
    setDraft(null);
  };
  return (
    <div className="flex items-center gap-2" onFocus={() => onFocusChange?.(true)} onBlur={() => onFocusChange?.(false)} onMouseEnter={() => onFocusChange?.(true)} onMouseLeave={() => onFocusChange?.(false)}>
      <span className={`${labelClass} flex flex-col leading-none`}>
        {label}
        {badge && <span className="mt-0.5 self-start bg-lime-900 px-1 py-px text-[9px] font-black uppercase leading-3 text-lime-100">{badge}</span>}
      </span>
      <div className="flex items-stretch border-4 border-black bg-white shadow-[3px_3px_0px_#000]">
        <button type="button" aria-label={`Less ${label.toLowerCase()}`} onClick={() => onChange(Math.max(min, cm - step))} className="w-8 border-r-4 border-black hover:bg-lime-200 active:bg-lime-300 flex items-center justify-center">
          <Minus className="h-4 w-4" strokeWidth={3} />
        </button>
        <input
          aria-label={label}
          inputMode="decimal"
          value={shown}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          className="w-14 bg-transparent text-center font-mono text-sm font-black outline-none focus:bg-lime-50"
        />
        <button type="button" aria-label={`More ${label.toLowerCase()}`} onClick={() => onChange(cm + step)} className="w-8 border-l-4 border-black hover:bg-lime-200 active:bg-lime-300 flex items-center justify-center">
          <Plus className="h-4 w-4" strokeWidth={3} />
        </button>
      </div>
    </div>
  );
}

/** The level at the bottom of the stair, a small chip that turns into an input. */
function LevelChip({ value, onChange }) {
  const [editing, setEditing] = useState(false);
  const v = Number.isFinite(parseFloat(value)) ? parseFloat(value) * 100 : 0;
  return editing ? (
    <label className="flex h-9 items-center gap-1 border-4 border-black bg-white px-2 shadow-[3px_3px_0px_#000]">
      <span className="text-[11px] font-black uppercase text-lime-800">Bottom</span>
      <input
        autoFocus
        inputMode="decimal"
        defaultValue={value}
        onBlur={(e) => {
          onChange(e.target.value || "0");
          setEditing(false);
        }}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="w-16 bg-transparent font-mono text-sm font-black outline-none"
      />
      <span className="text-xs font-black text-lime-700">m</span>
    </label>
  ) : (
    <button
      type="button"
      onClick={() => setEditing(true)}
      title="Level at the bottom of the stair"
      className="flex h-9 items-center gap-1.5 border-4 border-black bg-white px-2 font-mono text-sm font-black shadow-[3px_3px_0px_#000] hover:bg-lime-100"
    >
      {fmtLevel(v)}
      <Pencil className="h-3.5 w-3.5" strokeWidth={3} />
    </button>
  );
}

/**
 * What a selected landing can change, in a bar above the drawing (never over it): which way the
 * stair goes on from it (plan only) and how long it is.
 */
function LandingBar({ index, heading, turn, onTurn, onPreview, preview, showTurns, length, auto, filling, onLength, onAuto, minLength, onClose, onHighlight }) {
  return (
    <motion.div
      key={`bar-${index}`}
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.15 }}
      className="flex flex-wrap items-center gap-x-3 gap-y-2"
      onClick={(e) => e.stopPropagation()}
    >
      <span className="flex h-9 items-center border-4 border-black bg-lime-900 px-2 text-xs font-black uppercase text-lime-100 shadow-[3px_3px_0px_#000]">Landing {index + 1}</span>
      {showTurns && (
        <div className="flex items-center gap-2">
          <div role="radiogroup" aria-label={`Landing ${index + 1}: then`} className="flex border-4 border-black bg-white shadow-[3px_3px_0px_#000]">
            {TURNS.map((t) => {
              const on = turn === t;
              return (
                <button
                  key={t}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={TURN_LABELS[t]}
                  title={TURN_LABELS[t]}
                  onMouseEnter={() => onPreview(t)}
                  onMouseLeave={() => onPreview(null)}
                  onFocus={() => onPreview(t)}
                  onBlur={() => onPreview(null)}
                  onClick={() => onTurn(t)}
                  className={`relative flex h-8 w-8 items-center justify-center border-r-4 border-black last:border-r-0 transition-transform active:scale-90 ${on ? "text-lime-300" : "text-black hover:bg-lime-200"}`}
                >
                  {on && <motion.span layoutId="turn-on" className="absolute inset-0 bg-lime-900" transition={{ type: "spring", stiffness: 500, damping: 34 }} />}
                  {/* arrows point the way you walk on screen */}
                  <span style={{ transform: `rotate(${DIR_ROT[heading]}deg)` }} className="relative flex">
                    <TurnIcon turn={t} className="h-[18px] w-[18px]" />
                  </span>
                </button>
              );
            })}
          </div>
          <span className="hidden w-24 text-[11px] font-black uppercase leading-tight text-lime-900 sm:block">{TURN_LABELS[preview ?? turn]}</span>
        </div>
      )}
      <div className="flex items-center gap-2" onMouseEnter={() => onHighlight(`l${index}`)} onMouseLeave={() => onHighlight(null)}>
        <Stepper label="Length" cm={length} onChange={onLength} step={10} min={minLength} badge={auto && filling ? "fill" : null} />
        {!auto && (
          <button type="button" onClick={onAuto} title="Back to the length all landings share" className="flex h-8 items-center gap-1 border-2 border-black bg-white px-2 text-[11px] font-black uppercase hover:bg-lime-100">
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={3} />
            Auto
          </button>
        )}
      </div>
      <button type="button" onClick={onClose} aria-label="Done with this landing" className="ml-auto flex h-8 w-8 items-center justify-center border-2 border-black bg-white hover:bg-lime-100">
        <X className="h-4 w-4" strokeWidth={3} />
      </button>
    </motion.div>
  );
}

const ROUNDING = [
  { value: 1, label: "1 cm" },
  { value: 0.5, label: "0.5 cm" },
  { value: 0.1, label: "1 mm" },
];

export default function StairsCalculator() {
  const [height, setHeight] = useState("");
  const [distance, setDistance] = useState("");
  const [steps, setSteps] = useState("");
  const [rules, setRules] = useState(DEFAULT_RULES);
  const [showRules, setShowRules] = useState(false);
  const [selectedKey, setSelectedKey] = useState(null);
  const [treadOverride, setTreadOverride] = useState(null); // { key, tread }
  const [highlight, setHighlight] = useState(null);
  // Drawings
  const [tab, setTab] = useState("section");
  const [widthCm, setWidthCm] = useState(120);
  const [turns, setTurns] = useState([]); // per landing: straight | left | right | uleft | uright
  const [selectedLanding, setSelectedLanding] = useState(null);
  const [preview, setPreview] = useState(null); // turn hovered in the landing bar
  const [landingOverrides, setLandingOverrides] = useState({}); // landing index -> its own length (cm)
  const [fill, setFill] = useState(false); // landings stretch to fill the run
  const [flip, setFlip] = useState(false); // climb right to left
  const [baseLevel, setBaseLevel] = useState("0");
  // Export
  const [include, setInclude] = useState("both");
  const [scale, setScale] = useState(50);
  const [units, setUnits] = useState("m");

  const minHeadroom = rules.minHeadroom ?? DEFAULT_HEADROOM;
  const heightCm = num(height) != null ? num(height) * 100 : null;
  const availableRunCm = num(distance) != null ? num(distance) * 100 : null;
  const stepCount = num(steps) != null ? Math.round(num(steps)) : null;

  const { options, error } = useMemo(
    () =>
      heightCm == null && stepCount == null
        ? { options: [], error: null }
        : generateOptions({ heightCm, steps: stepCount, availableRunCm }, rules),
    [heightCm, stepCount, availableRunCm, rules]
  );
  // Every step count that works for this height, ignoring the other fields — drives the hints.
  const free = useMemo(() => (heightCm == null ? [] : generateOptions({ heightCm }, rules).options), [heightCm, rules]);

  const base = options.find((o) => o.key === selectedKey) ?? bestOption(options);
  const range = base ? treadRange(base.riser, rules) : null;
  const tunedTread = base && treadOverride?.key === base.key ? treadOverride.tread : null;
  const rawStair = useMemo(
    () => (base && tunedTread != null ? buildStair({ steps: base.steps, riser: base.riser, tread: tunedTread, targetHeight: heightCm, availableRun: availableRunCm }, rules) : base),
    [base, tunedTread, heightCm, availableRunCm, rules]
  );

  // ---- Landings, turns, levels ----
  const baseLevelCm = Number.isFinite(parseFloat(baseLevel)) ? parseFloat(baseLevel) * 100 : 0;
  const stairTurns = rawStair ? Array.from({ length: rawStair.landings }, (_, i) => turns[i] ?? "straight") : [];
  const overridesKey = JSON.stringify(landingOverrides);
  // Every landing gets its length (its own, the shared one, or stretched to fill the run)
  const stair = useMemo(
    () =>
      rawStair
        ? withLandings(rawStair, { base: rules.landingLength, overrides: landingOverrides, fill, availableRun: availableRunCm, turns: stairTurns, width: widthCm })
        : null,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawStair, rules.landingLength, overridesKey, fill, availableRunCm, stairTurns.join(","), widthCm]
  );
  const startHeading = flip ? 2 : 0;
  const drawingOpts = { landingLength: rules.landingLength, width: widthCm, turns: stairTurns, startHeading, baseLevel: baseLevelCm, scale, minHeadroom };
  const drawing = useMemo(
    () => (stair ? buildStairDrawing(stair, { ...drawingOpts, units: "m" }) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stair, widthCm, stairTurns.join(","), startHeading, baseLevelCm, scale, rules.landingLength]
  );
  const crossings = useMemo(() => (drawing ? findCrossings(drawing.pieces, stair, { minHeadroom }) : []), [drawing, stair, minHeadroom]);
  const setTurn = (i, t) =>
    setTurns((prev) => {
      const next = [...prev];
      next[i] = t;
      return next;
    });
  const selectLanding = (i) => {
    setSelectedLanding(i);
    setPreview(null);
  };
  const setLandingLength = (i, cm) => setLandingOverrides((o) => ({ ...o, [i]: cm }));
  const autoLanding = (i) =>
    setLandingOverrides((o) => {
      const next = { ...o };
      delete next[i];
      return next;
    });
  // Climb the other way: the plan is mirrored, so every turn swaps sides
  const flipDirection = () => {
    setFlip((f) => !f);
    setTurns((prev) => prev.map((t) => MIRROR[t] ?? t));
  };
  useEffect(() => {
    if (selectedLanding == null) return undefined;
    const onKey = (e) => e.key === "Escape" && selectLanding(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedLanding]);
  const exportFile = (kind) => {
    const code = stairCode(stair, widthCm, stairTurns);
    if (kind === "dxf") {
      const d = buildStairDrawing(stair, { ...drawingOpts, units });
      download(exportDxf(d, { include, units, code }), exportFileName(code, include, "dxf"), "application/dxf");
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
    stepsHint = `${Math.min(...counts)}–${Math.max(...counts)} work`;
    if (stepsBad) {
      const nearest = counts.reduce((a, b) => (Math.abs(b - stepCount) < Math.abs(a - stepCount) ? b : a));
      stepsHint = "Out of range.";
      stepsFix = { label: `${nearest}`, apply: () => setSteps(String(nearest)) };
    }
  }

  let runHint = null;
  let runFix = null;
  let runBad = false;
  const runPool = stepCount != null || heightCm == null ? options : free;
  if (runPool.length > 0) {
    const minRun = Math.min(...runPool.map((o) => minRunFor(o, rules)));
    runHint = `Min ${fmtM(minRun)} m`;
    if (availableRunCm != null && availableRunCm < minRun - 1e-6) {
      runBad = true;
      runHint = `Needs ${fmtM(minRun)} m.`;
      runFix = { label: `${fmtM(minRun)}`, apply: () => setDistance(String(parseFloat((Math.ceil(minRun) / 100).toFixed(2)))) };
    }
  }

  // ---- Actions ----
  const setRule = (name, value) => setRules((r) => ({ ...r, [name]: value }));
  const setRuleNum = (name) => (e) => {
    const v = parseFloat(e.target.value);
    if (Number.isFinite(v) && v > 0) setRule(name, v);
  };
  const select = (o) => {
    setSelectedKey(o.key);
    setTreadOverride(null);
  };
  const nudgeTread = (dir) => {
    const next = Math.max(range.step, Math.round((stair.tread + dir * range.step) * 10) / 10);
    setTreadOverride({ key: base.key, tread: next });
  };
  const clear = () => {
    setHeight("");
    setDistance("");
    setSteps("");
    setSelectedKey(null);
    setTreadOverride(null);
    setTurns([]);
    setLandingOverrides({});
    selectLanding(null);
  };

  // ---- Notes: only what needs attention, each with a way to fix it ----
  const issues = [];
  if (stair) {
    const tuned = treadOverride?.key === base.key;
    const resetTread = { label: `Tread ${fmtCm(base.tread)} cm`, apply: () => setTreadOverride(null) };
    const stepsLabel = (o) => (heightCm == null ? `${fmtCm(o.riser)} cm riser` : `${o.steps} steps`);

    if (!stair.fits) {
      const actions = [];
      if (tuned && base.fits) actions.push(resetTread);
      const fitting = bestOption(options.filter((o) => o.fits && o.key !== base.key));
      if (fitting) actions.push({ label: stepsLabel(fitting), apply: () => select(fitting) });
      const needed = parseFloat((Math.ceil(stair.run) / 100).toFixed(2));
      actions.push({ label: `Run ${needed} m`, apply: () => setDistance(String(needed)) });
      issues.push({ text: `${fmtM(stair.overBy)} m longer than the run limit.`, actions });
    }
    if (!stair.treadOk) {
      issues.push({
        text: `Tread below ${fmtCm(rules.minTread)} cm.`,
        actions: [{ label: `Tread ${fmtCm(range.min)} cm`, apply: () => setTreadOverride({ key: base.key, tread: range.min }) }],
      });
    } else if (!stair.comfortOk) {
      issues.push({
        text: `Less comfortable: 2 risers + tread = ${fmtCm(stair.comfort)} cm (aim ${rules.comfortMin}–${rules.comfortMax}).`,
        actions: tuned && base.comfortOk ? [resetTread] : [],
      });
    }
    if (heightCm != null && stair.heightDiff !== 0) {
      const diff = `${fmtCm(Math.abs(stair.heightDiff))} cm ${stair.heightDiff > 0 ? "higher" : "lower"}`;
      const actions = [];
      const exact = bestOption(options.filter((o) => o.heightDiff === 0 && o.fits));
      if (exact) actions.push({ label: stepsLabel(exact), apply: () => select(exact) });
      const finer = ROUNDING.find((r) => r.value < rules.roundTo);
      if (finer) actions.push({ label: `Round to ${finer.label}`, apply: () => setRule("roundTo", finer.value) });
      actions.push({ label: `Height ${fmtM(stair.rise)} m`, apply: () => setHeight(String(parseFloat((stair.rise / 100).toFixed(3)))) });
      issues.push({ text: `Climbs ${fmtM(stair.rise)} m — ${diff} than asked.`, actions });
    }
    const low = crossings.find((c) => !c.ok);
    if (low) {
      const actions = [];
      const fix = crossingFix(stair, drawingOpts);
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

  const index = base ? options.findIndex((o) => o.key === base.key) : -1;
  const recommended = bestOption(options);
  const byRiser = heightCm == null; // slider walks risers when the height is open
  const hasLandings = stair && stair.landings > 0;
  const sel = stair && selectedLanding != null && selectedLanding < stair.landings ? selectedLanding : null;
  const selPiece = sel != null ? drawing.pieces.find((p) => p.id === `l${sel}`) : null;
  const filling = fill && availableRunCm != null;
  const firstAuto = stair ? stair.landingAuto.findIndex((a) => a) : -1;
  const sharedLength = filling && firstAuto >= 0 ? stair.landingLengths[firstAuto] : rules.landingLength;
  const setShared = (v) => {
    setFill(false); // taking the length in hand stops the stretching
    setRule("landingLength", v);
  };
  const landingBar = (showTurns) =>
    selPiece && (
      <LandingBar
        index={sel}
        heading={selPiece.h}
        turn={stairTurns[sel]}
        onTurn={(t) => setTurn(sel, t)}
        onPreview={setPreview}
        preview={preview}
        showTurns={showTurns}
        length={stair.landingLengths[sel]}
        auto={stair.landingAuto[sel]}
        filling={filling}
        onLength={(v) => setLandingLength(sel, v)}
        onAuto={() => autoLanding(sel)}
        minLength={stairTurns[sel] !== "straight" ? widthCm : 60}
        onClose={() => selectLanding(null)}
        onHighlight={setHighlight}
      />
    );

  return (
    <Card className="border-4 border-black shadow-[8px_8px_0px_#000] bg-lime-200 p-4 md:p-6">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,23rem)_minmax(0,1fr)]">
        {/* ---------- Left: what you ask for, and what you get ---------- */}
        <div className="grid gap-4 [&>*]:min-w-0 lg:sticky lg:top-4">
          <div className="flex items-center gap-2">
            <h2 className="flex-1 whitespace-nowrap text-lg md:text-xl font-black text-lime-900 uppercase tracking-tight">Stair builder</h2>
            <button type="button" onClick={() => setShowRules((v) => !v)} aria-expanded={showRules} className={ghostBtn} title="Rules">
              <SlidersHorizontal className="w-4 h-4" strokeWidth={3} />
              Rules
            </button>
            <button type="button" onClick={clear} className={ghostBtn} title="Clear the inputs">
              <RotateCcw className="w-4 h-4" strokeWidth={3} />
              Clear
            </button>
          </div>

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
                  <Field label="Climb per flight" unit="cm" step="5" value={rules.maxFlightRise} onChange={setRuleNum("maxFlightRise")} />
                  <Field label="Headroom" unit="cm" step="5" value={minHeadroom} onChange={setRuleNum("minHeadroom")} />
                  <label className={`${labelClass} flex items-center gap-2 cursor-pointer self-center`}>
                    <input type="checkbox" checked={rules.oddOnly} onChange={(e) => setRule("oddOnly", e.target.checked)} className="w-5 h-5 accent-lime-700" />
                    Odd steps
                  </label>
                  <div className="col-span-2 flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-lime-800">
                      2 risers + tread = {rules.comfortMin}–{rules.comfortMax} cm
                    </span>
                    <button onClick={() => setRules(DEFAULT_RULES)} className="text-xs font-black uppercase underline text-lime-900">
                      Reset
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div className="grid grid-cols-3 gap-3">
            <Field label="Height" unit="m" term="rise" onHighlight={setHighlight} step="0.01" placeholder="1.20" value={height} onChange={(e) => setHeight(e.target.value)} hint={heightHint} />
            <Field id="stairs-run" label={filling ? "Run" : "Run limit"} unit="m" term="run" onHighlight={setHighlight} step="0.01" placeholder="—" value={distance} onChange={(e) => setDistance(e.target.value)} hint={runHint} fix={runFix} bad={runBad} />
            <Field label="Steps" term="steps" onHighlight={setHighlight} step="1" placeholder="Auto" value={steps} onChange={(e) => setSteps(e.target.value)} hint={stepsHint} fix={stepsFix} bad={stepsBad} />
          </div>

          {!stair && (
            <div className="bg-lime-100 border-4 border-dashed border-black p-6 text-center text-lime-800 font-bold uppercase">
              <MoveUp className="w-8 h-8 mx-auto mb-2" />
              {error ? "No stair fits these numbers" : "Enter a height to start"}
            </div>
          )}

          {stair && (
            <>
              <div className="bg-lime-900 text-lime-100 border-4 border-black shadow-[6px_6px_0px_#000]">
                <div className="grid grid-cols-3 divide-x-4 divide-lime-700 text-center">
                  {[
                    { label: "Steps", value: stair.steps, unit: "" },
                    { label: "Riser", value: fmtCm(stair.riser), unit: "cm" },
                    { label: "Tread", value: fmtCm(stair.tread), unit: "cm" },
                  ].map((c) => (
                    <div key={c.label} className="px-1 py-2.5">
                      <div className="text-[11px] font-black uppercase tracking-widest text-lime-300">{c.label}</div>
                      <div className="font-mono text-3xl font-black leading-none tabular-nums">
                        <Pop>{c.value}</Pop>
                        {c.unit && <span className="ml-1 text-sm font-bold">{c.unit}</span>}
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap justify-center gap-x-4 gap-y-0.5 border-t-4 border-lime-700 px-2 py-1.5 font-mono text-xs font-bold text-lime-300">
                  <span>↑ {fmtM(stair.rise)} m</span>
                  <span>→ {fmtM(stair.run)} m</span>
                  {stair.flights.length > 1 && <span>{stair.flights.join(" + ")} steps</span>}
                </div>
              </div>

              {(hasLandings || availableRunCm != null) && (
                <StairsRunStrip
                  stair={stair}
                  availableRun={availableRunCm}
                  fill={fill}
                  onFill={setFill}
                  highlight={highlight}
                  onHighlight={setHighlight}
                  selected={sel}
                  onSelect={(i) => {
                    if (i != null && tab === "3d") setTab("plan");
                    selectLanding(i);
                  }}
                />
              )}

              {options.length > 1 && (
                <div className="bg-lime-100 border-4 border-black shadow-[4px_4px_0px_#000] p-2.5 flex items-center gap-2">
                  <button onClick={() => select(options[index - 1])} disabled={index <= 0} aria-label="Previous option" className={squareBtn}>
                    <Minus className="w-5 h-5" />
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={options.length - 1}
                    step={1}
                    value={index}
                    onChange={(e) => select(options[Number(e.target.value)])}
                    aria-label={byRiser ? "Riser height" : "Number of steps"}
                    aria-valuetext={byRiser ? `${fmtCm(base.riser)} cm` : `${base.steps} steps`}
                    className="flex-1 min-w-0 h-3 accent-lime-800 cursor-pointer"
                  />
                  <button onClick={() => select(options[index + 1])} disabled={index >= options.length - 1} aria-label="Next option" className={squareBtn}>
                    <Plus className="w-5 h-5" />
                  </button>
                  <span className="shrink-0 w-[4.5rem] text-right text-xs font-black uppercase leading-tight">
                    {byRiser ? `${fmtCm(base.riser)} cm` : `${base.steps} steps`}
                    <span className="block text-[10px] font-bold text-lime-700">{base.key === recommended.key ? "Suggested" : `${index + 1} of ${options.length}`}</span>
                  </span>
                </div>
              )}

              {issues.length === 0 ? (
                <div className="flex items-center gap-2 text-sm font-black uppercase text-lime-900">
                  <Check className="w-5 h-5" strokeWidth={3} /> Comfortable and within the rules
                </div>
              ) : (
                <ul className="bg-yellow-200 border-4 border-black shadow-[4px_4px_0px_#000] p-2.5 grid gap-2.5 text-sm font-bold text-black">
                  {issues.map((issue) => (
                    <li key={issue.text} className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <p>{issue.text}</p>
                        {issue.actions.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {issue.actions.map((action) => (
                              <button
                                key={action.label}
                                onClick={() => {
                                  action.apply();
                                  issue.onShow?.();
                                }}
                                className="bg-white hover:bg-lime-100 border-2 border-black px-2 py-0.5 text-xs font-black uppercase shadow-[2px_2px_0px_#000] transition-transform active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                              >
                                {action.label}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        {/* ---------- Right: the drawings ---------- */}
        {stair && drawing && (
          <div className="grid gap-3 [&>*]:min-w-0">
            <div className="flex flex-wrap items-center gap-2">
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
                      if (t.id === "3d") selectLanding(null); // nothing to select in 3D
                    }}
                    className={`relative flex h-9 items-center gap-1.5 border-r-4 last:border-r-0 border-black px-4 text-xs font-black uppercase ${tab === t.id ? "text-lime-100" : "text-black hover:bg-lime-100"}`}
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
                aria-pressed={flip}
                onClick={flipDirection}
                title={flip ? "Climbing right to left — flip back" : "Climb right to left"}
                className="flex h-9 items-center gap-1.5 border-4 border-black bg-white px-2 text-xs font-black uppercase shadow-[3px_3px_0px_#000] hover:bg-lime-100 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none aria-pressed:bg-lime-900 aria-pressed:text-lime-100"
              >
                <motion.span animate={{ rotateY: flip ? 180 : 0 }} transition={{ type: "spring", stiffness: 300, damping: 20 }} className="flex">
                  <ArrowLeftRight className="h-4 w-4" strokeWidth={3} />
                </motion.span>
                Flip
              </button>
              <LevelChip value={baseLevel} onChange={setBaseLevel} />
              <StairsExport include={include} onInclude={setInclude} scale={scale} onScale={setScale} units={units} onUnits={setUnits} onDxf={() => exportFile("dxf")} onSvg={() => exportFile("svg")} />
            </div>

            <AnimatePresence mode="wait" initial={false}>
              {tab === "section" ? (
                <motion.div key="section" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.18 }} className="grid gap-3 [&>*]:min-w-0">
                  {hasLandings && (
                    <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2">
                      <AnimatePresence mode="wait" initial={false}>
                        {selPiece ? (
                          landingBar(false)
                        ) : (
                          <motion.div key="shared" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="flex flex-wrap items-center gap-x-4 gap-y-2">
                            <Stepper label="Landings" cm={sharedLength} onChange={setShared} step={10} min={60} badge={filling && firstAuto >= 0 ? "fill" : null} onFocusChange={(on) => setHighlight(on ? "landing" : null)} />
                            <span className="text-[11px] font-black uppercase text-lime-800">Tap a landing to size it alone</span>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                  <StairsDiagram
                    stair={stair}
                    landingLength={rules.landingLength}
                    availableRun={availableRunCm}
                    highlight={highlight}
                    baseLevel={baseLevelCm}
                    unfolded={Boolean(drawing.hasTurns)}
                    flip={flip}
                    selected={sel}
                    onSelectLanding={selectLanding}
                  />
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
                      {treadOverride?.key === base.key && (
                        <button onClick={() => setTreadOverride(null)} className="text-xs font-black uppercase underline text-lime-900">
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
                    <Stairs3D stair={stair} pieces={drawing.pieces} crossings={crossings} width={widthCm} />
                  </Suspense>
                </motion.div>
              ) : (
                <motion.div key="plan" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.18 }} className="grid gap-3 [&>*]:min-w-0">
                  {/* the landing bar takes this row's place while a landing is selected: nothing covers the drawing */}
                  <div className="flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2">
                    <AnimatePresence mode="wait" initial={false}>
                      {selPiece ? (
                        landingBar(true)
                      ) : (
                        <motion.div key="shared" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }} className="flex flex-1 flex-wrap items-center gap-x-4 gap-y-2">
                          <Stepper label="Width" cm={widthCm} onChange={setWidthCm} step={10} min={50} onFocusChange={(on) => setHighlight(on ? "width" : null)} />
                          {hasLandings && <Stepper label="Landings" cm={sharedLength} onChange={setShared} step={10} min={60} badge={filling && firstAuto >= 0 ? "fill" : null} onFocusChange={(on) => setHighlight(on ? "landing" : null)} />}
                          <span className="ml-auto font-mono text-xs font-bold text-lime-800">
                            {fmtM(drawing.footprint.width)} × {fmtM(drawing.footprint.height)} m
                          </span>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  <StairsPlan
                    stair={stair}
                    pieces={drawing.pieces}
                    crossings={crossings}
                    levels={drawing.levels}
                    width={widthCm}
                    landingLength={rules.landingLength}
                    turns={stairTurns}
                    startHeading={startHeading}
                    highlight={highlight}
                    onHighlight={setHighlight}
                    selected={sel}
                    onSelect={selectLanding}
                    preview={preview}
                    minHeadroom={minHeadroom}
                  />
                  {hasLandings && <StairsRunBreakdown stair={stair} pieces={drawing.pieces} levels={drawing.levels} highlight={highlight} onHighlight={setHighlight} width={widthCm} />}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}
      </div>
    </Card>
  );
}

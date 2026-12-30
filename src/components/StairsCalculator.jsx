import React, { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/card";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { RotateCcw, Undo2 } from "lucide-react";
import StairsInputs from "@/components/StairsInputs";
import StairsResult from "@/components/StairsResult";
import StairsSettings from "@/components/StairsSettings";
import StairsDiagram from "@/components/StairsDiagram";
import StairsPlan from "@/components/StairsPlan";
import StairsRunBreakdown from "@/components/StairsRunBreakdown";
import StairsExport from "@/components/StairsExport";
// three.js is big: the 3D view loads the first time its tab is opened
const Stairs3D = lazy(() => import("@/components/Stairs3D"));
import { buildStairDrawing, findCrossings, crossingFix, DEFAULT_HEADROOM, TURN_LABELS, MIRROR } from "@/lib/stairPlan";
import { exportDxf, exportSvg, exportFileName, stairCode } from "@/lib/stairExport";
import { landingName } from "@/lib/stairProfile";
import { bottomOf, rowOfPiece, setBottom, setHeight, setTop, settingOf, topIsLow, waitsForBottom } from "@/lib/stairSettings";
import { useHistory } from "@/lib/useHistory";
import { DEFAULT_RULES, WIDE_RANGE, PLAIN, DEFAULT_SLOPE, DEFAULT_TOP_TREAD, MIN_FLIGHT, generateOptions, findFixes, closeGap, pathsFor, nearHeights, nearStair, bestOption, buildStair, treadRange, fmtCm, fmtM, fmtM2 } from "@/lib/stairs";

const iconBtn =
  "flex h-9 w-9 shrink-0 items-center justify-center border-4 border-black bg-white shadow-[3px_3px_0px_#000] transition-transform hover:bg-lime-100 active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:opacity-40";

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

const num = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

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
  // ---- What this stair has to do ----
  // Levels and height are text, as typed, in metres; `from` says which of top and height is kept
  bottom: "",
  top: "",
  height: "",
  from: "height",
  distance: "",
  rest: null, // "bottom" | "top": where a path takes the height the steps can't
  picked: null, // the step count chosen: { steps }
  turns: [],
  overrides: {}, // landing index -> its own length
  flightSteps: {},
  flows: {},
  // ---- Settings, kept for the next stair and the next visit ----
  way: "one", // the height as "one" number or as "two" levels
  riser: null, // cm; null lets it fit the height
  tread: null, // cm; null picks the most comfortable
  repeat: null, // steps in every flight
  rules: DEFAULT_RULES,
  roundTo: null, // riser rounding; null is 1 cm, or 1 mm when landings slope and add odd millimetres
  width: 120,
  fill: false,
  flip: false,
  topTreadOn: false,
  topTread: DEFAULT_TOP_TREAD,
  slopeOn: false,
  slope: DEFAULT_SLOPE,
  flow: 0,
  startLength: 0,
  endLength: 0,
};
const KEPT = ["way", "riser", "tread", "repeat", "rules", "roundTo", "width", "fill", "flip", "topTreadOn", "topTread", "slopeOn", "slope", "flow", "startLength", "endLength"];
const only = (c, keys) => Object.fromEntries(keys.map((k) => [k, c[k]]));
const SETTINGS_KEY = "stairs-settings";
/** The settings of the last visit, as far as they still make sense. */
const lastSettings = () => {
  try {
    const was = JSON.parse(remembered(SETTINGS_KEY)) ?? {};
    const same = (k) => k in was && (typeof was[k] === typeof START[k] || (START[k] === null && (was[k] === null || typeof was[k] === "number")));
    const next = only({ ...START, ...Object.fromEntries(KEPT.filter(same).map((k) => [k, was[k]])) }, KEPT);
    return { ...next, rules: { ...DEFAULT_RULES, ...next.rules } };
  } catch {
    return {};
  }
};

const NEW_END = 150; // cm, a landing just added at either end
const TALLEST = 3000; // cm: more than this is a level typed as a height
const STEEP = 8; // %, a path steeper than this is called steep
const TOO_STEEP = 20; // %, and steeper than this is no path: more length is offered instead
const GENTLE = 5; // %, the slope a path's length is suggested for
const onDesk = () => window.matchMedia("(min-width: 1024px)").matches;

const without = (obj, key) => {
  const next = { ...obj };
  delete next[key];
  return next;
};
const mapFlows = (flows, f) => Object.fromEntries(Object.entries(flows).map(([k, v]) => [k, f(v)]));

// ---- What the engine is given ----
const rulesOf = (c) => {
  const roundTo = c.roundTo ?? (c.slopeOn ? 0.1 : 1);
  if (c.riser == null) return { ...c.rules, roundTo };
  // a riser of 14.5 needs rounding at least that fine
  const fine = [1, 0.5, 0.1].find((r) => Math.abs(c.riser / r - Math.round(c.riser / r)) < 1e-6) ?? 0.1;
  return { ...c.rules, minRiser: c.riser, maxRiser: c.riser, roundTo: Math.min(roundTo, fine) };
};
const detailOf = (c) => ({
  ...PLAIN,
  repeat: c.repeat,
  overrides: c.overrides,
  fill: c.fill,
  turns: c.turns,
  width: c.width,
  flightSteps: c.flightSteps,
  topTread: c.topTreadOn ? c.topTread : 0,
  slope: c.slopeOn ? c.slope : 0,
  flow: c.flow,
  flows: c.flows,
  startLength: c.startLength,
  endLength: c.endLength,
});
/** "0.41 m in 2.80 m = 14.6%", or how long it takes at a gentle slope when there is no length to keep to. */
const pathText = (p) =>
  p.length == null ? `${fmtM(p.up)} m, ${fmtM2((p.up / GENTLE) * 100)} m long at ${GENTLE}%` : Number.isFinite(p.slope) ? `${fmtM(p.up)} m in ${fmtM2(p.length)} m = ${p.slope.toFixed(1)}%` : `${fmtM(p.up)} m, no length left`;

export default function StairsCalculator() {
  const [saved, change, history] = useHistory(() => ({ ...START, ...lastSettings() }));
  // A solution under the pointer is drawn before it is chosen
  const [trial, setTrial] = useState(null);
  const cfg = useMemo(() => (trial ? { ...saved, ...trial(saved) } : saved), [saved, trial]);
  const [highlight, setHighlight] = useState(null);
  // Drawings
  const [tab, setTab] = useState("section");
  const [selected, setSelected] = useState(null); // { id, tool }: the piece being changed on the drawing
  const [openRow, setOpenRow] = useState(null); // in the list of settings, one at a time
  const [pulse, setPulse] = useState(null); // { id, n }: the setting something just pointed to
  const [spot, setSpot] = useState(null); // "bottom" | "top" | "width": edited right on a drawing
  const [hintSeen, setHintSeen] = useState(() => remembered("stairs-landing-tapped") === "1");
  // Export
  const [include, setInclude] = useState("both");
  const [scale, setScale] = useState(50);
  const [units, setUnits] = useState("m");

  const { holding } = history;
  useEffect(() => {
    if (!holding) remember(SETTINGS_KEY, JSON.stringify(only(saved, KEPT)));
  }, [saved, holding]);

  const rules = useMemo(() => rulesOf(cfg), [cfg]);
  const fullDetail = useMemo(() => detailOf(cfg), [cfg]);
  const minHeadroom = rules.minHeadroom ?? DEFAULT_HEADROOM;
  const asking = num(cfg.height) != null ? num(cfg.height) * 100 : null;
  const tooTall = asking != null && asking > TALLEST;
  const siteCm = tooTall ? null : asking; // from the bottom level to the top one
  const siteBase = bottomOf(cfg) * 100;
  const availableRunCm = num(cfg.distance) != null ? num(cfg.distance) * 100 : null;
  const site = useMemo(() => ({ heightCm: siteCm, availableRunCm }), [siteCm, availableRunCm]);

  const { options: exact, error } = useMemo(() => (siteCm == null ? { options: [], error: null } : generateOptions(site, rules, fullDetail)), [site, siteCm, rules, fullDetail]);
  // The steps climb all of it, inside the length: nothing for a path to take
  const solved = useMemo(() => {
    const fits = (o) => (cfg.tread == null || !o.fits ? o.fits : buildStair({ steps: o.steps, riser: o.riser, tread: cfg.tread, availableRun: availableRunCm }, rules, fullDetail)?.fits);
    return exact.some((o) => Math.abs(o.heightDiff) < 1 - 1e-6 && fits(o));
  }, [exact, cfg.tread, availableRunCm, rules, fullDetail]);
  // A riser or flights set by hand are kept even where they miss the height, and the note says by how much
  const typedSteps = cfg.riser != null || cfg.repeat != null;
  const paths = useMemo(
    () => (siteCm == null || solved || (holding && !(typedSteps && exact.length === 0)) ? [] : pathsFor({ ...site, tread: cfg.tread }, rules, fullDetail).filter((p) => p.up >= 1 - 1e-6)),
    [site, siteCm, solved, holding, typedSteps, exact, cfg.tread, rules, fullDetail]
  );
  // While something is dragged the paths wait too, so keep the one in use
  const lastPath = useRef(null);
  const path = useMemo(() => {
    if (!cfg.rest || solved || siteCm == null) return null;
    if (!holding) return paths.find((p) => p.steps === cfg.picked?.steps) ?? paths[0] ?? null;
    const all = pathsFor({ ...site, tread: cfg.tread }, rules, fullDetail);
    return all.find((p) => p.steps === lastPath.current?.steps) ?? all[0] ?? null;
  }, [cfg.rest, cfg.picked, cfg.tread, solved, siteCm, holding, paths, site, rules, fullDetail]);
  useEffect(() => {
    lastPath.current = path;
  }, [path]);

  const heightCm = path ? path.stair.rise : siteCm;
  const detail = useMemo(() => (path ? { ...fullDetail, fill: false } : fullDetail), [path, fullDetail]);
  const asked = useMemo(() => ({ heightCm, availableRunCm }), [heightCm, availableRunCm]);
  const options = useMemo(() => (path ? paths.map((p) => p.stair).sort((a, b) => a.steps - b.steps) : exact), [path, paths, exact]);

  // When nothing follows the rules, or the step count in hand stops working halfway through a drag,
  // the closest stair is drawn anyway (with a note), so the drawing never goes away.
  const pinned = cfg.picked?.steps ?? null;
  const near = useMemo(() => {
    if (path || siteCm == null || (exact.length > 0 && (pinned == null || exact.some((o) => o.steps === pinned)))) return null;
    if (typedSteps && exact.length === 0 && paths.length > 0) return (paths.find((p) => p.steps === pinned) ?? paths[0]).stair;
    return (pinned != null && nearStair({ ...site, steps: pinned }, rules, fullDetail)) || (exact.length === 0 ? nearStair(site, rules, fullDetail) : null);
  }, [path, siteCm, exact, pinned, site, rules, fullDetail, typedSteps, paths]);
  const fixes = useMemo(() => ((error || near) && !path && !holding ? findFixes(error ? site : { ...site, steps: near.steps }, rules, fullDetail) : []), [error, near, path, holding, site, rules, fullDetail]);
  // Not even a close one: the last stair stays, faded, until there is one again
  const lastStair = useRef(null);
  const live = path?.stair ?? near ?? exact.find((o) => o.steps === pinned) ?? bestOption(exact);
  // typing a level passes through ones that make no sense: the drawing waits for the next one
  const typing = siteCm != null || (!waitsForBottom(cfg) && (cfg.top !== "" || cfg.height !== ""));
  const base = live ?? (typing ? lastStair.current : null);
  const stale = base != null && live == null;
  const choices = path ? options : near ? [...exact, near].sort((a, b) => a.steps - b.steps) : exact;
  const range = base ? treadRange(base.riser, rules) : null;
  const tuned = base != null && !stale && cfg.tread != null && cfg.tread !== base.tread;
  const rebuild = (extra = {}, tread = tuned ? cfg.tread : base.tread) => buildStair({ steps: base.steps, riser: base.riser, tread, targetHeight: heightCm, availableRun: availableRunCm }, rules, { ...detail, ...extra });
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
  const left = path && !stale ? path.up : 0;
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
  const keep = () => (base && cfg.picked == null ? { picked: { steps: base.steps } } : {});
  const setRule = (name, value) => change((c) => ({ rules: { ...c.rules, [name]: value } }), { merge: name });
  const type = (f, merge) => (v) => change((c) => ({ ...f(c, String(v)), picked: null }), { merge });
  const pick = (o) => change({ picked: { steps: o.steps } }, { merge: "pick" });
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
  // The settings stay for the next stair; what was done to this one goes
  const clear = () => {
    change((c) => ({ ...START, ...only(c, KEPT) }));
    setSelected(null);
    setSpot(null);
  };

  const select = (id, tool = "length") => {
    setSelected(id == null ? null : { id, tool });
    if (id != null) setSpot(null);
    // the list shows where this piece's settings are
    if (id != null) setOpenRow(rowOfPiece(id));
    if (id != null && !hintSeen) {
      setHintSeen(true);
      remember("stairs-landing-tapped", "1");
    }
  };
  // ---- Getting to a setting: from the list to a piece, and from a drawing to the list ----
  const drawingRef = useRef(null);
  const point = (id) => setPulse((p) => ({ id, n: (p?.n ?? 0) + 1 }));
  const goTo = (what) => {
    const id = what === "height" && cfg.way === "two" ? "top" : what;
    const { row } = settingOf(id);
    point(id);
    if (row) {
      setOpenRow(row);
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
  // A level or the width, changed where it is written
  const spots = {
    open: spot,
    onOpen: (id) => {
      setSelected(null);
      setSpot(id);
      point(id);
    },
    onClose: () => setSpot(null),
    bottom: { name: "Bottom level", short: left > 0 && cfg.rest === "bottom" ? "Starts" : "Bottom", value: siteBase, note: left > 0 && cfg.rest === "bottom" ? `The stair starts ${(left / 100).toFixed(2)} m higher, after the path.` : null, onChange: type((c, v) => ({ way: "two", ...setBottom(c, v) }), "bottom") },
    top: { name: "Top level", short: left > 0 && cfg.rest === "top" ? "Ends" : "Top", value: siteBase + (siteCm ?? stair?.rise ?? 0), note: left > 0 && cfg.rest === "top" ? `The stair ends ${(left / 100).toFixed(2)} m lower, before the path.` : null, onChange: type((c, v) => ({ way: "two", ...setTop(c, v) }), "top") },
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
      tools: [...(end ? [] : ["turn"]), "length", ...(slopes ? ["flow"] : [])].sort((x, y) => (x === "length" ? -1 : y === "length" ? 1 : 0)),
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
        change((c) => (c.flightSteps[p.key] != null ? { flightSteps: { ...c.flightSteps, [p.key]: n } } : { repeat: n, flightSteps: {}, picked: null }), { merge: `steps-${p.key}` }),
      onOwn: (own) => change((c) => ({ flightSteps: own ? { ...c.flightSteps, [p.key]: p.risers } : without(c.flightSteps, p.key) })),
    };
  };
  const editor = {
    piece: selPiece,
    tool: selected?.tool ?? "length",
    select,
    landing: selPiece?.kind === "landing" ? landingEdit(selPiece) : null,
    flight: selPiece?.kind === "flight" ? flightEdit(selPiece) : null,
    canPickFlight: true,
    goTo,
    spots,
    // landings can be added where there is none, while those settings are open
    addEnds: openRow === "more",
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

  // ---- Notes: only what needs attention, each with a way to fix it ----
  // What was typed is not up for discussion: two levels keep the height, a riser keeps itself
  const issues = [];
  const lowTop = topIsLow(cfg);
  const wantsBottom = waitsForBottom(cfg);
  const heightTo = (cm) => (c) => ({ ...setHeight(c, fmtM(cm)), picked: null });
  const heightAction = (dir, cm) => ({ label: `${dir < 0 ? "↓" : "↑"} ${fmtM(cm)} m`, title: `${dir < 0 ? "Round down" : "Round up"}: ${fmtM(cm)} m high`, trial: heightTo(cm), apply: () => change(heightTo(cm)) });
  const heightGroup = (below, above) => ({ label: "Height", actions: cfg.way === "two" ? [] : [below != null && heightAction(-1, below), above != null && heightAction(1, above)].filter(Boolean) });
  /** The shortest total length that leaves a path room not to be steep. */
  const allowPath = () => {
    if (holding || availableRunCm == null) return [];
    const all = pathsFor({ heightCm: siteCm, tread: cfg.tread }, rules, fullDetail);
    if (all.length === 0) return [];
    const metres = fmtM2(Math.ceil(Math.min(...all.map((p) => p.stair.run + (p.up / STEEP) * 100)) - 1e-6));
    return [{ label: `Allow ${metres} m`, title: `Long enough for a path of ${STEEP}% or less`, apply: () => change({ distance: metres }) }];
  };
  const pathGroup = (room = true) => {
    const best = paths[0];
    if (!best || cfg.rest) return { actions: [] };
    if (best.slope > TOO_STEEP) return { actions: room ? allowPath() : [] };
    const to = (rest) => () => ({ rest, picked: null });
    const steep = best.slope > STEEP ? ", steep" : "";
    const brief = best.length == null ? `${fmtM2((best.up / GENTLE) * 100)} m long` : Number.isFinite(best.slope) ? `${best.slope.toFixed(1)}%${steep}` : "no length left";
    return {
      actions: [
        { strong: true, label: `Path below · ${pathText(best)}${steep}`, short: `Path below · ${brief}`, title: `${best.steps} steps, and a path before them that climbs the rest`, trial: to("bottom"), apply: () => change(to("bottom")) },
        { strong: true, label: "Path above", title: `${best.steps} steps, and a path after them that climbs the rest`, trial: to("top"), apply: () => change(to("top")) },
      ],
    };
  };
  // Landings that slope just enough. Only when the riser is free: a typed one leaves it to the path
  const landingGroup = () => {
    if (holding || cfg.riser != null || siteCm == null) return { actions: [] };
    const plain = { ...cfg, slopeOn: true };
    const gap = closeGap(site, rulesOf(plain), detailOf(plain));
    if (!gap) return { actions: [] };
    const to = (c) => ({ slopeOn: true, slope: gap.slope, fill: false, rules: { ...c.rules, landingLength: gap.length }, picked: { steps: gap.steps } });
    return { actions: [{ strong: true, label: `Landings ${fmtM2(gap.length)} m at ${gap.slope}%`, title: `${gap.steps} steps, and landings that slope ${gap.slope}%`, trial: to, apply: () => change(to) }] };
  };
  const inFlights = cfg.repeat ? `, ${cfg.repeat} to a flight,` : "";
  /** "18 steps of 15 cm climb 2.70 m, 6 cm short of 2.76 m." */
  const missText = (s) => `${s.steps} steps of ${fmtCm(s.riser)} cm${inFlights} climb ${fmtM(s.rise)} m, ${fmtCm(Math.abs(siteCm - s.rise))} cm ${s.rise < siteCm ? "short" : "too much"}.`;

  if (tooTall) issues.push({ text: `${cfg.height} m looks like a level, not a height.`, actions: [{ label: "Use it as the top level", apply: () => change((c) => ({ way: "two", ...setTop(c, c.height), picked: null })) }] });
  else if (wantsBottom) issues.push({ text: "Now the bottom level." });
  else if (lowTop) issues.push({ text: "The top level is not above the bottom one." });
  else if (!path && (error || near)) {
    const of = (kind) => fixes.filter((f) => f.kind === kind);
    const h = (dir) => of("height").find((f) => f.dir === dir)?.value;
    const tall = cfg.repeat && cfg.repeat * rules.minRiser > rules.maxFlightRise + 1e-6 ? Math.ceil(cfg.repeat * rules.minRiser) : null;
    const wide = (c) => ({ ...c.rules, ...WIDE_RANGE });
    let groups = [pathGroup(), heightGroup(h(-1), h(1))];
    if (tall) groups = [{ actions: [{ label: `Allow ${fmtM2(tall)} m`, apply: () => setRule("maxFlightRise", tall) }, { label: "Flights: auto", apply: () => setRepeat(null) }] }];
    else if (cfg.riser == null)
      groups.push({
        label: "Riser",
        actions: [
          ...of("riser").map((f) => ({ label: `${fmtCm(f.value)} cm`, title: `Keep the height and allow ${fmtCm(f.value)} cm risers`, apply: () => change((c) => ({ rules: { ...c.rules, [f.dir < 0 ? "minRiser" : "maxRiser"]: f.value }, picked: null })) })),
          ...of("wide").map(() => ({ label: `${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser} cm`, apply: () => change((c) => ({ rules: wide(c) })) })),
        ],
      });
    const none = groups.every((g) => g.actions.length === 0);
    if (none || (cfg.riser == null && cfg.repeat == null))
      groups.push({
        actions: [
          ...of("steps").map((f) => ({ label: `${f.value} steps`, apply: () => change({ picked: { steps: f.value } }) })),
          ...of("repeat").map(() => ({ label: "Flights: auto", apply: () => setRepeat(null) })),
          ...of("even").map(() => ({ label: "Allow even flights", apply: () => setRule("oddOnly", false) })),
          ...(cfg.riser == null ? of("wide-even").map(() => ({ label: `Even flights, risers ${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser}`, apply: () => change((c) => ({ rules: { ...wide(c), oddOnly: false } })) })) : []),
        ],
      });
    const limits = `${fmtCm(rules.minRiser)}–${fmtCm(rules.maxRiser)}`;
    let text = error ?? `${fmtM(siteCm)} m needs a ${fmtCm(near.riser)} cm riser. Your limits are ${limits}.`;
    if (tall) text = `${cfg.repeat} steps of ${fmtCm(rules.minRiser)} cm are more than one flight may climb, ${fmtM2(rules.maxFlightRise)} m.`;
    else if (typedSteps) text = near && paths.some((p) => p.stair === near) ? missText(near) : `${fmtM(siteCm)} m doesn't divide into ${cfg.riser != null ? `${fmtCm(cfg.riser)} cm steps` : "these flights"}${cfg.riser != null && cfg.repeat ? `, ${cfg.repeat} to a flight` : ""}.`;
    issues.push({ text, groups });
  }
  if (path && left > 0 && path.slope > STEEP)
    issues.push({ text: `The path ${cfg.rest === "bottom" ? "below" : "above"} is steep: ${pathText(path)}.`, actions: [...allowPath(), { label: cfg.rest === "bottom" ? "Move it above" : "Move it below", apply: () => change({ rest: cfg.rest === "bottom" ? "top" : "bottom" }) }, { label: "No path", apply: () => change({ rest: null, picked: null }) }] });
  if (stair && !stale) {
    const resetTread = { label: `Tread ${fmtCm(base.tread)} cm`, apply: () => change({ tread: null }) };

    if (!stair.fits) {
      const actions = [];
      if (tuned && base.fits) actions.push(resetTread);
      const fitting = bestOption(options.filter((o) => o.fits && o.key !== base.key));
      if (fitting) actions.push({ label: `${fitting.steps} steps`, apply: () => pick(fitting) });
      const needed = fmtM2(Math.ceil(stair.run));
      // a stair that also misses the height needs room for its path too
      const room = path || Math.abs(stair.heightDiff) < 1 - 1e-6 ? [] : allowPath();
      actions.push(...(room.length > 0 ? room : [{ label: `Allow ${needed} m`, apply: () => change({ distance: needed }) }]));
      issues.push({ text: `${fmtM2(stair.overBy)} m longer than the total length.`, groups: [near ? { actions: [] } : pathGroup(false), { actions }] });
    }
    if (!stair.treadOk) {
      issues.push({ text: `Tread below ${fmtCm(rules.minTread)} cm.`, actions: [{ label: `Tread ${fmtCm(range.min)} cm`, apply: () => change({ tread: range.min }) }] });
    } else if (!stair.comfortOk) {
      issues.push({ text: `Less comfortable: 2 risers + tread = ${fmtCm(stair.comfort)} cm (aim ${rules.comfortMin}–${rules.comfortMax}).`, actions: tuned && base.comfortOk ? [resetTread] : [] });
    }
    const tall = stair.flights.findIndex((n) => n * stair.riser > rules.maxFlightRise + 1e-6);
    if (tall >= 0) {
      const climb = stair.flights[tall] * stair.riser;
      issues.push({
        text: `Flight ${tall + 1} climbs ${fmtM2(climb)} m, more than ${fmtM2(rules.maxFlightRise)} m.`,
        actions: [
          { label: "Flights: auto", apply: () => setRepeat(null) },
          { label: `Allow ${fmtM2(Math.ceil(climb))} m`, apply: () => setRule("maxFlightRise", Math.ceil(climb)) },
        ],
      });
    }
    // under a centimetre is the riser's own rounding
    if (!path && !near && Math.abs(stair.heightDiff) >= 1 - 1e-6) {
      const actions = [];
      const other = bestOption(options.filter((o) => Math.abs(o.heightDiff) < 1 && o.fits));
      if (other) actions.push({ label: `${other.steps} steps`, apply: () => pick(other) });
      const finer = cfg.riser == null && [0.5, 0.1].find((r) => r < rules.roundTo);
      if (finer) actions.push({ label: `Risers to ${finer} cm`, apply: () => change({ roundTo: finer }) });
      const { below, above } = holding || cfg.way === "two" ? {} : nearHeights(site, rules, detail);
      issues.push({ text: missText(stair), groups: [{ actions }, landingGroup(), pathGroup(), heightGroup(below, above)] });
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

  const index = choices.findIndex((o) => o.steps === base?.steps);
  const settings = {
    set: (patch, merge) => change({ ...keep(), ...patch }, { merge }),
    setRule,
    setRules: (f) => change((c) => ({ rules: f(c.rules) })),
    setRiser: (riser) => change({ riser, picked: null }, { merge: "riser" }),
    setTread: (tread) => change({ tread, ...keep() }, { merge: "tread" }),
    setRepeat,
    setLandings,
    setEnd,
    jump,
    flip: flipDirection,
    headroom: minHeadroom,
    reset: () => change({ ...only(START, KEPT), way: cfg.way, flightSteps: {}, overrides: {}, flows: {}, rest: null, picked: null }),
  };
  const fine = left > 0 ? `Comfortable. Path ${cfg.rest === "bottom" ? "below" : "above"}: ${pathText(path)}` : "Comfortable and within the limits";
  const started = stair != null || issues.length > 0;

  return (
    <MotionConfig reducedMotion="user">
      <Card className="border-4 border-black bg-lime-200 p-4 shadow-[8px_8px_0px_#000] md:p-6">
        <h2 className="sr-only">Stair builder</h2>
        <div className="grid gap-4 [&>*]:min-w-0">
          {/* ---------- What you have ---------- */}
          <StairsInputs
            cfg={cfg}
            onWay={(way) => change({ way })}
            onHeight={type(setHeight, "height")}
            onBottom={type(setBottom, "bottom")}
            onTop={type(setTop, "top")}
            onLength={(v) => change({ distance: v }, { merge: "distance" })}
            siteCm={siteCm}
            wantsBottom={wantsBottom}
            lowTop={lowTop}
            pulse={pulse}
          />

          {!started && <p className="border-4 border-dashed border-black/60 bg-lime-100 px-4 py-8 text-center text-lg font-black text-lime-900">{cfg.way === "two" ? "Enter two levels to start" : "Enter a height to start"}</p>}

          {/* ---------- What comes out ---------- */}
          {started && (
            <StairsResult
              stair={stair}
              faded={stale}
              odd={stair != null && (stair.riser < rules.minRiser - 1e-6 || stair.riser > rules.maxRiser + 1e-6)}
              over={stair != null && !stair.fits}
              onLess={index > 0 ? () => pick(choices[index - 1]) : null}
              onMore={index >= 0 && index < choices.length - 1 ? () => pick(choices[index + 1]) : null}
              onOpen={goTo}
              fine={fine}
              issues={issues}
              busy={holding || trial != null}
              onTry={(f) => setTrial(() => f)}
            />
          )}

          {/* ---------- How it looks, and what can be changed ---------- */}
          {started && (
            <div className="grid items-start gap-4 [&>*]:min-w-0 lg:grid-cols-[17.5rem_minmax(0,1fr)]">
              <div className="order-2 lg:order-1">
                <StairsSettings
                  cfg={cfg}
                  stair={stair}
                  rules={rules}
                  open={openRow}
                  onOpen={(id) => {
                    setOpenRow(id);
                    setPulse(null);
                  }}
                  pulse={pulse}
                  selected={selected?.id ?? null}
                  canStretch={availableRunCm != null && stair != null && stair.landings > 0}
                  actions={settings}
                  onHighlight={setHighlight}
                />
              </div>

              {stair && drawing && (
                <div ref={drawingRef} className="order-1 grid scroll-mt-2 gap-3 [&>*]:min-w-0 lg:order-2">
                  <div className="flex flex-wrap items-center gap-1.5 min-[360px]:flex-nowrap sm:gap-2">
                    <div role="tablist" aria-label="Drawing" inert={stale ? "" : undefined} className={`flex border-4 border-black bg-white shadow-[3px_3px_0px_#000] ${stale ? "opacity-40" : ""}`}>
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
                          className={`relative flex h-9 items-center gap-1.5 border-r-4 last:border-r-0 border-black px-2 sm:px-4 text-[11px] sm:text-xs font-black uppercase ${tab === t.id ? "text-lime-100" : "text-black hover:bg-lime-100"}`}
                        >
                          {tab === t.id && <motion.span layoutId="stairs-tab" className="absolute inset-0 bg-lime-900" transition={{ type: "spring", stiffness: 500, damping: 34 }} />}
                          <span className="relative">{t.label}</span>
                          {t.id === "plan" && crossings.some((c) => !c.ok) && <span className="relative h-2.5 w-2.5 rounded-full border-2 border-black bg-red-500" aria-label="needs attention" />}
                        </button>
                      ))}
                    </div>
                    <div className="flex-1" />
                    <button type="button" onClick={history.undo} disabled={!history.canUndo} aria-label="Undo" title="Undo (Ctrl+Z)" className={iconBtn}>
                      <Undo2 className="h-4 w-4" strokeWidth={3} />
                    </button>
                    <button type="button" onClick={clear} aria-label="Clear" title="New stair. The settings stay" className={iconBtn}>
                      <RotateCcw className="h-4 w-4" strokeWidth={3} />
                    </button>
                    <div inert={stale ? "" : undefined} className={stale ? "opacity-40" : ""}>
                      <StairsExport include={include} onInclude={setInclude} scale={scale} onScale={setScale} units={units} onUnits={setUnits} onDxf={() => exportFile("dxf")} onSvg={() => exportFile("svg")} />
                    </div>
                  </div>

                  <div inert={stale ? "" : undefined} className={`transition-opacity duration-200 ${stale ? "opacity-40" : ""}`}>
                  <AnimatePresence mode="wait" initial={false}>
                    {tab === "section" ? (
                      <motion.div key="section" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 16 }} transition={{ duration: 0.18 }} className="grid gap-3 [&>*]:min-w-0">
                        <StairsDiagram stair={stair} availableRun={availableRunCm} highlight={highlight} baseLevel={stairBase} unfolded={Boolean(drawing.hasTurns)} flip={cfg.flip} pieces={drawing.pieces} editor={editor} />
                      </motion.div>
                    ) : tab === "3d" ? (
                      <motion.div key="3d" initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.98 }} transition={{ duration: 0.18 }} className="grid gap-3 [&>*]:min-w-0">
                        <Suspense
                          fallback={
                            <div className="flex h-[360px] lg:h-[372px] items-center justify-center border-4 border-black bg-lime-50 shadow-[4px_4px_0px_#000]">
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
            </div>
          )}
        </div>
      </Card>
    </MotionConfig>
  );
}

// Every setting of the stair, by name, with the one place it is changed. The settings list, the
// numbers on the drawings and the "take me there" jumps are all built from this.
import { fmtCm, fmtM2 } from "@/lib/stairs";

export const ROWS = [
  { id: "riser", label: "Riser" },
  { id: "tread", label: "Tread" },
  { id: "flights", label: "Flights" },
  { id: "landings", label: "Landings" },
  { id: "width", label: "Width" },
  { id: "more", label: "More" },
];

/** A setting with no `row` is one of the big fields at the top. */
export const SETTINGS = [
  { id: "bottom", name: "Bottom level" },
  { id: "top", name: "Top level" },
  { id: "height", name: "Height" },
  { id: "length", name: "Total length" },

  { id: "riser", name: "Step height", row: "riser" },
  { id: "riserRange", name: "Limits", row: "riser" },
  { id: "rounding", name: "Round to", row: "riser" },

  { id: "tread", name: "Step depth", row: "tread" },
  { id: "treadRange", name: "Limits", row: "tread" },

  { id: "repeat", name: "Steps in each flight", row: "flights" },
  { id: "odd", name: "Odd numbers only", row: "flights" },
  { id: "maxFlight", name: "Max height", row: "flights" },
  { id: "oneFlight", name: "Change one flight", row: "flights" },

  { id: "landing", name: "Length", row: "landings" },
  { id: "stretch", name: "Fill the total length", row: "landings" },
  { id: "oneLanding", name: "Change one landing", row: "landings" },
  { id: "turn", name: "Turn at", row: "landings" },

  { id: "width", name: "Stair width", row: "width" },
  { id: "direction", name: "Climbs to the", row: "width" },
  { id: "headroom", name: "Headroom", row: "width" },

  { id: "slope", name: "Sloping landings", row: "more" },
  { id: "flow", name: "Drain to", row: "more" },
  { id: "topTread", name: "Top tread", row: "more" },
  { id: "start", name: "Start landing", row: "more" },
  { id: "end", name: "End landing", row: "more" },
  { id: "path", name: "Path takes the rest", row: "more" },
];

export const settingOf = (id) => SETTINGS.find((s) => s.id === id);
/** The row a piece of the stair belongs to, from its id (ls, l0…, le, f0…). */
export const rowOfPiece = (id) => (id[0] === "f" ? "flights" : id === "ls" || id === "le" ? "more" : "landings");

const FLOWS = { 0: "down", 90: "left", 180: "up", [-90]: "right" };
export const flowName = (deg) => FLOWS[deg] ?? `${Math.abs(deg)}° ${deg > 0 ? "left" : "right"}`;

/** What a closed row says: { value, auto } where auto means the tool chose it. */
export function rowValue(row, cfg, stair) {
  if (row === "riser") return { value: cfg.riser || stair ? `${fmtCm(cfg.riser ?? stair.riser)} cm` : "", auto: cfg.riser == null };
  if (row === "tread") return { value: stair ? `${fmtCm(stair.tread)} cm` : "", auto: cfg.tread == null };
  if (row === "flights") {
    const f = stair?.flights ?? [];
    const value = f.length === 0 ? "" : f.every((n) => n === f[0]) ? `${f.length} × ${f[0]}` : f.join("+").length <= 11 ? f.join("+") : `${f.length} flights`;
    return { value, auto: cfg.repeat == null && Object.keys(cfg.flightSteps).length === 0 };
  }
  if (row === "landings") {
    const l = stair?.landingLengths ?? [];
    if (l.length === 0) return { value: stair ? "none" : "", auto: false };
    const [lo, hi] = [Math.min(...l), Math.max(...l)];
    return { value: `${l.length} × ${hi - lo < 1.01 ? fmtM2(lo) : `${fmtM2(lo)}–${fmtM2(hi)}`} m`, auto: false };
  }
  if (row === "width") return { value: `${fmtM2(cfg.width)} m`, auto: false };
  const on = [cfg.slopeOn && `slope ${cfg.slope}%`, cfg.topTreadOn && `top ${fmtM2(cfg.topTread)}`, cfg.startLength + cfg.endLength > 0 && "end landings", cfg.rest && `path ${cfg.rest === "bottom" ? "below" : "above"}`].filter(Boolean);
  return { value: on.length > 1 ? `${on.length} on` : (on[0] ?? ""), auto: false };
}

// ---- Levels: bottom, top and the height between them ----
const read = (v) => {
  const n = parseFloat(v);
  return Number.isFinite(n) ? n : null;
};
const write = (m) => `${parseFloat(m.toFixed(3))}`;
/** A top level typed alone can only be read as a height while it is small enough to be one. */
const PLAIN_HEIGHT = 10; // m

export const bottomOf = (c) => read(c.bottom) ?? 0;
export const waitsForBottom = (c) => c.from === "top" && c.bottom === "" && (read(c.top) ?? 0) > PLAIN_HEIGHT;
export const topIsLow = (c) => c.top !== "" && read(c.top) != null && !waitsForBottom(c) && read(c.top) <= bottomOf(c);

const between = (c) => {
  const top = read(c.top);
  return top == null || waitsForBottom(c) || top <= bottomOf(c) ? "" : write(top - bottomOf(c));
};
const over = (c) => {
  const h = read(c.height);
  return h != null && h > 0 ? write(bottomOf(c) + h) : "";
};
/**
 * Type any two and the third follows. The one of top and height typed last is kept when the bottom
 * moves. Each returns the fields to change.
 */
export const setHeight = (c, height) => ({ height, from: "height", top: over({ ...c, height }) });
export const setTop = (c, top) => ({ top, from: "top", height: between({ ...c, top, from: "top" }) });
export const setBottom = (c, bottom) => (c.from === "top" ? { bottom, height: between({ ...c, bottom }) } : { bottom, top: over({ ...c, bottom }) });

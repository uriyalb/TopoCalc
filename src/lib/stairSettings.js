// Every setting of the stair, by name, with the one place it is changed. The settings list, the
// numbers on the drawings and the "take me there" jumps are all built from this.
import { fmtCm, fmtM2 } from "@/lib/stairs";

export const GROUPS = [
  { id: "steps", label: "Steps" },
  { id: "flights", label: "Flights" },
  { id: "landings", label: "Landings" },
  { id: "ends", label: "Ends" },
  { id: "size", label: "Size" },
];

/**
 * at: "top" (a field over the result), "list" (in its group), "piece" (on one landing or flight,
 * reached from its group). advanced: only counts in Advanced; from Basic, choosing it goes there.
 */
export const SETTINGS = [
  { id: "bottom", name: "Bottom level", at: "top" },
  { id: "top", name: "Top level", at: "top" },
  { id: "height", name: "Height", at: "top" },
  { id: "length", name: "Max length", at: "top" },
  { id: "steps", name: "Steps", at: "top" },
  { id: "riser", name: "Riser", hint: "step height", at: "top" },

  { id: "tread", name: "Tread", hint: "step depth", at: "list", group: "steps" },
  { id: "topTread", name: "Top tread", hint: "last step of a flight", at: "list", group: "steps", advanced: true },
  { id: "riserRange", name: "Riser limits", hint: "when Riser is Auto", at: "list", group: "steps" },
  { id: "treadRange", name: "Tread limits", at: "list", group: "steps" },
  { id: "rounding", name: "Round risers to", at: "list", group: "steps" },

  { id: "repeat", name: "Flights", at: "list", group: "flights" },
  { id: "odd", name: "Odd steps only", hint: "in every flight", at: "list", group: "flights" },
  { id: "maxFlight", name: "Max height", hint: "of one flight", at: "list", group: "flights" },
  { id: "oneFlight", name: "Change one", hint: "its own steps", at: "piece", group: "flights", advanced: true },

  { id: "landing", name: "Length", hint: "of every landing", at: "list", group: "landings" },
  { id: "slope", name: "Slope", hint: "counts in the height", at: "list", group: "landings", advanced: true },
  { id: "flow", name: "Drains to", at: "list", group: "landings", advanced: true },
  { id: "stretch", name: "Stretch to max length", at: "list", group: "landings" },
  { id: "oneLanding", name: "Change one", hint: "its length", at: "piece", group: "landings" },
  { id: "turn", name: "Turn at", hint: "L or U shape", at: "piece", group: "landings" },

  { id: "start", name: "Landing at the start", at: "list", group: "ends", advanced: true },
  { id: "end", name: "Landing at the end", at: "list", group: "ends", advanced: true },
  { id: "path", name: "Path takes the rest", hint: "height the steps can't", at: "list", group: "ends" },

  { id: "width", name: "Stair width", at: "list", group: "size" },
  { id: "direction", name: "Climbs to the", at: "list", group: "size" },
  { id: "headroom", name: "Headroom", hint: "where it crosses itself", at: "list", group: "size" },
];

export const settingOf = (id) => SETTINGS.find((s) => s.id === id);
/** The group a piece of the stair belongs to, from its id (ls, l0…, le, f0…). */
export const groupOfPiece = (id) => (id[0] === "f" ? "flights" : id === "ls" || id === "le" ? "ends" : "landings");

const FLOWS = { 0: "down", 90: "left", 180: "up", [-90]: "right" };
export const flowName = (deg) => FLOWS[deg] ?? `${Math.abs(deg)}° ${deg > 0 ? "left" : "right"}`;

/** What a closed group says, so the values can be read without opening it. */
export function groupSummary(group, cfg, stair, rules) {
  const adv = cfg.mode === "advanced";
  const list = {
    steps: () => [stair ? `${fmtCm(stair.tread)} cm tread` : `${fmtCm(rules.minTread)}–${fmtCm(rules.maxTread)} cm tread`, adv && cfg.topTreadOn && `top ${fmtM2(cfg.topTread)} m`],
    landings: () => [cfg.fill ? "stretched" : `${fmtM2(rules.landingLength)} m`, adv && cfg.slopeOn ? `${cfg.slope}% ${flowName(cfg.flow)}` : "level"],
    ends: () => {
      const has = [adv && cfg.startLength > 0 && `start ${fmtM2(cfg.startLength)} m`, adv && cfg.endLength > 0 && `end ${fmtM2(cfg.endLength)} m`, cfg.rest && `path ${cfg.rest === "bottom" ? "below" : "above"}`].filter(Boolean);
      return has.length > 0 ? has : ["none"];
    },
    size: () => [`${fmtM2(cfg.width)} m wide`],
  }[group];
  return list ? list().filter(Boolean).join(" · ") : "";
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

// Pure stair-geometry logic. All internal lengths are in centimetres.

export const DEFAULT_RULES = {
  roundTo: 1, // riser rounding step in cm: 1, 0.5 or 0.1
  minRiser: 12, // outdoor steps: low and deep
  maxRiser: 15,
  minTread: 32,
  maxTread: 38,
  comfortMin: 61, // 2 x riser + tread
  comfortMax: 63,
  maxFlightRise: 75, // a landing is inserted when a flight would climb more than this
  landingLength: 150,
  oddOnly: true, // every flight, from landing to landing, has an odd number of steps (3 or more)
};

/** The wider range of steps, for when the outdoor one has no answer. */
export const WIDE_RANGE = { minRiser: 10, maxRiser: 17.5, minTread: 26, maxTread: 43 };

/**
 * What a detailed stair adds. Everything off is a plain stair.
 * Flow angles say where water runs on a landing, in degrees from "back down the stair":
 * 0 down, 90 to the walker's left, -90 to the right, 180 up.
 */
export const PLAIN = {
  repeat: null, // the same number of steps in every flight
  flightSteps: {}, // flight index -> its own number of steps
  topTread: 0, // depth of the level strip after the last riser of every flight
  slope: 0, // % fall of the landings
  flow: 0,
  flows: {}, // landing key -> its own flow angle
  startLength: 0, // landing before the first flight
  endLength: 0, // landing after the last flight
  overrides: {}, // landing index -> its own length
  fill: false, // landings without their own length stretch to use the whole run
  turns: [],
  width: 120,
};

export const DEFAULT_SLOPE = 1.5;
export const DEFAULT_TOP_TREAD = 40;
export const MIN_FLIGHT = 3; // steps, while flights are kept odd

const EPS = 1e-6;
const roundStep = (v, step) => Math.round(v / step + EPS) * step;
const floorStep = (v, step) => Math.floor(v / step + EPS) * step;
const ceilStep = (v, step) => Math.ceil(v / step - EPS) * step;
const clean = (v) => Math.round(v * 1000) / 1000;
const sum = (list) => list.reduce((a, b) => a + b, 0);

/** Shares `total` steps between `n` flights as evenly as the rules allow, larger flights first. */
function share(total, n, cap, odd) {
  if (n === 0) return total === 0 ? [] : null;
  if (!odd) {
    const base = Math.floor(total / n);
    const extra = total % n;
    if (base < 1 || base + (extra ? 1 : 0) > cap) return null;
    return Array.from({ length: n }, (_, i) => base + (i < extra ? 1 : 0));
  }
  // n odd numbers add up to a number of n's own parity
  if ((total - n) % 2 !== 0 || total < n * MIN_FLIGHT) return null;
  let base = Math.floor(total / n);
  if (base % 2 === 0) base -= 1;
  const bigger = (total - base * n) / 2;
  if (base + (bigger > 0 ? 2 : 0) > cap) return null;
  return Array.from({ length: n }, (_, i) => base + (i < bigger ? 2 : 0));
}

/**
 * Split `steps` risers into flights that each climb no more than maxFlightRise. With oddOnly every
 * flight is odd on its own; the whole stair need not be. Flights with their own number keep it and
 * the others share the rest. Null when no split follows the rules.
 */
export function splitFlights(steps, riser, rules, detail = PLAIN) {
  const cap = Math.max(1, Math.floor(rules.maxFlightRise / riser + EPS));
  const { repeat, flightSteps = {} } = detail;
  for (let n = 1; n <= steps; n++) {
    const own = Array.from({ length: n }, (_, i) => flightSteps[i] ?? null);
    const free = own.filter((v) => v == null).length;
    const rest = steps - sum(own.map((v) => v ?? 0));
    if (rest < 0) return null;
    let shared;
    if (repeat) shared = repeat <= cap && rest === free * repeat ? Array(free).fill(repeat) : null;
    else shared = share(rest, free, cap, rules.oddOnly);
    if (!shared) continue;
    return own.map((v) => v ?? shared.shift());
  }
  return null;
}

/** Tread limits for a riser: the comfort window (2R + T) clipped by the tread limits, in whole cm. */
export function treadRange(riser, rules) {
  const step = 1;
  const min = Math.max(ceilStep(rules.minTread, step), ceilStep(rules.comfortMin - 2 * riser, step));
  const max = Math.max(min, Math.min(floorStep(rules.maxTread ?? Infinity, step), floorStep(rules.comfortMax - 2 * riser, step)));
  const ideal = Math.min(max, Math.max(min, roundStep((rules.comfortMin + rules.comfortMax) / 2 - 2 * riser, step)));
  return { min: clean(min), max: clean(max), ideal: clean(ideal), step };
}

/** From where the walk enters a landing to where it leaves: forward, and to the walker's left. */
export function landingStep(turn, length, width) {
  if (turn === "left" || turn === "right") return { along: length - width / 2, left: (turn === "left" ? 1 : -1) * (width / 2) };
  if (turn === "uleft" || turn === "uright") return { along: 0, left: (turn === "uleft" ? 1 : -1) * width };
  return { along: length, left: 0 };
}

/** How much a sloping landing climbs (or drops, negative) between entering and leaving it. */
export function landingRise(turn, length, width, slope, flow) {
  const { along, left } = landingStep(turn, length, width);
  const a = (flow * Math.PI) / 180;
  return clean((slope / 100) * (along * Math.cos(a) - left * Math.sin(a)));
}

/** Full geometry for a given step count, riser and tread, or null when the steps can't be split. */
export function buildStair({ steps, riser, tread, targetHeight = null, availableRun = null }, rules, detail = PLAIN) {
  const d = { ...PLAIN, ...detail };
  const flights = splitFlights(steps, riser, rules, d);
  if (!flights) return null;
  const landings = flights.length - 1;
  // The top step of every flight lands on a landing (or the upper level): it only has a tread of
  // its own when a top tread is set.
  const treads = steps - flights.length;
  const stepRun = treads * tread + flights.length * d.topTread;

  // Landings: their own length, or the shared one; never shorter than the stair is wide on a turn
  const turnAt = (i) => d.turns[i] ?? "straight";
  const own = (i) => (Number.isFinite(d.overrides[i]) ? d.overrides[i] : null);
  const landingLengths = Array.from({ length: landings }, (_, i) => Math.max(own(i) ?? rules.landingLength, turnAt(i) === "straight" ? 0 : d.width));
  const auto = landingLengths.map((_, i) => i).filter((i) => own(i) == null);
  const ends = d.startLength + d.endLength;
  let filled = 0;
  if (d.fill && availableRun != null && auto.length > 0) {
    const extra = availableRun - stepRun - ends - sum(landingLengths);
    if (extra > EPS) {
      // whole centimetres each, any odd bit to the last one, so the stair ends on the limit
      const each = Math.floor(extra / auto.length);
      auto.forEach((i) => (landingLengths[i] += each));
      landingLengths[auto[auto.length - 1]] = clean(landingLengths[auto[auto.length - 1]] + extra - each * auto.length);
      filled = extra;
    }
  }

  const flowAt = (key) => d.flows[key] ?? d.flow;
  const landingRises = landingLengths.map((len, i) => landingRise(turnAt(i), len, d.width, d.slope, flowAt(i)));
  const startRise = landingRise("straight", d.startLength, d.width, d.slope, flowAt("start"));
  const endRise = landingRise("straight", d.endLength, d.width, d.slope, flowAt("end"));
  const slopeRise = clean(startRise + sum(landingRises) + endRise);
  const stepsRise = clean(steps * riser);
  const rise = clean(stepsRise + slopeRise);
  const run = clean(stepRun + ends + sum(landingLengths));
  const comfort = clean(2 * riser + tread);
  return {
    key: `${steps}x${clean(riser)}`,
    steps,
    riser: clean(riser),
    tread: clean(tread),
    topTread: d.topTread,
    flights,
    flightAuto: flights.map((_, i) => d.flightSteps[i] == null),
    landings,
    treads,
    landingLengths,
    landingAuto: landingLengths.map((_, i) => own(i) == null),
    landingRises,
    startLength: d.startLength,
    endLength: d.endLength,
    startRise,
    endRise,
    slope: d.slope,
    flowAt,
    flowOwn: (key) => d.flows[key] != null,
    turns: landingLengths.map((_, i) => turnAt(i)),
    width: d.width,
    filled,
    stepsRise,
    slopeRise,
    rise,
    run,
    comfort,
    comfortOk: comfort >= rules.comfortMin - EPS && comfort <= rules.comfortMax + EPS,
    treadOk: tread >= rules.minTread - EPS,
    heightDiff: targetHeight == null ? 0 : clean(rise - targetHeight),
    fits: availableRun == null || run <= availableRun + EPS,
    overBy: availableRun == null ? 0 : clean(Math.max(0, run - availableRun)),
    slopePct: run > 0 ? (rise / run) * 100 : null,
    slopeDeg: run > 0 ? (Math.atan2(rise, run) * 180) / Math.PI : null,
  };
}

/** The most comfortable tread, shortened to fit the run when it has to be, never below the minimum. */
function pickTread(steps, riser, availableRun, rules, detail) {
  const range = treadRange(riser, rules);
  if (availableRun == null) return range.ideal;
  const tight = buildStair({ steps, riser, tread: 0 }, rules, { ...detail, fill: false });
  if (!tight || tight.treads <= 0) return range.ideal;
  const fit = floorStep((availableRun - tight.run) / tight.treads, range.step);
  return fit >= range.min ? Math.min(range.ideal, clean(fit)) : range.ideal;
}

/**
 * The stair of `steps` steps that climbs `height`, landings included. The riser depends on what the
 * landings climb, and they depend on the riser (through the flights and the tread), so go round
 * until it settles and keep the closest.
 */
function solve(steps, height, availableRun, rules, detail) {
  let slopeRise = 0;
  let best = null;
  const seen = new Set();
  for (let i = 0; i < 8; i++) {
    const riser = roundStep((height - slopeRise) / steps, rules.roundTo);
    if (riser <= 0 || seen.has(clean(riser))) break;
    seen.add(clean(riser));
    const tread = pickTread(steps, riser, availableRun, rules, detail);
    const stair = buildStair({ steps, riser, tread, targetHeight: height, availableRun }, rules, detail);
    if (!stair) break;
    if (!best || Math.abs(stair.heightDiff) < Math.abs(best.heightDiff)) best = stair;
    slopeRise = stair.slopeRise;
  }
  return best;
}

/**
 * Generate buildable stair options from whatever is known.
 * heightCm and/or steps must be given; availableRunCm is optional.
 * Returns { options, error }.
 */
export function generateOptions({ heightCm = null, steps = null, availableRunCm = null }, rules, detail = PLAIN) {
  const options = [];
  const inRange = (r) => r >= rules.minRiser - EPS && r <= rules.maxRiser + EPS;

  if (heightCm != null && steps != null) {
    const stair = solve(steps, heightCm, availableRunCm, rules, detail);
    if (!stair) return { options, error: `${steps} steps can't be split into flights that follow the rules.` };
    if (!inRange(stair.riser)) {
      return { options, error: `${steps} steps over this height gives a ${stair.riser.toFixed(1)} cm riser, outside the allowed ${rules.minRiser}–${rules.maxRiser} cm.` };
    }
    options.push(stair);
  } else if (heightCm != null) {
    // Landings climb a little themselves, so look a few steps to each side of the plain answer
    const nMin = Math.max(1, Math.floor((heightCm * 0.8) / rules.maxRiser) - 1);
    const nMax = Math.ceil((heightCm * 1.2) / rules.minRiser) + 1;
    for (let n = nMin; n <= nMax && n <= 400; n++) {
      const stair = solve(n, heightCm, availableRunCm, rules, detail);
      if (!stair || !inRange(stair.riser)) continue;
      // Rounding must not add or drop what amounts to a whole step.
      if (Math.abs(stair.heightDiff) > stair.riser / 2 + EPS) continue;
      options.push(stair);
    }
    if (options.length === 0) return { options, error: "No step count works for this height within the rules." };
  } else if (steps != null) {
    // Height unknown: sweep risers. Use a coarser sweep when rounding to millimetres.
    const sweep = Math.max(rules.roundTo, 0.5);
    for (let r = ceilStep(rules.minRiser, sweep); r <= rules.maxRiser + EPS; r += sweep) {
      const riser = clean(r);
      const stair = buildStair({ steps, riser, tread: pickTread(steps, riser, availableRunCm, rules, detail), availableRun: availableRunCm }, rules, detail);
      if (stair) options.push(stair);
    }
    if (options.length === 0) return { options, error: `${steps} steps can't be split into flights that follow the rules.` };
  }
  return { options, error: null };
}

/**
 * Ways out when nothing works, each one tried and known to work:
 * the nearest height or step count, the wider range of steps, or flights that may be even.
 */
export function findFixes({ heightCm = null, steps = null, availableRunCm = null }, rules, detail = PLAIN) {
  const works = (input, r = rules, d = detail) => generateOptions({ heightCm, steps, availableRunCm, ...input }, r, d).options.length > 0;
  const fixes = [];
  if (steps != null) {
    if (heightCm != null && works({ steps: null })) {
      const counts = generateOptions({ heightCm, availableRunCm }, rules, detail).options.map((o) => o.steps);
      fixes.push({ kind: "steps", value: counts.reduce((a, b) => (Math.abs(b - steps) < Math.abs(a - steps) ? b : a)) });
    } else if (heightCm == null) {
      for (let k = 1; k < 12; k++) {
        const hit = [steps + k, steps - k].find((n) => n > 0 && works({ steps: n }));
        if (hit) {
          fixes.push({ kind: "steps", value: hit });
          break;
        }
      }
    }
  }
  if (heightCm != null && steps == null) {
    const whole = Math.round(heightCm);
    const near = (dir) => {
      for (let k = 1; k <= 60; k++) if (whole + dir * k > 0 && works({ heightCm: whole + dir * k })) return whole + dir * k;
      return null;
    };
    [near(-1), near(1)].filter((v) => v != null).forEach((value) => fixes.push({ kind: "height", value }));
  }
  const wide = { ...rules, ...WIDE_RANGE };
  if (works({}, wide)) fixes.push({ kind: "wide" });
  if (detail.repeat && works({}, rules, { ...detail, repeat: null })) fixes.push({ kind: "repeat" });
  if (rules.oddOnly) {
    if (works({}, { ...rules, oddOnly: false })) fixes.push({ kind: "even" });
    else if (works({}, { ...wide, oddOnly: false })) fixes.push({ kind: "wide-even" });
  }
  return fixes;
}

/** The option we preselect: fits the run if possible, then closest to target height, then a ~15 cm riser. */
export function bestOption(options) {
  if (options.length === 0) return null;
  const score = (o) => (o.fits ? 0 : 1000) + Math.abs(o.heightDiff) * 2 + Math.abs(o.riser - 15);
  return options.reduce((best, o) => (score(o) < score(best) ? o : best));
}

export const fmtCm = (v) => `${parseFloat(clean(v).toFixed(1))}`;
export const fmtM = (cm) => `${parseFloat((cm / 100).toFixed(3))}`;
/** Metres to the centimetre, for lengths read at a glance. */
export const fmtM2 = (cm) => `${parseFloat((cm / 100).toFixed(2))}`;

/** Shortest run an option can be built in (using the shortest allowed tread). */
export function minRunFor(option, rules, detail = PLAIN) {
  const { min } = treadRange(option.riser, rules);
  return buildStair({ steps: option.steps, riser: option.riser, tread: min }, rules, { ...detail, fill: false }).run;
}

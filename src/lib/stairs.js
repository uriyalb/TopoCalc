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
 * until it settles and keep the closest. A first guess can be too tall for its flights: the landings
 * are then read from the nearest riser the rules allow.
 */
function solve(steps, height, availableRun, rules, detail) {
  const at = (riser) => buildStair({ steps, riser, tread: pickTread(steps, riser, availableRun, rules, detail), targetHeight: height, availableRun }, rules, detail);
  let slopeRise = 0;
  let best = null;
  const seen = new Set();
  for (let i = 0; i < 8; i++) {
    const riser = roundStep((height - slopeRise) / steps, rules.roundTo);
    if (riser <= 0 || seen.has(clean(riser))) break;
    seen.add(clean(riser));
    const stair = at(riser);
    if (stair && (!best || Math.abs(stair.heightDiff) < Math.abs(best.heightDiff))) best = stair;
    const next = stair ?? at(Math.min(rules.maxRiser, Math.max(rules.minRiser, riser)));
    if (!next) break;
    slopeRise = next.slopeRise;
  }
  return best;
}

/** Step counts worth trying for a height. Landings climb a little too, so look to each side. */
function countsFor(heightCm, rules) {
  const from = Math.max(1, Math.floor((heightCm * 0.8) / rules.maxRiser) - 1);
  const to = Math.min(400, Math.ceil((heightCm * 1.2) / rules.minRiser) + 1);
  return Array.from({ length: Math.max(0, to - from + 1) }, (_, i) => from + i);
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
    if (!stair) return { options, error: `${steps} steps can't be split into flights within the limits.` };
    if (!inRange(stair.riser)) {
      return { options, error: `${steps} steps over this height gives a ${stair.riser.toFixed(1)} cm riser, outside the allowed ${rules.minRiser}–${rules.maxRiser} cm.` };
    }
    options.push(stair);
  } else if (heightCm != null) {
    for (const n of countsFor(heightCm, rules)) {
      const stair = solve(n, heightCm, availableRunCm, rules, detail);
      if (!stair || !inRange(stair.riser)) continue;
      // Rounding must not add or drop what amounts to a whole step.
      if (Math.abs(stair.heightDiff) > stair.riser / 2 + EPS) continue;
      options.push(stair);
    }
    if (options.length === 0) return { options, error: "No step count works for this height within the limits." };
  } else if (steps != null) {
    // Height unknown: sweep risers. Use a coarser sweep when rounding to millimetres.
    const sweep = Math.max(rules.roundTo, 0.5);
    for (let r = ceilStep(rules.minRiser, sweep); r <= rules.maxRiser + EPS; r += sweep) {
      const riser = clean(r);
      const stair = buildStair({ steps, riser, tread: pickTread(steps, riser, availableRunCm, rules, detail), availableRun: availableRunCm }, rules, detail);
      if (stair) options.push(stair);
    }
    if (options.length === 0) return { options, error: `${steps} steps can't be split into flights within the limits.` };
  }
  return { options, error: null };
}

/**
 * The closest stair to what was asked when nothing follows the rules: the right height and flights,
 * with a riser outside its limits. It keeps the drawing alive, and is always shown with a note.
 */
export function nearStair({ heightCm = null, steps = null, availableRunCm = null }, rules, detail = PLAIN) {
  if (heightCm == null) return null;
  const outside = (o) => Math.max(rules.minRiser - o.riser, o.riser - rules.maxRiser, 0);
  const score = (o) => outside(o) * 10 + Math.abs(o.heightDiff);
  const loose = { ...rules, minRiser: Math.min(rules.minRiser, WIDE_RANGE.minRiser), maxRiser: Math.max(rules.maxRiser, WIDE_RANGE.maxRiser) };
  return (steps != null ? [steps] : countsFor(heightCm, loose))
    .map((n) => solve(n, heightCm, availableRunCm, rules, detail))
    .filter((o) => o && o.riser >= 5 && o.riser <= 25 && Math.abs(o.heightDiff) <= o.riser / 2 + EPS)
    .reduce((best, o) => (!best || score(o) < score(best) ? o : best), null);
}

/** The nearest heights below and above `heightCm` that a stair within the rules climbs exactly. */
export function nearHeights({ heightCm, steps = null, availableRunCm = null }, rules, detail = PLAIN) {
  const lo = clean(ceilStep(rules.minRiser, rules.roundTo));
  const hi = clean(floorStep(rules.maxRiser, rules.roundTo));
  if (lo > hi) return { below: null, above: null };
  const clamp = (r) => clean(Math.min(hi, Math.max(lo, r)));
  const rises = new Set();
  const last = Math.min(400, Math.ceil(heightCm / lo) + 12);
  for (let n = steps ?? 1; n <= (steps ?? last); n++) {
    const at = (riser) => {
      const stair = buildStair({ steps: n, riser, tread: pickTread(n, riser, availableRunCm, rules, detail), availableRun: availableRunCm }, rules, detail);
      if (stair) rises.add(stair.rise);
      return stair;
    };
    const first = at(clamp(roundStep(heightCm / n, rules.roundTo))) ?? at(lo);
    const exact = (heightCm - (first?.slopeRise ?? 0)) / n;
    [-1, 0, 1, 2].forEach((k) => at(clamp(floorStep(exact, rules.roundTo) + k * rules.roundTo)));
  }
  const climbs = (h) => generateOptions({ heightCm: h, steps, availableRunCm }, rules, detail).options.some((o) => Math.abs(o.heightDiff) < 1 - EPS);
  const pick = (list) => {
    for (const rise of list) {
      // to the centimetre when that is close enough for the riser's own rounding
      const value = [Math.round(rise), rise].find((h) => h !== heightCm && h > heightCm === rise > heightCm && climbs(h));
      if (value != null) return value;
    }
    return null;
  };
  const sorted = [...rises].sort((a, b) => a - b);
  return { below: pick(sorted.filter((r) => r < heightCm - EPS).reverse()), above: pick(sorted.filter((r) => r > heightCm + EPS)) };
}

/**
 * Ways out when nothing works, each one tried and known to work: the nearest heights or step count,
 * the smallest change to the riser limits, or flights that may be even.
 */
export function findFixes({ heightCm = null, steps = null, availableRunCm = null }, rules, detail = PLAIN) {
  const asked = { heightCm, steps, availableRunCm };
  const tryOut = (input, r = rules, d = detail) => generateOptions({ ...asked, ...input }, r, d).options;
  const works = (...args) => tryOut(...args).length > 0;
  const fixes = [];
  if (steps != null) {
    const counts = heightCm != null ? tryOut({ steps: null }).map((o) => o.steps) : [];
    if (counts.length > 0) {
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
  const wide = { ...rules, ...WIDE_RANGE };
  if (heightCm != null) {
    const { below, above } = nearHeights(asked, rules, detail);
    if (below != null) fixes.push({ kind: "height", dir: -1, value: below });
    if (above != null) fixes.push({ kind: "height", dir: 1, value: above });
    // the same height, with a riser just outside the limits
    const loose = { ...rules, minRiser: Math.min(rules.minRiser, WIDE_RANGE.minRiser), maxRiser: Math.max(rules.maxRiser, WIDE_RANGE.maxRiser) };
    const risers = tryOut({}, loose)
      .filter((o) => o.comfortOk && Math.abs(o.heightDiff) < 1 - EPS)
      .map((o) => o.riser);
    const low = Math.max(...risers.filter((r) => r < rules.minRiser - EPS));
    const high = Math.min(...risers.filter((r) => r > rules.maxRiser + EPS));
    if (Number.isFinite(low)) fixes.push({ kind: "riser", dir: -1, value: low });
    if (Number.isFinite(high)) fixes.push({ kind: "riser", dir: 1, value: high });
  }
  if (!fixes.some((f) => f.kind === "riser") && works({}, wide)) fixes.push({ kind: "wide" });
  if (detail.repeat && works({}, rules, { ...detail, repeat: null })) fixes.push({ kind: "repeat" });
  if (rules.oddOnly) {
    if (works({}, { ...rules, oddOnly: false })) fixes.push({ kind: "even" });
    else if (fixes.length === 0 && works({}, { ...wide, oddOnly: false })) fixes.push({ kind: "wide-even" });
  }
  return fixes;
}

/**
 * Landings that make the stair climb `heightCm` exactly, when its steps alone can't: a fall of 1-2%
 * and one length for all, as close as possible to what is set now. Landings with a length of their
 * own keep it. Null when there is no such pair.
 */
export function closeGap({ heightCm, steps = null, availableRunCm = null }, rules, detail = PLAIN) {
  const lo = clean(ceilStep(rules.minRiser, rules.roundTo));
  const hi = clean(floorStep(rules.maxRiser, rules.roundTo));
  if (lo > hi) return null;
  const wanted = { length: rules.landingLength, slope: detail.slope || DEFAULT_SLOPE };
  const setTo = (length, slope) => [{ ...rules, landingLength: length }, { ...detail, slope, fill: false }];
  const found = [];
  for (const n of steps != null ? [steps] : countsFor(heightCm, rules)) {
    const middle = (heightCm / n) * 0.99; // landings take a little of the height
    const risers = new Set([lo, hi, ...[-1, 0, 1].map((k) => clean(Math.min(hi, Math.max(lo, roundStep(middle, rules.roundTo) + k * rules.roundTo))))]);
    for (const riser of risers) {
      // at a given riser the rise is n x riser + slope x (a x length + b), so two samples say it all
      const riseAt = (length) => buildStair({ steps: n, riser, tread: 0 }, ...setTo(length, 1))?.slopeRise;
      const [r2, r3] = [riseAt(200), riseAt(300)];
      if (r2 == null || (r2 === 0 && r3 === 0)) continue;
      const a = (r3 - r2) / 100;
      const turned = (detail.turns ?? []).slice(0, 60).some((t) => t && t !== "straight");
      for (let length = Math.max(100, turned ? Math.ceil(detail.width / 5) * 5 : 0); length <= 300; length += 5) {
        for (let t = 10; t <= 20; t++) {
          const off = Math.abs(n * riser + (t / 10) * (r2 + a * (length - 200)) - heightCm);
          if (off > 0.5) continue;
          found.push({ length, slope: t / 10, steps: n, score: Math.abs(length - wanted.length) / 10 + Math.abs(t / 10 - wanted.slope) * 5 + off * 4 });
        }
      }
    }
  }
  found.sort((x, y) => x.score - y.score);
  let tooLong = null;
  for (const f of found.slice(0, 40)) {
    const stair = generateOptions({ heightCm, steps: f.steps, availableRunCm }, ...setTo(f.length, f.slope)).options[0];
    if (!stair || Math.abs(stair.heightDiff) > 0.5 + EPS) continue;
    const gap = { length: f.length, slope: f.slope, steps: f.steps };
    if (stair.fits) return gap;
    tooLong = tooLong ?? gap;
  }
  return tooLong;
}

/**
 * Stairs that stay under `heightCm` and inside the length, for when a path takes what is left.
 * One per step count, best first: [{ steps, stair, up, length, slope }], where the path climbs `up`
 * cm over `length` cm at `slope` %. With no length to keep to, length and slope are null and the
 * highest stair comes first; otherwise the gentlest path does. `tread` is one set by hand.
 */
export function pathsFor({ heightCm, availableRunCm = null, tread = null }, rules, detail = PLAIN) {
  const lo = clean(ceilStep(rules.minRiser, rules.roundTo));
  const hi = clean(floorStep(rules.maxRiser, rules.roundTo));
  if (lo > hi) return [];
  const plain = { ...detail, fill: false }; // the path takes the spare length, not the landings
  const list = [];
  for (let steps = 1; steps <= Math.min(400, Math.ceil(heightCm / lo) + 12); steps++) {
    const at = (riser) => buildStair({ steps, riser, tread: tread ?? pickTread(steps, riser, availableRunCm, rules, plain), availableRun: availableRunCm }, rules, plain);
    // the tallest riser that still ends under the top; landings may climb a little too
    let stair = null;
    let riser = Math.min(hi, clean(floorStep(heightCm / steps, rules.roundTo)));
    for (let tries = 0; riser >= lo - EPS && tries < 12; tries++) {
      const s = at(riser);
      if (s && s.rise <= heightCm + EPS) {
        stair = s;
        break;
      }
      const over = s ? Math.max(rules.roundTo, ceilStep((s.rise - heightCm) / steps, rules.roundTo)) : rules.roundTo;
      riser = clean(riser - over);
    }
    if (!stair || !stair.fits) continue;
    const up = clean(heightCm - stair.rise);
    const length = availableRunCm == null ? null : clean(Math.max(0, availableRunCm - stair.run));
    const slope = length == null ? null : up < 0.05 ? 0 : length < 1 ? Infinity : (up / length) * 100;
    list.push({ steps, stair, up, length, slope });
  }
  return list.sort((a, b) => (a.slope ?? 0) - (b.slope ?? 0) || a.up - b.up || a.steps - b.steps);
}

/** The option we preselect: fits the run if possible, then closest to target height, then a ~15 cm riser. */
export function bestOption(options) {
  if (options.length === 0) return null;
  const score = (o) => (o.fits ? 0 : 1000) + Math.abs(o.heightDiff) * 2 + Math.abs(o.riser - 15);
  return options.reduce((best, o) => (score(o) < score(best) ? o : best));
}

export const fmtCm = (v) => `${parseFloat(clean(v).toFixed(1))}`;
/** Metres to the centimetre, with the millimetre when there is one. */
export const fmtM = (cm) => (cm / 100).toFixed(3).replace(/0$/, "");
/** Metres to the centimetre, for lengths read at a glance. */
export const fmtM2 = (cm) => (cm / 100).toFixed(2);

/** Shortest run an option can be built in (using the shortest allowed tread). */
export function minRunFor(option, rules, detail = PLAIN) {
  const { min } = treadRange(option.riser, rules);
  return buildStair({ steps: option.steps, riser: option.riser, tread: min }, rules, { ...detail, fill: false }).run;
}

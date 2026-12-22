// The stair along the walk: every flight and landing with where it starts, how long it is and how
// high it is. The one source of levels for the plan, the section, the 3D view and the exports.
// Lengths and levels are in centimetres; level 0 is the very bottom, where the walk begins.

/** Landing keys: 0, 1, 2… between flights, plus "start" and "end". */
export const landingId = (key) => (key === "start" ? "ls" : key === "end" ? "le" : `l${key}`);
export const landingName = (key) => (key === "start" ? "Start landing" : key === "end" ? "End landing" : `Landing ${key + 1}`);

/**
 * @returns [{ id, kind: 'flight'|'landing', key, s0, s1, z0, z1, ... }] in walking order.
 *  flights:  risers, treads: [{ s0, s1, z, top }] — each walking surface, from the flight's foot
 *  landings: turn, length, slope (%), flow (deg from "back down the stair")
 */
export function stairProfile(stair) {
  const out = [];
  let s = 0;
  let z = 0;
  const landing = (key, length, rise, turn) => {
    out.push({ id: landingId(key), kind: "landing", key, s0: s, s1: s + length, z0: z, z1: z + rise, turn, length, slope: stair.slope, flow: stair.flowAt(key) });
    s += length;
    z += rise;
  };
  if (stair.startLength > 0) landing("start", stair.startLength, stair.startRise, "straight");
  stair.flights.forEach((risers, i) => {
    const treads = [];
    let u = 0;
    for (let k = 1; k <= risers; k++) {
      const depth = k < risers ? stair.tread : stair.topTread;
      if (depth > 0) treads.push({ s0: u, s1: u + depth, z: z + k * stair.riser, top: k === risers });
      u += depth;
    }
    out.push({ id: `f${i}`, kind: "flight", key: i, s0: s, s1: s + u, z0: z, z1: z + risers * stair.riser, risers, treads, length: u });
    s += u;
    z += risers * stair.riser;
    if (i < stair.flights.length - 1) landing(i, stair.landingLengths[i], stair.landingRises[i], stair.turns[i]);
  });
  if (stair.endLength > 0) landing("end", stair.endLength, stair.endRise, "straight");
  return out;
}

/** The section's outline along the walk: [{ x, y }], risers included. */
export function profileLine(profile) {
  const pts = [{ x: profile[0].s0, y: profile[0].z0 }];
  const to = (x, y) => {
    const p = pts[pts.length - 1];
    if (Math.abs(p.x - x) > 1e-6 || Math.abs(p.y - y) > 1e-6) pts.push({ x, y });
  };
  for (const p of profile) {
    if (p.kind === "landing") {
      to(p.s1, p.z1);
      continue;
    }
    for (const t of p.treads) {
      to(p.s0 + t.s0, t.z);
      to(p.s0 + t.s1, t.z);
    }
    to(p.s1, p.z1);
  }
  return pts;
}

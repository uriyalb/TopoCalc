// Assembles the files a user downloads from the Stairs tool.
import { toDxf, safeBlockName } from "./dxfR12";
import { toSvg } from "./stairSvg";

const GAP = 200; // cm between the plan and the section

/** Short code for the stair, used in block and file names: 9R-16.7-28-W120[-LU]. */
export function stairCode(stair, width, turns = []) {
  const t = turns
    .slice(0, stair.landings)
    .map((x) => ({ straight: "S", left: "L", right: "R", uleft: "UL", uright: "UR" })[x] ?? "S")
    .join("");
  const tPart = /[^S]/.test(t) ? `-${t}` : "";
  return `${stair.steps}R-${stair.riser}-${stair.tread}-W${Math.round(width)}${tPart}`;
}

/** Lay the chosen drawings out side by side: plan first, section to its right, bottoms aligned. */
function layout(drawing, include) {
  const parts = [];
  if (include !== "section") parts.push({ key: "PLAN", ...drawing.plan, offset: { x: 0, y: 0 } });
  if (include !== "plan") {
    const s = drawing.section;
    const offset =
      include === "both"
        ? { x: drawing.plan.bounds.maxX - s.bounds.minX + GAP, y: drawing.plan.bounds.minY - s.bounds.minY }
        : { x: 0, y: 0 };
    parts.push({ key: "SECTION", ...s, offset });
  }
  return parts;
}

export function exportDxf(drawing, { include = "both", units = "m", code, scale = 50 }) {
  const blocks = layout(drawing, include).map((p) => ({
    name: safeBlockName(`${p.key}_${code}`), // R12 keeps block names to 31 characters
    prims: p.prims,
    insertAt: p.offset,
  }));
  return toDxf(blocks, { units, scale });
}

export function exportSvg(drawing, { include = "both", scale = 50 }) {
  return toSvg(
    layout(drawing, include).map((p) => ({ name: p.key, prims: p.prims, bounds: p.bounds, offset: p.offset })),
    { scale }
  );
}

export const exportFileName = (code, include, ext) => `stair_${code.toLowerCase()}_${include}.${ext}`;

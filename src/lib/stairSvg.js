// Layered drawings → SVG at a paper scale, for Illustrator.
// One named group per layer (same names as the DXF), millimetres on paper, true line weights.

const WEIGHTS = {
  "STAIR-OUTLINE": 0.35,
  "STAIR-RISERS": 0.18,
  "STAIR-WALKLINE": 0.18,
  "STAIR-NUMBERS": 0.13,
  "STAIR-LEVELS": 0.18,
  "STAIR-TEXT": 0.18,
  "STAIR-DIM": 0.13,
  "STAIR-SECTION": 0.35,
  "STAIR-HIDDEN": 0.18,
  "STAIR-SLOPE": 0.18,
};
const COLOURS = { "STAIR-WALKLINE": "#c00", "STAIR-SLOPE": "#0369a1" }; // red walking line, blue water
const DASHES = { "STAIR-HIDDEN": "2.5 1.25" }; // mm on paper
const ORDER = ["STAIR-SECTION", "STAIR-HIDDEN", "STAIR-OUTLINE", "STAIR-RISERS", "STAIR-WALKLINE", "STAIR-NUMBERS", "STAIR-SLOPE", "STAIR-LEVELS", "STAIR-TEXT", "STAIR-DIM"];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const r3 = (v) => Math.round(v * 1000) / 1000;

/**
 * @param drawings [{ name, prims, bounds, offset: {x,y} }] — cm, laid out side by side by the caller
 * @param scale    50 for 1:50
 */
export function toSvg(drawings, { scale = 50, margin = 10 } = {}) {
  const k = 10 / scale; // cm in the drawing -> mm on paper
  const all = drawings.map((d) => ({
    minX: d.bounds.minX + d.offset.x,
    maxX: d.bounds.maxX + d.offset.x,
    minY: d.bounds.minY + d.offset.y,
    maxY: d.bounds.maxY + d.offset.y,
  }));
  const b = {
    minX: Math.min(...all.map((a) => a.minX)),
    maxX: Math.max(...all.map((a) => a.maxX)),
    minY: Math.min(...all.map((a) => a.minY)),
    maxY: Math.max(...all.map((a) => a.maxY)),
  };
  const W = r3((b.maxX - b.minX) * k + 2 * margin);
  const H = r3((b.maxY - b.minY) * k + 2 * margin);
  const X = (x) => r3((x - b.minX) * k + margin);
  const Y = (y) => r3((b.maxY - y) * k + margin); // paper y runs down

  const byLayer = {};
  for (const d of drawings) {
    for (const p of d.prims) {
      const o = d.offset;
      const ink = COLOURS[p.layer] ?? "#000";
      const tx = (q) => ({ x: X(q.x + o.x), y: Y(q.y + o.y) });
      let el = "";
      if (p.t === "line") {
        const a = tx(p.a);
        const c = tx(p.b);
        el = `<line x1="${a.x}" y1="${a.y}" x2="${c.x}" y2="${c.y}"/>`;
      } else if (p.t === "poly") {
        const pts = p.pts.map((q) => tx(q)).map((q) => `${q.x},${q.y}`).join(" ");
        el = p.closed ? `<polygon points="${pts}"/>` : `<polyline points="${pts}"/>`;
      } else if (p.t === "circle") {
        const c = tx(p.c);
        el = `<circle cx="${c.x}" cy="${c.y}" r="${r3(p.r * k)}" fill="${ink}"/>`;
      } else if (p.t === "solid") {
        const pts = p.pts.map((q) => tx(q)).map((q) => `${q.x},${q.y}`).join(" ");
        el = `<polygon points="${pts}" fill="${ink}" stroke="none"/>`;
      } else if (p.t === "text") {
        const c = tx(p.p);
        const size = r3(p.h * k);
        const anchor = p.align === "left" ? "start" : p.align === "right" ? "end" : "middle";
        const dy = p.valign === "middle" ? 0.35 : p.valign === "top" ? 0.8 : 0;
        const rot = p.rot ? ` transform="rotate(${r3(-p.rot)} ${c.x} ${c.y})"` : "";
        el = `<text x="${c.x}" y="${r3(c.y + dy * size)}" font-size="${size}" text-anchor="${anchor}"${rot}>${esc(p.text)}</text>`;
      }
      (byLayer[p.layer] ??= []).push(el);
    }
  }

  const groups = ORDER.filter((l) => byLayer[l])
    .concat(Object.keys(byLayer).filter((l) => !ORDER.includes(l)))
    .map((l) => {
      const sw = WEIGHTS[l] ?? 0.18;
      const colour = COLOURS[l] ?? "#000";
      const dash = DASHES[l] ? ` stroke-dasharray="${DASHES[l]}"` : "";
      return `  <g id="${l}" fill="none" stroke="${colour}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round"${dash}>\n    ${byLayer[l].join("\n    ")}\n  </g>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}">
  <style>text { font-family: Arial, Helvetica, sans-serif; fill: #000; stroke: none; }</style>
${groups}
</svg>
`;
}

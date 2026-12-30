// A small DXF R12 (AC1009) writer for layered line drawings, wrapped in named blocks.
// R12 is the most widely read DXF flavour: every AutoCAD, Rhino, Vectorworks and Illustrator opens it.
// Primitives come from lib/stairPlan.js and are in centimetres; `units` scales them on the way out.

const UNIT_FACTOR = { m: 0.01, cm: 1, mm: 10 };

// AutoCAD colour index per layer
const LAYER_COLORS = {
  "STAIR-OUTLINE": 7,
  "STAIR-RISERS": 8,
  "STAIR-WALKLINE": 1,
  "STAIR-NUMBERS": 8,
  "STAIR-LEVELS": 5,
  "STAIR-TEXT": 7,
  "STAIR-DIM": 3,
  "STAIR-SECTION": 7,
  "STAIR-HIDDEN": 8,
  "STAIR-SLOPE": 4,
};
const LAYER_LTYPES = { "STAIR-HIDDEN": "DASHED" };

const HALIGN = { left: 0, center: 1, right: 2 };
const VALIGN = { baseline: 0, bottom: 1, middle: 2, top: 3 };

/** Block names in R12 hold only letters, digits and - _ $, at most 31 of them. */
export const safeBlockName = (name) => name.replace(/[^A-Za-z0-9_$-]/g, "_").toUpperCase().slice(0, 31);

/** R12 text is read in the drawing's code page: keep it to plain ASCII. */
const asciiText = (t) =>
  String(t)
    .replace(/[−–—]/g, "-")
    .replace(/×/g, "x")
    .replace(/[^\x20-\x7e]/g, "?");

/**
 * Write the drawing as DXF R12 laid out the way AutoCAD itself writes one: a header, every
 * symbol table AutoCAD expects (viewport, line types, layers, text style, views, UCS, app ids,
 * dimension style), the model and paper space blocks, and a handle on every object.
 *
 * @param blocks  [{ name, prims, insertAt: {x,y} }] — prims in cm, insertAt in cm
 * @param units   'm' | 'cm' | 'mm'
 */
export function toDxf(blocks, { units = "m", scale = 50 } = {}) {
  const f = UNIT_FACTOR[units] ?? 0.01;
  const out = [];
  // Group codes 60-99 and 170-179 hold integers; 10-59 and 140-149 hold reals.
  const isInt = (code) => (code >= 60 && code <= 99) || (code >= 170 && code <= 179);
  const num = (code, v) => {
    if (isInt(code)) return String(Math.round(v));
    const r = Math.round((Number.isFinite(v) ? v : 0) * 1e6) / 1e6;
    return Number.isInteger(r) ? r.toFixed(1) : String(r);
  };
  const g = (code, value) => out.push(String(code), typeof value === "number" ? num(code, value) : String(value));
  const pt = (code, p) => {
    g(code, p.x * f);
    g(code + 10, p.y * f);
    g(code + 20, 0);
  };
  let nextHandle = 0x20;
  const handle = (code = 5) => g(code, (nextHandle++).toString(16).toUpperCase());

  // Extents of the whole file, for the header and the opening view
  const ext = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const b of blocks) {
    for (const p of b.prims) {
      const pts = p.t === "line" ? [p.a, p.b] : p.t === "circle" ? [p.c] : p.t === "text" ? [p.p] : p.pts;
      for (const q of pts) {
        ext.minX = Math.min(ext.minX, q.x + b.insertAt.x);
        ext.maxX = Math.max(ext.maxX, q.x + b.insertAt.x);
        ext.minY = Math.min(ext.minY, q.y + b.insertAt.y);
        ext.maxY = Math.max(ext.maxY, q.y + b.insertAt.y);
      }
    }
  }
  if (!Number.isFinite(ext.minX)) Object.assign(ext, { minX: 0, minY: 0, maxX: 100, maxY: 100 });

  // ---- TABLES ----
  const layers = [...new Set(blocks.flatMap((b) => b.prims.map((p) => p.layer)))];
  const table = (name, count, entries) => {
    g(0, "TABLE");
    g(2, name);
    g(70, count);
    entries();
    g(0, "ENDTAB");
  };
  g(0, "SECTION");
  g(2, "TABLES");
  table("VPORT", 1, () => {
    const w = (ext.maxX - ext.minX) * f;
    const h = (ext.maxY - ext.minY) * f;
    const aspect = 1.6;
    g(0, "VPORT");
    handle();
    g(2, "*ACTIVE");
    g(70, 0);
    g(10, 0);
    g(20, 0);
    g(11, 1);
    g(21, 1);
    g(12, ((ext.minX + ext.maxX) / 2) * f);
    g(22, ((ext.minY + ext.maxY) / 2) * f);
    g(13, 0);
    g(23, 0);
    g(14, 1);
    g(24, 1);
    g(15, 0);
    g(25, 0);
    g(16, 0);
    g(26, 0);
    g(36, 1);
    g(17, 0);
    g(27, 0);
    g(37, 0);
    g(40, Math.max(h, w / aspect, 1e-3) * 1.15); // view height: the whole drawing, with a margin
    g(41, aspect);
    g(42, 50);
    g(43, 0);
    g(44, 0);
    g(50, 0);
    g(51, 0);
    g(71, 0);
    g(72, 1000);
    g(73, 1);
    g(74, 3);
    g(75, 0);
    g(76, 0);
    g(77, 0);
    g(78, 0);
  });
  table("LTYPE", 2, () => {
    g(0, "LTYPE");
    handle();
    g(2, "CONTINUOUS");
    g(70, 0);
    g(3, "Solid line");
    g(72, 65);
    g(73, 0);
    g(40, 0);
    // hidden lines: 2.5 mm dashes and 1.25 mm gaps on paper at the drawing's scale
    const dash = 0.25 * scale * f;
    const gap = 0.125 * scale * f;
    g(0, "LTYPE");
    handle();
    g(2, "DASHED");
    g(70, 0);
    g(3, "Dashed __ __ __");
    g(72, 65);
    g(73, 2);
    g(40, dash + gap);
    g(49, dash);
    g(49, -gap);
  });
  table("LAYER", layers.length + 1, () => {
    for (const name of ["0", ...layers]) {
      g(0, "LAYER");
      handle();
      g(2, name);
      g(70, 0);
      g(62, LAYER_COLORS[name] ?? 7);
      g(6, LAYER_LTYPES[name] ?? "CONTINUOUS");
    }
  });
  table("STYLE", 1, () => {
    g(0, "STYLE");
    handle();
    g(2, "STANDARD");
    g(70, 0);
    g(40, 0);
    g(41, 1);
    g(50, 0);
    g(71, 0);
    g(42, 2.5);
    g(3, "txt");
    g(4, "");
  });
  table("VIEW", 0, () => {});
  table("UCS", 0, () => {});
  table("APPID", 1, () => {
    g(0, "APPID");
    handle();
    g(2, "ACAD");
    g(70, 0);
  });
  table("DIMSTYLE", 1, () => {
    g(0, "DIMSTYLE");
    handle(105); // R12 dimension styles keep their handle in 105
    g(2, "STANDARD");
    g(70, 0);
    for (const c of [3, 4, 5, 6, 7]) g(c, "");
    // AutoCAD's own defaults for an empty drawing
    [
      [40, 1],
      [41, 2.5],
      [42, 0.625],
      [43, 3.75],
      [44, 1.25],
      [45, 0],
      [46, 0],
      [47, 0],
      [48, 0],
      [140, 2.5],
      [141, 2.5],
      [142, 0],
      [143, 0.03937007874],
      [144, 1],
      [145, 0],
      [146, 1],
      [147, 0.625],
      [71, 0],
      [72, 0],
      [73, 0],
      [74, 0],
      [75, 0],
      [76, 0],
      [77, 1],
      [78, 8],
      [170, 0],
      [171, 3],
      [172, 1],
      [173, 0],
      [174, 0],
      [175, 0],
      [176, 0],
      [177, 0],
      [178, 0],
    ].forEach(([c, v]) => g(c, v));
  });
  g(0, "ENDSEC");

  const entity = (p) => {
    if (p.t === "line") {
      g(0, "LINE");
      handle();
      g(8, p.layer);
      pt(10, p.a);
      pt(11, p.b);
    } else if (p.t === "poly") {
      g(0, "POLYLINE");
      handle();
      g(8, p.layer);
      g(66, 1);
      pt(10, { x: 0, y: 0 });
      g(70, p.closed ? 1 : 0);
      for (const q of p.pts) {
        g(0, "VERTEX");
        handle();
        g(8, p.layer);
        pt(10, q);
      }
      g(0, "SEQEND");
      handle();
      g(8, p.layer);
    } else if (p.t === "circle") {
      g(0, "CIRCLE");
      handle();
      g(8, p.layer);
      pt(10, p.c);
      g(40, p.r * f);
    } else if (p.t === "solid") {
      const [a, b, c, d = p.pts[2]] = p.pts;
      g(0, "SOLID");
      handle();
      g(8, p.layer);
      pt(10, a);
      pt(11, b);
      pt(12, c);
      pt(13, d);
    } else if (p.t === "text") {
      const h = HALIGN[p.align] ?? 1;
      const v = VALIGN[p.valign] ?? 2;
      g(0, "TEXT");
      handle();
      g(8, p.layer);
      pt(10, p.p);
      g(40, p.h * f);
      g(1, asciiText(p.text));
      if (p.rot) g(50, p.rot);
      g(7, "STANDARD");
      if (h !== 0 || v !== 0) {
        g(72, h);
        pt(11, p.p);
        g(73, v);
      }
    }
  };

  // ---- BLOCKS: model and paper space, then one block per drawing ----
  g(0, "SECTION");
  g(2, "BLOCKS");
  const block = (name, prims) => {
    g(0, "BLOCK");
    handle();
    g(8, "0");
    g(2, name);
    g(70, 0);
    pt(10, { x: 0, y: 0 });
    g(3, name);
    g(1, "");
    prims.forEach(entity);
    g(0, "ENDBLK");
    handle();
    g(8, "0");
  };
  block("$MODEL_SPACE", []);
  block("$PAPER_SPACE", []);
  for (const b of blocks) block(b.name, b.prims);
  g(0, "ENDSEC");

  // ---- ENTITIES: one insert per block ----
  g(0, "SECTION");
  g(2, "ENTITIES");
  for (const b of blocks) {
    g(0, "INSERT");
    handle();
    g(8, "0");
    g(2, b.name);
    pt(10, b.insertAt);
  }
  g(0, "ENDSEC");
  g(0, "EOF");

  // ---- HEADER, written last so it knows the next free handle, then put first ----
  const rest = out.splice(0, out.length);
  g(0, "SECTION");
  g(2, "HEADER");
  g(9, "$ACADVER");
  g(1, "AC1009");
  g(9, "$DWGCODEPAGE");
  g(3, "ANSI_1252");
  g(9, "$INSBASE");
  pt(10, { x: 0, y: 0 });
  g(9, "$EXTMIN");
  pt(10, { x: ext.minX, y: ext.minY });
  g(9, "$EXTMAX");
  pt(10, { x: ext.maxX, y: ext.maxY });
  g(9, "$LIMMIN");
  g(10, ext.minX * f);
  g(20, ext.minY * f);
  g(9, "$LIMMAX");
  g(10, ext.maxX * f);
  g(20, ext.maxY * f);
  g(9, "$TEXTSTYLE");
  g(7, "STANDARD");
  g(9, "$CLAYER");
  g(8, "0");
  g(9, "$LUNITS");
  g(70, 2);
  g(9, "$LUPREC");
  g(70, units === "mm" ? 0 : units === "cm" ? 1 : 3);
  g(9, "$TILEMODE");
  g(70, 1);
  g(9, "$HANDLING");
  g(70, 1);
  g(9, "$HANDSEED");
  g(5, (nextHandle + 16).toString(16).toUpperCase());
  g(0, "ENDSEC");
  out.push(...rest);
  return out.join("\r\n") + "\r\n";
}

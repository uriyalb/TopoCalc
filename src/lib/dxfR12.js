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
};

const HALIGN = { left: 0, center: 1, right: 2 };
const VALIGN = { baseline: 0, bottom: 1, middle: 2, top: 3 };

/** Block names may only hold letters, digits and - _ $ */
export const safeBlockName = (name) => name.replace(/[^A-Za-z0-9_$-]/g, "_").toUpperCase();

/**
 * @param blocks  [{ name, prims, insertAt: {x,y} }] — prims in cm, insertAt in cm
 * @param units   'm' | 'cm' | 'mm'
 */
export function toDxf(blocks, { units = "m" } = {}) {
  const f = UNIT_FACTOR[units] ?? 0.01;
  const out = [];
  // Group codes 60-99 hold integers; 10-59 hold reals.
  const g = (code, value) => out.push(String(code), typeof value === "number" ? num(code, value) : String(value));
  const num = (code, v) => {
    if (code >= 60 && code <= 99) return String(Math.round(v));
    const r = Math.round(v * 1e6) / 1e6;
    return Number.isInteger(r) ? r.toFixed(1) : String(r);
  };
  const pt = (code, p) => {
    g(code, p.x * f);
    g(code + 10, p.y * f);
    g(code + 20, 0);
  };

  // Extents of the whole file, for the header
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
  if (!Number.isFinite(ext.minX)) Object.assign(ext, { minX: 0, minY: 0, maxX: 1, maxY: 1 });

  // HEADER
  g(0, "SECTION");
  g(2, "HEADER");
  g(9, "$ACADVER");
  g(1, "AC1009");
  g(9, "$INSBASE");
  pt(10, { x: 0, y: 0 });
  g(9, "$EXTMIN");
  pt(10, { x: ext.minX, y: ext.minY });
  g(9, "$EXTMAX");
  pt(10, { x: ext.maxX, y: ext.maxY });
  g(0, "ENDSEC");

  // TABLES: line type, layers, text style
  const layers = [...new Set(blocks.flatMap((b) => b.prims.map((p) => p.layer)))];
  g(0, "SECTION");
  g(2, "TABLES");
  g(0, "TABLE");
  g(2, "LTYPE");
  g(70, 1);
  g(0, "LTYPE");
  g(2, "CONTINUOUS");
  g(70, 0);
  g(3, "Solid line");
  g(72, 65);
  g(73, 0);
  g(40, 0);
  g(0, "ENDTAB");
  g(0, "TABLE");
  g(2, "LAYER");
  g(70, layers.length + 1);
  for (const name of ["0", ...layers]) {
    g(0, "LAYER");
    g(2, name);
    g(70, 0);
    g(62, LAYER_COLORS[name] ?? 7);
    g(6, "CONTINUOUS");
  }
  g(0, "ENDTAB");
  g(0, "TABLE");
  g(2, "STYLE");
  g(70, 1);
  g(0, "STYLE");
  g(2, "STANDARD");
  g(70, 0);
  g(40, 0);
  g(41, 1);
  g(50, 0);
  g(71, 0);
  g(42, 2.5);
  g(3, "txt");
  g(4, "");
  g(0, "ENDTAB");
  g(0, "ENDSEC");

  const entity = (p) => {
    if (p.t === "line") {
      g(0, "LINE");
      g(8, p.layer);
      pt(10, p.a);
      pt(11, p.b);
    } else if (p.t === "poly") {
      g(0, "POLYLINE");
      g(8, p.layer);
      g(66, 1);
      g(70, p.closed ? 1 : 0);
      pt(10, { x: 0, y: 0 });
      for (const q of p.pts) {
        g(0, "VERTEX");
        g(8, p.layer);
        pt(10, q);
      }
      g(0, "SEQEND");
      g(8, p.layer);
    } else if (p.t === "circle") {
      g(0, "CIRCLE");
      g(8, p.layer);
      pt(10, p.c);
      g(40, p.r * f);
    } else if (p.t === "solid") {
      const [a, b, c, d = p.pts[2]] = p.pts;
      g(0, "SOLID");
      g(8, p.layer);
      pt(10, a);
      pt(11, b);
      pt(12, c);
      pt(13, d);
    } else if (p.t === "text") {
      const h = HALIGN[p.align] ?? 1;
      const v = VALIGN[p.valign] ?? 2;
      g(0, "TEXT");
      g(8, p.layer);
      pt(10, p.p);
      g(40, p.h * f);
      g(1, p.text);
      if (p.rot) g(50, p.rot);
      g(7, "STANDARD");
      if (h !== 0 || v !== 0) {
        g(72, h);
        pt(11, p.p);
        g(73, v);
      }
    }
  };

  // BLOCKS: one per drawing, base point at its origin
  g(0, "SECTION");
  g(2, "BLOCKS");
  for (const b of blocks) {
    g(0, "BLOCK");
    g(8, "0");
    g(2, b.name);
    g(70, 0);
    pt(10, { x: 0, y: 0 });
    g(3, b.name);
    b.prims.forEach(entity);
    g(0, "ENDBLK");
    g(8, "0");
  }
  g(0, "ENDSEC");

  // ENTITIES: one insert per block
  g(0, "SECTION");
  g(2, "ENTITIES");
  for (const b of blocks) {
    g(0, "INSERT");
    g(8, "0");
    g(2, b.name);
    pt(10, b.insertAt);
  }
  g(0, "ENDSEC");
  g(0, "EOF");
  return out.join("\r\n") + "\r\n";
}

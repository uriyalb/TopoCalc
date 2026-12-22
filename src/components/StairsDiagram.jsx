import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { fmtCm, fmtM2 } from "@/lib/stairs";
import { fmtLevel } from "@/lib/stairPlan";
import { landingName, profileLine } from "@/lib/stairProfile";
import { LandingCard, FlightCard, placeCard, useMeasure } from "@/components/StairsLandingCard";
import { Chip, LevelEdit, Tap, chipWidth } from "@/components/StairsSpots";
import { FlowArrow, LengthHandle, flowText } from "@/components/StairsHandles";

const PERSON_CM = 175;
const HL = "#c026d3"; // highlight colour for the term being explained
const dim = (on) => ({ stroke: on ? HL : "#000", strokeWidth: on ? 4 : 2 });

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(null);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width ?? 600, width != null];
}

// Blocky figure, 175 cm tall, feet centred on (x, y). `s` is px per cm.
function Person({ x, y, s, ghost = false }) {
  const fill = ghost ? "none" : "#000";
  const props = { fill, stroke: "#000", strokeWidth: ghost ? 1.5 : 0, strokeDasharray: ghost ? "3 3" : undefined, shapeRendering: "crispEdges" };
  const r = (cx, cy, w, h) => <rect x={x + cx * s} y={y - (cy + h) * s} width={w * s} height={h * s} {...props} />;
  return (
    <g>
      {r(-11, 151, 22, 24)}
      {r(-4, 145, 8, 6)}
      {r(-20, 85, 40, 60)}
      {r(-30, 90, 8, 52)}
      {r(22, 90, 8, 52)}
      {r(-18, 0, 15, 85)}
      {r(3, 0, 15, 85)}
    </g>
  );
}

const Label = ({ x, y, children, anchor = "middle", color = "#000", size = 11 }) => (
  <text
    x={x}
    y={y}
    textAnchor={anchor}
    fontSize={size}
    fontWeight="900"
    fill={color}
    stroke="#f7fee7"
    strokeWidth="3"
    paintOrder="stroke"
    pointerEvents="none"
    style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}
  >
    {children}
  </text>
);

/** The "+" that adds a landing at one end. */
function AddEnd({ x, y, w, end, onAdd }) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={`Add a landing at the ${end}`}
      className="group cursor-pointer outline-none"
      data-add={end}
      onClick={(e) => {
        e.stopPropagation();
        onAdd(end);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.preventDefault();
        onAdd(end);
      }}
    >
      <title>{`Add a landing at the ${end}`}</title>
      <rect x={x - 22} y={y - 18} width="44" height="36" fill="transparent" />
      <rect x={x - w / 2} y={y - 11} width={w} height="22" fill="#f7fee7" stroke="#000" strokeWidth="2" strokeDasharray="6 4" className="transition-colors duration-200 group-hover:fill-lime-300 group-focus-visible:fill-lime-300" />
      <path d={`M ${x - 6} ${y} H ${x + 6} M ${x} ${y - 6} V ${y + 6}`} stroke="#000" strokeWidth="3" />
    </g>
  );
}

/**
 * Side section of the whole stair, drawn to scale with a 1.75 m figure. `flip` draws it climbing
 * to the left. `editor` says which piece is in hand and what it can change; its handle and card
 * open right on it.
 */
export default function StairsDiagram({ stair, pieces, availableRun, highlight, baseLevel = 0, unfolded = false, flip = false, editor }) {
  const [ref, width, ready] = useWidth(); // a card waits for the real width, to open in the right place
  const [cardRef, cardSize] = useMeasure({ w: 240, h: 80 });
  const { piece: sel, landing, flight: flightEdit, select, tool, spots, goTo } = editor;
  const side = useRef(null);
  const [held, setHeld] = useState(null); // while a handle is dragged: the frame, and the edge kept still
  const selId = sel?.id ?? null;
  useEffect(() => {
    side.current = null;
  }, [selId]);
  const { rise, run } = stair;

  const lead = 95; // lower ground before the walk begins (cm)
  const tail = 110; // upper ground after it ends (cm)
  const multi = pieces.length > 1;
  const adds = editor.addEnds && (stair.startLength === 0 || stair.endLength === 0);
  const pad = { l: 8, r: 54, t: availableRun != null ? 50 : 30, b: multi ? 84 : 58 };
  // One height whatever the stair, so nothing below moves; leaves room for the step close-up
  const height = Math.min(336, Math.max(240, width * 0.55));
  const fitted = () => {
    const spanCm = lead + Math.max(run, availableRun ?? 0) + tail;
    const tallCm = Math.max(rise + PERSON_CM, PERSON_CM) + 25;
    const s = Math.min((width - pad.l - pad.r) / spanCm, (height - pad.t - pad.b) / tallCm);
    const spare = height - pad.t - pad.b - tallCm * s;
    return { s, tallCm: tallCm + spare / 2 / s, offset: (width - pad.l - pad.r - spanCm * s) / 2, shift: 0 };
  };
  const inner = (p) => (p.key === "start" ? p.s1 : p.s0);
  const heldPiece = held && pieces.find((p) => p.id === held.id);
  const frame = heldPiece ? { ...held.frame, shift: held.frame.shift + (held.inner - inner(heldPiece)) * held.frame.s } : fitted();
  const { s, tallCm } = frame;
  const X0 = (cm) => pad.l + frame.offset + frame.shift + (lead + cm) * s;
  const X = flip ? (cm) => width - X0(cm) : X0;
  const Y = (cm) => pad.t + (tallCm - cm) * s;

  const line = profileLine(pieces);
  const endX = Math.max(run, availableRun ?? 0) + tail;
  const groundY = Y(Math.min(0, ...line.map((q) => q.y))) + 14;
  const d = `M ${X(-lead)} ${groundY} L ${X(-lead)} ${Y(0)} ` + line.map((q) => `L ${X(q.x)} ${Y(q.y)}`).join(" ") + ` L ${X(endX)} ${Y(rise)} L ${X(endX)} ${groundY} Z`;

  const over = availableRun != null && run > availableRun + 1e-6;
  const dimY = groundY + 14;
  const totalY = multi ? dimY + 30 : dimY;
  const out = flip ? -1 : 1; // the side the rise is dimensioned on
  const dimX = X(endX) + 16 * out;
  const tick = 5;
  const span = (a, b) => ({ x0: Math.min(X(a), X(b)), x1: Math.max(X(a), X(b)) });
  const landings = pieces.filter((p) => p.kind === "landing");
  const flights = pieces.filter((p) => p.kind === "flight");

  // The handle on the outer edge of the landing in hand
  let grip = null;
  if (sel?.kind === "landing" && tool !== "flow" && tool !== "turn" && landing) {
    const start = sel.key === "start";
    grip = { x: X(start ? sel.s0 : sel.s1), y: Y(start ? sel.z0 : sel.z1), dir: { x: out * (start ? -1 : 1), y: 0 } };
  }

  // The card of the piece in hand: above it if it can, off the steps
  let card = null;
  if (sel) {
    const target = { ...span(sel.s0, sel.s1), y0: Y(sel.z1) - 14, y1: Y(sel.z0) + 14 };
    const at = pieces.indexOf(sel);
    const obstacles = [
      ...flights.filter((f) => f !== sel).map((f) => ({ ...span(f.s0, f.s1), y0: Y(f.z1) - 4, y1: groundY, weight: Math.abs(pieces.indexOf(f) - at) === 1 ? 4 : 1 })),
      { ...span(-lead, 0), y0: Y(PERSON_CM), y1: Y(0), weight: 0.5 },
      { ...span(run, run + tail), y0: Y(rise + PERSON_CM), y1: Y(rise), weight: 0.5 },
    ];
    if (grip) obstacles.push({ x0: grip.x - 24, x1: grip.x + 24, y0: grip.y - 24, y1: grip.y + 24, weight: 20 });
    // on a phone the section is too small to float a card in: it sits right under the drawing
    card = width < 560 ? { x: null, y: null } : (held?.card ?? placeCard(target, obstacles, { w: width, h: height }, cardSize, side.current));
    side.current = card.side;
  }
  const docked = card && card.x == null;
  const level = (z) => fmtLevel(baseLevel + z);

  // The two levels, over the heads of the figures, where the drawing is always empty
  const over175 = (cm, z, text) => ({
    x: Math.max(chipWidth(text, true) / 2 + 4, Math.min(width - chipWidth(text, true) / 2 - 4, X(cm))),
    y: Math.max(availableRun != null ? 48 : unfolded && cm < 0 ? 38 : 26, Y(z + PERSON_CM) - 16),
  });
  const levelChips = [
    { id: "bottom", text: level(0), ...over175(-lead / 2, 0, level(0)) },
    { id: "top", text: level(rise), ...over175(run + tail / 2, rise, level(rise)) },
  ];
  const openLevel = levelChips.find((c) => c.id === spots.open);

  let cardEl = null;
  if (ready && sel && landing)
    cardEl = (
      <LandingCard key={`card-${sel.id}`} ref={cardRef} x={card.x} y={card.y} title={landingName(sel.key)} level={level(sel.z0)} edit={landing} canTurn={false} flowRot={flip ? 0 : 180} faded={Boolean(held)} onClose={() => select(null)} />
    );
  else if (ready && sel && flightEdit)
    cardEl = <FlightCard key={`card-${sel.id}`} ref={cardRef} x={card.x} y={card.y} title={`Flight ${sel.key + 1}`} level={`${level(sel.z0)} → ${level(sel.z1)}`} edit={flightEdit} onClose={() => select(null)} />;

  return (
    <div className="grid min-w-0 gap-2">
      <div ref={ref} className="relative w-full min-w-0 bg-lime-50 border-4 border-black shadow-[4px_4px_0px_#000] overflow-hidden" onClick={() => {
        if (sel) select(null);
        spots.onClose();
      }}>
        <svg width={width} height={height} className="block max-w-full" role="img" aria-label={`Section of a stair with ${stair.steps} steps`}>
          <defs>
            <pattern id="stair-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="8" height="8" fill="#84cc16" />
              <rect width="3" height="8" fill="#65a30d" />
            </pattern>
          </defs>

          <path d={d} fill="url(#stair-hatch)" stroke="#000" strokeWidth="3" strokeLinejoin="miter" />

          {landings.map((l) => {
            const on = sel === l;
            return on || highlight === "landing" || highlight === l.id ? (
              <line key={`hl-${l.id}`} x1={X(l.s0)} y1={Y(l.z0)} x2={X(l.s1)} y2={Y(l.z1)} stroke={on ? "#000" : HL} strokeWidth={on ? 8 : 6} />
            ) : null;
          })}
          {flights.map((f) => {
            const pts = profileLine([f]);
            const show = (list, key) => <polyline key={key} points={list.map((q) => `${X(q.x)},${Y(q.y)}`).join(" ")} fill="none" stroke={sel === f ? "#000" : HL} strokeWidth="6" strokeLinejoin="miter" />;
            if (sel === f || highlight === f.id) return show(pts, `hl-${f.id}`);
            if (highlight === "toptread" && stair.topTread > 0) return show([{ x: f.s1 - stair.topTread, y: f.z1 }, { x: f.s1, y: f.z1 }], `hl-${f.id}`);
            return null;
          })}

          {/* tap a landing (or, in detail, a flight) to change it */}
          {pieces
            .filter((p) => p.kind === "landing" || editor.canPickFlight)
            .map((p) => {
              const b = span(p.s0, p.s1);
              const top = Y(p.z1) - 22;
              return (
                <rect
                  key={`hit-${p.id}`}
                  x={b.x0}
                  y={top}
                  width={b.x1 - b.x0}
                  height={Math.max(30, groundY - top)}
                  fill={sel === p ? "#bef264" : "transparent"}
                  fillOpacity={sel === p ? 0.35 : 0}
                  className="cursor-pointer"
                  data-piece={p.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    select(sel === p ? null : p.id);
                  }}
                >
                  <title>{p.kind === "landing" ? landingName(p.key) : `Flight ${p.key + 1}`}</title>
                </rect>
              );
            })}

          {/* Level on each landing, where the flight below arrives */}
          {landings
            .filter((l) => l !== sel)
            .map((l) => {
              const mid = (l.s0 + l.s1) / 2;
              const lx = X(mid);
              const ly = Y((l.z0 + l.z1) / 2);
              const colour = highlight === l.id ? HL : "#000";
              return (
                <g key={`lv-${l.id}`} pointerEvents="none">
                  <path d={`M ${lx - 4} ${ly - 9} L ${lx + 4} ${ly - 9} L ${lx} ${ly - 3} Z`} fill={colour} />
                  <Label x={lx} y={ly - 13} size={10} color={colour}>
                    {level(l.z0)}
                  </Label>
                </g>
              );
            })}
          {/* Its fall along the walk, on the body under it. The angle itself is turned on the plan. */}
          {stair.slope > 0 &&
            landings.map((l) => {
              const along = Math.cos((l.flow * Math.PI) / 180);
              const px = (l.s1 - l.s0) * s;
              if (px < 34) return null;
              const sideways = Math.abs(along) < 0.05;
              const x = X((l.s0 + l.s1) / 2);
              const y = Math.min(groundY - 4, Y(Math.min(l.z0, l.z1)) + 20);
              const w = Math.min(px - 6, px >= 84 ? 78 : 34);
              return (
                <g key={`fl-${l.id}`}>
                  <rect x={x - w / 2} y={y - 10} width={w} height="20" fill="#f0f9ff" pointerEvents="none" />
                  {sideways ? (
                    <circle cx={px >= 84 ? x - 22 : x} cy={y} r="5" fill="none" stroke="#0369a1" strokeWidth="3" pointerEvents="none" />
                  ) : (
                    <FlowArrow
                      x={px >= 84 ? x - 20 : x}
                      y={y}
                      deg={along > 0 === !flip ? 180 : 0}
                      size={11}
                      hit={28}
                      label={`${landingName(l.key)}: water runs ${flowText(l.flow).toLowerCase()}`}
                      onPick={(e) => {
                        e.stopPropagation();
                        select(l.id, "flow");
                      }}
                    />
                  )}
                  {px >= 84 && (
                    <text x={x + 16} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="900" fill="#0369a1" pointerEvents="none">
                      {stair.slope}%
                    </text>
                  )}
                </g>
              );
            })}

          {/* Scale figures: one at the bottom, a ghost at the top */}
          <g pointerEvents="none">
            <Person x={X(-lead / 2)} y={Y(0)} s={s} />
            <Person x={X(run + tail / 2)} y={Y(rise)} s={s} ghost />
          </g>

          {/* Available run limit */}
          {availableRun != null && (
            <g pointerEvents="none">
              <line x1={X(availableRun)} y1="8" x2={X(availableRun)} y2={groundY} stroke={over ? "#dc2626" : "#000"} strokeWidth="2" strokeDasharray="6 5" />
              <Label x={X(availableRun) - 6 * out} y="18" anchor={flip ? "start" : "end"} color={over ? "#dc2626" : "#000"} size={10}>
                Max {fmtM2(availableRun)} m
              </Label>
            </g>
          )}

          {/* Run: each flight and landing, then the total */}
          {multi &&
            pieces.map((c) => {
              const on = highlight === c.id || sel === c;
              const wide = (c.s1 - c.s0) * s > 30;
              return (
                <g key={`ch-${c.id}`}>
                  <g {...dim(on)}>
                    <line x1={X(c.s0)} y1={dimY} x2={X(c.s1)} y2={dimY} />
                    <line x1={X(c.s0)} y1={dimY - tick} x2={X(c.s0)} y2={dimY + tick} />
                    <line x1={X(c.s1)} y1={dimY - tick} x2={X(c.s1)} y2={dimY + tick} />
                  </g>
                  {(c.kind === "landing" || editor.canPickFlight) && (
                    <rect
                      x={Math.min(X(c.s0), X(c.s1))}
                      y={dimY - 8}
                      width={Math.abs(X(c.s1) - X(c.s0))}
                      height="26"
                      fill="transparent"
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        select(sel === c ? null : c.id);
                      }}
                    />
                  )}
                  {wide && (
                    <Label x={X((c.s0 + c.s1) / 2)} y={dimY + 14} size={10} color={on ? HL : "#000"}>
                      {fmtM2(c.s1 - c.s0)}
                    </Label>
                  )}
                </g>
              );
            })}
          <g {...dim(highlight === "run")}>
            <line x1={X(0)} y1={totalY} x2={X(run)} y2={totalY} />
            <line x1={X(0)} y1={totalY - tick} x2={X(0)} y2={totalY + tick} />
            <line x1={X(run)} y1={totalY - tick} x2={X(run)} y2={totalY + tick} />
          </g>
          <Tap id="run" label="Length of the stair: change the most it may take" onClick={() => goTo("length")}>
            <rect x={X(run / 2) - 50} y={totalY + 3} width="100" height="20" fill="transparent" />
            <Label x={X(run / 2)} y={totalY + 16} color={over ? "#dc2626" : "#000"}>Run {fmtM2(run)} m</Label>
          </Tap>

          {/* Rise dimension */}
          <g {...dim(highlight === "rise")}>
            <line x1={dimX} y1={Y(0)} x2={dimX} y2={Y(rise)} />
            <line x1={dimX - tick} y1={Y(0)} x2={dimX + tick} y2={Y(0)} />
            <line x1={dimX - tick} y1={Y(rise)} x2={dimX + tick} y2={Y(rise)} />
          </g>
          <Tap id="rise" label="Height of the stair: change it" onClick={() => goTo("height")}>
            <text transform={`translate(${dimX + 16 * out} ${(Y(0) + Y(rise)) / 2}) rotate(-90)`} textAnchor="middle" fontSize="11" fontWeight="900" style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}>
              Rise {fmtM2(rise)} m
            </text>
          </Tap>

          {levelChips.map((c) => (
            <Chip
              key={c.id}
              id={c.id}
              x={c.x}
              y={c.y}
              name={spots[c.id].short}
              label={`Change the ${spots[c.id].name.toLowerCase()}`}
              onClick={(e) => {
                e.stopPropagation();
                spots.onOpen(c.id);
              }}
            >
              {c.text}
            </Chip>
          ))}

          {/* Room for a landing at either end */}
          {adds && stair.startLength === 0 && <AddEnd x={X(-lead / 2)} y={totalY} w={Math.max(26, Math.min(44, lead * s - 6))} end="start" onAdd={editor.onAddEnd} />}
          {adds && stair.endLength === 0 && <AddEnd x={X(run + tail / 2)} y={Math.min(groundY - 14, Y(rise) + 22)} w={Math.max(26, Math.min(44, tail * s - 6))} end="end" onAdd={editor.onAddEnd} />}

          {held && landing && (
            <g transform={`translate(${Math.max(56, Math.min(width - 56, grip?.x ?? 0))} ${Math.max(14, (grip?.y ?? 0) - 34)})`} pointerEvents="none" data-readout="">
              <rect x={landing.goes ? -62 : -32} y="-12" width={landing.goes ? 124 : 64} height="24" fill="#000" />
              <text y="4" textAnchor="middle" fontSize="12" fontWeight="900" fill="#fff">
                {landing.goes ? "Let go to remove" : `${(landing.length / 100).toFixed(2)} m`}
              </text>
            </g>
          )}
        </svg>
        {grip && (
          <LengthHandle
            x={grip.x}
            y={grip.y}
            dir={grip.dir}
            cm={landing.length}
            pxPerCm={s}
            min={landing.minLength}
            onLength={landing.onLength}
            label={landingName(sel.key)}
            drag={{
              onBegin: () => {
                setHeld({ id: sel.id, frame, inner: inner(sel), card });
                landing.drag.onBegin();
              },
              onCommit: () => {
                setHeld(null);
                landing.drag.onCommit();
              },
              onCancel: () => {
                setHeld(null);
                landing.drag.onCancel();
              },
            }}
          />
        )}
        <AnimatePresence>
          {!docked && cardEl}
          {openLevel && (
            <LevelEdit key={openLevel.id} x={Math.max(4, Math.min(width - 236, openLevel.x - 115))} y={openLevel.y + 14} {...spots[openLevel.id]} onClose={spots.onClose} />
          )}
        </AnimatePresence>
        {unfolded && (
          <span className={`pointer-events-none absolute top-2 ${flip ? "right-2" : "left-2"} border-2 border-black bg-white px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-black`} title="The turns are straightened out so every flight and landing reads in one line">
            Unfolded along the walking line
          </span>
        )}
      </div>
      <AnimatePresence>{docked && cardEl}</AnimatePresence>
    </div>
  );
}

/** Close-up of two steps with a 28 cm shoe, so riser and tread can be judged at a glance. */
export function StepDetail({ riser, tread, highlight }) {
  const s = 2.6;
  const pad = { l: 128, t: 30, r: 16, b: 14 };
  const w = (tread * 2 + 14) * s + pad.l + pad.r;
  const h = (riser * 2 + 2) * s + pad.t + pad.b;
  const X = (cm) => pad.l + cm * s;
  const Y = (cm) => h - pad.b - cm * s;
  const d = `M ${X(-14)} ${Y(-5)} L ${X(-14)} ${Y(0)} L ${X(0)} ${Y(0)} L ${X(0)} ${Y(riser)} L ${X(tread)} ${Y(riser)} L ${X(tread)} ${Y(riser * 2)} L ${X(tread * 2)} ${Y(riser * 2)} L ${X(tread * 2)} ${Y(-5)} Z`;
  const shoe = 28;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="xMinYMid meet" className="h-28 w-full" role="img" aria-label="Close-up of one step with a shoe for scale">
      <path d={d} fill="#84cc16" stroke="#000" strokeWidth="3" shapeRendering="crispEdges" />
      {/* shoe */}
      <g fill="#000" shapeRendering="crispEdges">
        <rect x={X(1.5)} y={Y(riser + 5)} width={shoe * s} height={5 * s} />
        <rect x={X(1.5)} y={Y(riser + 12)} width={11 * s} height={7 * s} />
      </g>
      {/* tread dimension */}
      <g {...dim(highlight === "tread")}>
        <line x1={X(0)} y1={Y(riser * 2) - 12} x2={X(tread)} y2={Y(riser * 2) - 12} />
        <line x1={X(0)} y1={Y(riser * 2) - 17} x2={X(0)} y2={Y(riser * 2) - 7} />
        <line x1={X(tread)} y1={Y(riser * 2) - 17} x2={X(tread)} y2={Y(riser * 2) - 7} />
      </g>
      <text x={X(tread / 2)} y={Y(riser * 2) - 18} textAnchor="middle" fontSize="12" fontWeight="900">TREAD {fmtCm(tread)}</text>
      {/* riser dimension */}
      <g {...dim(highlight === "riser")}>
        <line x1={X(-14) - 10} y1={Y(0)} x2={X(-14) - 10} y2={Y(riser)} />
        <line x1={X(-14) - 15} y1={Y(0)} x2={X(-14) - 5} y2={Y(0)} />
        <line x1={X(-14) - 15} y1={Y(riser)} x2={X(-14) - 5} y2={Y(riser)} />
        <line x1={X(-14) - 5} y1={Y(riser)} x2={X(0)} y2={Y(riser)} strokeDasharray="3 3" strokeWidth="1" />
      </g>
      <text x={X(-14) - 16} y={Y(riser / 2) + 4} textAnchor="end" fontSize="12" fontWeight="900">RISER {fmtCm(riser)}</text>
    </svg>
  );
}

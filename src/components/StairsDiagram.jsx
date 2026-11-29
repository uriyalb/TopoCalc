import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { fmtCm, fmtM } from "@/lib/stairs";
import { fmtLevel } from "@/lib/stairPlan";
import { LandingCard, placeCard, useMeasure } from "@/components/StairsLandingCard";

const PERSON_CM = 175;
const HL = "#c026d3"; // highlight colour for the term being explained
const dim = (on) => ({ stroke: on ? HL : "#000", strokeWidth: on ? 4 : 2 });

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, entry.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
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
    style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}
  >
    {children}
  </text>
);

/**
 * Side section of the whole stair, drawn to scale with a 1.75 m figure. `flip` draws it climbing
 * to the left. Landings can be tapped to select them.
 */
export default function StairsDiagram({ stair, landingLength, availableRun, highlight, baseLevel = 0, unfolded = false, flip = false, selected = null, onSelectLanding, landing }) {
  const [ref, width] = useWidth();
  const [cardRef, cardSize] = useMeasure({ w: 240, h: 80 });
  const side = useRef(null);
  useEffect(() => {
    side.current = null;
  }, [selected]);
  const { riser, tread, flights, rise, run } = stair;

  const lead = 95; // lower ground before the first riser (cm)
  const tail = 110; // upper ground after the last riser (cm)
  const spanCm = lead + Math.max(run, availableRun ?? 0) + tail;
  const tallCm = Math.max(rise + PERSON_CM, PERSON_CM) + 25;
  const multi = flights.length > 1;
  const pad = { l: 8, r: 54, t: unfolded ? 30 : 10, b: multi ? 84 : 58 };
  const maxH = Math.min(380, Math.max(240, width * 0.55)); // leaves room for the step close-up below
  const s = Math.min((width - pad.l - pad.r) / spanCm, (maxH - pad.t - pad.b) / tallCm);
  const height = tallCm * s + pad.t + pad.b;
  const offset = (width - pad.l - pad.r - spanCm * s) / 2; // centre short stairs
  const X0 = (cm) => pad.l + offset + (lead + cm) * s;
  const X = flip ? (cm) => width - X0(cm) : X0;
  const Y = (cm) => pad.t + (tallCm - cm) * s;

  // Walk the profile, remembering where each flight and landing sits.
  const pts = [[-lead, 0], [0, 0]];
  const landings = [];
  const flightSpans = [];
  let x = 0;
  let y = 0;
  flights.forEach((count, f) => {
    const own = [[x, y]];
    const x0 = x;
    const y0 = y;
    for (let i = 1; i <= count; i++) {
      y += riser;
      pts.push([x, y]);
      own.push([x, y]);
      if (i < count) {
        x += tread;
        pts.push([x, y]);
        own.push([x, y]);
      }
    }
    flightSpans.push({ id: `f${f}`, from: x0, to: x, y0, y1: y, count, pts: own });
    if (f < flights.length - 1) {
      const len = stair.landingLengths?.[f] ?? landingLength;
      landings.push({ id: `l${f}`, index: f, from: x, to: x + len, y });
      x += len;
      pts.push([x, y]);
    }
  });
  // Run, piece by piece: the chain dimension under the stair
  const chain = [...flightSpans, ...landings].sort((a, b) => a.from - b.from);
  const endX = Math.max(run, availableRun ?? 0) + tail;
  pts.push([endX, rise]);
  const groundY = Y(0) + 14;
  const d =
    `M ${X(-lead)} ${groundY} ` +
    pts.map(([px, py]) => `L ${X(px)} ${Y(py)}`).join(" ") +
    ` L ${X(endX)} ${groundY} Z`;

  const over = availableRun != null && run > availableRun + 1e-6;
  const dimY = groundY + 14;
  const totalY = multi ? dimY + 30 : dimY;
  const out = flip ? -1 : 1; // the side the rise is dimensioned on
  const dimX = X(endX) + 16 * out;
  const tick = 5;

  // The card of the selected landing: above it if it can, off the steps
  const selL = landings.find((l) => l.index === selected);
  let card = null;
  if (selL && landing) {
    const span = (a, b) => ({ x0: Math.min(X(a), X(b)), x1: Math.max(X(a), X(b)) });
    const target = { ...span(selL.from, selL.to), y0: Y(selL.y) - 6, y1: Y(selL.y) + 6 };
    const obstacles = [
      ...flightSpans.map((f) => ({ ...span(f.from, f.to), y0: Y(f.y1) - 4, y1: groundY, weight: f.id === `f${selected}` || f.id === `f${selected + 1}` ? 4 : 1 })),
      { ...span(-lead, 0), y0: Y(PERSON_CM), y1: Y(0), weight: 0.5 },
      { ...span(run, run + tail), y0: Y(rise + PERSON_CM), y1: Y(rise), weight: 0.5 },
    ];
    // on a phone the section is too small to float a card in: it sits right under the drawing
    card = width < 560 ? { x: null, y: null } : placeCard(target, obstacles, { w: width, h: height }, cardSize, side.current);
    side.current = card.side;
  }
  const docked = card && card.x == null;

  const cardEl = selL && card && landing && (
    <LandingCard
      key={`card-${selL.id}`}
      ref={cardRef}
      x={card.x}
      y={card.y}
      index={selL.index}
      level={fmtLevel(baseLevel + selL.y)}
      length={stair.landingLengths[selL.index]}
      own={!stair.landingAuto[selL.index]}
      onLength={(v) => landing.onLength(selL.index, v)}
      onOwn={(v) => landing.onOwn(selL.index, v)}
      minLength={landing.minLength(selL.index)}
      filling={landing.filling}
      onClose={() => onSelectLanding(null)}
    />
  );

  return (
    <div className="grid min-w-0 gap-2">
    <div
      ref={ref}
      className="relative w-full min-w-0 bg-lime-50 border-4 border-black shadow-[4px_4px_0px_#000] overflow-hidden"
      onClick={() => selected != null && onSelectLanding?.(null)}
    >
      <svg width={width} height={height} className="block max-w-full" role="img" aria-label={`Section of a stair with ${stair.steps} steps`}>
        <defs>
          <pattern id="stair-hatch" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="8" height="8" fill="#84cc16" />
            <rect width="3" height="8" fill="#65a30d" />
          </pattern>
        </defs>

        <path d={d} fill="url(#stair-hatch)" stroke="#000" strokeWidth="3" strokeLinejoin="miter" shapeRendering="crispEdges" />

        {landings.map((l) =>
          highlight === "landing" || highlight === l.id || selected === l.index ? (
            <line key={`hl-${l.id}`} x1={X(l.from)} y1={Y(l.y)} x2={X(l.to)} y2={Y(l.y)} stroke={selected === l.index ? "#000" : HL} strokeWidth={selected === l.index ? 8 : 6} />
          ) : null
        )}
        {/* tap a landing to select it */}
        {onSelectLanding &&
          landings.map((l) => (
            <rect
              key={`hit-${l.id}`}
              x={Math.min(X(l.from), X(l.to))}
              y={Y(l.y) - 22}
              width={Math.abs(X(l.to) - X(l.from))}
              height={Math.max(30, groundY - Y(l.y) + 22)}
              fill={selected === l.index ? "#bef264" : "transparent"}
              fillOpacity={selected === l.index ? 0.35 : 0}
              className="cursor-pointer"
              onClick={(e) => {
                e.stopPropagation();
                onSelectLanding(selected === l.index ? null : l.index);
              }}
            >
              <title>{`Landing ${l.index + 1}`}</title>
            </rect>
          ))}
        {flightSpans.map((f) =>
          highlight === f.id ? (
            <polyline key={`hl-${f.id}`} points={f.pts.map(([px, py]) => `${X(px)},${Y(py)}`).join(" ")} fill="none" stroke={HL} strokeWidth="6" strokeLinejoin="miter" />
          ) : null
        )}

        {/* Level on each landing */}
        {landings.map((l) => {
          const lx = X((l.from + l.to) / 2);
          const ly = Y(l.y);
          return (
            <g key={`lv-${l.id}`}>
              <path d={`M ${lx - 4} ${ly - 9} L ${lx + 4} ${ly - 9} L ${lx} ${ly - 3} Z`} fill={highlight === l.id ? HL : "#000"} />
              <Label x={lx} y={ly - 13} size={10} color={highlight === l.id ? HL : "#000"}>
                {fmtLevel(baseLevel + l.y)}
              </Label>
            </g>
          );
        })}

        {/* Scale figures: one at the bottom, a ghost at the top */}
        <Person x={X(-lead / 2)} y={Y(0)} s={s} />
        <Person x={X(run + tail / 2)} y={Y(rise)} s={s} ghost />
        <Label x={X(-lead / 2)} y={Y(PERSON_CM) - 6} size={10}>1.75 m</Label>

        {/* Available run limit */}
        {availableRun != null && (
          <g>
            <line x1={X(availableRun)} y1={pad.t} x2={X(availableRun)} y2={groundY} stroke={over ? "#dc2626" : "#000"} strokeWidth="2" strokeDasharray="6 5" />
            <Label x={X(availableRun) - 6 * out} y={pad.t + 12} anchor={flip ? "start" : "end"} color={over ? "#dc2626" : "#000"} size={10}>
              Limit {fmtM(availableRun)} m
            </Label>
          </g>
        )}

        {/* Run: each flight and landing, then the total */}
        {multi &&
          chain.map((c) => {
            const on = highlight === c.id;
            const wide = (c.to - c.from) * s > 34;
            return (
              <g key={`ch-${c.id}`}>
                <g {...dim(on)}>
                  <line x1={X(c.from)} y1={dimY} x2={X(c.to)} y2={dimY} />
                  <line x1={X(c.from)} y1={dimY - tick} x2={X(c.from)} y2={dimY + tick} />
                  <line x1={X(c.to)} y1={dimY - tick} x2={X(c.to)} y2={dimY + tick} />
                </g>
                {wide && (
                  <Label x={X((c.from + c.to) / 2)} y={dimY + 14} size={10} color={on ? HL : "#000"}>
                    {fmtM(c.to - c.from)}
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
        <Label x={X(run / 2)} y={totalY + 16} color={over ? "#dc2626" : "#000"}>Run {fmtM(run)} m</Label>

        {/* Rise dimension */}
        <g {...dim(highlight === "rise")}>
          <line x1={dimX} y1={Y(0)} x2={dimX} y2={Y(rise)} />
          <line x1={dimX - tick} y1={Y(0)} x2={dimX + tick} y2={Y(0)} />
          <line x1={dimX - tick} y1={Y(rise)} x2={dimX + tick} y2={Y(rise)} />
        </g>
        <text
          transform={`translate(${dimX + 16 * out} ${(Y(0) + Y(rise)) / 2}) rotate(-90)`}
          textAnchor="middle"
          fontSize="11"
          fontWeight="900"
          style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}
        >
          Rise {fmtM(rise)} m
        </text>
      </svg>
      <AnimatePresence>{!docked && cardEl}</AnimatePresence>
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
  const h = (riser * 2 + 16) * s + pad.t + pad.b;
  const X = (cm) => pad.l + cm * s;
  const Y = (cm) => h - pad.b - cm * s;
  const d = `M ${X(-14)} ${Y(-5)} L ${X(-14)} ${Y(0)} L ${X(0)} ${Y(0)} L ${X(0)} ${Y(riser)} L ${X(tread)} ${Y(riser)} L ${X(tread)} ${Y(riser * 2)} L ${X(tread * 2)} ${Y(riser * 2)} L ${X(tread * 2)} ${Y(-5)} Z`;
  const shoe = 28;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto max-h-40" role="img" aria-label="Close-up of one step with a shoe for scale">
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

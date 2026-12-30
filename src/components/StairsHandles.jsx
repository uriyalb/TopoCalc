import React, { useRef } from "react";

export const WATER = "#0369a1"; // blue means water and falls, nowhere else
const HIT = 44; // px: every handle takes a fingertip, however small it is drawn
const THRESHOLD = 6; // px before anything moves, so a tap or a shaky hand changes nothing
export const DIAL_R = 44;
export const GRIP_R = 60; // the grip sits outside the ring, clear of the landing

/** Turned to (-180, 180]. */
export const wrapAngle = (a) => {
  const r = ((a % 360) + 360) % 360;
  return r > 180 ? r - 360 : r;
};

/** 5° steps, pulled to the eight main directions; 1° with Shift. */
export function snapAngle(a, fine) {
  if (fine) return wrapAngle(Math.round(a));
  const main = Math.round(a / 45) * 45;
  return wrapAngle(Math.abs(a - main) <= 7 ? main : Math.round(a / 5) * 5);
}

/** A flow angle in words: 0 is down the stair, then how far to the walker's left or right. */
export const flowText = (a) => (a === 0 ? "Down" : Math.abs(a) === 180 ? "Up" : `${Math.abs(a)}° ${a > 0 ? "left" : "right"}`);

/**
 * One way to drag for every handle: it starts after a small threshold, follows the pointer
 * anywhere, and Escape puts things back. Only the handle itself starts a drag.
 */
export function useDrag({ onBegin, onMove, onCommit, onCancel }) {
  const calls = useRef({});
  calls.current = { onBegin, onMove, onCommit, onCancel };
  return (e) => {
    if (e.button != null && e.button !== 0) return;
    e.stopPropagation();
    const from = { x: e.clientX, y: e.clientY };
    const id = e.pointerId;
    let grab = null;
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", key, true);
    };
    const move = (ev) => {
      if (ev.pointerId !== id) return;
      const dx = ev.clientX - from.x;
      const dy = ev.clientY - from.y;
      if (!grab) {
        if (Math.hypot(dx, dy) < THRESHOLD) return;
        grab = calls.current.onBegin(from) ?? {};
      }
      ev.preventDefault();
      calls.current.onMove(grab, { dx, dy, x: ev.clientX, y: ev.clientY, fine: ev.shiftKey });
    };
    const up = (ev) => {
      if (ev.pointerId !== id) return;
      stop();
      if (!grab) return;
      calls.current.onCommit(grab);
      swallowClick();
    };
    const cancel = (ev) => {
      if (ev && ev.pointerId !== id) return;
      stop();
      if (grab) calls.current.onCancel(grab);
    };
    const key = (ev) => {
      if (ev.key !== "Escape") return;
      // only the drag is called off, not the selection behind it
      ev.stopImmediatePropagation();
      ev.preventDefault();
      cancel();
      swallowClick(true);
    };
    window.addEventListener("pointermove", move, { passive: false });
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", key, true);
  };
}

/**
 * Letting go of a handle ends with a click somewhere: it must not close what is being edited.
 * After Escape the button is still held, so wait for its release first.
 */
function swallowClick(held = false) {
  const eat = (ev) => {
    ev.stopPropagation();
    ev.preventDefault();
  };
  window.addEventListener("click", eat, true);
  const done = () => setTimeout(() => window.removeEventListener("click", eat, true), 50);
  if (held) window.addEventListener("pointerup", done, { once: true });
  else done();
}

const stay = (e) => e.stopPropagation();
const ARROWS = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 };

/** The part of a handle you hold: 44 px, whatever is drawn in it. Only here does touch not scroll. */
function Grip({ x, y, cursor, children, ...props }) {
  return (
    <div
      role="slider"
      tabIndex={0}
      onClick={stay}
      className="group pointer-events-auto absolute flex select-none items-center justify-center outline-none"
      style={{ left: x - HIT / 2, top: y - HIT / 2, width: HIT, height: HIT, touchAction: "none", cursor }}
      {...props}
    >
      {children}
    </div>
  );
}

/** A square on the landing's far edge: drag it along `dir` (unit, on screen) to change the length. */
export function LengthHandle({ x, y, dir, cm, pxPerCm, onLength, min, label, drag }) {
  const down = useDrag({
    onBegin: () => {
      drag.onBegin();
      return { cm };
    },
    onMove: (g, m) => onLength(Math.round((g.cm + (m.dx * dir.x + m.dy * dir.y) / pxPerCm) / 10) * 10, true),
    onCommit: drag.onCommit,
    onCancel: drag.onCancel,
  });
  const across = Math.abs(dir.x) > 0.5;
  return (
    <Grip
      x={x}
      y={y}
      cursor={across ? "ew-resize" : "ns-resize"}
      aria-label={`${label}: length`}
      aria-valuemin={min}
      aria-valuenow={Math.round(cm)}
      aria-valuetext={`${(cm / 100).toFixed(2)} m`}
      onPointerDown={down}
      onKeyDown={(e) => {
        if (!ARROWS[e.key]) return;
        e.preventDefault();
        onLength(cm + ARROWS[e.key] * (e.shiftKey ? 1 : 10));
      }}
      data-handle="length"
    >
      <span className={`flex h-5 w-5 items-center justify-center gap-[3px] border-[3px] border-black bg-white transition-colors duration-200 group-hover:bg-lime-300 group-focus-visible:bg-lime-300 ${across ? "" : "flex-col"}`}>
        <span className={`block bg-black ${across ? "h-2 w-0.5" : "h-0.5 w-2"}`} />
        <span className={`block bg-black ${across ? "h-2 w-0.5" : "h-0.5 w-2"}`} />
      </span>
    </Grip>
  );
}

/**
 * The flow dial: a ring of fixed size around the landing, whatever the zoom, with a blue grip
 * outside it. The turn is measured from where the grip was taken, so nothing jumps.
 * `down` is the screen angle (deg, clockwise from right) of "back down the stair".
 */
export function FlowDial({ x, y, down, angle, onAngle, label, drag }) {
  const ring = useRef(null);
  const phi = ((down + angle) * Math.PI) / 180;
  const at = (p) => {
    const r = ring.current.getBoundingClientRect();
    return (Math.atan2(p.y - r.top - r.height / 2, p.x - r.left - r.width / 2) * 180) / Math.PI;
  };
  const start = useDrag({
    onBegin: (from) => {
      drag.onBegin();
      return { value: angle, last: at(from), turned: 0 };
    },
    onMove: (g, m) => {
      const now = at(m);
      g.turned += wrapAngle(now - g.last);
      g.last = now;
      onAngle(snapAngle(g.value + g.turned, m.fine), true);
    },
    onCommit: drag.onCommit,
    onCancel: drag.onCancel,
  });
  const deg = down + angle;
  const walk = ((down + 180) * Math.PI) / 180;
  const box = GRIP_R + 12;
  return (
    <div className="pointer-events-none absolute" style={{ left: x, top: y }} data-dial="">
      {/* the ring keeps taps from reaching what is under it, but only the grip turns it */}
      <div ref={ring} className="pointer-events-auto absolute rounded-full" style={{ left: -DIAL_R, top: -DIAL_R, width: DIAL_R * 2, height: DIAL_R * 2 }} onClick={stay} data-ring="" />
      <svg width={box * 2} height={box * 2} viewBox={`${-box} ${-box} ${box * 2} ${box * 2}`} className="absolute max-w-none" style={{ left: -box, top: -box }} aria-hidden="true">
        <circle r={DIAL_R} fill="#f0f9ff" fillOpacity="0.88" stroke={WATER} strokeWidth="3" />
        {Array.from({ length: 8 }, (_, i) => {
          const a = ((down + i * 45) * Math.PI) / 180;
          const inner = i % 2 ? DIAL_R - 5 : DIAL_R - 9;
          return <line key={i} x1={Math.cos(a) * inner} y1={Math.sin(a) * inner} x2={Math.cos(a) * DIAL_R} y2={Math.sin(a) * DIAL_R} stroke={WATER} strokeWidth="2" />;
        })}
        {/* which way you walk, so "down" reads at a glance */}
        <path d="M -5 -4 L 1 0 L -5 4" transform={`translate(${Math.cos(walk) * 30} ${Math.sin(walk) * 30}) rotate(${(walk * 180) / Math.PI})`} fill="none" stroke="#000" strokeWidth="2.5" />
        <g transform={`rotate(${deg})`}>
          <line x1="-18" y1="0" x2="14" y2="0" stroke={WATER} strokeWidth="5" />
          <path d="M 26 0 L 12 -8 L 12 8 Z" fill={WATER} />
          <line x1={DIAL_R} y1="0" x2={GRIP_R - 8} y2="0" stroke={WATER} strokeWidth="3" />
        </g>
      </svg>
      <Grip
        x={Math.cos(phi) * GRIP_R}
        y={Math.sin(phi) * GRIP_R}
        cursor="grab"
        aria-label={`${label}: flow direction`}
        aria-valuemin={-180}
        aria-valuemax={180}
        aria-valuenow={angle}
        aria-valuetext={flowText(angle)}
        onPointerDown={start}
        onKeyDown={(e) => {
          if (!ARROWS[e.key]) return;
          e.preventDefault();
          onAngle(wrapAngle(angle + ARROWS[e.key] * (e.shiftKey ? 45 : 5)));
        }}
        data-handle="flow"
      >
        <span className="flex h-6 w-6 items-center justify-center rounded-full border-[3px] border-black bg-sky-700 transition-colors duration-200 group-hover:border-white group-hover:bg-sky-600 group-focus-visible:border-white">
          <span className="h-1.5 w-1.5 rounded-full bg-white" />
        </span>
      </Grip>
    </div>
  );
}

/** A small flow arrow at rest: a sign, not a handle. Tapping it opens the dial. */
export function FlowArrow({ x, y, deg, size = 13, text, onPick, hit = 24, label }) {
  return (
    <g
      transform={`translate(${x} ${y})`}
      className={onPick ? "cursor-pointer" : undefined}
      pointerEvents={onPick ? "all" : "none"}
      onClick={onPick}
      role={onPick ? "button" : undefined}
      aria-label={label}
      data-flow=""
    >
      <rect x={-hit / 2} y={-hit / 2} width={hit} height={hit} fill="transparent" />
      <g transform={`rotate(${deg})`}>
        <line x1={-size} y1="0" x2={size - 6} y2="0" stroke={WATER} strokeWidth="3.5" />
        <path d={`M ${size + 2} 0 L ${size - 8} -6 L ${size - 8} 6 Z`} fill={WATER} />
      </g>
      {text && (
        <text x={size + 8} y="4" fontSize="11" fontWeight="900" fill={WATER} stroke="#ecfccb" strokeWidth="4" paintOrder="stroke" strokeLinejoin="round">
          {text}
        </text>
      )}
    </g>
  );
}

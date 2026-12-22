import React, { useRef } from "react";
import { Floating, MiniStepper } from "@/components/StairsLandingCard";

export const chipWidth = (text, tappable = false) => String(text).length * 6.6 + 12 + (tappable ? 12 : 0);

const onKey = (run) => (e) => {
  if (e.key !== "Enter" && e.key !== " ") return;
  e.preventDefault();
  run(e);
};

/** A white chip with a black border, on a drawing. `name` is written over it; with `onClick` it has a pencil. */
export function Chip({ x, y, children, name, tone = "white", onClick, label, id }) {
  const text = String(children);
  const w = chipWidth(text, Boolean(onClick));
  const fill = tone === "dark" ? "#1a2e05" : tone === "red" ? "#dc2626" : "#fff";
  const ink = tone === "white" ? "#000" : tone === "dark" ? "#bef264" : "#fff";
  return (
    <g
      pointerEvents={onClick ? "all" : "none"}
      className={onClick ? "group cursor-pointer outline-none" : undefined}
      onClick={onClick}
      onKeyDown={onClick && onKey(onClick)}
      tabIndex={onClick ? 0 : undefined}
      role={onClick ? "button" : undefined}
      aria-label={label}
      data-spot={id}
    >
      {onClick && <rect x={x - w / 2 - 6} y={y - 24} width={w + 12} height="40" fill="transparent" />}
      <rect x={x - w / 2} y={y - 10} width={w} height={20} fill={fill} stroke="#000" strokeWidth="2" className={onClick ? "transition-colors duration-200 group-hover:fill-lime-300 group-focus-visible:fill-lime-300" : undefined} />
      <text x={x - (onClick ? 6 : 0)} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="900" fill={ink} style={{ fontVariantNumeric: "tabular-nums" }}>
        {text}
      </text>
      {/* a tiny pencil: this one can be changed */}
      {onClick && <path d={`M ${x + w / 2 - 12} ${y + 4} l 6 -6 l 2 2 l -6 6 z`} fill="#000" />}
      {name && (
        <text x={x} y={y - 13} textAnchor="middle" fontSize="10" fontWeight="900" stroke="#f7fee7" strokeWidth="3" paintOrder="stroke" style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}>
          {name}
        </text>
      )}
    </g>
  );
}

/** A number written on a drawing that leads to where it is set. */
export function Tap({ label, onClick, children, id }) {
  return (
    <g
      role="button"
      tabIndex={0}
      aria-label={label}
      data-tap={id}
      className="cursor-pointer outline-none [&_text]:underline [&_text]:decoration-dotted [&_text]:underline-offset-4 [&_text]:transition-colors hover:[&_text]:fill-fuchsia-700 focus-visible:[&_text]:fill-fuchsia-700"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onKeyDown={onKey(onClick)}
    >
      <title>{label}</title>
      {children}
    </g>
  );
}

/** The small editor of a level, right where the level is written on a drawing. */
export function LevelEdit({ x, y, name, value, note, onChange, onClose }) {
  const dropped = useRef(false);
  return (
    <Floating x={x} y={y} label={name} className="px-2 py-1">
      <label className="flex items-center gap-1.5">
        <span className="whitespace-nowrap text-[10px] font-black uppercase text-lime-800">{name}</span>
        <input
          autoFocus
          inputMode="decimal"
          defaultValue={(value / 100).toFixed(2)}
          onFocus={(e) => e.currentTarget.select()}
          onBlur={(e) => {
            const v = parseFloat(e.target.value);
            if (!dropped.current && Number.isFinite(v) && Math.round(v * 100) !== Math.round(value)) onChange(v);
            onClose();
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") dropped.current = true;
            if (e.key === "Enter" || e.key === "Escape") e.currentTarget.blur();
          }}
          className="w-20 border-2 border-black bg-white px-1 font-mono text-sm font-black outline-none"
        />
        <span className="text-xs font-black text-lime-700">m</span>
      </label>
      {note && <p className="mt-1 max-w-[13rem] text-[11px] font-bold leading-tight text-lime-800">{note}</p>}
    </Floating>
  );
}

export function WidthEdit({ x, y, width, onChange }) {
  return (
    <Floating x={x} y={y} label="Stair width">
      <MiniStepper label="stair width" cm={width} onChange={onChange} min={50} />
    </Floating>
  );
}

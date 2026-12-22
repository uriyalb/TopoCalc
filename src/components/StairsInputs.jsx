import React, { useRef } from "react";
import { ArrowRight } from "lucide-react";
import { Choice } from "@/components/StairsSettings";
import { fmtM } from "@/lib/stairs";

/** One big number. Enter goes on to the next one. */
function Big({ id, caption, value, onChange, placeholder, bad, pulse, className = "" }) {
  return (
    <label className={`relative flex h-14 min-w-0 cursor-text flex-col justify-center border-4 border-black px-2.5 shadow-[4px_4px_0px_#000] transition-colors duration-200 focus-within:bg-lime-50 lg:h-16 lg:px-3 ${bad ? "bg-red-100" : "bg-white"} ${className}`} data-setting={id}>
      {pulse?.id === id && <span key={pulse.n} className="stairs-pulse pointer-events-none absolute inset-0" aria-hidden="true" />}
      <span className={caption ? "text-[10px] font-black uppercase leading-none text-lime-800" : "sr-only"}>{caption ?? id}</span>
      <span className="flex items-baseline gap-1">
        <input
          id={`set-${id}`}
          type="number"
          inputMode="decimal"
          step="0.01"
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            const all = [...e.currentTarget.closest("[data-inputs]").querySelectorAll("input")];
            (all[all.indexOf(e.currentTarget) + 1] ?? e.currentTarget)[all.at(-1) === e.currentTarget ? "blur" : "focus"]();
          }}
          className={`w-full min-w-0 bg-transparent font-black tabular-nums text-black outline-none [appearance:textfield] placeholder:text-lime-700/40 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${caption ? "text-2xl leading-7 lg:text-[30px] lg:leading-8" : "text-2xl leading-8 lg:text-[30px]"}`}
        />
        <span className="hidden text-sm font-black text-lime-700 min-[360px]:inline">m</span>
      </span>
    </label>
  );
}

const Heading = ({ children, note }) => (
  <h3 className="text-sm font-black uppercase tracking-tight text-lime-900 lg:text-base">
    {children}
    {note && <span className="ml-2 text-xs font-bold normal-case tracking-normal text-lime-800">{note}</span>}
  </h3>
);

/** The two things you start from: how high, as one number or as two levels, and how long. */
export default function StairsInputs({ cfg, onWay, onHeight, onBottom, onTop, onLength, siteCm, wantsBottom, lowTop, pulse }) {
  const root = useRef(null);
  const two = cfg.way === "two";
  return (
    <div ref={root} data-inputs="" className="grid gap-x-10 gap-y-4 md:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]">
      <div className="min-w-0">
        <div className="mb-1.5 flex h-7 items-center gap-3">
          <Heading>Height</Heading>
          <Choice
            label="How the height is given"
            value={cfg.way}
            onChange={onWay}
            options={[
              { value: "one", label: "One height" },
              { value: "two", label: "Two levels" },
            ]}
          />
          {two && siteCm != null && <span className="ml-auto hidden whitespace-nowrap font-mono text-base min-[360px]:inline font-black tabular-nums text-lime-900 lg:text-lg">↑ {fmtM(siteCm)} m</span>}
        </div>
        {two ? (
          <div className="flex items-center gap-2 lg:gap-3">
            <Big id="bottom" caption="Bottom" placeholder="0.00" value={cfg.bottom} onChange={onBottom} bad={wantsBottom} pulse={pulse} className="flex-1" />
            <ArrowRight className="h-5 w-5 shrink-0 lg:h-7 lg:w-7" strokeWidth={3} />
            <Big id="top" caption="Top" placeholder="1.20" value={cfg.top} onChange={onTop} bad={lowTop} pulse={pulse} className="flex-1" />
          </div>
        ) : (
          <Big id="height" placeholder="1.20" value={cfg.height} onChange={onHeight} pulse={pulse} />
        )}
      </div>
      <div className="min-w-0">
        <div className="mb-1.5 flex h-7 items-center">
          <Heading note="at most, optional">Total length</Heading>
        </div>
        <Big id="length" placeholder="Any" value={cfg.distance} onChange={onLength} pulse={pulse} />
      </div>
    </div>
  );
}

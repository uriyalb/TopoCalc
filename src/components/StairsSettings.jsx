import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpRight, ChevronRight, Minus, Plus } from "lucide-react";
import { MiniStepper } from "@/components/StairsLandingCard";
import { StepDetail } from "@/components/StairsDiagram";
import { ROWS, SETTINGS, flowName, rowValue, settingOf } from "@/lib/stairSettings";
import { WIDE_RANGE, fmtCm } from "@/lib/stairs";

const ROUNDING = [
  { value: null, label: "Auto" },
  { value: 1, label: "1 cm" },
  { value: 0.5, label: "0.5" },
  { value: 0.1, label: "0.1" },
];

function Switch({ on, onChange, label, water }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-6 w-11 shrink-0 border-2 border-black transition-colors duration-200 before:absolute before:-inset-2 before:content-[''] ${on ? (water ? "bg-sky-700" : "bg-lime-600") : "bg-white"}`}
    >
      <span className={`absolute top-0.5 h-4 w-4 border-2 border-black bg-white transition-[left] duration-200 ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}

export function Choice({ label, options, value, onChange, water, className = "" }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex border-2 border-black bg-white ${className}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-6 flex-1 whitespace-nowrap border-r-2 border-black px-2 text-[11px] font-black transition-colors duration-200 last:border-r-0 ${value === o.value ? (water ? "bg-sky-700 text-white" : "bg-lime-900 text-lime-100") : "text-black hover:bg-lime-100"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A number typed in place, taken when you leave it or press Enter. */
function NumberBox({ value, onChange, label, min = 0, max = Infinity, placeholder, className = "h-7 w-11 border-2" }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      placeholder={placeholder}
      value={draft ?? (value == null ? "" : fmtCm(value))}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const n = parseFloat(draft);
        if (draft != null && Number.isFinite(n) && n > 0 && n >= min && n <= max) onChange(n);
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={`border-black bg-white text-center font-mono text-sm font-black outline-none focus:bg-lime-50 ${className}`}
    />
  );
}

/** − 15 cm +, typed or stepped, with a way back to auto once it is set. */
function CmStepper({ label, value, step, min, max, set, onChange, onAuto }) {
  const btn = "flex w-7 items-center justify-center hover:bg-lime-200";
  return (
    <span className="flex items-center gap-2">
      {set && (
        <button type="button" onClick={onAuto} aria-label={`${label}: back to auto`} className="text-xs font-black text-lime-900 underline">
          Auto
        </button>
      )}
      <span className="flex border-2 border-black bg-white">
        <button type="button" aria-label={`Less ${label}`} onClick={() => onChange(Math.max(min, value - step))} className={btn}>
          <Minus className="h-3.5 w-3.5" strokeWidth={3} />
        </button>
        <NumberBox label={label} value={value} min={min} max={max} onChange={onChange} className="h-7 w-11 border-x-2" />
        <button type="button" aria-label={`More ${label}`} onClick={() => onChange(Math.min(max, value + step))} className={btn}>
          <Plus className="h-3.5 w-3.5" strokeWidth={3} />
        </button>
      </span>
    </span>
  );
}

const Range = ({ from, to, onFrom, onTo, label }) => (
  <span className="flex items-center gap-1 text-xs font-black">
    <NumberBox value={from} onChange={onFrom} label={`${label}, least`} />–
    <NumberBox value={to} onChange={onTo} label={`${label}, most`} />
  </span>
);

/** The stair's pieces by number: choosing one opens it on the drawing. */
const Pieces = ({ ids, selected, onPick, label }) => (
  <span className="flex w-full flex-wrap gap-1">
    {ids.map((id, i) => (
      <button
        key={id}
        type="button"
        aria-label={`${label} ${i + 1}`}
        aria-pressed={selected === id}
        onClick={() => onPick(id)}
        className="h-7 min-w-7 border-2 border-black bg-white px-1 font-mono text-xs font-black hover:bg-lime-300 aria-pressed:bg-lime-900 aria-pressed:text-lime-100"
      >
        {i + 1}
      </button>
    ))}
    <ArrowUpRight className="h-4 w-4 self-center text-lime-800" strokeWidth={3} aria-hidden="true" />
  </span>
);

function End({ name, cm, onChange }) {
  return (
    <span className="ml-auto flex items-center gap-2">
      {cm > 0 && <MiniStepper label={`${name} landing`} cm={cm} min={30} onChange={onChange} />}
      <Switch on={cm > 0} onChange={(v) => onChange(v ? null : 0)} label={`Landing at the ${name}`} />
    </span>
  );
}

/**
 * Six rows, a name and a value each; a row opens to what can be changed in it. A value the tool
 * chose is grey and says auto. What belongs to one landing or flight opens on the drawing.
 * `pulse` { id, n } flashes a setting when something else pointed to it.
 */
export default function StairsSettings({ cfg, stair, rules, open, onOpen, pulse, selected, canStretch, actions, onHighlight }) {
  const root = useRef(null);
  useEffect(() => {
    if (!pulse || !settingOf(pulse.id)?.row) return undefined;
    // once the row has opened
    const timer = setTimeout(() => root.current?.querySelector(`[data-setting="${pulse.id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 220);
    return () => clearTimeout(timer);
  }, [pulse]);

  const { set, setRule, jump } = actions;
  const landingIds = (stair?.landingLengths ?? []).map((_, i) => `l${i}`);
  const flightIds = (stair?.flights ?? []).map((_, i) => `f${i}`);

  // null leaves the setting out: it has nothing to act on now
  const control = {
    riser: () => stair && <CmStepper label="riser" value={cfg.riser ?? stair.riser} step={0.5} min={5} max={25} set={cfg.riser != null} onChange={(v) => actions.setRiser(v)} onAuto={() => actions.setRiser(null)} />,
    riserRange: () => cfg.riser == null && <Range label="Riser" from={cfg.rules.minRiser} to={cfg.rules.maxRiser} onFrom={(v) => setRule("minRiser", v)} onTo={(v) => setRule("maxRiser", v)} />,
    rounding: () => cfg.riser == null && <Choice label="Round risers to" options={ROUNDING} value={cfg.roundTo} onChange={(v) => set({ roundTo: v, picked: null })} />,

    tread: () => stair && <CmStepper label="tread" value={stair.tread} step={1} min={15} max={100} set={cfg.tread != null} onChange={(v) => actions.setTread(v)} onAuto={() => actions.setTread(null)} />,
    treadRange: () => cfg.tread == null && <Range label="Tread" from={cfg.rules.minTread} to={cfg.rules.maxTread} onFrom={(v) => setRule("minTread", v)} onTo={(v) => setRule("maxTread", v)} />,

    repeat: () => (
      <span className="flex w-full gap-2">
        <Choice
          label="Steps in each flight"
          className="flex-1"
          value={cfg.repeat}
          onChange={actions.setRepeat}
          options={[
            { value: null, label: "Auto" },
            { value: 3, label: "3" },
            { value: 5, label: "5" },
          ]}
        />
        <NumberBox label="Another number of steps" placeholder="…" value={cfg.repeat && ![3, 5].includes(cfg.repeat) ? cfg.repeat : null} onChange={(v) => actions.setRepeat(Math.round(v))} />
      </span>
    ),
    odd: () => cfg.repeat == null && <Switch on={rules.oddOnly} onChange={(v) => setRule("oddOnly", v)} label="Odd numbers only" />,
    maxFlight: () => <MiniStepper label="max flight height" cm={rules.maxFlightRise} step={5} min={15} onChange={(v) => setRule("maxFlightRise", v)} />,
    oneFlight: () => flightIds.length > 1 && <Pieces label="Flight" ids={flightIds} selected={selected} onPick={(id) => jump(id, "steps")} />,

    landing: () => <MiniStepper label="landing length, all" cm={rules.landingLength} min={60} onChange={actions.setLandings} />,
    stretch: () => canStretch && <Switch on={cfg.fill} onChange={(v) => set({ fill: v })} label="Stretch landings to the total length" />,
    oneLanding: () => landingIds.length > 0 && <Pieces label="Landing" ids={landingIds} selected={selected} onPick={(id) => jump(id, "length")} />,
    turn: () => landingIds.length > 0 && <Pieces label="Turn at landing" ids={landingIds} selected={null} onPick={(id) => jump(id, "turn")} />,

    width: () => <MiniStepper label="stair width" cm={cfg.width} min={50} onChange={(v) => set({ width: v }, "width")} />,
    direction: () => (
      <Choice
        label="Climbs to the"
        value={cfg.flip}
        onChange={(v) => v !== cfg.flip && actions.flip()}
        options={[
          { value: true, label: "Left" },
          { value: false, label: "Right" },
        ]}
      />
    ),
    headroom: () => <MiniStepper label="headroom" cm={actions.headroom} step={5} min={5} onChange={(v) => setRule("minHeadroom", v)} />,

    slope: () => (
      <>
        <Switch on={cfg.slopeOn} onChange={(v) => set({ slopeOn: v })} label="Sloping landings" water />
        {cfg.slopeOn && (
          <span className="flex w-full items-center gap-2">
            <input type="range" min="1" max="2" step="0.1" value={cfg.slope} onChange={(e) => set({ slope: Math.round(parseFloat(e.target.value) * 10) / 10 }, "slope")} aria-label="Landing slope, percent" className="h-3 min-w-0 flex-1 cursor-pointer accent-sky-700" />
            <span className="w-10 text-right font-mono text-sm font-black text-sky-800">{cfg.slope}%</span>
          </span>
        )}
      </>
    ),
    flow: () =>
      cfg.slopeOn && (
        <span className="flex w-full items-center gap-1">
          <Choice water label="Landings drain" className="flex-1" value={cfg.flow} onChange={(v) => set({ flow: v })} options={[0, 90, 180, -90].map((a) => ({ value: a, label: flowName(a) }))} />
          {landingIds.length > 0 && (
            <button type="button" onClick={() => jump(landingIds[0], "flow")} aria-label="Turn the arrow on the plan" title="Turn the arrow on the plan" className="flex h-7 w-6 items-center justify-center hover:text-sky-700">
              <ArrowUpRight className="h-4 w-4" strokeWidth={3} />
            </button>
          )}
        </span>
      ),
    topTread: () => (
      <span className="flex items-center gap-2">
        {cfg.topTreadOn && <MiniStepper label="top tread" cm={cfg.topTread} step={5} min={20} onChange={(v) => set({ topTread: v }, "topTread")} />}
        <Switch on={cfg.topTreadOn} onChange={(v) => set({ topTreadOn: v })} label="Deeper top tread" />
      </span>
    ),
    start: () => <End name="start" cm={cfg.startLength} onChange={(v) => actions.setEnd("start", v)} />,
    end: () => <End name="end" cm={cfg.endLength} onChange={(v) => actions.setEnd("end", v)} />,
    path: () => (
      <Choice
        label="Path takes the rest"
        className="w-full"
        value={cfg.rest}
        onChange={(v) => set({ rest: v, picked: null })}
        options={[
          { value: null, label: "Off" },
          { value: "bottom", label: "Below" },
          { value: "top", label: "Above" },
        ]}
      />
    ),
  };
  const lights = { topTread: "toptread", landing: "landing", slope: "landing", width: "width" };
  const foot = {
    tread: () => (
      <div className="py-1">
        {stair && <StepDetail riser={stair.riser} tread={stair.tread} />}
        <p className="flex justify-between text-[11px] font-bold text-lime-800">
          2 risers + tread = {rules.comfortMin}–{rules.comfortMax}
          <button type="button" onClick={() => actions.setRules((r) => ({ ...r, ...WIDE_RANGE }))} title={`Risers ${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser} cm, treads from ${WIDE_RANGE.minTread} cm`} className="font-black text-lime-900 underline">
            Wider limits
          </button>
        </p>
      </div>
    ),
    more: () => (
      <button type="button" onClick={actions.reset} className="py-2 text-xs font-black text-lime-900 underline">
        Reset all settings
      </button>
    ),
  };

  return (
    <section ref={root} aria-label="Settings" className="border-4 border-black bg-white shadow-[4px_4px_0px_#000]">
      {ROWS.map((g) => {
        const on = open === g.id;
        const { value, auto } = rowValue(g.id, cfg, stair);
        return (
          <div key={g.id} className="border-t-2 border-black/20 first:border-t-0" data-row={g.id}>
            <button type="button" onClick={() => onOpen(on ? null : g.id)} aria-expanded={on} className={`flex h-11 w-full items-center gap-2 px-3 text-left transition-colors duration-200 ${on ? "bg-lime-300" : "hover:bg-lime-100"}`}>
              <span className="text-sm font-bold text-black">{g.label}</span>
              <span className={`ml-auto min-w-0 truncate font-mono text-sm ${auto ? "font-bold text-lime-800" : "font-black text-black"}`}>
                {value}
                {auto && value && <span className="ml-1.5 font-sans text-[11px] font-bold text-lime-700">auto</span>}
              </span>
              <ChevronRight className={`h-4 w-4 shrink-0 text-lime-800 transition-transform duration-200 ${on ? "rotate-90" : ""}`} strokeWidth={3} />
            </button>
            <AnimatePresence initial={false}>
              {on && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden bg-lime-50">
                  <div className="divide-y divide-lime-700/25 px-3">
                    {SETTINGS.filter((s) => s.row === g.id).map((s) => {
                      const body = control[s.id]();
                      if (!body) return null;
                      return (
                        <div
                          key={`${s.id}-${pulse?.id === s.id ? pulse.n : 0}`}
                          data-setting={s.id}
                          onMouseEnter={() => onHighlight(lights[s.id] ?? null)}
                          onMouseLeave={() => onHighlight(null)}
                          className={`flex min-h-11 flex-wrap items-center justify-between gap-x-2 gap-y-1.5 py-1.5 ${pulse?.id === s.id ? "stairs-pulse" : ""}`}
                        >
                          <span className="text-xs font-bold text-black">{s.name}</span>
                          {body}
                        </div>
                      );
                    })}
                    {foot[g.id]?.()}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </section>
  );
}

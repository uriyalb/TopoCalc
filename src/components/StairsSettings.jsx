import React, { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { ArrowUpRight, ChevronRight, Minus, Plus } from "lucide-react";
import { MiniStepper } from "@/components/StairsLandingCard";
import { GROUPS, SETTINGS, flowName, groupSummary, settingOf } from "@/lib/stairSettings";
import { DEFAULT_RULES, WIDE_RANGE, fmtCm } from "@/lib/stairs";

const ROUNDING = [
  { value: 1, label: "1 cm" },
  { value: 0.5, label: "0.5" },
  { value: 0.1, label: "1 mm" },
];

export function Switch({ on, onChange, label, water }) {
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

function Choice({ label, options, value, onChange, water, className = "" }) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex border-2 border-black bg-white ${className}`}>
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`h-7 flex-1 whitespace-nowrap border-r-2 border-black px-2 text-[11px] font-black uppercase transition-colors duration-200 last:border-r-0 ${value === o.value ? (water ? "bg-sky-700 text-white" : "bg-lime-900 text-lime-100") : "text-black hover:bg-lime-100"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A number typed in place, taken when you leave it or press Enter. */
function NumberBox({ value, onChange, label, min = 0, className = "w-12" }) {
  const [draft, setDraft] = useState(null);
  return (
    <input
      aria-label={label}
      inputMode="decimal"
      value={draft ?? fmtCm(value)}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        const n = parseFloat(draft);
        if (draft != null && Number.isFinite(n) && n > 0 && n >= min) onChange(n);
        setDraft(null);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={`h-8 border-2 border-black bg-white text-center font-mono text-sm font-black outline-none focus:bg-lime-50 ${className}`}
    />
  );
}

const Range = ({ from, to, onFrom, onTo, label }) => (
  <span className="flex items-center gap-1 text-xs font-black">
    <NumberBox value={from} onChange={onFrom} label={`${label}, least`} />–
    <NumberBox value={to} onChange={onTo} label={`${label}, most`} />
    <span className="w-5 text-lime-700">cm</span>
  </span>
);

/** The stair's pieces by number: choosing one opens it on the drawing. */
const Pieces = ({ ids, selected, onPick, label }) => (
  <span className="flex flex-wrap justify-end gap-1">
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

/**
 * Every setting in one list, by name. What belongs to the whole stair is changed here; what belongs
 * to one landing or flight opens on the drawing. A closed group still says its values.
 * `pulse` { id, n } flashes a row when something else pointed to it.
 */
export default function StairsSettings({ cfg, stair, rules, open, onOpen, pulse, selected, canStretch, actions, onHighlight }) {
  const adv = cfg.mode === "advanced";
  const root = useRef(null);
  useEffect(() => {
    if (!pulse || settingOf(pulse.id)?.at === "top") return undefined;
    // once the group has opened
    const timer = setTimeout(() => root.current?.querySelector(`[data-setting="${pulse.id}"]`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 220);
    return () => clearTimeout(timer);
  }, [pulse]);

  const { set, setRule, goAdvanced, jump } = actions;
  const landingIds = (stair?.landingLengths ?? []).map((_, i) => `l${i}`);
  const flightIds = (stair?.flights ?? []).map((_, i) => `f${i}`);
  const none = (text) => <span className="text-xs font-bold text-lime-800">{text}</span>;

  const control = {
    tread: () =>
      stair && (
        <span className="flex items-center gap-1.5">
          {cfg.tread != null && (
            <button type="button" onClick={() => actions.setTread(null)} className="text-[11px] font-black uppercase text-lime-900 underline">
              Auto
            </button>
          )}
          <span className="flex border-2 border-black bg-white">
            <button type="button" aria-label="Shallower step" onClick={() => actions.setTread(stair.tread - 1)} className="flex w-7 items-center justify-center border-r-2 border-black hover:bg-lime-200">
              <Minus className="h-3.5 w-3.5" strokeWidth={3} />
            </button>
            <span className="flex h-7 w-14 items-center justify-center font-mono text-sm font-black">{fmtCm(stair.tread)} cm</span>
            <button type="button" aria-label="Deeper step" onClick={() => actions.setTread(stair.tread + 1)} className="flex w-7 items-center justify-center border-l-2 border-black hover:bg-lime-200">
              <Plus className="h-3.5 w-3.5" strokeWidth={3} />
            </button>
          </span>
        </span>
      ),
    topTread: () => (
      <span className="flex items-center gap-2">
        {cfg.topTreadOn && <MiniStepper label="top tread" cm={cfg.topTread} step={5} min={20} onChange={(v) => set({ topTread: v }, "topTread")} />}
        <Switch on={cfg.topTreadOn} onChange={(v) => set({ topTreadOn: v })} label="Top tread" />
      </span>
    ),
    riserRange: () => <Range label="Riser" from={cfg.rules.minRiser} to={cfg.rules.maxRiser} onFrom={(v) => setRule("minRiser", v)} onTo={(v) => setRule("maxRiser", v)} />,
    treadRange: () => <Range label="Tread" from={rules.minTread} to={rules.maxTread} onFrom={(v) => setRule("minTread", v)} onTo={(v) => setRule("maxTread", v)} />,
    rounding: () => <Choice label="Round risers to" options={ROUNDING} value={cfg.rounding[cfg.mode]} onChange={(v) => setRule("roundTo", v)} />,
    odd: () => <Switch on={rules.oddOnly} onChange={(v) => setRule("oddOnly", v)} label="Odd steps only" />,
    maxFlight: () => <MiniStepper label="max flight height" cm={rules.maxFlightRise} step={5} min={15} onChange={(v) => setRule("maxFlightRise", v)} />,
    oneFlight: () => (flightIds.length > 0 ? <Pieces label="Flight" ids={flightIds} selected={selected} onPick={(id) => jump(id, "steps")} /> : none("—")),
    landing: () => <MiniStepper label="landing length, all" cm={rules.landingLength} min={60} onChange={actions.setLandings} />,
    slope: () => (
      <span className="flex items-center gap-2">
        {cfg.slopeOn && (
          <>
            <input
              type="range"
              min="1"
              max="2"
              step="0.1"
              value={cfg.slope}
              onChange={(e) => set({ slope: Math.round(parseFloat(e.target.value) * 10) / 10 }, "slope")}
              aria-label="Landing slope, percent"
              className="h-3 w-20 cursor-pointer accent-sky-700"
            />
            <span className="w-9 text-right font-mono text-sm font-black text-sky-800">{cfg.slope}%</span>
          </>
        )}
        <Switch on={cfg.slopeOn} onChange={(v) => set({ slopeOn: v })} label="Landing slope" water />
      </span>
    ),
    flow: () =>
      cfg.slopeOn ? (
        <span className="flex items-center gap-1">
          <Choice
            water
            label="Landings drain"
            value={cfg.flow}
            onChange={(v) => set({ flow: v })}
            options={[0, 90, 180, -90].map((a) => ({ value: a, label: flowName(a) }))}
          />
          <button type="button" onClick={() => landingIds[0] && jump(landingIds[0], "flow")} aria-label="Turn the arrow on the plan" title="Turn the arrow on the plan" className="flex h-7 w-6 items-center justify-center hover:text-sky-700">
            <ArrowUpRight className="h-4 w-4" strokeWidth={3} />
          </button>
        </span>
      ) : (
        none("Level")
      ),
    stretch: () => (canStretch ? <Switch on={cfg.fill} onChange={(v) => set({ fill: v })} label="Stretch landings to the max length" /> : none(landingIds.length ? "Set Max length" : "No landings")),
    oneLanding: () => (landingIds.length > 0 ? <Pieces label="Landing" ids={landingIds} selected={selected} onPick={(id) => jump(id, "length")} /> : none("No landings")),
    turn: () => (landingIds.length > 0 ? <Pieces label="Turn at landing" ids={landingIds} selected={null} onPick={(id) => jump(id, "turn")} /> : none("No landings")),
    start: () => <End name="start" cm={cfg.startLength} onChange={(v) => actions.setEnd("start", v)} />,
    end: () => <End name="end" cm={cfg.endLength} onChange={(v) => actions.setEnd("end", v)} />,
    path: () => (
      <Choice
        label="Path takes the rest"
        value={cfg.rest}
        onChange={(v) => set({ rest: v, picked: null })}
        options={[
          { value: null, label: "Off" },
          { value: "bottom", label: "Bottom" },
          { value: "top", label: "Top" },
        ]}
      />
    ),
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
  };
  const lights = { topTread: "toptread", landing: "landing", slope: "landing", width: "width", tread: "tread", repeat: "flights" };

  return (
    <section ref={root} aria-label="All settings">
      <h3 className="mb-1 text-xs font-black uppercase text-lime-800">All settings</h3>
      <div className="border-4 border-black bg-lime-100">
        {GROUPS.map((g) => {
          const on = open === g.id;
          return (
            <div key={g.id} className="border-t-2 border-black first:border-t-0" data-group={g.id}>
              <div className={`flex h-[34px] items-center transition-colors duration-200 ${on ? "bg-lime-300" : "hover:bg-lime-200"}`} data-setting={g.id === "flights" ? "repeat" : undefined}>
                <button type="button" onClick={() => onOpen(on ? null : g.id)} aria-expanded={on} className="flex h-full min-w-0 flex-1 items-center gap-1.5 px-1.5 text-left">
                  <ChevronRight className={`h-4 w-4 shrink-0 transition-transform duration-200 ${on ? "rotate-90" : ""}`} strokeWidth={3} />
                  <span className="text-xs font-black uppercase text-black">{g.label}</span>
                  <span className="ml-auto truncate pr-1 font-mono text-xs font-bold text-lime-900">{groupSummary(g.id, cfg, stair, rules)}</span>
                </button>
                {g.id === "flights" && (
                  <Choice
                    label="Steps in every flight"
                    value={cfg.repeat}
                    onChange={actions.setRepeat}
                    className="mr-1"
                    options={[null, 3, 5, ...(cfg.repeat && ![3, 5].includes(cfg.repeat) ? [cfg.repeat] : [])].map((n) => ({
                      value: n,
                      label: `${n == null ? "Auto" : `${n} steps`}${cfg.repeat === n && adv && Object.keys(cfg.flightSteps).length > 0 ? "*" : ""}`,
                    }))}
                  />
                )}
              </div>
              <AnimatePresence initial={false}>
                {on && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden bg-lime-50">
                    <div className="divide-y divide-lime-700/30 border-t-2 border-black px-2">
                      {SETTINGS.filter((s) => s.group === g.id && control[s.id]).map((s) => {
                        const off = s.advanced && !adv;
                        return (
                          <div
                            key={`${s.id}-${pulse?.id === s.id ? pulse.n : 0}`}
                            data-setting={s.id}
                            onMouseEnter={() => onHighlight(lights[s.id] ?? null)}
                            onMouseLeave={() => onHighlight(null)}
                            className={`flex min-h-10 flex-wrap items-center justify-between gap-x-2 gap-y-1 py-1 ${pulse?.id === s.id ? "stairs-pulse" : ""}`}
                          >
                            <span className="text-xs font-black leading-tight text-black">
                              {s.name}
                              {s.hint && <span className="block text-[10px] font-bold text-lime-800">{s.hint}</span>}
                            </span>
                            {off ? (
                              <button type="button" onClick={() => goAdvanced(s.id)} aria-label={`${s.name}: off. Turn on in Advanced`} className="flex h-7 items-center gap-1.5 border-2 border-black bg-white px-2 text-[11px] font-black uppercase hover:bg-lime-300">
                                Off <span className="bg-lime-900 px-1 text-[9px] text-lime-100">Advanced</span>
                              </button>
                            ) : (
                              control[s.id]()
                            )}
                          </div>
                        );
                      })}
                      {g.id === "steps" && (
                        <div className="flex items-center justify-between py-1.5 text-[11px] font-bold text-lime-800">
                          <span>
                            2 risers + tread = {rules.comfortMin}–{rules.comfortMax} cm
                          </span>
                          <span className="flex gap-3">
                            <button type="button" onClick={() => actions.setRules((r) => ({ ...r, ...WIDE_RANGE }))} title={`Risers ${WIDE_RANGE.minRiser}–${WIDE_RANGE.maxRiser} cm, treads from ${WIDE_RANGE.minTread} cm`} className="font-black uppercase text-lime-900 underline">
                              Wide limits
                            </button>
                            <button type="button" onClick={() => actions.setRules((r) => ({ ...r, minRiser: DEFAULT_RULES.minRiser, maxRiser: DEFAULT_RULES.maxRiser, minTread: DEFAULT_RULES.minTread, maxTread: DEFAULT_RULES.maxTread }))} className="font-black uppercase text-lime-900 underline">
                              Reset
                            </button>
                          </span>
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function End({ name, cm, onChange }) {
  return (
    <span className="flex items-center gap-2">
      {cm > 0 && <MiniStepper label={`${name} landing`} cm={cm} min={30} onChange={onChange} />}
      <Switch on={cm > 0} onChange={(v) => onChange(v ? null : 0)} label={`Landing at the ${name}`} />
    </span>
  );
}

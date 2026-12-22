import React from "react";
import { motion, useReducedMotion } from "framer-motion";

const FOR = { basic: "Quick sizing", advanced: "Adds slopes, top treads and end landings" };

/** Basic or Advanced. The list of settings is the same in both. */
export default function ModeSwitch({ mode, onMode }) {
  const still = useReducedMotion();
  return (
    <div>
      <div role="radiogroup" aria-label="Level of detail" className="flex border-4 border-black bg-white">
        {[
          { id: "basic", label: "Basic" },
          { id: "advanced", label: "Advanced" },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            role="radio"
            aria-checked={mode === m.id}
            title={FOR[m.id]}
            onClick={() => onMode(m.id)}
            className={`relative h-9 flex-1 text-xs font-black uppercase ${mode === m.id ? "text-lime-100" : "text-black hover:bg-lime-100"}`}
          >
            {mode === m.id && <motion.span layoutId="stairs-mode" className="absolute inset-0 bg-lime-900" transition={still ? { duration: 0 } : { duration: 0.2 }} />}
            <span className="relative">{m.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

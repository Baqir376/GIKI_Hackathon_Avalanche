"use client";

import { AnimatePresence, motion, useInView, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ease } from "./fx";

/** Looping illustration of the core flow. Real transactions for each step are linked under the hero. */
const STEPS = [
  { ms: 1500, caption: "Supplier uploads a PKR 10M invoice. AI reads it, and the FBR QR code confirms it." },
  { ms: 2000, caption: "Four independent verifiers each sign their check (EIP-712)." },
  { ms: 1500, caption: "Avalanche re-verifies every signature, then opens 80% eligible capacity." },
  { ms: 1400, caption: "Bank A finances PKR 5M." },
  { ms: 1400, caption: "Bank B gets a different-looking PDF of the same invoice. It's matched, and B finances PKR 3M." },
  { ms: 2200, caption: "Bank C asks for PKR 2M. The contract reverts the request: no capacity left." },
  { ms: 2200, caption: "PKR 8M financed by two banks. Zero double-financing." },
];
const VERIFIERS = ["Identity", "Invoice + FBR", "Buyer · WhatsApp", "Duplicate"];

export function StoryHero() {
  const ref = useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { amount: 0.3 });
  const reduce = useReducedMotion();
  const [step, setStep] = useState(reduce ? 6 : 0);
  const [cycle, setCycle] = useState(0);

  useEffect(() => {
    if (!inView || reduce) return;
    const t = setTimeout(() => {
      if (step === STEPS.length - 1) { setStep(0); setCycle((c) => c + 1); } else setStep(step + 1);
    }, STEPS[step].ms);
    return () => clearTimeout(t);
  }, [step, inView, reduce]);

  return (
    <div ref={ref} className="panel relative overflow-hidden p-5 sm:p-6">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(600px_circle_at_80%_0%,rgb(85_70_232/0.12),transparent_60%)]" />
      <div className="relative flex items-center justify-between text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">
        <span>Live flow · illustration</span>
        <span className="flex gap-1">{STEPS.map((_, i) => (
          <motion.span key={i} className="h-1 rounded-full" animate={{ width: i === step ? 18 : 6, backgroundColor: i <= step ? "#1d8a52" : "rgba(255,255,255,0.15)" }} transition={{ duration: 0.4 }} />
        ))}</span>
      </div>

      <div key={cycle} className="relative mt-5 grid gap-4">
        {/* Invoice */}
        <div className="flex items-center gap-4">
          <motion.div initial={{ opacity: 0, x: -20, rotate: -3 }} animate={{ opacity: 1, x: 0, rotate: 0 }} transition={{ duration: 0.7, ease }}
            className="relative w-44 shrink-0 overflow-hidden rounded-xl border border-fg/10 bg-fg/[0.04] p-3">
            <div className="font-mono text-[10px] text-fg-3">SALES TAX INVOICE</div>
            <div className="mt-1 text-xs font-medium">INV-2026-0042</div>
            <div className="mt-2 space-y-1">{[70, 90, 55].map((w, i) => <div key={i} className="h-1 rounded bg-fg/10" style={{ width: `${w}%` }} />)}</div>
            <div className="mt-2 flex items-end justify-between">
              <div className="grid h-7 w-7 grid-cols-3 gap-px rounded-sm bg-fg/80 p-0.5">{Array.from({ length: 9 }).map((_, i) => <span key={i} className={[0, 2, 4, 6, 8, 5].includes(i) ? "bg-ink" : "bg-white"} />)}</div>
              <div className="text-sm font-semibold tabular-nums">PKR 10M</div>
            </div>
            {step === 0 && <span className="absolute inset-x-0 h-8 bg-gradient-to-b from-transparent via-mint/40 to-transparent animate-scan" />}
          </motion.div>
          <div className="min-w-0 flex-1 space-y-1.5">
            {[["supplier", "Demo Textiles"], ["fbr qr", "matches total"], ["ai fields", "12/12 corroborated"]].map(([k, v], i) => (
              <motion.div key={k} initial={{ opacity: 0, x: 10 }} animate={step >= 0 ? { opacity: 1, x: 0 } : {}} transition={{ delay: 0.3 + i * 0.2, ease }}
                className="flex items-center justify-between rounded-lg bg-fg/[0.03] px-2.5 py-1.5 text-[11px]">
                <span className="font-mono uppercase tracking-wider text-fg-3">{k}</span><span className="text-mint">{v} ✓</span>
              </motion.div>
            ))}
          </div>
        </div>

        {/* Verifiers → contract */}
        <div className="grid grid-cols-4 gap-2">
          {VERIFIERS.map((v, i) => {
            const on = step > 1 || (step === 1);
            return (
              <motion.div key={v} className="relative rounded-xl border px-2 py-2 text-center text-[11px]"
                animate={{ borderColor: on ? "rgba(126,224,129,0.45)" : "rgba(22,33,28,0.08)", backgroundColor: on ? "rgba(126,224,129,0.07)" : "rgba(22,33,28,0.02)" }}
                transition={{ delay: step === 1 ? i * 0.4 : 0, duration: 0.4 }}>
                <motion.div className="mx-auto mb-1 grid h-5 w-5 place-items-center rounded-full text-[10px] text-ink"
                  animate={{ scale: on ? [0.6, 1.2, 1] : 0.6, backgroundColor: on ? "#1d8a52" : "#ece6d8" }}
                  transition={{ delay: step === 1 ? i * 0.4 : 0, duration: 0.45 }}>{on ? "✓" : ""}</motion.div>
                <span className={on ? "text-fg" : "text-fg-3"}>{v}</span>
                {step === 1 && (
                  <motion.span className="absolute -bottom-3 left-1/2 h-3 w-px bg-gradient-to-b from-mint to-transparent"
                    initial={{ scaleY: 0, opacity: 0 }} animate={{ scaleY: 1, opacity: [0, 1, 0] }} transition={{ delay: i * 0.4 + 0.3, duration: 0.6 }} />
                )}
              </motion.div>
            );
          })}
        </div>

        <motion.div className="flex items-center justify-between rounded-xl border px-3 py-2 text-xs"
          animate={{ borderColor: step >= 2 ? "rgba(77,141,255,0.5)" : "rgba(22,33,28,0.08)", boxShadow: step === 2 ? "0 0 40px -6px rgba(77,141,255,0.55)" : "0 0 0 0 rgba(0,0,0,0)" }}
          transition={{ duration: 0.5 }}>
          <span className="flex items-center gap-2"><span className="h-2 w-2 rotate-45 bg-iris" /> VerityRegistry · Avalanche</span>
          <AnimatePresence mode="wait">
            <motion.span key={step >= 2 ? "on" : "off"} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
              className={`font-mono ${step >= 2 ? "text-iris" : "text-fg-3"}`}>
              {step >= 2 ? "4/4 signatures valid · capacity 80% = PKR 8M" : "awaiting signatures…"}
            </motion.span>
          </AnimatePresence>
        </motion.div>

        {/* Capacity vessel */}
        <div>
          <div className="mb-1.5 flex justify-between text-[11px] text-fg-3"><span>Eligible capacity · PKR 8M</span>
            <span className={step >= 4 ? "text-rose" : "text-mint"}>{step >= 4 ? "PKR 0 available" : step >= 3 ? "PKR 3M available" : "PKR 8M available"}</span></div>
          <div className="relative flex h-11 items-stretch gap-2">
            <div className="relative flex flex-1 overflow-hidden rounded-xl border border-fg/10 bg-fg/[0.03]">
              <motion.div className="flex items-center justify-center bg-gradient-to-r from-bank-a/90 to-bank-a/60 text-[11px] font-semibold text-ink"
                initial={{ width: 0 }} animate={{ width: step >= 3 ? "62.5%" : 0 }} transition={{ type: "spring", stiffness: 140, damping: 18 }}>
                {step >= 3 && "Bank A · 5M"}
              </motion.div>
              <motion.div className="flex items-center justify-center bg-gradient-to-r from-bank-b/90 to-bank-b/60 text-[11px] font-semibold text-ink"
                initial={{ width: 0 }} animate={{ width: step >= 4 ? "37.5%" : 0 }} transition={{ type: "spring", stiffness: 140, damping: 18 }}>
                {step >= 4 && "Bank B · 3M"}
              </motion.div>
              {step >= 2 && step < 3 && <span className="absolute inset-0 animate-pulse bg-mint/[0.06]" />}
              {step === 5 && <motion.span className="absolute inset-y-0 right-0 w-1 bg-rose" initial={{ opacity: 0 }} animate={{ opacity: [0, 1, 0, 1, 0] }} transition={{ delay: 0.25, duration: 0.8 }} />}
            </div>
            {/* incoming-request lane: Bank C's block hits the full vessel's edge and is pushed back */}
            <div className="relative w-[21%] rounded-xl border border-dashed border-fg/10">
              <AnimatePresence>
                {step === 5 && (
                  <motion.div className="absolute inset-0 flex items-center justify-center rounded-xl border border-rose/60 bg-rose/20 text-[11px] font-semibold text-rose"
                    initial={{ x: 60, opacity: 0 }} animate={{ x: [60, -10, 8, -4, 2, 0], opacity: 1 }} exit={{ y: 24, opacity: 0, rotate: 10 }}
                    transition={{ duration: 0.9, ease }}>
                    Bank C · 2M
                  </motion.div>
                )}
              </AnimatePresence>
              {step !== 5 && <span className="absolute inset-0 grid place-items-center font-mono text-[10px] text-fg-3">requests</span>}
            </div>
          </div>
          <div className="mt-2 h-5">
            <AnimatePresence>
              {step === 5 && (
                <motion.div initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ delay: 0.5 }}
                  className="inline-flex items-center gap-2 rounded-md bg-rose/10 px-2 py-0.5 font-mono text-[10.5px] text-rose ring-1 ring-rose/30">
                  REVERTED · InsufficientCapacity(2,000,000, 0)
                </motion.div>
              )}
              {step === 6 && (
                <motion.div initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                  className="inline-flex items-center gap-2 font-mono text-[10.5px] text-mint">
                  ✓ invariant held: reserved + allocated ≤ capacity
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      <div className="relative mt-3 h-10 border-t border-fg/[0.06] pt-3 text-sm text-fg-2">
        <AnimatePresence mode="wait">
          <motion.p key={step} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.35 }}>
            {STEPS[step].caption}
          </motion.p>
        </AnimatePresence>
      </div>
    </div>
  );
}

"use client";

/* Landing-page playground:
   - ContractPlayground: drag bank requests into the shared capacity; over-limit requests bounce off exactly like the contract. */

import { AnimatePresence, LayoutGroup, motion, useMotionTemplate, useMotionValue, useSpring } from "motion/react";
import { GripVertical, Landmark, RotateCcw, ShieldX, Swords, Zap } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { ease } from "./fx";
import { Note } from "./landing/Sections";

/* ───────────────────────────── ContractPlayground ───────────────────────────── */
const M = 1_000_000;
const CAPACITY = 8 * M;
const REQS = [
  { id: "a", bank: "Bank A", amount: 5 * M, color: "#1f9e8f" },
  { id: "b", bank: "Bank B", amount: 3 * M, color: "#3b5ba5" },
  { id: "c", bank: "Bank C", amount: 2 * M, color: "#e08e0b" },
  { id: "d", bank: "Bank D", amount: 1 * M, color: "#1d8a52" },
];
type Log = { k: number; ok: boolean; text: string };

export function ContractPlayground() {
  const [taken, setTaken] = useState<string[]>([]);
  const [log, setLog] = useState<Log[]>([]);
  const [shake, setShake] = useState(0);
  const [hot, setHot] = useState(false);
  const vessel = useRef<HTMLDivElement>(null);
  const used = taken.reduce((s, id) => s + REQS.find((r) => r.id === id)!.amount, 0);
  const left = CAPACITY - used;
  const counter = useRef(0);
  const dragged = useRef(false); // a drag must not also count as a tap

  const push = (l: Omit<Log, "k">) => setLog((x) => [{ ...l, k: ++counter.current }, ...x].slice(0, 5));
  const request = (id: string, usedNow = used) => {
    const r = REQS.find((q) => q.id === id)!;
    if (usedNow + r.amount <= CAPACITY) {
      setTaken((t) => [...t, id]);
      push({ ok: true, text: `reserve(${r.bank}, ${r.amount / M}M) → ok · ${(CAPACITY - usedNow - r.amount) / M}M left` });
      return usedNow + r.amount;
    }
    setShake((s) => s + 1);
    push({ ok: false, text: `reserve(${r.bank}, ${r.amount / M}M) → REVERT InsufficientCapacity(${r.amount / M}M, ${(CAPACITY - usedNow) / M}M)` });
    return usedNow;
  };
  const reset = () => { setTaken([]); setLog([]); };
  const race = () => {
    // two banks fire in the same block for the last slice: one transaction is ordered first, the other reverts
    let u = 0;
    setTaken([]); setLog([]);
    u = request("a", u);
    const [first, second] = Math.random() < 0.5 ? ["b", "c"] : ["c", "b"];
    setTimeout(() => { const u2 = request(first, u); setTimeout(() => { const u3 = request(second, u2); setTimeout(() => request("d", u3), 650); }, 650); }, 650);
  };

  const overVessel = (pt: { x: number; y: number }) => {
    const r = vessel.current?.getBoundingClientRect();
    return !!r && pt.x > r.left - 30 && pt.x < r.right + 30 && pt.y > r.top - 40 && pt.y < r.bottom + 40;
  };

  return (
    <section id="play" className="scroll-mt-24">
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <div className="text-[13px] font-bold uppercase tracking-[0.16em] text-saffron">Try it yourself</div>
          <h2 className="mt-3 max-w-3xl font-display text-[clamp(2.3rem,4.6vw,3.8rem)] font-semibold leading-[1.02]">
            Drag a bank in. <span className="italic text-brand">Try to over‑lend.</span>
          </h2>
          <p className="mt-5 max-w-xl text-[18px] leading-relaxed text-fg-2">One PKR 10M invoice gives PKR 8M of shared capacity. Drag (or tap) a bank&apos;s request into the vessel. The rule is the same one the contract enforces on Avalanche: <span className="font-mono text-[13px] text-fg">reserved + allocated ≤ capacity</span>.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={race} data-cursor="Race" className="inline-flex items-center gap-2 rounded-xl bg-fg/[0.06] px-4 py-2.5 text-sm font-semibold ring-1 ring-fg/15 transition hover:bg-fg/[0.1]"><Swords size={15} /> Race two banks</button>
          <button onClick={reset} data-cursor="Reset" className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm text-fg-2 ring-1 ring-fg/10 transition hover:text-fg"><RotateCcw size={15} /> Reset</button>
        </div>
      </div>

      <LayoutGroup>
        <div className="mt-10 grid gap-6 lg:grid-cols-[300px_1fr]">
          {/* tray of requests */}
          <div className="panel relative rounded-3xl p-4">
            <Note className="absolute -bottom-24 left-10 z-10 hidden lg:block" arrow="up-right" rotate={-4} delay={0.4}>{"drag one in!"}</Note>
            <div className="px-1 pb-3 text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">Requests</div>
            <div className="space-y-2.5">
              {REQS.map((r) => (
                <div key={r.id} className="h-[60px]">
                  {!taken.includes(r.id) && (
                    <motion.button layoutId={`req-${r.id}`} drag dragSnapToOrigin dragElastic={0.6} whileDrag={{ scale: 1.06, rotate: -2, zIndex: 50, cursor: "grabbing" }}
                      whileHover={{ scale: 1.02 }} whileTap={{ scale: 0.97 }}
                      onDragStart={() => { dragged.current = true; setHot(true); }}
                      onDragEnd={(_, info) => { setHot(false); if (overVessel(info.point)) request(r.id); setTimeout(() => { dragged.current = false; }, 0); }}
                      onClick={() => { if (dragged.current) { dragged.current = false; return; } request(r.id); }}
                      transition={{ type: "spring", stiffness: 380, damping: 30 }}
                      data-cursor="Drag" title={`${r.bank} requests PKR ${r.amount / M}M`}
                      className="relative flex h-[60px] w-full touch-none items-center gap-3 rounded-2xl px-3 text-left text-white shadow-[0_5px_0_rgb(22_33_28/0.25),0_14px_24px_-14px_rgb(22_33_28/0.6)]"
                      style={{ background: r.color }}>
                      <GripVertical size={16} className="opacity-50" />
                      <Landmark size={18} />
                      <span className="flex-1 font-semibold">{r.bank}</span>
                      <span className="num text-xl font-bold">{r.amount / M}M</span>
                    </motion.button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* the vessel */}
          <div className="panel relative overflow-hidden rounded-3xl p-6">
            <div className="flex items-baseline justify-between">
              <div>
                <div className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">Shared capacity · one invoice</div>
                <div className="num mt-1 text-4xl font-semibold">
                  PKR <motion.span key={left} initial={{ y: -12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="inline-block">{left / M}M</motion.span>
                  <span className="ml-2 text-base font-semibold text-fg-3">left of 8M</span>
                </div>
              </div>
              <span className={`rounded-full px-3 py-1 font-mono text-[11px] ring-1 ${left === 0 ? "bg-rose/10 text-rose ring-rose/30" : "bg-mint/10 text-mint ring-mint/30"}`}>
                {used / M}M + 0 ≤ 8M {left === 0 ? "· full" : "✓"}
              </span>
            </div>

            <motion.div ref={vessel} key={shake} animate={shake ? { x: [0, -14, 12, -8, 5, 0] } : {}} transition={{ duration: 0.5 }}
              className={`relative mt-6 flex h-28 overflow-hidden rounded-2xl bg-ink/70 ring-1 ring-inset transition-shadow duration-300 ${hot ? "ring-saffron/70 shadow-[0_0_60px_-10px_rgb(15_76_58/0.6)]" : "ring-fg/10"}`}>
              {/* tick marks every 1M */}
              <div aria-hidden className="pointer-events-none absolute inset-0 flex">
                {Array.from({ length: 8 }).map((_, i) => <div key={i} className="flex-1 border-r border-dashed border-fg/[0.07] last:border-0" />)}
              </div>
              {taken.map((id) => {
                const r = REQS.find((q) => q.id === id)!;
                return (
                  <motion.div key={id} layoutId={`req-${id}`} transition={{ type: "spring", stiffness: 260, damping: 24 }}
                    className="relative flex flex-col items-center justify-center text-white" style={{ width: `${(r.amount / CAPACITY) * 100}%`, background: r.color }}>
                    <span className="text-xs font-bold">{r.bank}</span>
                    <span className="num text-2xl font-bold">{r.amount / M}M</span>
                  </motion.div>
                );
              })}
              {!taken.length && <div className="absolute inset-0 grid place-items-center text-sm text-fg-3">Drop a request here</div>}
              <AnimatePresence>
                {shake > 0 && log[0] && !log[0].ok && (
                  <motion.div key={`x${shake}`} initial={{ opacity: 0.9 }} animate={{ opacity: 0 }} transition={{ duration: 0.9 }}
                    className="pointer-events-none absolute inset-0 bg-rose/30" />
                )}
              </AnimatePresence>
            </motion.div>

            {/* event log, newest first */}
            <ul className="mt-5 space-y-1.5 font-mono text-[12px]" aria-live="polite">
              <AnimatePresence initial={false}>
                {log.map((l) => (
                  <motion.li key={l.k} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }}
                    className={`flex items-center gap-2 ${l.ok ? "text-mint" : "text-rose"}`}>
                    {l.ok ? <Zap size={13} /> : <ShieldX size={13} />} {l.text}
                  </motion.li>
                ))}
              </AnimatePresence>
              {!log.length && <li className="text-fg-3">{"// waiting for a request…"}</li>}
            </ul>
            <p className="mt-4 text-xs text-fg-3">An in-page simulation of the rule. The real one runs in VerityRegistry on Fuji; see Proof below for live reverted transactions.</p>
          </div>
        </div>
      </LayoutGroup>
    </section>
  );
}

"use client";

/* The opening sequence. Instead of a fake progress bar, the site opens by actually checking the network:
   each verifier node lights when /api/health reports it online, the chain node shows the real Fuji block,
   then the paper curtain lifts and the hero assembles. ~1.8s, once per session, any click/key skips it,
   and it is skipped entirely under reduced motion or ?nointro. */

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Box, Copy, Fingerprint, MessageCircle, ScanLine } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Mark } from "@/components/fx";
import { API } from "@/lib/api";
const ease = [0.22, 1, 0.36, 1] as const;

declare global { interface Window { __vfIntroDone?: boolean } }

function finish() {
  window.__vfIntroDone = true;
  window.dispatchEvent(new Event("vf:intro-done"));
}

/** True once the opening has handed over to the page (immediately if it was skipped). */
export function useIntroDone() {
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (window.__vfIntroDone) { setDone(true); return; }
    const on = () => setDone(true);
    window.addEventListener("vf:intro-done", on);
    return () => window.removeEventListener("vf:intro-done", on);
  }, []);
  return done;
}

const NODES = [
  { k: "1", label: "Identity", icon: Fingerprint },
  { k: "2", label: "Invoice + FBR", icon: ScanLine },
  { k: "3", label: "Buyer", icon: MessageCircle },
  { k: "4", label: "Duplicate", icon: Copy },
];

export function Opening() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(false);
  const [lit, setLit] = useState(0);              // how many verifier nodes are lit
  const [health, setHealth] = useState<any>(null);
  const [leaving, setLeaving] = useState(false);
  const timers = useRef<number[]>([]);
  const left = useRef(false);
  const decided = useRef<boolean | null>(null); // play-or-skip is decided once per mount (StrictMode re-runs effects)

  useEffect(() => {
    if (decided.current === null) {
      decided.current = !(reduce || sessionStorage.getItem("vf.intro") || new URLSearchParams(location.search).has("nointro"));
      if (decided.current) sessionStorage.setItem("vf.intro", "1");
    }
    if (!decided.current) { finish(); return; }
    left.current = false;
    setLit(0); setLeaving(false);
    setShow(true);
    document.documentElement.style.overflow = "hidden";

    const ctrl = new AbortController();
    fetch(`${API}/api/health`, { signal: ctrl.signal }).then((r) => r.json()).then(setHealth).catch((e) => { if (e?.name !== "AbortError") setHealth({ offline: true }); });

    const at = (ms: number, fn: () => void) => timers.current.push(window.setTimeout(fn, ms));
    [380, 560, 740, 920].forEach((ms, i) => at(ms, () => setLit(i + 1)));
    const leave = () => {
      if (left.current) return;
      left.current = true;
      setLeaving(true);
      finish();                                     // the hero starts assembling while the curtain lifts
      at(750, () => { setShow(false); document.documentElement.style.overflow = ""; });
    };
    at(1650, leave);
    const skipNow = () => { timers.current.forEach(clearTimeout); timers.current = []; leave(); };
    window.addEventListener("keydown", skipNow, { once: true });
    window.addEventListener("pointerdown", skipNow, { once: true });
    return () => {
      ctrl.abort(); timers.current.forEach(clearTimeout);
      window.removeEventListener("keydown", skipNow); window.removeEventListener("pointerdown", skipNow);
      document.documentElement.style.overflow = "";
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduce]);

  const block: number | undefined = health?.chain?.block;
  const ok = (k: string) => (health ? !!health.verifiers?.[k]?.ok : true);
  const chainLit = lit >= 4;

  if (typeof document === "undefined") return null;
  // portal to <body>: the route wrapper is transformed, which would trap `position: fixed`
  return createPortal(
    <AnimatePresence>
      {show && (
        <motion.div key="opening" aria-hidden className="fixed inset-0 z-[100] grid place-items-center overflow-hidden bg-ink"
          animate={leaving ? { clipPath: "inset(0 0 100% 0 round 0 0 40px 40px)" } : { clipPath: "inset(0 0 0% 0 round 0 0 0px 0px)" }}
          transition={{ duration: 0.75, ease: [0.76, 0, 0.24, 1] }}>
          <div className="ledger absolute inset-0 opacity-70" />
          <motion.div className="relative flex flex-col items-center" animate={leaving ? { y: -60, opacity: 0 } : { y: 0, opacity: 1 }} transition={{ duration: 0.5, ease }}>
            {/* wordmark */}
            <div className="flex items-center gap-3">
              <Mark size={44} draw />
              <div className="overflow-hidden">
                <motion.div initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ delay: 0.15, duration: 0.7, ease }}
                  className="font-display text-[40px] font-semibold leading-none">Verity<span className="text-saffron">Flow</span></motion.div>
              </div>
            </div>

            {/* the network handshake: 4 verifiers → contract */}
            <div className="relative mt-12 flex items-center gap-10">
              <div className="flex flex-col gap-2.5">
                {NODES.map((n, i) => {
                  const on = lit > i, Icon = n.icon, good = ok(n.k);
                  return (
                    <motion.div key={n.k} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.06, duration: 0.5, ease }}
                      className="flex items-center gap-3">
                      <motion.span className="grid h-9 w-9 place-items-center rounded-xl"
                        animate={{ backgroundColor: on ? (good ? "#1d8a52" : "#b7791f") : "#ffffff", color: on ? "#ffffff" : "#6b776f", scale: on ? [1, 1.18, 1] : 1 }}
                        transition={{ duration: 0.35 }} style={{ boxShadow: "0 0 0 1px rgb(22 33 28 / 0.08)" }}>
                        <Icon size={16} />
                      </motion.span>
                      <span className={`w-28 text-[14px] font-semibold transition-colors ${on ? "text-fg" : "text-fg-3"}`}>{n.label}</span>
                    </motion.div>
                  );
                })}
              </div>
              {/* connecting lines drawn as each node lights */}
              <svg className="absolute left-[150px] top-0 h-full w-[60px] overflow-visible" viewBox="0 0 60 174" preserveAspectRatio="none">
                {[18, 64, 110, 156].map((y, i) => (
                  <motion.path key={y} d={`M0 ${y} C 30 ${y}, 30 87, 60 87`} fill="none" stroke={lit > i ? "#0f4c3a" : "rgb(22 33 28 / 0.12)"} strokeWidth="2"
                    initial={{ pathLength: 0 }} animate={{ pathLength: lit > i ? 1 : 0.0001 }} transition={{ duration: 0.3, ease }} />
                ))}
              </svg>
              <motion.div className="relative grid h-[88px] w-[88px] place-items-center rounded-[26px] text-white"
                animate={{ backgroundColor: chainLit ? "#e84142" : "#ffffff", color: chainLit ? "#fff" : "#6b776f", scale: chainLit ? [1, 1.1, 1] : 1 }}
                transition={{ duration: 0.45 }} style={{ boxShadow: chainLit ? "0 18px 40px -14px rgb(232 65 66 / 0.7)" : "0 0 0 1px rgb(22 33 28 / 0.08)" }}>
                <Box size={30} />
                {chainLit && <span className="absolute inset-0 animate-pulse-ring rounded-[26px] ring-2 ring-avax/50" />}
              </motion.div>
            </div>

            {/* status line: real data */}
            <div className="mt-10 h-6 text-[15px] text-fg-2">
              <AnimatePresence mode="wait">
                <motion.div key={chainLit ? "chain" : lit} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
                  {chainLit
                    ? health?.offline ? "Opening in offline preview" : <>Connected to Avalanche Fuji <span className="num font-semibold text-fg">{block ? `· block #${block.toLocaleString()}` : ""}</span></>
                    : lit === 0 ? "Opening the ledger…" : `Checking verifier ${lit} of 4…`}
                </motion.div>
              </AnimatePresence>
            </div>
            <div className="mt-4 h-[3px] w-56 overflow-hidden rounded-full bg-fg/10">
              <motion.div className="h-full rounded-full bg-saffron" initial={{ width: "0%" }} animate={{ width: `${(lit / 4) * 100}%` }} transition={{ duration: 0.3, ease }} />
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

"use client";

import { motion, type MotionValue, useMotionTemplate, useMotionValue, useSpring, useTransform } from "motion/react";
import { useEffect } from "react";

/** Workspace background, built to sit under frosted-glass cards:
 *  - a slow, living colour mesh in the brand palette (forest, teal, tangerine, butter) — 50–70s cycles, never busy
 *  - floating frosted objects (a receipt, a coin, a seal, a pill) that drift and parallax with the mouse
 *  - a cursor light, a ledger grid and paper grain.
 *  All transform/opacity only (GPU-cheap); motion is reduced under prefers-reduced-motion via MotionConfig. */
export function WorkspaceBackdrop() {
  const mx = useMotionValue(0.5), my = useMotionValue(0.35);
  const sx = useSpring(mx, { stiffness: 50, damping: 20 }), sy = useSpring(my, { stiffness: 50, damping: 20 });
  useEffect(() => {
    const on = (e: PointerEvent) => { mx.set(e.clientX / innerWidth); my.set(e.clientY / innerHeight); };
    addEventListener("pointermove", on);
    return () => removeEventListener("pointermove", on);
  }, [mx, my]);
  const gx = useTransform(sx, (v) => `${v * 100}%`), gy = useTransform(sy, (v) => `${v * 100}%`);
  const light = useMotionTemplate`radial-gradient(520px circle at ${gx} ${gy}, rgb(255 209 102 / 0.22), transparent 60%)`;
  const far = useDepth(sx, sy, 14), near = useDepth(sx, sy, 46);

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#f3eee3]">
      {/* living mesh */}
      <motion.div className="absolute inset-0" style={far}>
        <Blob className="-left-[10%] -top-[18%] h-[62vh] w-[62vh] bg-[#1f9e8f]/30" dur={58} path={[[0, 0], [8, 6], [-4, 10], [0, 0]]} />
        <Blob className="-right-[8%] top-[6%] h-[58vh] w-[58vh] bg-[#ff7a2f]/25" dur={64} path={[[0, 0], [-8, 8], [-2, -6], [0, 0]]} />
        <Blob className="bottom-[-22%] left-[28%] h-[64vh] w-[72vh] bg-[#ffd166]/45" dur={70} path={[[0, 0], [6, -6], [-6, -2], [0, 0]]} />
        <Blob className="bottom-[-10%] -right-[6%] h-[46vh] w-[46vh] bg-[#0f4c3a]/22" dur={52} path={[[0, 0], [-6, -8], [4, -4], [0, 0]]} />
      </motion.div>

      {/* ledger grid, fading toward the bottom */}
      <div className="ledger absolute inset-0 opacity-70 [mask-image:linear-gradient(180deg,#000,transparent_85%)]" />
      <motion.div className="absolute inset-0" style={{ background: light }} />

      {/* floating frosted objects */}
      <motion.div className="absolute inset-0" style={near}>
        <Float className="right-[7%] top-[16%]" rot={10} dur={14}>
          <div className="glass-obj h-36 w-28 rounded-2xl p-3">
            {[70, 90, 55, 80, 40].map((w, i) => <div key={i} className="mb-2 h-1.5 rounded-full bg-[#16211c]/15" style={{ width: `${w}%` }} />)}
            <div className="mt-4 h-5 w-12 rounded-md bg-[#0f4c3a]/25" />
          </div>
        </Float>
        <Float className="bottom-[14%] right-[24%]" rot={-8} dur={17} delay={-6}>
          <div className="glass-obj grid h-20 w-20 place-items-center rounded-full">
            <span className="font-display text-2xl font-semibold text-[#0f4c3a]/50">₨</span>
          </div>
        </Float>
        <Float className="left-[30%] top-[62%]" rot={14} dur={19} delay={-3}>
          <div className="glass-obj h-12 w-36 rounded-full" />
        </Float>
        <Float className="right-[40%] top-[8%]" rot={-12} dur={16} delay={-9}>
          <div className="glass-obj grid h-16 w-16 place-items-center rounded-2xl">
            <svg width="22" height="20" viewBox="0 0 30 26"><path d="M15 2 L28 24 H20.5 L15 14.5 L9.5 24 H2 Z" fill="rgb(232 65 66 / 0.55)" /></svg>
          </div>
        </Float>
      </motion.div>
      <div className="grain absolute inset-0 opacity-[0.05] mix-blend-multiply" />
    </div>
  );
}

function Blob({ className, dur, path }: { className: string; dur: number; path: [number, number][] }) {
  return (
    <motion.div className={`absolute rounded-full blur-[90px] ${className}`}
      animate={{ x: path.map((p) => `${p[0]}vw`), y: path.map((p) => `${p[1]}vh`), scale: [1, 1.08, 0.96, 1] }}
      transition={{ duration: dur, repeat: Infinity, ease: "easeInOut" }} />
  );
}

function Float({ children, className, rot, dur, delay = 0 }: { children: React.ReactNode; className: string; rot: number; dur: number; delay?: number }) {
  return (
    <motion.div className={`absolute ${className}`} style={{ rotate: rot }}
      animate={{ y: [0, -16, 0], rotate: [rot, rot + 4, rot] }} transition={{ duration: dur, repeat: Infinity, ease: "easeInOut", delay }}>
      {children}
    </motion.div>
  );
}

function useDepth(sx: MotionValue<number>, sy: MotionValue<number>, d: number) {
  return { x: useTransform(sx, [0, 1], [d, -d]), y: useTransform(sy, [0, 1], [d, -d]) };
}

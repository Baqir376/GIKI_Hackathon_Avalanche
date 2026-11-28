"use client";

import { motion, useMotionTemplate, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { createContext, type ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";

/* ───────────────────────────── Quality (performance safety) ─────────────────────────────
   "high": 3D + custom cursor. "low": 2D fallbacks. Auto-low on reduced motion, no WebGL, or touch-only devices. */
type Quality = "high" | "low";
const QualityCtx = createContext<{ quality: Quality; webgl: boolean; finePointer: boolean; setQuality: (q: Quality) => void }>({
  quality: "high", webgl: true, finePointer: true, setQuality: () => {},
});

export function QualityProvider({ children }: { children: ReactNode }) {
  const reduce = useReducedMotion();
  const [quality, setQ] = useState<Quality>("high");
  const [webgl, setWebgl] = useState(true);
  const [finePointer, setFine] = useState(true);
  useEffect(() => {
    const c = document.createElement("canvas");
    const ok = !!(c.getContext("webgl2") || c.getContext("webgl"));
    setWebgl(ok);
    setFine(window.matchMedia("(pointer: fine)").matches);
    const saved = localStorage.getItem("vf.quality") as Quality | null;
    setQ(saved ?? (reduce || !ok ? "low" : "high"));
  }, [reduce]);
  const setQuality = useCallback((q: Quality) => { localStorage.setItem("vf.quality", q); setQ(q); }, []);
  return <QualityCtx.Provider value={{ quality, webgl, finePointer, setQuality }}>{children}</QualityCtx.Provider>;
}

export const useQuality = () => useContext(QualityCtx);

export function QualityToggle() {
  const { quality, setQuality } = useQuality();
  return (
    <button onClick={() => setQuality(quality === "high" ? "low" : "high")} data-cursor="Toggle"
      className="inline-flex items-center gap-2 rounded-full bg-fg/[0.05] px-3 py-1 text-[11px] text-fg-2 ring-1 ring-fg/10 transition hover:text-fg">
      <span className={`h-1.5 w-1.5 rounded-full ${quality === "high" ? "bg-mint" : "bg-amber"}`} />
      {quality === "high" ? "3D & motion: on" : "Lite mode"}
    </button>
  );
}

/* ───────────────────────────── Custom cursor ─────────────────────────────
   Dot follows instantly; ring follows on a spring, grows over interactive elements and shows data-cursor labels. */
export function Cursor() {
  const { quality, finePointer } = useQuality();
  const x = useMotionValue(-100), y = useMotionValue(-100);
  const rx = useSpring(x, { stiffness: 420, damping: 36, mass: 0.6 });
  const ry = useSpring(y, { stiffness: 420, damping: 36, mass: 0.6 });
  const [hover, setHover] = useState<{ on: boolean; label: string }>({ on: false, label: "" });
  const [down, setDown] = useState(false);
  const enabled = quality === "high" && finePointer;

  useEffect(() => {
    if (!enabled) return;
    document.documentElement.classList.add("vf-cursor");
    const move = (e: PointerEvent) => {
      x.set(e.clientX); y.set(e.clientY);
      const el = (e.target as HTMLElement)?.closest?.("a,button,[data-cursor],input,select,label,textarea") as HTMLElement | null;
      const label = el?.getAttribute("data-cursor") ?? "";
      setHover((h) => (h.on === !!el && h.label === label ? h : { on: !!el, label }));
    };
    const d = () => setDown(true), u = () => setDown(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerdown", d);
    window.addEventListener("pointerup", u);
    return () => {
      document.documentElement.classList.remove("vf-cursor");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerdown", d);
      window.removeEventListener("pointerup", u);
    };
  }, [enabled, x, y]);

  if (!enabled) return null;
  const size = hover.label ? 64 : hover.on ? 44 : 30;
  return (
    <>
      <motion.div aria-hidden className="pointer-events-none fixed left-0 top-0 z-[200] h-1.5 w-1.5 rounded-full bg-white mix-blend-difference"
        style={{ x, y, translateX: "-50%", translateY: "-50%" }} />
      <motion.div aria-hidden className="pointer-events-none fixed left-0 top-0 z-[199] grid place-items-center rounded-full border border-fg/70 mix-blend-difference"
        style={{ x: rx, y: ry, translateX: "-50%", translateY: "-50%" }}
        animate={{ width: size, height: size, scale: down ? 0.82 : 1, backgroundColor: hover.label ? "rgba(255,255,255,1)" : "rgba(255,255,255,0)" }}
        transition={{ type: "spring", stiffness: 380, damping: 26 }}>
        {hover.label && <span className="text-[10px] font-semibold uppercase tracking-wider text-black">{hover.label}</span>}
      </motion.div>
    </>
  );
}

/* ───────────────────────────── Magnetic wrapper ───────────────────────────── */
export function Magnetic({ children, strength = 0.35, className = "" }: { children: ReactNode; strength?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const x = useSpring(0, { stiffness: 220, damping: 15, mass: 0.4 });
  const y = useSpring(0, { stiffness: 220, damping: 15, mass: 0.4 });
  return (
    <motion.div ref={ref} className={`inline-block ${className}`} style={{ x, y }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        x.set((e.clientX - (r.left + r.width / 2)) * strength);
        y.set((e.clientY - (r.top + r.height / 2)) * strength);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}>
      {children}
    </motion.div>
  );
}

/* ───────────────────────────── 3D tilt card with glare ───────────────────────────── */
export function Tilt({ children, className = "", max = 6 }: { children: ReactNode; className?: string; max?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0.5), py = useMotionValue(0.5);
  const rotX = useSpring(useTransform(py, [0, 1], [max, -max]), { stiffness: 180, damping: 20 });
  const rotY = useSpring(useTransform(px, [0, 1], [-max, max]), { stiffness: 180, damping: 20 });
  const gx = useTransform(px, (v) => `${v * 100}%`), gy = useTransform(py, (v) => `${v * 100}%`);
  const glare = useMotionTemplate`radial-gradient(500px circle at ${gx} ${gy}, rgba(255,255,255,0.10), transparent 45%)`;
  const [on, setOn] = useState(false);
  return (
    <div style={{ perspective: 1000 }} className={className}>
      <motion.div ref={ref} className="relative h-full [transform-style:preserve-3d]" style={{ rotateX: rotX, rotateY: rotY }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const el = ref.current;
          if (!el) return;
          const r = el.getBoundingClientRect();
          px.set((e.clientX - r.left) / r.width); py.set((e.clientY - r.top) / r.height); setOn(true);
        }}
        onPointerLeave={() => { px.set(0.5); py.set(0.5); setOn(false); }}>
        {children}
        <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-300" style={{ background: glare, opacity: on ? 1 : 0 }} />
      </motion.div>
    </div>
  );
}

/* ───────────────────────────── Flashlight (cursor-revealed grid) ───────────────────────────── */
export function Flashlight({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const move = (e: PointerEvent) => {
      const me = ref.current;
      if (!me) return;
      const r = el.getBoundingClientRect();
      me.style.setProperty("--fx", `${e.clientX - r.left}px`);
      me.style.setProperty("--fy", `${e.clientY - r.top}px`);
    };
    el.addEventListener("pointermove", move);
    return () => el.removeEventListener("pointermove", move);
  }, []);
  return (
    <div ref={ref} aria-hidden className={`pointer-events-none absolute inset-0 ${className}`}
      style={{
        backgroundImage: "linear-gradient(rgb(29 138 82/0.22) 1px,transparent 1px),linear-gradient(90deg,rgb(85 70 232/0.22) 1px,transparent 1px)",
        backgroundSize: "56px 56px",
        WebkitMaskImage: "radial-gradient(260px circle at var(--fx,-999px) var(--fy,-999px), #000, transparent 70%)",
        maskImage: "radial-gradient(260px circle at var(--fx,-999px) var(--fy,-999px), #000, transparent 70%)",
      }} />
  );
}

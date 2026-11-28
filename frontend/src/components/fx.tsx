"use client";

import { animate, AnimatePresence, motion, useInView, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useRef, useState } from "react";

export const ease = [0.22, 1, 0.36, 1] as const; // "expo-out" feel used everywhere
export const spring = { type: "spring", stiffness: 260, damping: 26 } as const;

/* ───────────────────────────── Brand mark ───────────────────────────── */
export function Mark({ size = 28, draw = false }: { size?: number; draw?: boolean }) {
  // navy tile, white check (verified), a red notch for the Avalanche seal
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden>
      <motion.rect x="0" y="0" width="32" height="32" rx="9" fill="#16211c"
        initial={draw ? { scale: 0.6, opacity: 0 } : false} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 0.5, ease }} style={{ originX: "50%", originY: "50%" }} />
      <motion.path d="M8.5 16.5 L13.5 21.5 L23.5 10.5" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"
        initial={draw ? { pathLength: 0 } : false} animate={{ pathLength: 1 }} transition={{ duration: 0.6, delay: draw ? 0.3 : 0, ease }} />
      <circle cx="25.5" cy="25.5" r="3" fill="#e84142" />
    </svg>
  );
}

/* ───────────────────────────── Intro loader ─────────────────────────────
   Plays once per browser session, ~1.5s, any click/key skips it, and it is skipped under reduced motion. */
export function IntroLoader() {
  const reduce = useReducedMotion();
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (reduce || sessionStorage.getItem("vf.intro") || new URLSearchParams(location.search).has("nointro")) return;
    sessionStorage.setItem("vf.intro", "1");
    setShow(true);
    const t = setTimeout(() => setShow(false), 1650);
    const skip = () => setShow(false);
    window.addEventListener("keydown", skip);
    window.addEventListener("pointerdown", skip);
    return () => { clearTimeout(t); window.removeEventListener("keydown", skip); window.removeEventListener("pointerdown", skip); };
  }, [reduce]);
  const word = "VerityFlow".split("");
  return (
    <AnimatePresence>
      {show && (
        <motion.div key="intro" className="fixed inset-0 z-[100] grid place-items-center bg-ink"
          exit={{ clipPath: "inset(0 0 100% 0)" }} transition={{ duration: 0.7, ease }}>
          <div className="flex flex-col items-center gap-6">
            <Mark size={64} draw />
            <div className="flex overflow-hidden font-display text-5xl font-semibold">
              {word.map((c, i) => (
                <motion.span key={i} initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ delay: 0.35 + i * 0.035, duration: 0.6, ease }}
                  className={i >= 6 ? "text-brand" : ""}>{c}</motion.span>
              ))}
            </div>
            <div className="h-px w-48 overflow-hidden bg-fg/10">
              <motion.div className="h-full bg-gradient-to-r from-saffron to-avax" initial={{ x: "-100%" }} animate={{ x: 0 }}
                transition={{ duration: 1.2, ease }} />
            </div>
            <motion.p className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }}>
              Connecting to Avalanche Fuji
            </motion.p>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/* ───────────────────────────── Backdrop ───────────────────────────── */
export function Backdrop() {
  const path = usePathname();
  if (path?.startsWith("/app")) return null; // the workspace has its own background
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[linear-gradient(180deg,#f6f1e7_0%,#f1ebdf_100%)]">
      <div className="absolute inset-0 bg-[radial-gradient(45%_40%_at_85%_8%,rgb(15_76_58/0.10),transparent_70%),radial-gradient(35%_35%_at_100%_60%,rgb(232_65_66/0.06),transparent_70%),radial-gradient(40%_40%_at_0%_100%,rgb(255_122_47/0.06),transparent_70%)]" />
      <div className="ledger absolute inset-0 [mask-image:linear-gradient(180deg,#000_0%,rgb(0_0_0/0.35)_60%,transparent_100%)]" />
    </div>
  );
}

/* ───────────────────────────── Spotlight card ───────────────────────────── */
export function Spot({ children, className = "", as: Tag = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "li" }) {
  const ref = useRef<HTMLElement>(null);
  return (
    <Tag ref={ref as never} className={`panel spotlight ${className}`}
      onMouseMove={(e: React.MouseEvent) => {
        const el = ref.current;
        if (!el) return; // card may have unmounted mid-gesture (AnimatePresence exits)
        const r = el.getBoundingClientRect();
        el.style.setProperty("--x", `${e.clientX - r.left}px`);
        el.style.setProperty("--y", `${e.clientY - r.top}px`);
        el.style.setProperty("--o", "1");
      }}
      onMouseLeave={() => ref.current?.style.setProperty("--o", "0")}>
      {children}
    </Tag>
  );
}

/* ───────────────────────────── Reveal on scroll ───────────────────────────── */
export function Reveal({ children, delay = 0, className = "", y = 18 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  return (
    <motion.div className={className} initial={{ opacity: 0, y, filter: "blur(6px)" }} whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "-60px" }} transition={{ duration: 0.7, delay, ease }}>
      {children}
    </motion.div>
  );
}

/* ───────────────────────────── Word-by-word text reveal ───────────────────────────── */
export function TextReveal({ text, className = "", delay = 0, brandFrom }: { text: string; className?: string; delay?: number; brandFrom?: number }) {
  const words = text.split(" ");
  return (
    <span className={className}>
      {words.map((w, i) => (
        <motion.span key={i} className={`inline-block ${brandFrom !== undefined && i >= brandFrom ? "text-brand" : ""}`}
          initial={{ opacity: 0.01, y: "0.4em", filter: "blur(8px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
          transition={{ delay: delay + i * 0.06, duration: 0.7, ease }}>
          {w}{i < words.length - 1 ? " " : ""}
        </motion.span>
      ))}
    </span>
  );
}

/* ───────────────────────────── Animated number ───────────────────────────── */
export function Num({ value, format = (n) => Math.round(n).toLocaleString("en-PK"), className = "" }: {
  value: number; format?: (n: number) => string; className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (!inView) return;
    const c = animate(mv, value, { duration: 1.1, ease });
    return () => c.stop();
  }, [inView, value, mv]);
  return <motion.span ref={ref} className={`tabular-nums ${className}`}>{text}</motion.span>;
}

export const pkrShort = (minor: number) => {
  const v = minor / 100;
  return v >= 1e6 ? `PKR ${(v / 1e6).toFixed(v % 1e6 === 0 ? 0 : 1)}M` : `PKR ${Math.round(v).toLocaleString("en-PK")}`;
};

/* ───────────────────────────── Marquee ───────────────────────────── */
export function Marquee({ items }: { items: ReactNode[] }) {
  return (
    <div className="relative overflow-hidden [mask-image:linear-gradient(90deg,transparent,#000_12%,#000_88%,transparent)]">
      <motion.div className="flex w-max gap-10 py-1" animate={{ x: ["0%", "-50%"] }} transition={{ duration: 38, ease: "linear", repeat: Infinity }}>
        {[...items, ...items].map((it, i) => <div key={i} className="shrink-0">{it}</div>)}
      </motion.div>
    </div>
  );
}

/* ───────────────────────────── Pulse dot ───────────────────────────── */
export function Pulse({ color = "bg-mint" }: { color?: string }) {
  return (
    <span className="relative inline-flex h-2 w-2">
      <span className={`absolute inline-flex h-full w-full rounded-full ${color} animate-pulse-ring`} />
      <span className={`relative inline-flex h-2 w-2 rounded-full ${color}`} />
    </span>
  );
}

/* ───────────────────────────── Rolling block number ───────────────────────────── */
export function BlockTicker({ block }: { block?: number }) {
  if (block === undefined) return <span className="font-mono text-fg-3">#…</span>;
  return (
    <span className="relative inline-flex overflow-hidden font-mono tabular-nums">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span key={block} initial={{ y: "100%", opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: "-100%", opacity: 0 }}
          transition={{ duration: 0.35, ease }}>
          #{block.toLocaleString()}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

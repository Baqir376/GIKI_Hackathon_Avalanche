"use client";

import { AnimatePresence, motion, useMotionValueEvent, useScroll, useSpring, useTransform } from "motion/react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

/** Fixed vertical progress line that fills as the page scrolls. Section markers light up when reached and jump on click. */
export function ScrollRail({ sections }: { sections: { id: string; label: string }[] }) {
  const { scrollYProgress } = useScroll();
  const fill = useSpring(scrollYProgress, { stiffness: 120, damping: 28, mass: 0.4 });
  const headTop = useTransform(fill, (x) => `calc(${x * 100}% - 10px)`);
  const [marks, setMarks] = useState<{ id: string; label: string; at: number }[]>([]);
  const [progress, setProgress] = useState(0);
  useMotionValueEvent(scrollYProgress, "change", setProgress);

  useEffect(() => {
    const measure = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setMarks(sections.map((s) => {
        const el = document.getElementById(s.id);
        return { ...s, at: el && max > 0 ? Math.min(1, Math.max(0, (el.getBoundingClientRect().top + window.scrollY - 80) / max)) : 0 };
      }));
    };
    measure();
    // re-measure whenever the page's height changes (fonts, images, the opening sequence, lazy sections)
    const ro = new ResizeObserver(measure);
    ro.observe(document.body);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, [sections]);

  const active = [...marks].reverse().find((m) => progress >= m.at - 0.005)?.id;
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  // Portal to <body>: the page-transition wrapper is transformed, which would trap `position: fixed`.
  return createPortal(
    <nav aria-label="Page sections" className="fixed left-5 top-1/2 z-30 hidden -translate-y-1/2 xl:block">
      <div className="rounded-full bg-white/90 px-[21px] py-6 shadow-[0_16px_40px_-18px_rgb(22_33_28/0.45)] ring-1 ring-fg/[0.06] backdrop-blur-md">
        <div className="relative h-[56vh] w-[3px] rounded-full bg-fg/10">
          <motion.div className="absolute inset-x-0 top-0 h-full origin-top rounded-full bg-saffron" style={{ scaleY: fill }} />
          <motion.span className="absolute -left-[8.5px] z-10 h-5 w-5 rounded-full border-[3px] border-saffron bg-white shadow-[0_0_0_6px_rgb(15_76_58/0.15)]" style={{ top: headTop }} />
          {/* chip that rides with the head: current section + progress */}
          <motion.div className="absolute left-[30px] z-10 -mt-[3px] flex items-center gap-1.5 whitespace-nowrap rounded-full bg-fg py-1 pl-2.5 pr-2 text-[12px] font-semibold text-white shadow-lg"
            style={{ top: headTop }}>
            <AnimatePresence mode="wait">
              <motion.span key={active ?? "top"} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                {marks.find((m) => m.id === active)?.label ?? "Start"}
              </motion.span>
            </AnimatePresence>
            <span className="num rounded-full bg-butter px-1.5 text-[11px] text-fg">{Math.round(progress * 100)}%</span>
          </motion.div>
          {marks.map((m) => {
            const reached = progress >= m.at - 0.005;
            const isActive = active === m.id;
            return (
              <button key={m.id} onClick={() => document.getElementById(m.id)?.scrollIntoView({ behavior: "smooth" })} data-cursor="Jump"
                className="group absolute -left-[5.5px] flex items-center" style={{ top: `calc(${m.at * 100}% - 7px)` }} aria-label={`Jump to ${m.label}`}>
                <span className={`h-[14px] w-[14px] rounded-full border-2 transition-colors duration-300 ${reached ? "border-saffron bg-saffron" : "border-fg/25 bg-white"} ${isActive ? "scale-125" : ""}`} />
                <span className={`absolute left-8 whitespace-nowrap rounded-full bg-white px-3 py-1 text-[14px] font-semibold text-fg shadow-md ring-1 ring-fg/[0.06] transition-all duration-300 -translate-x-2 opacity-0 group-hover:translate-x-0 group-hover:opacity-100 group-focus-visible:translate-x-0 group-focus-visible:opacity-100`}>
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </nav>,
    document.body,
  );
}


"use client";

/* First-visit guided tour for the workspace: a spotlight cut-out that moves (spring) from target to target,
   with a card explaining what to do. Targets are elements marked data-tour="…". Re-open with the ? button. */

import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

const STEPS = [
  { target: "seat", title: "This is who you are right now", body: "The demo has six seats: Supplier, Buyer, Banks A–C and the network admin. You never need to log in; switching seats is one click (or Ctrl K)." },
  { target: "upnext", title: "Just follow this dark card", body: "It always shows the next step of the story and which seat it needs. Press its button and it switches seats and opens the right page for you." },
  { target: "next", title: "It's up here on every page too", body: "Wherever you are, this button jumps to the next step. Every tick comes from real backend and Avalanche state." },
  { target: "nav", title: "Or explore freely", body: "Supplier uploads, Buyer confirms on WhatsApp, Banks finance, Attack Mode tries to break it, Audit shows every event." },
];

export function Tour({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [i, setI] = useState(0);
  const [box, setBox] = useState<DOMRect | null>(null);
  const step = STEPS[i];

  const measure = useCallback(() => {
    const el = document.querySelector(`[data-tour="${step.target}"]`) as HTMLElement | null;
    if (!el) { setBox(null); return; }
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setBox(el.getBoundingClientRect());
  }, [step.target]);

  useEffect(() => { if (open) setI(0); }, [open]);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(measure, 60);
    addEventListener("resize", measure);
    addEventListener("scroll", measure, true);
    return () => { clearTimeout(t); removeEventListener("resize", measure); removeEventListener("scroll", measure, true); };
  }, [open, measure]);

  const close = () => { localStorage.setItem("vf.tour", "1"); onClose(); };
  const next = () => (i < STEPS.length - 1 ? setI(i + 1) : close());
  if (typeof document === "undefined") return null;

  const pad = 10;
  const b = box ?? new DOMRect(innerWidth / 2 - 100, innerHeight / 2 - 40, 200, 80);
  const cardLeft = Math.min(Math.max(16, b.right + 20 + 340 > innerWidth ? b.left - 360 : b.right + 20), innerWidth - 356);
  const cardTop = Math.min(Math.max(16, b.top), innerHeight - 240);

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-[120]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          {/* spotlight: a huge shadow around a moving rounded box */}
          <motion.div className="pointer-events-none absolute rounded-2xl ring-2 ring-white"
            animate={{ left: b.left - pad, top: b.top - pad, width: b.width + pad * 2, height: b.height + pad * 2 }}
            transition={{ type: "spring", stiffness: 170, damping: 24 }}
            style={{ boxShadow: "0 0 0 9999px rgb(22 33 28 / 0.62)" }} />
          <div className="absolute inset-0" onClick={close} />
          <motion.div key={i} className="absolute w-[340px] rounded-2xl bg-white p-6 shadow-2xl"
            initial={{ opacity: 0, y: 12, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1, left: cardLeft, top: cardTop }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}>
            <div className="flex items-center justify-between">
              <span className="num text-[13px] font-semibold text-saffron">{i + 1} / {STEPS.length}</span>
              <button onClick={close} aria-label="Close tour" className="rounded-lg p-1 text-fg-3 hover:bg-surface-2 hover:text-fg"><X size={16} /></button>
            </div>
            <h3 className="mt-2 font-display text-[22px] font-semibold leading-tight">{step.title}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-fg-2">{step.body}</p>
            <div className="mt-5 flex items-center justify-between">
              <div className="flex gap-1.5">{STEPS.map((_, k) => <span key={k} className={`h-1.5 rounded-full transition-all ${k === i ? "w-6 bg-saffron" : "w-1.5 bg-fg/15"}`} />)}</div>
              <button onClick={next} className="key !px-4 !py-2.5 !text-[15px]">{i < STEPS.length - 1 ? <>Next <ArrowRight size={16} /></> : "Start the demo"}</button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

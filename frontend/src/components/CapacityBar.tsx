"use client";

import { AnimatePresence, motion } from "motion/react";
import { pkr } from "@/lib/api";

type Props = {
  capacity: number;
  allocated: number;
  reserved: number;
  own?: { allocated: number; reserved: number };
  verifiedValue?: number;
  /** increment to replay the "rejected" collision animation */
  rejectKey?: number;
  rejectAmount?: number;
};

/** The invariant made visible: reserved + allocated ≤ eligible capacity. Segments land with spring physics. */
export function CapacityBar({ capacity, allocated, reserved, own, verifiedValue, rejectKey = 0, rejectAmount }: Props) {
  const pct = (v: number) => (capacity ? Math.max(0, Math.min(100, (v / capacity) * 100)) : 0);
  const segments = own
    ? [
        { label: "You · financed", v: own.allocated, cls: "bg-gradient-to-r from-mint to-mint/70", dot: "bg-mint" },
        { label: "You · reserved", v: own.reserved, cls: "bg-mint/30 [background-image:repeating-linear-gradient(45deg,transparent_0_6px,rgb(255_255_255/0.12)_6px_12px)]", dot: "bg-mint/40" },
        { label: "Other banks · financed", v: allocated - own.allocated, cls: "bg-gradient-to-r from-iris/90 to-iris/60", dot: "bg-iris" },
        { label: "Other banks · reserved", v: reserved - own.reserved, cls: "bg-iris/30 [background-image:repeating-linear-gradient(45deg,transparent_0_6px,rgb(255_255_255/0.12)_6px_12px)]", dot: "bg-iris/40" },
      ]
    : [
        { label: "Financed", v: allocated, cls: "bg-gradient-to-r from-mint to-iris", dot: "bg-mint" },
        { label: "Reserved", v: reserved, cls: "bg-fg/20 [background-image:repeating-linear-gradient(45deg,transparent_0_6px,rgb(255_255_255/0.12)_6px_12px)]", dot: "bg-fg/30" },
      ];
  const available = capacity - allocated - reserved;
  const full = available <= 0;
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 text-sm">
        <span className="text-fg-2">
          Eligible capacity <span className="font-semibold text-fg">{pkr(capacity)}</span>
          {verifiedValue ? <span className="text-fg-3"> · {Math.round((capacity / verifiedValue) * 100)}% of {pkr(verifiedValue)}</span> : null}
        </span>
        <motion.span key={available} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }}
          className={`font-semibold tabular-nums ${full ? "text-rose" : "text-mint"}`}>{pkr(available)} available</motion.span>
      </div>
      <motion.div key={rejectKey} animate={rejectKey ? { x: [0, -10, 9, -6, 4, -2, 0] } : {}} transition={{ duration: 0.55 }}
        className="relative flex h-12 w-full overflow-hidden rounded-2xl bg-fg/[0.04] ring-1 ring-inset ring-fg/10">
        {segments.filter((s) => s.v > 0).map((s) => (
          <motion.div key={s.label} layout className={`${s.cls} h-full border-r border-ink/40 last:border-r-0`}
            initial={{ width: 0 }} animate={{ width: `${pct(s.v)}%` }} transition={{ type: "spring", stiffness: 120, damping: 20 }}
            title={`${s.label}: ${pkr(s.v)}`} />
        ))}
        {!full && <div className="flex-1 [background-image:linear-gradient(90deg,rgb(29_138_82/0.06),transparent)]" />}
        <AnimatePresence>
          {rejectKey > 0 && (
            <motion.div key={`r${rejectKey}`} className="absolute inset-0 flex items-center justify-end pr-4 font-mono text-xs font-semibold text-rose"
              initial={{ backgroundColor: "rgba(255,64,88,0.35)" }} animate={{ backgroundColor: "rgba(255,64,88,0)" }} transition={{ duration: 1.4 }}>
              <motion.span initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ delay: 1.6, duration: 0.6 }}>
                ✕ {rejectAmount ? pkr(rejectAmount) : "request"} doesn&apos;t fit
              </motion.span>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg-2">
        {segments.filter((s) => s.v > 0).map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5"><span className={`h-2 w-2 rounded-full ${s.dot}`} /> {s.label}: <span className="tabular-nums text-fg">{pkr(s.v)}</span></span>
        ))}
        <span className="inline-flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-mint/20 ring-1 ring-mint/40" /> Available</span>
      </div>
    </div>
  );
}

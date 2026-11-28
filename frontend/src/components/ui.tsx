"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import type { ReactNode } from "react";
import { pkr, short } from "@/lib/api";
import { ease, Spot } from "./fx";

export function Card({ title, subtitle, children, right, className = "", eyebrow }: {
  title?: ReactNode; subtitle?: ReactNode; children: ReactNode; right?: ReactNode; className?: string; eyebrow?: string;
}) {
  return (
    <Spot as="section" className={`sheen p-5 sm:p-6 ${className}`}>
      {(title || right || eyebrow) && (
        <header className="mb-5 flex items-start justify-between gap-4">
          <div>
            {eyebrow && <div className="mb-1.5 text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">{eyebrow}</div>}
            {title && <h2 className="text-[18px] font-bold tracking-tight text-fg">{title}</h2>}
            {subtitle && <p className="mt-1 text-[15px] leading-relaxed text-fg-2">{subtitle}</p>}
          </div>
          {right}
        </header>
      )}
      {children}
    </Spot>
  );
}

const TONES = {
  green: "bg-mint/10 text-mint ring-mint/25",
  red: "bg-rose/10 text-rose ring-rose/30",
  amber: "bg-amber/10 text-amber ring-amber/30",
  blue: "bg-iris/10 text-iris ring-iris/30",
  slate: "bg-fg/5 text-fg-2 ring-fg/10",
  violet: "bg-violet/10 text-violet ring-violet/30",
} as const;

export function Badge({ tone = "slate", children }: { tone?: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${TONES[tone]}`}>
      {children}
    </span>
  );
}

export function statusTone(s?: string): keyof typeof TONES {
  if (!s) return "slate";
  if (["REGISTERED", "VERIFIED", "PASS", "OK", "BLOCKED", "FINALIZED", "ACTIVE", "CONFIRM", "SETTLED", "PARTIALLY_SETTLED"].includes(s)) return "green";
  if (["REJECTED", "FAIL", "DUPLICATE", "NOT_BLOCKED", "ERROR", "DISPUTE", "CANCELLED", "EXPIRED"].includes(s)) return "red";
  if (["REVIEW_REQUIRED", "REVIEW", "PENDING", "RUNNING", "WAITING"].includes(s)) return "amber";
  return "slate";
}

export function Button({ children, onClick, disabled, variant = "primary", type = "button", className = "" }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; variant?: "primary" | "secondary" | "danger" | "ghost";
  type?: "button" | "submit"; className?: string;
}) {
  const styles = {
    primary: "bg-saffron text-white shadow-[0_4px_0_#08291f] hover:translate-y-[1px] hover:shadow-[0_3px_0_#08291f] active:translate-y-[4px] active:shadow-none",
    secondary: "bg-white text-fg ring-1 ring-inset ring-fg/15 shadow-[0_3px_0_rgb(22_33_28/0.08)] hover:bg-surface-2",
    danger: "bg-rose text-white shadow-[0_4px_0_#9f1239] hover:brightness-105",
    ghost: "text-fg-2 hover:text-fg",
  }[variant];
  return (
    <motion.button type={type} onClick={onClick} disabled={disabled}
      whileHover={disabled ? undefined : { y: -1.5, scale: 1.015 }} whileTap={disabled ? undefined : { scale: 0.97 }}
      transition={{ type: "spring", stiffness: 420, damping: 24 }}
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${styles} ${className}`}>
      {children}
    </motion.button>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-current border-t-transparent ${className}`} />;
}

export function TxLink({ hash, url }: { hash?: string | null; url?: string | null }) {
  if (!hash) return null;
  const local = !url || url.startsWith("local://");
  return local ? (
    <span className="font-mono text-[11px] text-fg-3" title={hash}>tx {short(hash)}</span>
  ) : (
    <a href={url!} target="_blank" rel="noreferrer" title={hash}
      className="group inline-flex items-center gap-1 font-mono text-[11px] text-iris transition hover:text-white">
      tx {short(hash)} <span className="transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5">↗</span>
    </a>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div>
      <div className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">{label}</div>
      <div className="mt-1.5 text-2xl font-semibold tracking-tight tabular-nums text-fg">{value}</div>
      {hint && <div className="mt-0.5 text-xs text-fg-3">{hint}</div>}
    </div>
  );
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <AnimatePresence>
      {children ? (
        <motion.div initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
          className="rounded-xl bg-rose/10 px-3 py-2 text-sm text-rose ring-1 ring-rose/25">{children}</motion.div>
      ) : null}
    </AnimatePresence>
  );
}

/** Chain result: success glows mint; a revert shakes and shows the decoded custom error + explorer link. */
export function TxResultNote({ r }: { r: any }) {
  return (
    <AnimatePresence mode="wait">
      {r && (
        <motion.div key={r.tx_hash ?? r.message}
          initial={{ opacity: 0, y: 6, scale: 0.98 }}
          animate={r.ok ? { opacity: 1, y: 0, scale: 1 } : { opacity: 1, y: 0, scale: 1, x: [0, -8, 7, -5, 3, 0] }}
          exit={{ opacity: 0 }} transition={{ duration: 0.5, ease }}
          className={`rounded-xl px-3.5 py-2.5 text-sm ring-1 ${r.ok ? "bg-mint/[0.08] text-mint ring-mint/25" : "bg-rose/[0.08] text-rose ring-rose/30"}`}>
          <div className="font-medium">{r.ok ? "✓ Confirmed on Avalanche" : r.message}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            {r.error_name && <Badge tone="red">{r.error_name}</Badge>}
            {r.onchain && !r.ok && <span className="text-xs text-fg-2">Reverted transaction recorded on-chain</span>}
            <TxLink hash={r.tx_hash} url={r.explorer_url} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-dashed border-fg/10 p-8 text-center text-sm text-fg-3">{children}</div>;
}

export function ReceivableRow({ r, i = 0 }: { r: any; i?: number }) {
  const c = r.chain;
  const cap = r.eligible_capacity || 1;
  const used = c ? (c.allocated + c.reserved) / cap : 0;
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.5, ease }}>
      <Link href={`/app/receivables/${r.id}`}
        className="group block rounded-2xl border border-fg/[0.07] bg-fg/[0.02] p-4 transition hover:border-fg/15 hover:bg-fg/[0.04]">
        <div className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="truncate font-medium text-fg">{r.label}</div>
            <div className="mt-0.5 font-mono text-[11px] text-fg-3">{short(r.id, 8)} · due {r.due_date}</div>
          </div>
          <div className="text-right">
            <div className="text-sm font-semibold tabular-nums">{pkr(c?.available)} <span className="font-normal text-fg-3">free</span></div>
            <div className="text-[11px] text-fg-3">of {pkr(r.eligible_capacity)} {c?.frozen && <Badge tone="red">FROZEN</Badge>}</div>
          </div>
          <span className="text-fg-3 transition group-hover:translate-x-1 group-hover:text-fg">→</span>
        </div>
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-fg/[0.06]">
          <motion.div className={`h-full rounded-full ${used >= 1 ? "bg-gradient-to-r from-rose/80 to-rose" : "bg-gradient-to-r from-mint to-iris"}`}
            initial={{ width: 0 }} animate={{ width: `${Math.min(100, used * 100)}%` }} transition={{ duration: 1, delay: 0.2 + i * 0.05, ease }} />
        </div>
      </Link>
    </motion.div>
  );
}

export function PageHeader({ eyebrow, title, accent, children, right }: {
  eyebrow: string; title: string; accent?: string; children?: ReactNode; right?: ReactNode;
}) {
  return (
    <div className="mb-10 flex flex-wrap items-end justify-between gap-6">
      <div className="max-w-3xl">
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.5, ease }}
          className="text-[13px] font-bold uppercase tracking-[0.14em] text-saffron">{eyebrow}</motion.div>
        <motion.h1 initial={{ opacity: 0, y: 12, filter: "blur(6px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }} transition={{ duration: 0.7, delay: 0.05, ease }}
          className="mt-3 font-display text-[clamp(2.2rem,4vw,3.3rem)] font-semibold leading-[1.04]">
          {title} {accent && <span className="italic text-brand">{accent}</span>}
        </motion.h1>
        {children && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2, duration: 0.6 }}
          className="mt-4 text-[17px] leading-relaxed text-fg-2">{children}</motion.p>}
      </div>
      {right}
    </div>
  );
}

"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { ease } from "@/components/fx";
import { Badge, ErrorNote, Spinner, TxLink } from "@/components/ui";
import { api, short } from "@/lib/api";

const TOTAL = 9;

export default function AttackPage() {
  const [run, setRun] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { api("/api/attack/latest").then(setRun).catch(() => {}); }, []);
  useEffect(() => {
    if (run?.status !== "RUNNING") return;
    const t = setInterval(() => api(`/api/attack/${run.id}`).then(setRun).catch(() => {}), 900);
    return () => clearInterval(t);
  }, [run?.id, run?.status]);

  async function start() {
    setErr(null);
    try { setRun(await api("/api/attack/run", { method: "POST" })); } catch (e: any) { setErr(e.message); }
  }

  const running = run?.status === "RUNNING";
  const steps: any[] = run?.steps ?? [];
  const blocked = steps.filter((s) => s.status === "BLOCKED").length;

  return (
    <div className="space-y-8">
      <section className="relative overflow-hidden rounded-[28px] border border-rose/15 bg-white bg-[radial-gradient(900px_circle_at_0%_0%,rgb(209_40_59/0.10),transparent_55%)] p-8 shadow-[0_24px_50px_-34px_rgb(22_33_28/0.4)] sm:p-10">
        <div className="pointer-events-none absolute inset-0 [background-image:linear-gradient(rgb(255_64_88/0.06)_1px,transparent_1px)] [background-size:100%_6px] opacity-40" />
        <div className="relative grid items-center gap-10 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <div className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-rose">Attack Mode · live adversary</div>
            <h1 className="mt-4 font-display text-[clamp(2.4rem,5vw,4rem)] font-semibold leading-[1]">
              Try to <span className="italic text-rose">break it.</span>
            </h1>
            <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-fg-2">
              A scripted fraudster runs {TOTAL} real attacks against the live API and the deployed contract, using a fresh sandbox
              receivable. Every rejection below comes from the real system, and on-chain rejections link to their reverted transaction.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-4">
              <motion.button onClick={start} disabled={running} whileHover={running ? undefined : { scale: 1.03, y: -2 }} whileTap={{ scale: 0.97 }}
                className="relative overflow-hidden rounded-xl bg-rose px-6 py-3 text-[16px] font-bold text-white shadow-[0_4px_0_#9f1239] transition hover:translate-y-[1px] disabled:opacity-70">
                {running ? <span className="inline-flex items-center gap-2"><Spinner /> Attacking…</span> : run ? "Launch again" : "Launch attacks"}
                {!running && <motion.span className="absolute inset-0 rounded-xl ring-2 ring-rose" animate={{ scale: [1, 1.15], opacity: [0.7, 0] }} transition={{ duration: 1.6, repeat: Infinity }} />}
              </motion.button>
              {run?.receivable_id && <Link href={`/app/receivables/${run.receivable_id}`} className="font-mono text-xs text-rose/80 hover:text-rose">sandbox receivable {short(run.receivable_id)} →</Link>}
            </div>
            <div className="mt-4"><ErrorNote>{err}</ErrorNote></div>
            {run?.status === "SETUP_FAILED" && <div className="mt-4"><ErrorNote>Sandbox setup failed: {JSON.stringify(run.detail)}</ErrorNote></div>}
          </div>
          <ShieldMeter blocked={blocked} total={run?.total ?? TOTAL} running={running} done={run?.status === "DONE"} />
        </div>
        <Terminal steps={steps} running={running} />
      </section>

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        <AnimatePresence>
          {steps.map((s: any, i: number) => (
            <motion.div key={s.key} layout initial={{ opacity: 0, y: 16, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.45, ease }}
              className={`panel relative overflow-hidden p-5 ${s.status === "BLOCKED" ? "!border-mint/25" : s.status === "RUNNING" ? "!border-amber/30" : "!border-rose/40"}`}>
              <div className="flex items-start justify-between gap-3">
                <div className="text-[12.5px] font-bold tracking-[0.12em] text-fg-3">ATTACK {String(i + 1).padStart(2, "0")}</div>
                {s.status === "RUNNING" ? <Badge tone="amber"><Spinner className="!h-2.5 !w-2.5" /> running</Badge> : <span className="h-6" />}
              </div>
              <h3 className="mt-3 font-semibold">{s.title}</h3>
              <p className="mt-1 text-sm text-fg-2">{s.attack}</p>
              <AnimatePresence>
                {s.status === "BLOCKED" && (
                  <motion.div initial={{ scale: 2.2, opacity: 0, rotate: -14 }} animate={{ scale: 1, opacity: 1, rotate: -8 }} transition={{ type: "spring", stiffness: 300, damping: 15 }}
                    className="pointer-events-none absolute right-4 top-3.5 rounded-md border-2 border-mint/80 px-2 py-0.5 font-mono text-[11px] font-bold tracking-[0.2em] text-mint shadow-[0_0_20px_rgb(29_138_82/0.35)]">
                    BLOCKED
                  </motion.div>
                )}
              </AnimatePresence>
              {s.detail && <p className={`mt-3 rounded-xl px-3 py-2 text-[13px] ${s.status === "BLOCKED" ? "bg-mint/[0.06] text-fg-2" : "bg-rose/[0.08] text-rose"}`}>{s.detail}</p>}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-fg-3">
                <span>Stopped by <span className="text-fg-2">{s.control}</span></span>
                {s.evidence?.error_name && <Badge tone="slate">{s.evidence.error_name}</Badge>}
                {s.evidence?.tx_hash && <TxLink hash={s.evidence.tx_hash} url={s.evidence.explorer_url} />}
                {s.ms != null && <span className="font-mono">{(s.ms / 1000).toFixed(1)}s</span>}
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}

function ShieldMeter({ blocked, total, running, done }: { blocked: number; total: number; running: boolean; done: boolean }) {
  const r = 70, c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto grid h-52 w-52 place-items-center">
      <svg viewBox="0 0 180 180" className="absolute inset-0 -rotate-90">
        <circle cx="90" cy="90" r={r} stroke="rgba(22,33,28,0.07)" strokeWidth="10" fill="none" />
        <motion.circle cx="90" cy="90" r={r} stroke={done ? "#1d8a52" : "#d1283b"} strokeWidth="10" fill="none" strokeLinecap="round" strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - blocked / Math.max(total, 1)) }} transition={{ type: "spring", stiffness: 60, damping: 16 }} />
      </svg>
      {running && <motion.div className="absolute inset-6 rounded-full border border-rose/40" animate={{ scale: [1, 1.25], opacity: [0.6, 0] }} transition={{ duration: 1.2, repeat: Infinity }} />}
      <div className="text-center">
        <motion.div key={blocked} initial={{ scale: 1.4, opacity: 0.4 }} animate={{ scale: 1, opacity: 1 }} className="text-5xl font-semibold tabular-nums">
          {blocked}<span className="text-2xl text-fg-3">/{total}</span>
        </motion.div>
        <div className={`mt-1 text-[12.5px] font-bold uppercase tracking-[0.12em] ${done ? "text-mint" : "text-fg-3"}`}>{done ? "all blocked" : running ? "under attack" : "attacks blocked"}</div>
      </div>
    </div>
  );
}

function Terminal({ steps, running }: { steps: any[]; running: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: "smooth" }); }, [steps.length, running]);
  const lines = steps.flatMap((s: any) => [
    { k: `${s.key}-a`, t: `$ attack ${s.key} · ${s.attack}`, c: "text-fg-2" },
    ...(s.status === "RUNNING" ? [] : [{ k: `${s.key}-b`, t: `  ↳ ${s.status === "BLOCKED" ? "BLOCKED" : s.status} by ${s.control}${s.evidence?.error_name ? ` · ${s.evidence.error_name}` : ""}`, c: s.status === "BLOCKED" ? "text-mint" : "text-rose" }]),
  ]);
  if (!lines.length) return null;
  return (
    <div ref={ref} tabIndex={0} role="log" aria-label="Attack log" aria-live="polite" className="relative mt-8 max-h-56 overflow-y-auto rounded-2xl bg-black/50 p-4 font-mono text-[12px] leading-relaxed ring-1 ring-fg/[0.06]">
      <AnimatePresence initial={false}>
        {lines.map((l) => (
          <motion.div key={l.k} initial={{ opacity: 0, x: -6, clipPath: "inset(0 100% 0 0)" }} animate={{ opacity: 1, x: 0, clipPath: "inset(0 0% 0 0)" }}
            transition={{ duration: 0.5, ease }} className={`whitespace-pre-wrap ${l.c}`}>{l.t}</motion.div>
        ))}
      </AnimatePresence>
      {running && <motion.span className="inline-block h-3.5 w-2 bg-rose" animate={{ opacity: [1, 0] }} transition={{ duration: 0.6, repeat: Infinity }} />}
    </div>
  );
}

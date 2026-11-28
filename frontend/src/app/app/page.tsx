"use client";

import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowRight, Check, Cpu, Download, Network, RotateCcw, Sparkles as SparkIcon } from "lucide-react";
import { useState } from "react";
import { ease } from "@/components/fx";
import { Magnetic, Tilt } from "@/components/interact";
import { BentoCard, CapacityDial, Eyebrow, TrustNetwork } from "@/components/dashboard";
import { Num } from "@/components/fx";
import { Button, PageHeader, Spinner } from "@/components/ui";
import { api, setUserId, usePoll } from "@/lib/api";
import { SEAT_COLOR, type Step, useFlow } from "@/lib/flow";

export default function GuidedDemo() {
  const router = useRouter();
  const { steps, next, doneCount, reload } = useFlow();
  const pct = doneCount / steps.length;
  const go = (who: string, href: string) => { setUserId(who); router.push(href); };

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader eyebrow="Workspace · guided demo" title="Seven steps." accent="One invoice, three banks.">
        Follow the steps in order. Each card tells you which seat to take, and the buttons switch seats for you. Every tick comes
        from real state on the backend and on Avalanche.
      </PageHeader>

      {/* overview: the next action first, then the live picture (8pt rhythm: 24px gaps, padding and radius) */}
      <div className="mb-10 grid gap-6 md:grid-cols-2 xl:grid-cols-4 xl:auto-rows-[208px]">
        <BentoCard className="min-h-[208px] md:col-span-2" dark glow="#ffb37a" tour="upnext">
          <NextCard next={next} go={go} />
        </BentoCard>
        <BentoCard className="min-h-[208px]" glow="#3b5ba5">
          <div className="flex h-full flex-col">
            <Eyebrow>Demo progress</Eyebrow>
            <div className="mt-auto flex items-end justify-between gap-3">
              <div className="text-[15px] leading-snug text-fg-2">{doneCount === steps.length ? <>All verified<br />on-chain.</> : <>{steps.length - doneCount} step{steps.length - doneCount === 1 ? "" : "s"}<br />to go</>}</div>
              <ProgressRing pct={pct} done={doneCount} total={steps.length} />
            </div>
          </div>
        </BentoCard>
        <BentoCard className="min-h-[208px]" glow="#1f9e8f"><CapacityDial /></BentoCard>
        <BentoCard className="min-h-[440px] md:col-span-2 xl:col-span-3 xl:row-span-2" glow="#0f4c3a" tilt={2}>
          <div className="flex h-full flex-col">
            <div className="flex items-center justify-between">
              <Eyebrow icon={<Network size={14} className="text-saffron" />}>Trust network</Eyebrow>
              <span className="hidden text-[13px] text-fg-3 sm:block">Live from the demo · hover a node, or grab and fling it</span>
            </div>
            <div className="mt-4 min-h-0 flex-1 px-4 pb-4"><TrustNetwork /></div>
          </div>
        </BentoCard>
        <BentoCard className="min-h-[208px] md:col-span-2 xl:col-span-1 xl:row-span-2" glow="#2f6db5"><ChainCard /></BentoCard>
      </div>

      <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
        <section className="panel overflow-hidden p-0">
          <header className="flex items-center justify-between border-b border-fg/[0.07] px-6 py-5">
            <div>
              <h2 className="text-[19px] font-bold tracking-tight">The guided demo</h2>
              <p className="mt-0.5 text-[15px] text-fg-2">Each step switches to the right seat for you. Ticks come from real backend and chain state.</p>
            </div>
            <span className="num rounded-lg bg-surface-2 px-2.5 py-1 text-[14px] font-semibold">{doneCount}/{steps.length}</span>
          </header>
          <ol>
            {steps.map((s, i) => {
              const isNext = next?.key === s.key;
              return (
                <motion.li key={s.key} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05, duration: 0.45, ease }}
                  className={`group relative flex gap-4 border-b border-fg/[0.06] px-6 py-4 last:border-0 transition-colors ${isNext ? "bg-saffron/[0.05]" : "hover:bg-surface-2/60"}`}>
                  {isNext && <motion.span layoutId="next-bar" className="absolute inset-y-0 left-0 w-1 bg-saffron" />}
                  <motion.span className={`num mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full text-[14px] font-bold ${s.done ? "bg-mint text-white" : isNext ? "bg-saffron text-white" : "bg-surface-2 text-fg-3 ring-1 ring-fg/10"}`}
                    animate={s.done ? { scale: [1, 1.25, 1] } : {}} transition={{ duration: 0.45 }}>
                    {s.done ? <Check size={16} strokeWidth={3} /> : s.n}
                  </motion.span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className={`text-[16px] font-semibold ${s.done ? "text-fg-2" : "text-fg"}`}>{s.title}</h3>
                      <span className="rounded-md px-2 py-0.5 text-[12px] font-bold" style={{ background: s.auto ? "#e9e2d3" : SEAT_COLOR[s.who], color: s.auto ? "#44514a" : "#fff" }}>
                        {s.whoLabel}
                      </span>
                    </div>
                    {(isNext || !s.done) && <p className="mt-1 max-w-2xl text-[15px] leading-relaxed text-fg-2">{s.how}</p>}
                    {isNext && (
                      <button onClick={() => go(s.who, s.href)} data-cursor="Go" className="mt-3 inline-flex items-center gap-2 rounded-xl bg-saffron px-4 py-2.5 text-[15px] font-semibold text-white shadow-[0_4px_0_#08291f] transition hover:translate-y-[1px] hover:shadow-[0_3px_0_#08291f]">
                        {s.cta} <ArrowRight size={16} />
                      </button>
                    )}
                  </div>
                  {!isNext && <button onClick={() => go(s.who, s.href)} className="self-center rounded-lg px-2.5 py-1 text-[14px] font-medium text-fg-3 opacity-0 transition group-hover:opacity-100 hover:bg-white hover:text-saffron focus:opacity-100">Open →</button>}
                </motion.li>
              );
            })}
          </ol>
        </section>

        <div className="space-y-4">
          <FreshInvoice />
          <ResetCard onDone={reload} />
          <div className="panel p-5 text-sm text-fg-2">
            <div className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">Tips</div>
            <ul className="mt-3 space-y-2">
              <li>Press <kbd className="rounded bg-fg/10 px-1.5 font-mono text-xs">⌘K</kbd> anytime to switch seats.</li>
              <li>The pill at the top always shows the next step.</li>
              <li>Every rejection links to its reverted transaction on Snowtrace.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProgressRing({ pct, done, total }: { pct: number; done: number; total: number }) {
  const r = 46, c = 2 * Math.PI * r;
  return (
    <div className="relative grid h-32 w-32 place-items-center">
      <svg viewBox="0 0 110 110" className="absolute inset-0 -rotate-90">
        <circle cx="55" cy="55" r={r} stroke="rgba(22,33,28,0.07)" strokeWidth="8" fill="none" />
        <motion.circle cx="55" cy="55" r={r} stroke="url(#ring)" strokeWidth="8" fill="none" strokeLinecap="round" strokeDasharray={c}
          animate={{ strokeDashoffset: c * (1 - pct) }} transition={{ type: "spring", stiffness: 60, damping: 16 }} />
        <defs><linearGradient id="ring"><stop stopColor="#f4b400" /><stop offset="0.5" stopColor="#0f4c3a" /><stop offset="1" stopColor="#3b5ba5" /></linearGradient></defs>
      </svg>
      <div className="text-center"><div className="text-3xl font-semibold tabular-nums">{done}<span className="text-lg text-fg-3">/{total}</span></div>
        <div className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">steps</div></div>
    </div>
  );
}

function FreshInvoice() {
  const { data: latest, reload } = usePoll<any>("/api/demo/fresh-invoice/latest", 0);
  const [busy, setBusy] = useState(false);
  const make = async () => { setBusy(true); try { await api("/api/demo/fresh-invoice", { method: "POST" }); await reload(); } finally { setBusy(false); } };
  const n = latest?.n;
  return (
    <div className="panel p-5">
      <div className="flex items-center gap-2 text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3"><SparkIcon size={13} className="text-mint" /> Fresh demo invoice</div>
      <p className="mt-2 text-sm text-fg-2">Every run needs a new invoice (new FBR number). The Supplier and Bank screens also have a one-click button that uses it.</p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button onClick={make} disabled={busy}>{busy ? <><Spinner /> Generating…</> : n ? "Generate another" : "Generate invoice"}</Button>
      </div>
      {n && (
        <div className="mt-4 space-y-1.5">
          {[["classic", "Layout A (supplier uploads)"], ["modern", "Layout B (Bank B uploads)"], ["forged", "Forged total (tamper demo)"]].map(([k, l]) => (
            <a key={k} href={`/api/demo/fresh-invoice/${n}/${k}`} data-cursor="Download"
              className={`flex items-center justify-between rounded-xl px-3 py-2 text-sm ring-1 transition hover:bg-fg/[0.05] ${k === "forged" ? "text-rose ring-rose/25" : "text-fg-2 ring-fg/10"}`}>
              {l} <Download size={14} />
            </a>
          ))}
          <div className="pt-1 font-mono text-[10.5px] text-fg-3">invoice #{n}</div>
        </div>
      )}
    </div>
  );
}

function ResetCard({ onDone }: { onDone: () => void }) {
  const [state, setState] = useState<"idle" | "confirm" | "busy" | "done">("idle");
  const reset = async () => {
    setState("busy");
    try { await api("/api/demo/reset", { method: "POST", as: "admin" }); setState("done"); onDone(); setTimeout(() => setState("idle"), 2500); } catch { setState("idle"); }
  };
  return (
    <div className="panel p-5">
      <div className="flex items-center gap-2 text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3"><RotateCcw size={13} /> Start over</div>
      <p className="mt-2 text-sm text-fg-2">Clears off-chain demo data (cases, duplicate index). Everything already on Avalanche stays.</p>
      <div className="mt-3">
        {state === "confirm" ? (
          <div className="flex gap-2"><Button variant="danger" onClick={reset}>Yes, reset</Button><Button variant="secondary" onClick={() => setState("idle")}>Cancel</Button></div>
        ) : (
          <Button variant="secondary" onClick={() => setState("confirm")} disabled={state === "busy"}>
            {state === "busy" ? <><Spinner /> Resetting…</> : state === "done" ? "✓ Reset" : "Reset demo"}
          </Button>
        )}
      </div>
    </div>
  );
}

function NextCard({ next, go }: { next: Step | null; go: (who: string, href: string) => void }) {
  if (!next) return (
    <div className="flex h-full flex-col justify-center">
      <div className="text-[13px] font-bold uppercase tracking-[0.12em] text-mint">All done</div>
      <div className="mt-2 font-display text-[30px] font-semibold">Every step verified on-chain.</div>
      <p className="mt-2 text-[15px] text-fg-2">Reset the demo from the panel below to run it again.</p>
    </div>
  );
  return (
    <div className="relative flex h-full flex-col overflow-hidden">
      <div className="flex items-center gap-3">
        <span className="num grid h-8 w-8 place-items-center rounded-full bg-saffron text-[14px] font-bold text-white">{next.n}</span>
        <span className="text-[13px] font-bold uppercase tracking-[0.12em] text-white/70">Up next</span>
        <span className="rounded-md px-2 py-0.5 text-[12px] font-bold text-white" style={{ background: SEAT_COLOR[next.who] }}>as {next.whoLabel}</span>
      </div>
      <AnimatePresence mode="wait">
        <motion.div key={next.key} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -16 }}
          transition={{ type: "spring", stiffness: 300, damping: 28 }} className="mt-auto flex items-end justify-between gap-6">
          <div className="min-w-0">
            <div className="font-display text-[28px] font-semibold leading-[1.1] text-white">{next.title}</div>
            <p className="mt-2 line-clamp-2 text-[15px] text-white/70">{next.how}</p>
          </div>
          <Magnetic strength={0.3}>
            <button onClick={() => go(next.who, next.href)} data-cursor="Go"
              className="flex shrink-0 items-center gap-2 whitespace-nowrap rounded-xl bg-white px-4 py-3 text-[15px] font-bold text-fg shadow-[0_4px_0_rgb(255_255_255/0.3)] transition hover:translate-y-[1px]"
              aria-label={next.cta}>
              {next.cta} <ArrowRight size={17} />
            </button>
          </Magnetic>
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function ChainCard() {
  const { data: h } = usePoll<any>("/api/health", 4000);
  const vs = Object.entries(h?.verifiers ?? {}) as [string, any][];
  const limited = Object.keys(h?.groq_rate_limited ?? {}).length > 0;
  const NAMES: Record<string, string> = { identity: "Identity", invoice: "Invoice + FBR", buyer_ack: "Buyer", duplicate: "Duplicate" };
  const rows: [string, boolean | null, string][] = [
    ...vs.map(([, v]) => [NAMES[v.type] ?? v.type, !!v.ok, v.ok ? "signing" : "down"] as [string, boolean, string]),
    ["Event indexer", h ? !!h.indexer?.healthy : null, h?.indexer?.healthy ? "in sync" : "catching up"],
    ["AI extraction", h ? !!h.groq && !limited : null, !h?.groq ? "offline" : limited ? "fallback model" : "live"],
  ];
  return (
    <div className="flex h-full flex-col">
      <Eyebrow icon={<Cpu size={14} className="text-iris" />}>Infrastructure</Eyebrow>
      <div className="mt-4 text-[14px] text-fg-3">{h?.chain?.chain_id === 43113 ? "Avalanche Fuji" : "Chain"} · latest block</div>
      <div className="num mt-1 text-[30px] font-semibold leading-none">{h?.chain?.block ? <>#<Num value={h.chain.block} /></> : "…"}</div>
      <ul className="mt-6 space-y-3 text-[15px]">
        {rows.map(([name, ok, label], i) => (
          <motion.li key={name} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06 }} className="flex items-center gap-3">
            <span className={`h-2.5 w-2.5 rounded-full ${ok === null ? "bg-fg/15" : ok ? "bg-mint shadow-[0_0_0_4px_rgb(29_138_82/0.15)]" : "bg-amber shadow-[0_0_0_4px_rgb(180_83_9/0.15)]"}`} />
            <span className="flex-1 font-medium">{name}</span>
            <span className={`text-[13px] ${ok ? "text-mint" : "text-fg-3"}`}>{h ? label : "…"}</span>
          </motion.li>
        ))}
      </ul>
      <a href="https://testnet.snowtrace.io/address/0x268A8E43182714Ecb10dD238a6DF66b8004873E2" target="_blank" rel="noreferrer"
        className="mt-auto pt-5 text-[14px] font-semibold text-saffron hover:underline">View contract on Snowtrace ↗</a>
    </div>
  );
}

"use client";

import Link from "next/link";
import { AnimatePresence, motion, useScroll, useSpring } from "motion/react";
import { ArrowRight, ArrowUpRight, Check, ChevronDown, Eye, FileCheck2, Landmark, ShieldCheck, ShieldX, Stamp } from "lucide-react";
import { useRef, useState } from "react";
import { ease, Num, pkrShort, Reveal } from "@/components/fx";
import { usePoll } from "@/lib/api";

/** A hand-written margin note with an arrow that draws itself (tangerine ink). */
export function Note({ children, className = "", arrow = "right", rotate = -5, delay = 0.2 }: {
  children: React.ReactNode; className?: string; arrow?: "right" | "left" | "down" | "up-right"; rotate?: number; delay?: number;
}) {
  const paths = {
    right: "M4 30 C 40 6, 80 6, 112 26 M100 14 L112 26 L96 32",
    left: "M112 30 C 76 6, 36 6, 4 26 M16 14 L4 26 L20 32",
    down: "M30 4 C 8 30, 10 56, 34 76 M20 68 L34 76 L38 60",
    "up-right": "M6 70 C 20 30, 60 10, 108 8 M94 2 L108 8 L96 18",
  } as const;
  return (
    <motion.div aria-hidden className={`pointer-events-none select-none text-tang ${className}`} style={{ rotate }}
      initial={{ opacity: 0, y: 6 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }} transition={{ delay, duration: 0.5 }}>
      <div className="hand whitespace-pre text-[26px]">{children}</div>
      <svg width="120" height="82" viewBox="0 0 120 82" fill="none" className="mt-1">
        <motion.path d={paths[arrow]} stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
          initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ delay: delay + 0.3, duration: 0.8, ease }} />
      </svg>
    </motion.div>
  );
}

export const CONTRACT = "0x268A8E43182714Ecb10dD238a6DF66b8004873E2";

export function Eyebrow({ children, color = "text-saffron" }: { children: React.ReactNode; color?: string }) {
  return <div className={`text-[13px] font-bold uppercase tracking-[0.16em] ${color}`}>{children}</div>;
}
export function H2({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <h2 className={`mt-3 font-display text-[clamp(2.3rem,4.6vw,3.8rem)] font-semibold leading-[1.02] ${className}`}>{children}</h2>;
}

/* ───────────────────────────── The blind spot (interactive) ───────────────────────────── */
const LOANS = [
  { bank: "Bank A", amt: 5, color: "#1f9e8f" },
  { bank: "Bank B", amt: 3, color: "#3b5ba5" },
  { bank: "Bank C", amt: 7, color: "#e08e0b" },
];
export function BlindSpot() {
  const [view, setView] = useState<"A" | "B" | "C" | "all">("A");
  const shown = view === "all" ? LOANS : LOANS.filter((l) => l.bank.endsWith(view));
  const total = shown.reduce((s, l) => s + l.amt, 0);
  const scale = (v: number) => `${(v / 16) * 100}%`;
  return (
    <section id="problem" className="scroll-mt-28">
      <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
        <Reveal>
          <Eyebrow color="text-rose">The blind spot</Eyebrow>
          <H2>Every bank checks correctly. <span className="italic text-fg-3">None can see the others.</span></H2>
          <p className="mt-5 max-w-lg text-[18px] leading-relaxed text-fg-2">
            A supplier takes the same PKR 10M invoice to three lenders. Each one&apos;s view looks safe. Switch to the real picture.
          </p>
        </Reveal>
        <Reveal delay={0.1}>
          <div className="panel relative p-6 sm:p-8">
            <Note className="absolute -top-16 right-6 hidden lg:block" arrow="down" rotate={4} delay={0.6}>{"flip this one"}</Note>
            <div role="tablist" aria-label="Whose view" className="relative inline-flex rounded-2xl bg-surface-2 p-1.5">
              {(["A", "B", "C", "all"] as const).map((v) => (
                <button key={v} role="tab" aria-selected={view === v} onClick={() => setView(v)} data-cursor="View"
                  className={`relative rounded-xl px-4 py-2 text-[15px] font-semibold transition-colors ${view === v ? (v === "all" ? "text-white" : "text-fg") : "text-fg-3 hover:text-fg"}`}>
                  {view === v && <motion.span layoutId="bs-pill" className={`absolute inset-0 rounded-xl ${v === "all" ? "bg-rose" : "bg-white shadow"}`} transition={{ type: "spring", stiffness: 420, damping: 32 }} />}
                  <span className="relative flex items-center gap-1.5">{v === "all" ? <><Eye size={15} /> Real picture</> : `Bank ${v}'s view`}</span>
                </button>
              ))}
            </div>
            <div className="relative mt-8 h-[120px]">
              {/* invoice limit line */}
              <div className="absolute inset-y-0 border-l-2 border-dashed border-fg/40" style={{ left: scale(10) }}>
                <span className="absolute -top-1 left-2 whitespace-nowrap text-[13px] font-semibold text-fg-2">Invoice: PKR 10M</span>
              </div>
              <div className="absolute inset-x-0 bottom-0 flex h-16 overflow-hidden rounded-xl bg-surface-2">
                <AnimatePresence initial={false}>
                  {shown.map((l) => (
                    <motion.div key={l.bank} layout initial={{ width: 0, opacity: 0 }} animate={{ width: scale(l.amt), opacity: 1 }} exit={{ width: 0, opacity: 0 }}
                      transition={{ type: "spring", stiffness: 160, damping: 22 }}
                      className="flex shrink-0 items-center justify-center overflow-hidden whitespace-nowrap text-[14px] font-bold text-white" style={{ background: l.color }}>
                      {l.bank} · {l.amt}M
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
              {view === "all" && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pointer-events-none absolute bottom-0 right-0 h-16 bg-[repeating-linear-gradient(45deg,rgb(209_40_59/0.22)_0_8px,transparent_8px_16px)]" style={{ left: scale(10) }} />}
            </div>
            <AnimatePresence mode="wait">
              <motion.div key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.25 }}
                className={`mt-6 flex items-start gap-3 rounded-2xl p-4 text-[16px] ${view === "all" ? "bg-rose/10 text-rose" : "bg-mint/10 text-mint"}`}>
                {view === "all" ? <ShieldX size={20} className="mt-0.5 shrink-0" /> : <Check size={20} className="mt-0.5 shrink-0" />}
                <span>{view === "all"
                  ? <><b>PKR {total}M lent against a PKR 10M invoice.</b> Every bank followed its rules. Nobody could see the total.</>
                  : <><b>Looks fine: PKR {total}M of 10M.</b> This bank only sees its own loan.</>}</span>
              </motion.div>
            </AnimatePresence>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ───────────────────────────── How it works (scroll-drawn) ───────────────────────────── */
const STEPS = [
  { icon: <FileCheck2 size={22} />, t: "Submit once", b: "The supplier uploads the invoice. AI reads it; the FBR QR, PDF text and arithmetic check every figure." },
  { icon: <Stamp size={22} />, t: "Four signed checks", b: "Identity, invoice + FBR, buyer (on WhatsApp) and duplicate checks run on separate nodes. Each signs its result." },
  { icon: <ShieldCheck size={22} />, t: "Registered on Avalanche", b: "The contract re-checks every signature and opens 80% of the value as shared financing capacity." },
  { icon: <Landmark size={22} />, t: "Banks finance in parts", b: "Each bank reserves a slice. Check and reserve happen atomically, so the total can never pass the limit." },
];
export function HowItWorks() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 75%", "end 55%"] });
  const p = useSpring(scrollYProgress, { stiffness: 90, damping: 24 });
  return (
    <section id="how" className="scroll-mt-28">
      <Reveal>
        <Eyebrow>How it works</Eyebrow>
        <H2 className="max-w-3xl">Banks share <span className="italic text-brand">signed facts</span>, never their databases.</H2>
      </Reveal>
      <div ref={ref} className="relative mt-14">
        <div aria-hidden className="absolute left-[27px] top-0 h-full w-[3px] rounded-full bg-fg/10 lg:left-0 lg:top-[27px] lg:h-[3px] lg:w-full" />
        <motion.div aria-hidden style={{ scaleY: p }} className="absolute left-[27px] top-0 h-full w-[3px] origin-top rounded-full bg-saffron lg:hidden" />
        <motion.div aria-hidden style={{ scaleX: p }} className="absolute left-0 top-[27px] hidden h-[3px] w-full origin-left rounded-full bg-saffron lg:block" />
        <ol className="relative grid gap-10 lg:grid-cols-4 lg:gap-6">
          {STEPS.map((s, i) => (
            <motion.li key={s.t} initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-15%" }}
              transition={{ delay: i * 0.12, duration: 0.6, ease }} className="flex gap-5 lg:block">
              <span className="relative z-10 grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-white text-saffron shadow-[0_10px_30px_-12px_rgb(15_76_58/0.5)] ring-1 ring-fg/10">{s.icon}</span>
              <div className="lg:mt-6">
                <div className="num text-[13px] font-semibold text-fg-3">0{i + 1}</div>
                <h3 className="mt-1 text-[21px] font-bold tracking-tight">{s.t}</h3>
                <p className="mt-2 text-[16px] leading-relaxed text-fg-2">{s.b}</p>
              </div>
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  );
}

/* ───────────────────────────── Proof (live) ───────────────────────────── */
const PROOF = [
  { label: "PKR 10M receivable registered", detail: "4 verifier signatures re-checked on-chain", tx: "0xc48ac9c28a663d0b0641b15433a08d98e793d1bcef9f5badaaaaa071dd4a7745", ok: true },
  { label: "Bank C's PKR 2M request", detail: "InsufficientCapacity(2,000,000, 0)", tx: "0x6ffb35bca444806ef1a4f2bc537e4fb2e611856b789809793a4aeb53b6c4d306", ok: false },
  { label: "Buyer pays PKR 2M back", detail: "RepaymentRecorded · capacity released", tx: "0xeca41e33f60098ced2ea82aef43fbdf7b4731a0798e85cd6f13e9e5c9c395924", ok: true },
  { label: "…so Bank C's same request now fits", detail: "ReservationCreated · invariant still ≤ 8M", tx: "0x9ab43f0e53f543ff7b2e153aa2be5cf57f3a0cbcf0a774c19f45070a26b6c007", ok: true },
  { label: "Repaying more than is owed", detail: "RepaymentExceedsOutstanding", tx: "0x42b8489b598a704c79edd2d6f9b3257cef1a0bd9ef4416a399ef36f7e0ee0e00", ok: false },
  { label: "Forged verifier signatures", detail: "UnauthorizedVerifier", tx: "0xb50bed1ddf2393903f7e4f0c011693f5328b098fe639b4d1aba11618dbd0e395", ok: false },
  { label: "Value inflated after signing", detail: "AttestationSubjectMismatch", tx: "0x5c7e4a3a41f307b64e98bac40ed6dd68808a166cb60c4f9ea05da7b6177f9ec0", ok: false },
  { label: "Two banks race for the last capacity", detail: "Loser reverted, invariant held", tx: "0x4275c88e0ff058f7d2f47297bf1fdf407bee9288adeec019c090f4619b04ea0f", ok: false },
];
export function Proof() {
  const { data: s } = usePoll<any>("/api/stats", 6000);
  const stats = [
    { k: "Financed through VerityFlow", v: s ? <Num value={s.financed_minor} format={pkrShort} /> : "…" },
    { k: "Signed attestations", v: s ? <Num value={s.signatures} /> : "…" },
    { k: "Over-limit requests reverted", v: s ? <Num value={s.rejected_onchain} /> : "…" },
    { k: "Attacks blocked (last run)", v: s?.attacks_total ? <><Num value={s.attacks_blocked} />/{s.attacks_total}</> : "–" },
  ];
  return (
    <section id="proof" className="scroll-mt-28">
      <div className="grid gap-12 lg:grid-cols-[0.85fr_1.15fr]">
        <Reveal>
          <Eyebrow color="text-iris">Proof</Eyebrow>
          <H2>Don&apos;t trust this page. <span className="italic text-brand">Check the chain.</span></H2>
          <p className="mt-5 text-[18px] leading-relaxed text-fg-2">Every outcome, including every rejection, is a public transaction on Avalanche Fuji. The contract source is verified, so anyone can read the rules.</p>
          <div className="mt-8 grid grid-cols-2 gap-3">
            {stats.map((x) => (
              <div key={x.k} className="panel p-5">
                <div className="num text-[30px] font-semibold tracking-tight">{x.v}</div>
                <div className="mt-1 text-[14px] text-fg-3">{x.k}</div>
              </div>
            ))}
          </div>
        </Reveal>
        <div className="space-y-3">
          {PROOF.map((p, i) => (
            <Reveal key={p.tx} delay={i * 0.06}>
              <motion.a whileHover={{ x: 6 }} transition={{ type: "spring", stiffness: 300, damping: 22 }} href={`https://testnet.snowtrace.io/tx/${p.tx}`} target="_blank" rel="noreferrer" data-cursor="View tx"
                className="panel group flex items-center gap-4 px-5 py-4">
                <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl ${p.ok ? "bg-mint/10 text-mint" : "bg-rose/10 text-rose"}`}>{p.ok ? <Check size={18} /> : <ShieldX size={18} />}</span>
                <span className="min-w-0 flex-1"><span className="block text-[16px] font-semibold">{p.label}</span><span className="num block truncate text-[13px] text-fg-3">{p.detail}</span></span>
                <span className="num flex items-center gap-1 text-[13px] text-fg-3 transition group-hover:text-saffron">{p.tx.slice(0, 8)}… <ArrowUpRight size={14} /></span>
              </motion.a>
            </Reveal>
          ))}
          <a href={`https://testnet.snowtrace.io/address/${CONTRACT}`} target="_blank" rel="noreferrer" className="num inline-flex items-center gap-1 pt-2 text-[14px] font-semibold text-saffron hover:underline">
            VerityRegistry · {CONTRACT.slice(0, 10)}…{CONTRACT.slice(-6)} <ArrowUpRight size={14} />
          </a>
        </div>
      </div>
    </section>
  );
}

/* ───────────────────────────── FAQ ───────────────────────────── */
const QA = [
  ["Isn't this just a duplicate-invoice registry?", "A registry answers whether an invoice was seen before. VerityFlow also lets several banks finance parts of one invoice under a hard, atomically enforced limit, and shows who verified what with signatures the contract checks."],
  ["Do banks see each other's data?", "No. Only keyed commitments, signed claims and capacity are shared. Credit memos and statements stay inside each bank; cross-bank requests are denied and audited."],
  ["Is the AI making decisions?", "Never. AI proposes invoice fields and explains outcomes. Deterministic sources (FBR QR, PDF text, arithmetic) verify them, a person confirms, and the contract enforces."],
  ["What's simulated?", "All businesses, banks and amounts are synthetic, FBR is mocked, and \"finalize\" is a ledger milestone, not a bank transfer. Testnet state is public; production would use a permissioned Avalanche L1."],
];
export function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section id="faq" className="mx-auto max-w-3xl scroll-mt-28">
      <Reveal><H2 className="text-center">Questions judges ask</H2></Reveal>
      <div className="mt-10 space-y-3">
        {QA.map(([q, a], i) => (
          <div key={q} className="panel overflow-hidden">
            <button onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left text-[18px] font-semibold">
              {q}
              <motion.span animate={{ rotate: open === i ? 180 : 0 }} transition={{ type: "spring", stiffness: 300, damping: 20 }}><ChevronDown size={20} className="text-fg-3" /></motion.span>
            </button>
            <AnimatePresence initial={false}>
              {open === i && (
                <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease }}>
                  <p className="px-6 pb-6 text-[16px] leading-relaxed text-fg-2">{a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ───────────────────────────── Final CTA ───────────────────────────── */
export function FinalCta() {
  return (
    <section className="relative overflow-hidden rounded-[2rem] bg-fg px-8 py-20 text-center text-white">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_50%_120%,rgb(15_76_58/0.55),transparent_70%),radial-gradient(30%_50%_at_90%_0%,rgb(232_65_66/0.35),transparent_70%)]" />
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.08] [background-image:linear-gradient(#fff_1px,transparent_1px)] [background-size:100%_32px]" />
      <h2 className="relative font-display text-[clamp(2.6rem,6vw,4.6rem)] font-semibold leading-[1]">See it hold the line.</h2>
      <p className="relative mx-auto mt-5 max-w-xl text-[18px] text-white/75">Seven guided steps, three banks, one invoice, and a contract that can&apos;t be talked into over-lending.</p>
      <div className="relative mt-10 flex flex-wrap justify-center gap-4">
        <Link href="/app" data-cursor="Open" className="key !bg-white !text-fg !shadow-[0_5px_0_rgb(255_255_255/0.35)]">Open the app <ArrowRight size={18} /></Link>
        <Link href="/app/attack" data-cursor="Attack" className="inline-flex items-center gap-2 rounded-[14px] px-6 py-[0.9rem] text-[16px] font-bold text-white ring-1 ring-white/30 transition hover:bg-white/10">Try to break it</Link>
      </div>
    </section>
  );
}

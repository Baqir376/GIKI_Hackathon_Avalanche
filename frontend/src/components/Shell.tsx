"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { ArrowRight, Boxes, Building2, ChevronsUpDown, CircleHelp, FileText, Fingerprint, Gauge, LayoutGrid, MessageCircle, Network, Play, ScrollText, Search, ShieldAlert } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { setUserId, usePoll, useUserId } from "@/lib/api";
import { SEAT_COLOR, useFlow } from "@/lib/flow";
import { Backdrop, BlockTicker, ease, Mark, Pulse } from "./fx";
import { Opening, useIntroDone } from "./landing/Opening";
import { Cursor, Magnetic, QualityProvider, QualityToggle } from "./interact";
import { WorkspaceBackdrop } from "./backdrops";
import { Tour } from "./Tour";

export const SEATS = [
  { id: "supplier", label: "Supplier", sub: "Demo Textiles", href: "/app/supplier", color: SEAT_COLOR.supplier },
  { id: "buyer", label: "Buyer", sub: "Demo Retail Co.", href: "/app/buyer", color: SEAT_COLOR.buyer },
  { id: "bank_a", label: "Bank A", sub: "Financing desk", href: "/app/bank", color: SEAT_COLOR.bank_a },
  { id: "bank_b", label: "Bank B", sub: "Financing desk", href: "/app/bank", color: SEAT_COLOR.bank_b },
  { id: "bank_c", label: "Bank C", sub: "Financing desk", href: "/app/bank", color: SEAT_COLOR.bank_c },
  { id: "verifier_ops", label: "Verifier ops", sub: "Verification network", href: "/app/verifier", color: SEAT_COLOR.verifier_ops },
  { id: "admin", label: "Network admin", sub: "Governance & settlement", href: "/app/network", color: SEAT_COLOR.admin },
];
const initials = (label: string) => label.split(" ").map((w) => w[0]).join("").slice(0, 2).toUpperCase();

/* ───────────────────────────── Root providers ───────────────────────────── */
export function Providers({ children }: { children: ReactNode }) {
  return (
    <MotionConfig reducedMotion="user">
      <QualityProvider>
        <Cursor />
        <Backdrop />
        {children}
      </QualityProvider>
    </MotionConfig>
  );
}

/* ───────────────────────────── Marketing shell ───────────────────────────── */
export function MarketingShell({ children }: { children: ReactNode }) {
  return (
    <>
      <Opening />
      <MarketingNav />
      <main>{children}</main>
      <Footer />
    </>
  );
}

function MarketingNav() {
  const ready = useIntroDone();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  return (
    <motion.header initial={{ y: -24, opacity: 0 }} animate={ready ? { y: 0, opacity: 1 } : { y: -24, opacity: 0 }} transition={{ duration: 0.8, delay: 0.35, ease }}
      className="fixed inset-x-0 top-4 z-40 px-4">
      <motion.div animate={{ maxWidth: scrolled ? 920 : 1180 }} transition={{ type: "spring", stiffness: 200, damping: 30 }}
        className="mx-auto flex items-center gap-2 rounded-full bg-white/85 px-3 py-2 shadow-[0_16px_40px_-22px_rgb(22_33_28/0.45)] ring-1 ring-fg/[0.06] backdrop-blur-xl">
        <Link href="/" className="flex items-center gap-2 rounded-full px-2 py-1 text-[18px] font-bold tracking-tight">
          <Mark size={28} /> <span>Verity<span className="text-saffron">Flow</span></span>
        </Link>
        <nav className="ml-auto hidden gap-1 text-[15px] font-medium text-fg-2 md:flex">
          {[["#problem", "Problem"], ["#how", "How it works"], ["#play", "Try it"], ["#proof", "Proof"]].map(([h, l]) => (
            <a key={h} href={h} className="rounded-full px-4 py-2 transition hover:bg-fg/[0.05] hover:text-fg">{l}</a>
          ))}
        </nav>
        <Link href="/app" data-cursor="Launch" className="group ml-auto inline-flex items-center gap-2.5 rounded-full bg-fg py-2 pl-2 pr-5 text-[15px] font-bold text-white transition hover:bg-saffron md:ml-3">
          <span className="relative grid h-7 w-7 place-items-center rounded-full bg-saffron transition group-hover:bg-white group-hover:text-saffron">
            <Play size={13} fill="currentColor" /><span className="absolute inset-0 animate-pulse-ring rounded-full bg-saffron/60" />
          </span>
          Live demo
        </Link>
      </motion.div>
    </motion.header>
  );
}

function Footer() {
  return (
    <footer className="mt-24 border-t border-fg/[0.08] bg-white/60">
      <div className="mx-auto flex max-w-7xl flex-wrap items-start justify-between gap-8 px-8 py-12 text-[15px] text-fg-3 xl:pl-24">
        <div className="max-w-md">
          <div className="flex items-center gap-2 text-[17px] font-bold text-fg"><Mark size={24} /> VerityFlow</div>
          <p className="mt-3 leading-relaxed">
            Hackathon MVP. Every business, bank, invoice and amount is synthetic. Testnet state is public, so confidential
            allocation processing is a production design item and is not claimed here.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-12 gap-y-3 font-medium">
          <Link href="/app" className="hover:text-fg">Open the app</Link>
          <a href="https://testnet.snowtrace.io/address/0x268A8E43182714Ecb10dD238a6DF66b8004873E2" target="_blank" rel="noreferrer" className="hover:text-fg">Contract ↗</a>
          <Link href="/app/attack" className="hover:text-fg">Attack Mode</Link>
          <Link href="/app/audit" className="hover:text-fg">Audit log</Link>
        </div>
      </div>
    </footer>
  );
}

/* ───────────────────────────── App (workspace) shell ───────────────────────────── */
const APP_NAV = [
  { href: "/app", label: "Guided demo", icon: Gauge },
  { href: "/app/supplier", label: "Supplier", icon: FileText, seat: "supplier" },
  { href: "/app/buyer", label: "Buyer", icon: MessageCircle, seat: "buyer" },
  { href: "/app/bank", label: "Bank desk", icon: Building2 },
  { href: "/app/registry", label: "Shared registry", icon: Boxes },
  { href: "/app/verifier", label: "Verifier console", icon: Fingerprint, seat: "verifier_ops" },
  { href: "/app/network", label: "Network admin", icon: Network, seat: "admin" },
  { href: "/app/attack", label: "Attack Mode", icon: ShieldAlert },
  { href: "/app/audit", label: "Audit", icon: ScrollText },
];

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const user = useUserId();
  const [palette, setPalette] = useState(false);
  const [tour, setTour] = useState(false);
  useEffect(() => { if (!localStorage.getItem("vf.tour") && !new URLSearchParams(location.search).has("nointro")) { const t = setTimeout(() => setTour(true), 1700); return () => clearTimeout(t); } }, []);
  const { data: health } = usePoll<any>("/api/health", 4000);
  const flow = useFlow();
  const seat = SEATS.find((s) => s.id === user) ?? SEATS[0];
  const fuji = health?.chain?.chain_id === 43113;
  const groqLimited = Object.keys(health?.groq_rate_limited ?? {}).length > 0;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(true); }
      if (e.key === "Escape") setPalette(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const navIndex = APP_NAV.findIndex((n) => (n.href === "/app" ? path === "/app" : path?.startsWith(n.href)));
  const [prevIndex, setPrevIndex] = useState(navIndex);
  const [dir, setDir] = useState(0);
  if (prevIndex !== navIndex) { setPrevIndex(navIndex); setDir(navIndex > prevIndex ? 1 : -1); } // derive-from-props pattern
  const goStep = () => { if (flow.next) { setUserId(flow.next.who); router.push(flow.next.href); } };

  return (
    <div className="ws flex min-h-screen">
      <WorkspaceBackdrop />
      <WorkspaceEntrance />
      {/* sidebar */}
      <motion.aside initial={{ x: -30, opacity: 0 }} animate={{ x: 0, opacity: 1 }} transition={{ duration: 0.6, ease }}
        className="ws-glass fixed inset-y-3 left-3 z-30 hidden w-[264px] flex-col rounded-[28px] p-4 lg:flex">
        <Link href="/" className="flex items-center gap-2.5 px-2 py-1 text-[18px] font-bold tracking-tight" data-cursor="Home">
          <Mark size={30} /> Verity<span className="-ml-2.5 text-saffron">Flow</span>
        </Link>

        {/* acting-as seat: the most important context, so it sits at the top */}
        <motion.button whileTap={{ scale: 0.98 }} onClick={() => setPalette(true)} data-cursor="Switch" data-tour="seat"
          className="mt-5 flex w-full items-center gap-3 rounded-2xl bg-white/60 p-2.5 text-left ring-1 ring-white/80 transition hover:bg-white/85">
          <span className="grid h-10 w-10 place-items-center rounded-xl text-[13px] font-bold text-white" style={{ background: seat.color }}>{initials(seat.label)}</span>
          <span className="min-w-0 flex-1"><span className="block text-[12px] text-fg-3">Acting as</span><span className="block truncate text-[15px] font-semibold">{seat.label}</span></span>
          <ChevronsUpDown size={16} className="text-fg-3" />
        </motion.button>

        <nav className="mt-5 flex flex-col gap-1" data-tour="nav">
          {APP_NAV.map((n) => {
            const active = n.href === "/app" ? path === "/app" : path?.startsWith(n.href);
            const Icon = n.icon;
            return (
              <Link key={n.href} href={n.href} onClick={() => n.seat && setUserId(n.seat)}
                className={`relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[15px] font-medium transition-colors ${active ? "text-white" : "text-fg-2 hover:bg-surface-2 hover:text-fg"}`}>
                {active && <motion.span layoutId="side-pill" className="absolute inset-0 -z-10 rounded-xl bg-fg shadow-[0_8px_20px_-10px_rgb(22_33_28/0.8)]" transition={{ type: "spring", stiffness: 380, damping: 30 }} />}
                <Icon size={18} /> {n.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-3">
          <div className="rounded-2xl bg-white/55 p-3.5 ring-1 ring-white/80">
            <div className="flex items-center justify-between text-[13px]">
              <span className="font-semibold text-fg">Guided demo</span>
              <span className="num text-fg-2">{flow.doneCount}/{flow.steps.length}</span>
            </div>
            <div className="mt-2 flex gap-1">
              {flow.steps.map((s) => <span key={s.key} className={`h-1.5 flex-1 rounded-full transition-colors duration-500 ${s.done ? "bg-saffron" : flow.next?.key === s.key ? "bg-saffron/35" : "bg-fg/10"}`} />)}
            </div>
          </div>
          <div className="px-1 text-[13px] text-fg-2">
            <div className="flex items-center gap-2">
              {health?.chain?.block !== undefined ? <Pulse color={fuji ? "bg-mint" : "bg-amber"} /> : <span className="h-2 w-2 rounded-full bg-rose" />}
              <span className="font-medium text-fg">{fuji ? "Avalanche Fuji" : health ? `Chain ${health.chain.chain_id}` : "Connecting"}</span>
              <span className="ml-auto"><BlockTicker block={health?.chain?.block} /></span>
            </div>
            <div className="mt-1 flex justify-between text-fg-3">
              <span>{health ? Object.values(health.verifiers ?? {}).filter((v: any) => v.ok).length : "–"}/4 verifiers online</span>
              <span className={groqLimited ? "text-amber" : ""}>{!health?.groq ? "AI offline" : groqLimited ? "AI fallback" : "AI live"}</span>
            </div>
          </div>
        </div>
      </motion.aside>

      {/* main column */}
      <div className="min-w-0 flex-1 lg:pl-[284px]">
        <header className="sticky top-0 z-20 px-4 pt-3 sm:px-8">
          <div className="ws-glass flex items-center gap-3 rounded-2xl px-3 py-2.5">
            <Link href="/" aria-label="VerityFlow home" className="lg:hidden"><Mark size={26} /></Link>
            <button onClick={() => setPalette(true)} data-cursor="Search"
              className="flex min-w-0 items-center gap-2.5 rounded-xl bg-surface-2 px-3 py-2 text-[15px] text-fg-3 transition hover:text-fg sm:w-72">
              <Search size={16} /> <span className="truncate">Switch seat or jump to…</span>
              <kbd className="num ml-auto hidden rounded-md bg-white px-1.5 py-0.5 text-[12px] text-fg-2 ring-1 ring-fg/10 sm:block">Ctrl K</kbd>
            </button>
            <button onClick={() => setTour(true)} aria-label="How to use the demo" data-cursor="Help"
              className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-fg-3 transition hover:bg-surface-2 hover:text-saffron"><CircleHelp size={19} /></button>
            <AnimatePresence mode="wait">
              {flow.next ? (
                <motion.button key={flow.next.key} onClick={goStep} data-cursor="Go" data-tour="next"
                  initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 6 }} transition={{ duration: 0.35, ease }}
                  className="group ml-auto flex min-w-0 items-center gap-3 rounded-xl bg-fg py-2 pl-2 pr-3.5 text-[15px] text-white shadow-[0_4px_0_rgb(22_33_28/0.35)] transition hover:translate-y-[1px] hover:shadow-[0_3px_0_rgb(22_33_28/0.35)]">
                  <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-saffron text-[13px] font-bold">{flow.next.n}</span>
                  <span className="truncate"><span className="text-white/60">Next:</span> <span className="font-semibold">{flow.next.title}</span></span>
                  <span className="hidden shrink-0 rounded-md px-2 py-0.5 text-[12px] font-bold text-white md:block" style={{ background: SEAT_COLOR[flow.next.who] }}>
                    as {flow.next.whoLabel}
                  </span>
                  <ArrowRight size={16} className="shrink-0 transition group-hover:translate-x-0.5" />
                </motion.button>
              ) : (
                <motion.span key="done" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="ml-auto rounded-xl bg-mint/10 px-3.5 py-2 text-[15px] font-semibold text-mint">
                  ✓ Demo complete: every step verified on-chain
                </motion.span>
              )}
            </AnimatePresence>
          </div>
        </header>
        {/* tab change: the new page slides in from the side of the tab you clicked, on a spring */}
        <motion.main key={path} className="px-4 pb-24 pt-10 sm:px-8" initial={{ opacity: 0, x: dir * 40 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: "spring", stiffness: 190, damping: 26, opacity: { duration: 0.3 } }}>{children}</motion.main>
      </div>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
      <Tour open={tour} onClose={() => setTour(false)} />
    </div>
  );
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const user = useUserId();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const items = useMemo(() => [
    ...SEATS.map((s) => ({ key: s.id, group: "Act as", label: s.label, sub: s.sub, color: s.color, run: () => { setUserId(s.id); router.push(s.href); } })),
    ...APP_NAV.map((n) => ({ key: n.href, group: "Go to", label: n.label, sub: n.href, color: "", run: () => router.push(n.href) })),
    { key: "home", group: "Go to", label: "Marketing site", sub: "/", color: "", run: () => router.push("/") },
  ].filter((i) => `${i.label} ${i.sub}`.toLowerCase().includes(q.toLowerCase())), [q, router]);

  useEffect(() => { if (open) { setQ(""); setIdx(0); setTimeout(() => input.current?.focus(), 30); } }, [open]);
  const choose = (i: number) => { items[i]?.run(); onClose(); };
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-start justify-center bg-fg/30 px-4 pt-[14vh] backdrop-blur-sm"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div onClick={(e) => e.stopPropagation()} initial={{ y: -12, scale: 0.97, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -8, scale: 0.98, opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 32 }}
            className="w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl ring-1 ring-fg/10">
            <div className="flex items-center gap-2 border-b border-fg/10 px-4"><LayoutGrid size={16} className="text-fg-3" />
              <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setIdx(0); }} placeholder="Switch seat or jump to…"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setIdx((i) => Math.min(i + 1, items.length - 1)); }
                  if (e.key === "ArrowUp") { e.preventDefault(); setIdx((i) => Math.max(i - 1, 0)); }
                  if (e.key === "Enter") choose(idx);
                }}
                className="w-full !rounded-none !border-0 !bg-transparent px-1 py-4 text-base !ring-0" />
            </div>
            <ul className="max-h-[50vh] overflow-y-auto p-2">
              {items.map((it, i) => (
                <li key={it.key}>
                  {(i === 0 || items[i - 1].group !== it.group) && <div className="px-3 pb-1 pt-3 text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">{it.group}</div>}
                  <button onMouseEnter={() => setIdx(i)} onClick={() => choose(i)} className="relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm">
                    {idx === i && <motion.span layoutId="cmd-hl" className="absolute inset-0 rounded-xl bg-fg/[0.07]" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
                    <span className="relative h-2.5 w-2.5 rounded-full" style={{ background: it.color || "#e9e2d3" }} />
                    <span className="relative flex-1"><span className="text-fg">{it.label}</span> <span className="text-fg-3">· {it.sub}</span></span>
                    {it.key === user && <span className="relative font-mono text-[10px] text-mint">CURRENT</span>}
                  </button>
                </li>
              ))}
            </ul>
            <div className="border-t border-fg/10 px-4 py-2 font-mono text-[10px] text-fg-3">↑↓ navigate · ↵ select · esc close</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** One-time (per session) "opening" of the workspace: a glass iris that expands from the centre. */
function WorkspaceEntrance() {
  const [show, setShow] = useState(false);
  const decided = useRef<boolean | null>(null); // decided once per mount: StrictMode re-runs effects
  useEffect(() => {
    if (decided.current === null) {
      decided.current = !(sessionStorage.getItem("vf.ws-intro") || new URLSearchParams(location.search).has("nointro"));
      if (decided.current) sessionStorage.setItem("vf.ws-intro", "1");
    }
    if (!decided.current) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 1300);
    return () => { clearTimeout(t); setShow(false); };
  }, []);
  return (
    <AnimatePresence>
      {show && (
        <motion.div key="iris" className="pointer-events-none fixed inset-0 z-[90] grid place-items-center bg-ink"
          initial={{ clipPath: "circle(150% at 50% 50%)" }} animate={{ clipPath: "circle(150% at 50% 50%)" }}
          exit={{ clipPath: "circle(0% at 50% 50%)" }} transition={{ duration: 0.9, ease }}>
          <motion.div className="glass flex items-center gap-3 rounded-2xl px-5 py-3" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            transition={{ type: "spring", stiffness: 200, damping: 18 }}>
            <Mark size={28} draw /> <span className="font-display text-xl font-semibold">Opening workspace</span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

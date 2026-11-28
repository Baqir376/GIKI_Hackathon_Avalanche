"use client";

/* Hero: a real-looking sales-tax invoice on paper. Four verifier rubber stamps land on it one by one, the
   Avalanche seal presses in with the live block number, then the capacity coupon at the bottom is split
   between banks, and Bank C's request is refused. Hover any field to see who checked it and how. */

import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePoll } from "@/lib/api";
import { useQuality } from "@/components/interact";

const HeroGlass = dynamic(() => import("@/components/three/HeroGlass"), { ssr: false });


const STAMPS = [
  { k: "id", title: "IDENTITY", sub: "NTN matches supplier", color: "#1d8a52", r: -4 },
  { k: "fbr", title: "FBR VERIFIED", sub: "QR = tax portal", color: "#08291f", r: 3 },
  { k: "buyer", title: "BUYER CONFIRMED", sub: "tapped on WhatsApp", color: "#1d8a52", r: 2.5 },
  { k: "dup", title: "NO DUPLICATE", sub: "0 prior financings", color: "#2f6db5", r: -3 },
] as const;

const FIELDS: Record<string, { label: string; value: string; who: string; how: string }> = {
  no: { label: "Invoice number", value: "INV‑2026‑0042", who: "Duplicate check", how: "A keyed fingerprint of supplier, buyer, number and amount is compared across every bank. A re-designed PDF doesn't fool it." },
  buyer: { label: "Buyer", value: "Demo Retail Co.", who: "Buyer verifier", how: "The buyer gets a WhatsApp message and taps Confirm. That tap becomes a signed acknowledgment." },
  total: { label: "Invoice total", value: "PKR 10,000,000", who: "Invoice + FBR verifier", how: "AI reads the PDF; the FBR QR, the PDF text layer and the arithmetic re-check every figure. Any disagreement goes to a person." },
  qr: { label: "FBR QR code", value: "2026‑88104‑0042", who: "Invoice + FBR verifier", how: "The QR anchors the invoice to the tax portal, so a forged or edited invoice doesn't match." },
  seller: { label: "Supplier", value: "Demo Textiles · NTN 4410229‑7", who: "Identity verifier", how: "The supplier's NTN and registered account are matched before anything is signed." },
};

// timeline (ms) of the auto-play
const T = { stamps: [700, 1350, 2000, 2650], seal: 3500, a: 4400, b: 5100, c: 5900, end: 9500 };

export function StampHero({ start = true }: { start?: boolean }) {
  const [t, setT] = useState(0); // elapsed ms in the loop
  const [playing, setPlaying] = useState(true);
  const [field, setField] = useState<string | null>(null);
  const { data: health } = usePoll<any>("/api/health", 5000);
  const block: number | undefined = health?.chain?.block;

  useEffect(() => {
    if (!start || !playing || field) return;
    let raf = 0, last = performance.now();
    const tick = (now: number) => {
      setT((x) => (x + (now - last) > T.end ? 0 : x + (now - last)));
      last = now;
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [start, playing, field]);

  // gentle 3D tilt with the cursor
  const ref = useRef<HTMLDivElement>(null);
  const mx = useMotionValue(0), my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [5, -5]), { stiffness: 120, damping: 20 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-7, 7]), { stiffness: 120, damping: 20 });

  const stamped = STAMPS.map((_, i) => t >= T.stamps[i]);
  const sealed = t >= T.seal;
  const { quality, webgl } = useQuality();
  // your own stamps: click the invoice to leave one (they fade out)
  const [mine, setMine] = useState<{ id: number; x: number; y: number; r: number }[]>([]);
  const stampHere = (e: React.MouseEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const id = performance.now();
    setMine((m) => [...m.slice(-4), { id, x: e.clientX - r.left, y: e.clientY - r.top, r: Math.random() * 24 - 12 }]);
    setTimeout(() => setMine((m) => m.filter((s) => s.id !== id)), 2600);
  };
  const a = t >= T.a, b = t >= T.b, c = t >= T.c;
  const f = field ? { k: field, ...FIELDS[field] } : null;
  const thud = [...T.stamps, T.seal].filter((x) => t >= x).length; // re-keys the paper "thud"

  return (
    <div ref={ref} className="relative w-[470px] [perspective:1600px]"
      onPointerMove={(e) => { const r = ref.current!.getBoundingClientRect(); mx.set((e.clientX - r.left) / r.width - 0.5); my.set((e.clientY - r.top) / r.height - 0.5); }}
      onPointerLeave={() => { mx.set(0); my.set(0); setField(null); }}>
      {/* the chain, in 3D glass: orbs dock as each verifier signs; the mark glows when registered */}
      {quality === "high" && webgl && (
        <motion.div aria-hidden className="pointer-events-none absolute -right-[252px] -top-[34px] h-[262px] w-[262px]"
          initial={{ opacity: 0, scale: 0.7 }} animate={start ? { opacity: 1, scale: 1 } : {}} transition={{ delay: 0.9, type: "spring", stiffness: 120, damping: 16 }}>
          <HeroGlass signed={stamped.filter(Boolean).length} sealed={sealed} active={start} />
        </motion.div>
      )}
      {/* margin note */}
      <motion.div aria-hidden className="pointer-events-none absolute -left-[132px] top-[600px] w-[150px] text-tang" style={{ rotate: -8 }}
        initial={{ opacity: 0 }} animate={start ? { opacity: 1 } : {}} transition={{ delay: 2.4, duration: 0.5 }}>
        <div className="hand text-[25px] leading-none">go on,<br />stamp it twice</div>
        <svg width="120" height="60" viewBox="0 0 120 60" fill="none"><motion.path d="M6 8 C 30 48, 70 54, 112 34 M98 26 L112 34 L100 46" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"
          initial={{ pathLength: 0 }} animate={start ? { pathLength: 1 } : {}} transition={{ delay: 2.7, duration: 0.8 }} /></svg>
      </motion.div>
      {/* sheets underneath */}
      {[{ r: 3, x: 20, y: 16, d: 0.95 }, { r: 1.5, x: 10, y: 8, d: 0.85 }].map((sh) => (
        <motion.div key={sh.r} aria-hidden className="absolute inset-0 rounded-md bg-white shadow-[0_30px_60px_-40px_rgb(22_33_28/0.5)]"
          initial={{ opacity: 0, rotate: 0, x: 0, y: 0 }} animate={start ? { opacity: 1, rotate: sh.r, x: sh.x, y: sh.y } : {}}
          transition={{ delay: sh.d, type: "spring", stiffness: 160, damping: 18 }} />
      ))}

      <motion.div style={{ rotateX: rx, rotateY: ry }} className="relative"
        initial={{ opacity: 0, y: -70, rotate: -5, scale: 1.04 }} animate={start ? { opacity: 1, y: 0, rotate: 0, scale: 1 } : {}}
        transition={{ delay: 0.35, type: "spring", stiffness: 140, damping: 17, mass: 1.1, opacity: { duration: 0.3, delay: 0.35 } }}>
        <motion.div key={thud} initial={{ y: thud ? 2 : 0 }} animate={{ y: 0 }} transition={{ type: "spring", stiffness: 600, damping: 14 }}
          onClick={stampHere} data-cursor="Stamp"
          className="relative h-[640px] overflow-hidden rounded-md bg-paper text-[#1c2420] shadow-[0_50px_90px_-40px_rgb(22_33_28/0.55),0_2px_6px_rgb(22_33_28/0.06)]">
          <Invoice field={field} setField={setField} stamped={stamped} />

          {/* stamps you left */}
          <AnimatePresence>
            {mine.map((m) => (
              <motion.div key={m.id} className="pointer-events-none absolute z-10 h-[52px] w-[150px]" style={{ left: m.x - 75, top: m.y - 26 }}
                initial={{ scale: 2.2, opacity: 0, rotate: m.r - 12 }} animate={{ scale: 1, opacity: 0.9, rotate: m.r }} exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.6 } }}
                transition={{ type: "spring", stiffness: 560, damping: 22 }}>
                <Stamp title="CHECKED BY YOU" sub="nice try · still 1 invoice" color="#d1283b" />
              </motion.div>
            ))}
          </AnimatePresence>

          {/* Avalanche seal */}
          <AnimatePresence>
            {sealed && (
              <motion.div className="pointer-events-none absolute right-5 top-[462px]" initial={{ scale: 2, opacity: 0, rotate: -40 }} animate={{ scale: 1, opacity: 1, rotate: -8 }}
                exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 18 }}>
                <Seal block={block} />
              </motion.div>
            )}
          </AnimatePresence>

          {/* capacity coupon (perforated) */}
          <div className="absolute inset-x-0 bottom-0 h-[86px] border-t-2 border-dashed border-[#1c2420]/25 bg-[#f6f3ea] px-6 pt-3">
            <div className="flex items-center justify-between font-mono text-[10.5px] uppercase tracking-[0.14em] text-[#1c2420]/70">
              <span>Shared financing capacity · 80%</span>
              <span>{sealed ? (b ? "PKR 0 left" : a ? "PKR 3M left" : "PKR 8M left") : "locked until registered"}</span>
            </div>
            <div className="relative mt-2 flex h-9 overflow-hidden rounded-md bg-white ring-1 ring-[#1c2420]/15">
              {[...Array(8)].map((_, i) => <span key={i} className="flex-1 border-r border-dashed border-[#1c2420]/10 last:border-0" />)}
              <motion.div className="absolute inset-y-0 left-0 flex items-center justify-center bg-bank-a text-[12px] font-bold text-white"
                animate={{ width: a ? "62.5%" : "0%" }} transition={{ type: "spring", stiffness: 120, damping: 18 }}>{a && "Bank A · 5M"}</motion.div>
              <motion.div className="absolute inset-y-0 left-[62.5%] flex items-center justify-center bg-bank-b text-[12px] font-bold text-white"
                animate={{ width: b ? "37.5%" : "0%" }} transition={{ type: "spring", stiffness: 120, damping: 18 }}>{b && "Bank B · 3M"}</motion.div>
            </div>
          </div>
          <AnimatePresence>
            {c && (
              <motion.div className="pointer-events-none absolute bottom-[54px] right-5" initial={{ scale: 2.2, opacity: 0, rotate: 20 }}
                animate={{ scale: 1, opacity: 0.95, rotate: 6, x: [0, -10, 8, -4, 0] }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 420, damping: 20, x: { duration: 0.5, delay: 0.15, ease: "easeOut" } }}>
                <Stamp title="BANK C · 2M REFUSED" sub="InsufficientCapacity" color="#d1283b" />
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </motion.div>

      {/* side card: what was checked on the hovered field (or the current step) */}
      <motion.div className="absolute -right-[214px] top-[236px] w-[232px]" initial={{ opacity: 0, x: 20 }} animate={start ? { opacity: 1, x: 0 } : {}} transition={{ delay: 1.1, duration: 0.6, ease: [0.22, 1, 0.36, 1] }}>
        <AnimatePresence mode="wait">
          <motion.div key={f?.k ?? `step${stepOf(t)}`} initial={{ opacity: 0, x: 14, scale: 0.98 }} animate={{ opacity: 1, x: 0, scale: 1 }} exit={{ opacity: 0, x: -8 }}
            transition={{ type: "spring", stiffness: 380, damping: 30 }} className="glass rounded-2xl p-5">
            {f ? (
              <>
                <div className="text-[13px] font-semibold uppercase tracking-[0.12em] text-saffron">{f.who}</div>
                <div className="mt-2 text-[15px] text-fg-2">{f.label}</div>
                <div className="mt-0.5 text-[19px] font-bold leading-snug text-fg">{f.value}</div>
                <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{f.how}</p>
              </>
            ) : <StepCard s={stepOf(t)} block={block} />}
          </motion.div>
        </AnimatePresence>
        <div className="mt-3 flex items-center gap-2 pl-1 text-[13px] text-fg-3">
          <button onClick={() => setPlaying((p) => !p)} className="grid h-8 w-8 place-items-center rounded-full bg-white shadow ring-1 ring-fg/10" aria-label={playing ? "Pause" : "Play"}>
            {playing ? <Pause size={13} /> : <Play size={13} />}
          </button>
          <button onClick={() => { setT(0); setPlaying(true); }} className="grid h-8 w-8 place-items-center rounded-full bg-white shadow ring-1 ring-fg/10" aria-label="Replay"><RotateCcw size={13} /></button>
          <span>Hover or click the invoice</span>
        </div>
      </motion.div>
    </div>
  );
}

const stepOf = (t: number) => (t < T.stamps[0] ? 0 : t < T.seal ? 1 : t < T.a ? 2 : t < T.c ? 3 : 4);
function StepCard({ s, block }: { s: number; block?: number }) {
  const S = [
    ["Submitted", "A supplier uploads a PKR 10M invoice to raise cash today."],
    ["Verifying", "Four independent nodes each check one thing and sign it with their own key."],
    ["Registered on Avalanche", `The contract re-checks all four signatures and opens 80% capacity.${block ? ` Block #${block.toLocaleString()}.` : ""}`],
    ["Financed by two banks", "Bank A takes 5M. Bank B, holding a different PDF of the same invoice, takes 3M."],
    ["Over-lending refused", "Bank C asks for 2M more. The contract reverts it, publicly."],
  ][s];
  return (
    <>
      <div className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.12em] text-saffron"><span className="grid h-5 w-5 place-items-center rounded-full bg-saffron text-[11px] text-white">{s + 1}</span>Step {s + 1} of 5</div>
      <div className="mt-2 font-display text-[22px] font-semibold leading-tight text-fg">{S[0]}</div>
      <p className="mt-2 text-[14px] leading-relaxed text-fg-2">{S[1]}</p>
    </>
  );
}

/* ink texture: displaced edges + speckle, multiplied onto the paper */
function Stamp({ title, sub, color }: { title: string; sub: string; color: string }) {
  return (
    <svg width="100%" height="100%" viewBox="0 0 196 70" preserveAspectRatio="none" className="mix-blend-multiply" aria-hidden>
      <defs>
        <filter id={`ink-${title.replace(/\W/g, "")}`} x="-5%" y="-5%" width="110%" height="110%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed={title.length} result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="2.2" result="d" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -2.2 1.55" result="speck" />
          <feComposite in="d" in2="speck" operator="in" />
        </filter>
      </defs>
      <g filter={`url(#ink-${title.replace(/\W/g, "")})`} fill="none" stroke={color}>
        <rect x="3" y="3" width="190" height="64" rx="8" strokeWidth="3.2" />
        <rect x="9" y="9" width="178" height="52" rx="5" strokeWidth="1.3" />
        <text x="98" y="35" textAnchor="middle" fill={color} stroke="none" fontSize={title.length > 15 ? 14 : 17} fontWeight="800" letterSpacing="1.6" style={{ fontFamily: "var(--font-jakarta)" }}>{title}</text>
        <text x="98" y="52" textAnchor="middle" fill={color} stroke="none" fontSize="10.5" fontWeight="600" letterSpacing="0.6" style={{ fontFamily: "var(--font-mono-jb)" }}>{sub}</text>
      </g>
    </svg>
  );
}

function Seal({ block }: { block?: number }) {
  return (
    <div className="relative grid h-[104px] w-[104px] place-items-center rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff6b6b,#e84142_45%,#b3282b)] text-white shadow-[0_10px_24px_-8px_rgb(232_65_66/0.7),inset_0_-4px_8px_rgb(0_0_0/0.2),inset_0_3px_6px_rgb(255_255_255/0.3)]">
      <svg viewBox="0 0 104 104" className="absolute inset-0" aria-hidden>
        <defs><path id="sealc" d="M52 52 m-38 0 a38 38 0 1 1 76 0 a38 38 0 1 1 -76 0" /></defs>
        <text fontSize="8.6" fontWeight="700" letterSpacing="2.2" fill="rgba(255,255,255,0.9)" style={{ fontFamily: "var(--font-mono-jb)" }}>
          <textPath href="#sealc">REGISTERED · AVALANCHE FUJI · VERITYREGISTRY ·</textPath>
        </text>
      </svg>
      <div className="text-center">
        <svg width="30" height="26" viewBox="0 0 30 26" className="mx-auto" aria-hidden><path d="M15 2 L28 24 H20.5 L15 14.5 L9.5 24 H2 Z" fill="#fff" /></svg>
        <div className="num mt-0.5 text-[9.5px] font-semibold">{block ? `#${block.toLocaleString()}` : "4/4 sigs"}</div>
      </div>
    </div>
  );
}

function Field({ k, field, setField, children, className = "" }: {
  k: string; field: string | null; setField: (k: string | null) => void; children: React.ReactNode; className?: string;
}) {
  return (
    <span tabIndex={0} role="button" aria-label={`${FIELDS[k].label}: who checked it`} data-cursor="Inspect"
      onMouseEnter={() => setField(k)} onFocus={() => setField(k)} onBlur={() => setField(null)}
      className={`-mx-1 cursor-pointer rounded px-1 transition-colors duration-200 ${field === k ? "bg-[#ffd166]/55 ring-2 ring-[#f4b400]" : "hover:bg-[#ffd166]/30"} ${className}`}>{children}</span>
  );
}

function Invoice({ field, setField, stamped }: { field: string | null; setField: (k: string | null) => void; stamped: boolean[] }) {
  const rows: [string, string, string, string][] = [
    ["Cotton yarn 30s, combed", "12,000 kg", "520", "6,240,000"],
    ["Greige fabric, 60 in width", "9,400 m", "180", "1,692,000"],
    ["Dyeing & finishing", "1 lot", "542,576", "542,576"],
  ];
  const fp = { field, setField };
  return (
    <div className="p-6 text-[12px] leading-snug">
      <div className="flex items-start justify-between">
        <Field k="seller" {...fp} className="block">
          <span className="block text-[15px] font-extrabold tracking-tight">Demo Textiles (Pvt) Ltd</span>
          <span className="block text-[10.5px] text-[#1c2420]/65">SITE Area, Karachi · NTN 4410229‑7</span>
        </Field>
        <div className="text-right">
          <div className="text-[11px] font-bold tracking-[0.18em]">SALES TAX INVOICE</div>
          <div className="mt-2"><Field k="no" {...fp}><span className="num text-[13px] font-semibold">INV‑2026‑0042</span></Field></div>
          <div className="text-[10.5px] text-[#1c2420]/65">14 Nov 2026 · Net 90</div>
        </div>
      </div>
      <div className="mt-4">
        <div className="text-[9.5px] font-bold tracking-[0.16em] text-[#1c2420]/55">BILL TO</div>
        <Field k="buyer" {...fp} className="mt-0.5 inline-block"><span className="font-semibold">Demo Retail Co.</span> <span className="text-[10.5px] text-[#1c2420]/65">· NTN 3398120‑1 · Lahore</span></Field>
      </div>
      <table className="mt-3 w-full">
        <thead><tr className="border-y border-[#1c2420]/20 text-left text-[9.5px] tracking-[0.12em] text-[#1c2420]/60">
          <th className="py-1.5 font-bold">DESCRIPTION</th><th className="font-bold">QTY</th><th className="text-right font-bold">RATE</th><th className="text-right font-bold">AMOUNT</th></tr></thead>
        <tbody className="num text-[11px]">
          {rows.map((r) => <tr key={r[0]} className="border-b border-[#1c2420]/10"><td className="py-1.5 font-sans">{r[0]}</td><td>{r[1]}</td><td className="text-right">{r[2]}</td><td className="text-right">{r[3]}</td></tr>)}
        </tbody>
      </table>
      <div className="mt-3 flex items-start justify-between">
        <Field k="qr" {...fp} className="flex items-center gap-2.5 py-1">
          <QR />
          <span className="text-[10px] leading-relaxed text-[#1c2420]/65">FBR POS Invoice<br /><span className="num text-[11px] text-[#1c2420]">2026‑88104‑0042</span></span>
        </Field>
        <div className="num w-[200px] space-y-0.5 text-[11px]">
          <div className="flex justify-between"><span className="font-sans text-[#1c2420]/65">Value excl. tax</span><span>8,474,576</span></div>
          <div className="flex justify-between"><span className="font-sans text-[#1c2420]/65">Sales tax 18%</span><span>1,525,424</span></div>
          <Field k="total" {...fp} className="!mx-0 mt-1 flex justify-between border-t-2 border-[#1c2420] pt-1 text-[15px] font-bold"><span className="font-sans">Total</span><span>10,000,000</span></Field>
        </div>
      </div>
      {/* verification block: one slot per independent verifier */}
      <div className="mt-4 rounded-md border border-[#1c2420]/15 bg-white/60 p-2.5">
        <div className="mb-2 flex justify-between pr-[92px] text-[9.5px] font-bold tracking-[0.16em] text-[#1c2420]/55"><span>VERIFICATION · 4 NODES</span><span>{stamped.filter(Boolean).length}/4 SIGNED</span></div>
        <div className="grid grid-cols-2 gap-2 pr-[92px]">
          {STAMPS.map((st, i) => (
            <div key={st.k} className="relative h-[46px] rounded border border-dashed border-[#1c2420]/20">
              {!stamped[i] && <span className="absolute inset-0 grid place-items-center text-[9px] tracking-[0.12em] text-[#1c2420]/35">AWAITING SIGNATURE</span>}
              <AnimatePresence>
                {stamped[i] && (
                  <motion.div className="absolute -inset-1" initial={{ scale: 2.3, opacity: 0, rotate: st.r - 10 }} animate={{ scale: 1, opacity: 0.92, rotate: st.r }} exit={{ opacity: 0 }}
                    transition={{ type: "spring", stiffness: 520, damping: 24 }}>
                    <Stamp title={st.title} sub={st.sub} color={st.color} />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function QR() {
  // deterministic pseudo-QR pattern (decorative)
  const cells = Array.from({ length: 21 * 21 }, (_, i) => {
    const x = i % 21, y = (i / 21) | 0;
    const finder = (a: number, b: number) => x >= a && x < a + 7 && y >= b && y < b + 7 && (x === a || x === a + 6 || y === b || y === b + 6 || (x >= a + 2 && x <= a + 4 && y >= b + 2 && y <= b + 4));
    if (finder(0, 0) || finder(14, 0) || finder(0, 14)) return true;
    if ((x < 8 && y < 8) || (x > 12 && y < 8) || (x < 8 && y > 12)) return false;
    return ((x * 7 + y * 13 + x * y) % 5) < 2;
  });
  return (
    <svg width="58" height="58" viewBox="0 0 21 21" shapeRendering="crispEdges" className="rounded-sm bg-white p-[2px]" aria-hidden>
      {cells.map((on, i) => on && <rect key={i} x={i % 21} y={(i / 21) | 0} width="1" height="1" fill="#1c2420" />)}
    </svg>
  );
}

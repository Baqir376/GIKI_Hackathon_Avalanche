"use client";

/* Workspace signature pieces:
   - BentoCard: 3D tilt + a border glow and inner light that follow the cursor (8pt rhythm: 24px radius, 24px padding).
   - TrustNetwork: a live map of the real demo state. Supplier → 4 verifiers → contract → 3 banks. Links light up from
     /api/demo/progress, packets flow along them, and every node can be grabbed and flung (it springs home).
   - CapacityDial: the shared limit as a radial gauge with each bank's arc. */

import { animate, AnimatePresence, motion, motionValue, type MotionValue, useMotionTemplate, useMotionValue, useSpring, useTransform } from "motion/react";
import { Box, Check, FileText, Fingerprint, Landmark, MessageCircle, ScanLine, ShieldX, Copy } from "lucide-react";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePoll } from "@/lib/api";
import { VesselStage } from "@/components/three/VaultStage";

/* ───────────────────────────── BentoCard ───────────────────────────── */
export function BentoCard({ children, className = "", glow = "#0f4c3a", tilt = 4, pad = true, dark = false, tour }: {
  children: ReactNode; className?: string; glow?: string; tilt?: number; pad?: boolean; dark?: boolean; tour?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const px = useMotionValue(0.5), py = useMotionValue(0.5);
  const on = useSpring(0, { stiffness: 200, damping: 30 });
  const rx = useSpring(useTransform(py, [0, 1], [tilt, -tilt]), { stiffness: 200, damping: 22 });
  const ry = useSpring(useTransform(px, [0, 1], [-tilt, tilt]), { stiffness: 200, damping: 22 });
  const gx = useTransform(px, (v) => `${v * 100}%`), gy = useTransform(py, (v) => `${v * 100}%`);
  const border = useMotionTemplate`radial-gradient(280px circle at ${gx} ${gy}, ${glow}, transparent 65%)`;
  const light = useMotionTemplate`radial-gradient(420px circle at ${gx} ${gy}, ${glow}1c, transparent 60%)`;
  return (
    <div className={`[perspective:1200px] ${className}`} data-tour={tour}>
      <motion.div ref={ref} style={{ rotateX: rx, rotateY: ry }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse" || !ref.current) return;
          const r = ref.current.getBoundingClientRect();
          px.set((e.clientX - r.left) / r.width); py.set((e.clientY - r.top) / r.height); on.set(1);
        }}
        onPointerLeave={() => { px.set(0.5); py.set(0.5); on.set(0); }}
        className={`relative h-full rounded-[24px] ${dark ? "bg-fg text-white shadow-[0_30px_60px_-30px_rgb(22_33_28/0.8)]" : "bento"}`}>
        <motion.div aria-hidden className="bento-edge" style={{ background: border, opacity: on }} />
        <motion.div aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit]" style={{ background: light, opacity: on }} />
        <div className={`relative h-full ${pad ? "p-6" : ""}`}>{children}</div>
      </motion.div>
    </div>
  );
}

export function Eyebrow({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return <div className="flex items-center gap-2 text-[13px] font-bold uppercase tracking-[0.12em] text-fg-3">{icon}{children}</div>;
}

/* ───────────────────────────── TrustNetwork ───────────────────────────── */
type NodeDef = { id: string; fx: number; fy: number; label: string; sub: string; color: string; icon: ReactNode; size?: number };
const NODES: NodeDef[] = [
  { id: "sup", fx: 0.08, fy: 0.5, label: "Supplier", sub: "Demo Textiles", color: "#1d8a52", icon: <FileText size={18} /> },
  { id: "v1", fx: 0.32, fy: 0.13, label: "Identity", sub: "verifier 1", color: "#2f6db5", icon: <Fingerprint size={15} />, size: 40 },
  { id: "v2", fx: 0.32, fy: 0.38, label: "Invoice + FBR", sub: "verifier 2", color: "#2f6db5", icon: <ScanLine size={15} />, size: 40 },
  { id: "v3", fx: 0.32, fy: 0.62, label: "Buyer", sub: "verifier 3", color: "#2f6db5", icon: <MessageCircle size={15} />, size: 40 },
  { id: "v4", fx: 0.32, fy: 0.87, label: "Duplicate", sub: "verifier 4", color: "#2f6db5", icon: <Copy size={15} />, size: 40 },
  { id: "chain", fx: 0.58, fy: 0.5, label: "VerityRegistry", sub: "Avalanche Fuji", color: "#0f4c3a", icon: <Box size={22} />, size: 64 },
  { id: "a", fx: 0.9, fy: 0.16, label: "Bank A", sub: "", color: "#1f9e8f", icon: <Landmark size={16} /> },
  { id: "b", fx: 0.9, fy: 0.5, label: "Bank B", sub: "", color: "#3b5ba5", icon: <Landmark size={16} /> },
  { id: "c", fx: 0.9, fy: 0.84, label: "Bank C", sub: "", color: "#0f4c3a", icon: <Landmark size={16} /> },
];
type LinkState = "idle" | "live" | "bad";

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [s, set] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => set({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, s] as const;
}

export function TrustNetwork() {
  const { data: p } = usePoll<any>("/api/demo/progress", 2500);
  const { data: health } = usePoll<any>("/api/health", 5000);
  const [ref, { w, h }] = useSize<HTMLDivElement>();
  const [hover, setHover] = useState<string | null>(null);

  // one pair of drag offsets per node (always the same count → hooks are stable)
  const [offs] = useState(() => NODES.map(() => ({ x: motionValue(0), y: motionValue(0) })));
  const at = (id: string) => NODES.findIndex((n) => n.id === id);

  const submitted = !!p?.case;
  const registered = p?.case?.status === "REGISTERED" || !!p?.allocations?.bank_a;
  const alloc = p?.allocations ?? {};
  const links: { from: string; to: string; state: LinkState; tag?: string }[] = [
    ...["v1", "v2", "v3", "v4"].map((v) => ({ from: "sup", to: v, state: (submitted ? "live" : "idle") as LinkState })),
    ...["v1", "v2", "v3", "v4"].map((v) => ({ from: v, to: "chain", state: (registered ? "live" : "idle") as LinkState })),
    { from: "chain", to: "a", state: alloc.bank_a ? "live" : "idle", tag: alloc.bank_a ? `${alloc.bank_a / 1e8}M` : undefined },
    { from: "chain", to: "b", state: alloc.bank_b ? "live" : "idle", tag: alloc.bank_b ? `${alloc.bank_b / 1e8}M` : undefined },
    { from: "chain", to: "c", state: p?.bank_c_rejected ? "bad" : "idle", tag: p?.bank_c_rejected ? "reverted" : undefined },
  ];
  const verifierAddr = (i: number) => health?.verifiers?.[String(i)]?.address as string | undefined;
  const detail = (id: string): string => {
    if (id === "sup") return submitted ? `Case ${p.case.id.slice(0, 12)}… · ${p.case.status}` : "No invoice submitted yet";
    if (id.startsWith("v")) { const a = verifierAddr(+id[1]); return `${registered ? "Signed ✓" : submitted ? "Checking…" : "Idle"}${a ? ` · ${a.slice(0, 8)}…${a.slice(-4)}` : ""}`; }
    if (id === "chain") return registered ? `Registered · block #${health?.chain?.block?.toLocaleString() ?? "…"}` : "Waiting for 4 signatures";
    if (id === "c") return p?.bank_c_rejected ? "2M request reverted: InsufficientCapacity" : "No request yet";
    const v = alloc[`bank_${id}`];
    return v ? `Financed PKR ${v / 1e8}M` : "No allocation yet";
  };

  return (
    <div className="relative h-full min-h-[340px] select-none" ref={ref}>
      {w > 0 && (
        <>
          <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            <defs>
              <filter id="tn-glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" /></filter>
            </defs>
            {links.map((l, i) => {
              const a = at(l.from), b = at(l.to);
              return <NetLink key={i} i={i} state={l.state} tag={l.tag}
                ax={offs[a].x} ay={offs[a].y} bx={offs[b].x} by={offs[b].y}
                a0={{ x: NODES[a].fx * w, y: NODES[a].fy * h }} b0={{ x: NODES[b].fx * w, y: NODES[b].fy * h }} />;
            })}
          </svg>
          {NODES.map((n, i) => {
            const lit = n.id === "sup" ? submitted : n.id.startsWith("v") || n.id === "chain" ? registered
              : n.id === "c" ? !!p?.bank_c_rejected : !!alloc[`bank_${n.id}`];
            const bad = n.id === "c" && p?.bank_c_rejected;
            const size = n.size ?? 48;
            return (
              <div key={n.id} className="absolute" style={{ left: n.fx * w, top: n.fy * h }}>
                <motion.div drag dragSnapToOrigin dragElastic={0.5} dragTransition={{ bounceStiffness: 260, bounceDamping: 9 }}
                  style={{ x: offs[i].x, y: offs[i].y }} whileDrag={{ scale: 1.15 }} whileHover={{ scale: 1.08 }}
                  onHoverStart={() => setHover(n.id)} onHoverEnd={() => setHover((h) => (h === n.id ? null : h))}
                  data-cursor="Grab" className="absolute -translate-x-1/2 -translate-y-1/2 touch-none">
                  <div className="relative grid place-items-center rounded-2xl transition-colors duration-500"
                    style={{ width: size, height: size, background: lit ? (bad ? "#d1283b" : n.color) : "rgba(22,33,28,0.06)",
                      color: lit ? "#ffffff" : "#44514a", boxShadow: lit ? `0 0 0 1px rgba(255,255,255,.25) inset, 0 10px 40px -8px ${bad ? "#d1283b" : n.color}` : "0 0 0 1px rgba(22,33,28,.14) inset",
                      borderRadius: n.id === "chain" ? 20 : n.id.startsWith("v") ? 999 : 16 }}>
                    {bad ? <ShieldX size={16} /> : lit && n.id.startsWith("v") ? <Check size={16} strokeWidth={3} /> : n.icon}
                    {n.id === "chain" && registered && <span className="absolute inset-0 animate-pulse-ring rounded-[20px] ring-2 ring-saffron/60" />}
                  </div>
                  <div className={`pointer-events-none absolute left-1/2 top-full mt-1.5 -translate-x-1/2 whitespace-nowrap text-center text-[11px] font-medium ${lit ? "text-fg" : "text-fg-3"}`}>{n.label}</div>
                  <AnimatePresence>
                    {hover === n.id && (
                      <motion.div initial={{ opacity: 0, y: 6, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 4 }}
                        transition={{ type: "spring", stiffness: 400, damping: 28 }}
                        className={`glass-strong pointer-events-none absolute bottom-full z-20 mb-3 w-max max-w-[220px] rounded-xl px-3 py-2 text-[11.5px] ${n.fx > 0.7 ? "right-0" : n.fx < 0.2 ? "left-0" : "left-1/2 -translate-x-1/2"}`}>
                        <div className="font-semibold text-fg">{n.label}{n.sub && <span className="font-normal text-fg-3"> · {n.sub}</span>}</div>
                        <div className="mt-0.5 font-mono text-[10.5px] text-fg-2">{detail(n.id)}</div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

function NetLink({ i, state, tag, ax, ay, bx, by, a0, b0 }: {
  i: number; state: LinkState; tag?: string; ax: MotionValue<number>; ay: MotionValue<number>; bx: MotionValue<number>; by: MotionValue<number>;
  a0: { x: number; y: number }; b0: { x: number; y: number };
}) {
  const x1 = useTransform(() => a0.x + ax.get()), y1 = useTransform(() => a0.y + ay.get());
  const x2 = useTransform(() => b0.x + bx.get()), y2 = useTransform(() => b0.y + by.get());
  // gentle S-curve between the two ends
  const d = useTransform(() => {
    const X1 = x1.get(), Y1 = y1.get(), X2 = x2.get(), Y2 = y2.get(), mx = (X1 + X2) / 2;
    return `M${X1} ${Y1} C ${mx} ${Y1}, ${mx} ${Y2}, ${X2} ${Y2}`;
  });
  const t = useMotionValue(0);
  useEffect(() => {
    if (state !== "live") return;
    const c = animate(t, [0, 1], { duration: 1.6 + (i % 4) * 0.25, repeat: Infinity, ease: "linear", delay: (i % 5) * 0.2 });
    return () => c.stop();
  }, [state, i, t]);
  // point on the cubic at t (packets ride the same curve as the line)
  const bez = (k: number, A: number, B: number, C: number, D: number) => (1 - k) ** 3 * A + 3 * (1 - k) ** 2 * k * B + 3 * (1 - k) * k * k * C + k ** 3 * D;
  const px = useTransform(() => { const X1 = x1.get(), X2 = x2.get(), m = (X1 + X2) / 2; return bez(t.get(), X1, m, m, X2); });
  const py = useTransform(() => bez(t.get(), y1.get(), y1.get(), y2.get(), y2.get()));
  const tx = useTransform(() => (x1.get() + x2.get()) / 2), ty = useTransform(() => (y1.get() + y2.get()) / 2 - 8);
  const color = state === "bad" ? "#d1283b" : state === "live" ? "#0f4c3a" : "rgba(22,33,28,0.14)";
  return (
    <g>
      {state === "live" && <motion.path d={d} stroke="#0f4c3a" strokeOpacity={0.35} strokeWidth={4} fill="none" filter="url(#tn-glow)" />}
      <motion.path d={d} stroke={color} strokeWidth={state === "idle" ? 1 : 1.6} fill="none" strokeDasharray={state === "bad" ? "5 5" : undefined}
        initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.2, delay: i * 0.05, ease: [0.22, 1, 0.36, 1] }} />
      {state === "live" && <motion.circle cx={px} cy={py} r={3} fill="#f4b400" style={{ filter: "drop-shadow(0 0 6px #f4b400)" }} />}
      {tag && (
        <motion.text x={tx} y={ty} textAnchor="middle" className="font-mono" fontSize={10.5} fontWeight={600} fill={state === "bad" ? "#d1283b" : "#16211c"}>
          {tag}
        </motion.text>
      )}
    </g>
  );
}

/* ───────────────────────────── CapacityDial ───────────────────────────── */
export function CapacityDial() {
  const { data: p } = usePoll<any>("/api/demo/progress", 2500);
  const rid: string | null = p?.receivable_id ?? null;
  const { data: cap } = usePoll<any>(rid ? `/api/receivables/${rid}/capacity` : null, 5000);
  const capacity: number = cap?.eligible_capacity ?? (rid ? 800_000_000 : 0);
  const a = p?.allocations?.bank_a ?? 0, b = p?.allocations?.bank_b ?? 0, c = p?.allocations?.bank_c ?? 0;
  const left = Math.max(0, capacity - a - b - c);
  const allocations = [{ color: "#1f9e8f", amount: a }, { color: "#3b5ba5", amount: b }, { color: "#e08e0b", amount: c }].filter((x) => x.amount > 0);
  return (
    <div className="flex h-full gap-2">
      <div className="flex min-w-0 flex-1 flex-col">
        <Eyebrow>Shared capacity</Eyebrow>
        <div className="num mt-auto text-[30px] font-semibold leading-none">{capacity ? `${left / 1e8}M` : "–"}</div>
        <div className="mt-1 text-[13px] text-fg-3">{capacity ? `left of PKR ${capacity / 1e8}M` : "no receivable yet"}</div>
        <div className="mt-3 space-y-1 text-[12.5px] text-fg-2">
          {[["Bank A", a, "#1f9e8f"], ["Bank B", b, "#3b5ba5"], ["Bank C", c, "#e08e0b"]].map(([k, v, col]) => (
            <div key={k as string} className="flex items-center gap-1.5 whitespace-nowrap"><span className="h-2 w-2 rounded-full" style={{ background: col as string }} />{k} · {(v as number) / 1e8}M</div>
          ))}
        </div>
      </div>
      {capacity > 0 && <VesselStage capacity={capacity} allocations={allocations} reserved={0} className="-my-3 -mr-3 h-[calc(100%+24px)] w-[110px] shrink-0" />}
    </div>
  );
}

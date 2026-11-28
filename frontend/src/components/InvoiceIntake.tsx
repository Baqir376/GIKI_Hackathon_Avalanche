"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { API, api, getUserId, pkr, short, usePoll } from "@/lib/api";
import { toMinor } from "@/lib/format";
import { Copy, MessageCircle, Sparkles, Upload } from "lucide-react";
import { Assistant } from "./Assistant";
import { ease, Num, pkrShort } from "./fx";
import { Badge, Button, Card, ErrorNote, Spinner, TxLink, statusTone } from "./ui";

type FieldMeta = { value: string | null; confidence: number; sources: string[]; warnings: string[]; quote: string };

const FORM: { key: string; label: string; src: string; kind?: "amount" | "date" }[] = [
  { key: "supplier_name", label: "Supplier", src: "supplier_name" },
  { key: "supplier_ntn", label: "Supplier NTN", src: "supplier_ntn" },
  { key: "buyer_name", label: "Buyer", src: "buyer_name" },
  { key: "buyer_ntn", label: "Buyer NTN", src: "buyer_ntn" },
  { key: "invoice_number", label: "Invoice no.", src: "invoice_number" },
  { key: "fbr_invoice_number", label: "FBR invoice no.", src: "fbr_invoice_number" },
  { key: "invoice_date", label: "Invoice date", src: "invoice_date", kind: "date" },
  { key: "due_date", label: "Due date", src: "due_date", kind: "date" },
  { key: "currency", label: "Currency", src: "currency" },
  { key: "subtotal_minor", label: "Subtotal (PKR)", src: "subtotal", kind: "amount" },
  { key: "tax_minor", label: "Sales tax (PKR)", src: "tax", kind: "amount" },
  { key: "total_minor", label: "Total (PKR)", src: "total", kind: "amount" },
];

const SOURCE_LABEL: Record<string, string> = {
  fbr_qr: "FBR QR", ai_vision: "AI vision", ai_text: "AI text", ai_text_crosscheck: "AI cross-check",
  regex: "rules", text_layer: "PDF text", arithmetic: "arithmetic",
};


function confColor(c: number, w: string[]) {
  if (w.some((x) => x !== "SCAN_READING_DIFFERS_FROM_FBR_QR")) return "#d1283b";
  return c >= 0.9 ? "#1d8a52" : c >= 0.8 ? "#2f6db5" : "#f4b400";
}

function ConfRing({ value, color }: { value: number; color: string }) {
  const r = 9, c = 2 * Math.PI * r;
  return (
    <span className="relative inline-grid h-6 w-6 place-items-center" title={`${Math.round(value * 100)}% confidence`}>
      <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90">
        <circle cx="12" cy="12" r={r} stroke="rgba(22,33,28,0.08)" strokeWidth="2.5" fill="none" />
        <motion.circle cx="12" cy="12" r={r} stroke={color} strokeWidth="2.5" fill="none" strokeLinecap="round" strokeDasharray={c}
          initial={{ strokeDashoffset: c }} animate={{ strokeDashoffset: c * (1 - value) }} transition={{ duration: 0.9, ease }} />
      </svg>
      <span className="text-[8px] font-semibold tabular-nums text-fg-2">{Math.round(value * 100)}</span>
    </span>
  );
}

function usePreview(invoiceId: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!invoiceId) return;
    let revoke: string | null = null;
    fetch(`${API}/api/invoices/${invoiceId}/preview`, { headers: { "X-Demo-User": getUserId() } })
      .then((r) => (r.ok ? r.blob() : null)).then((b) => { if (b) { revoke = URL.createObjectURL(b); setUrl(revoke); } }).catch(() => {});
    return () => { if (revoke) URL.revokeObjectURL(revoke); };
  }, [invoiceId]);
  return url;
}

const DEMO_FILES = ["invoice_A_classic.pdf", "invoice_B_modern.pdf", "invoice_forged.pdf"];

export function InvoiceIntake({ actorLabel, freshKind = "classic" }: { actorLabel: string; freshKind?: "classic" | "modern" }) {
  const [phase, setPhase] = useState<"idle" | "uploading" | "extracting" | "review" | "submitting" | "done">("idle");
  const [inv, setInv] = useState<any>(null);
  const [invId, setInvId] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const [result, setResult] = useState<any>(null);
  const [err, setErr] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const preview = usePreview(invId);

  async function onFile(file: File) {
    setErr(null); setResult(null); setInv(null); setInvId(null);
    try {
      setPhase("uploading");
      const fd = new FormData();
      fd.append("file", file);
      const up = await api("/api/invoices/upload", { method: "POST", body: fd });
      setInvId(up.id);
      setPhase("extracting");
      const ex = await api(`/api/invoices/${up.id}/extract`, { method: "POST" });
      setInv(ex);
      const n = ex.extraction.normalized;
      const f: Record<string, string> = {};
      for (const fld of FORM) {
        const v = n[fld.key];
        f[fld.key] = v == null ? "" : fld.kind === "amount" ? (v / 100).toFixed(2) : String(v);
      }
      f.invoice_number = ex.extraction.fields.invoice_number.value ?? f.invoice_number;
      setForm(f);
      setPhase("review");
    } catch (e: any) {
      setErr(e.message);
      setPhase("idle");
    }
  }

  async function confirm() {
    setErr(null);
    setPhase("submitting");
    try {
      const body: any = { line_items: inv.extraction.normalized.line_items ?? [], po_reference: inv.extraction.normalized.po_reference };
      for (const fld of FORM) body[fld.key] = fld.kind === "amount" ? toMinor(form[fld.key] || "0") : form[fld.key] || null;
      setResult(await api(`/api/invoices/${inv.id}/confirm`, { method: "POST", json: body }));
      setPhase("done");
    } catch (e: any) {
      setErr(e.message);
      setPhase("review");
    }
  }

  const reset = () => { setPhase("idle"); setInvId(null); setInv(null); };

  async function useFresh() {
    setErr(null);
    try {
      let { n } = await api("/api/demo/fresh-invoice/latest");
      if (!n) n = (await api("/api/demo/fresh-invoice", { method: "POST" })).n;
      const blob = await (await fetch(`${API}/api/demo/fresh-invoice/${n}/${freshKind}`)).blob();
      await onFile(new File([blob], `invoice_${n}_${freshKind}.pdf`, { type: "application/pdf" }));
    } catch (e: any) {
      setErr(e.message);
    }
  }
  const ex = inv?.extraction;
  const fields: Record<string, FieldMeta> = ex?.fields ?? {};

  return (
    <div className="space-y-6">
      <AnimatePresence mode="wait">
        {phase === "idle" && (
          <motion.div key="drop" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.45, ease }}>
            <Card eyebrow={`Submit as ${actorLabel}`} title="Drop an invoice" subtitle="PDF, PNG or JPG. Originals stay in private, organization-partitioned storage and never touch the chain.">
              <label onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                onDrop={(e) => { e.preventDefault(); setDrag(false); const f = e.dataTransfer.files?.[0]; if (f) onFile(f); }}
                className={`group relative flex cursor-pointer flex-col items-center justify-center overflow-hidden rounded-2xl px-6 py-14 text-center transition ${drag ? "bg-mint/[0.06]" : "bg-fg/[0.02] hover:bg-fg/[0.035]"}`}>
                <span aria-hidden className={`pointer-events-none absolute inset-0 rounded-2xl border-2 border-dashed transition ${drag ? "border-mint" : "border-fg/15 group-hover:border-fg/30"}`} />
                <input type="file" accept="application/pdf,image/png,image/jpeg" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
                <motion.div animate={{ y: drag ? -6 : 0, scale: drag ? 1.08 : 1 }} transition={{ type: "spring", stiffness: 300, damping: 18 }}
                  className="grid h-14 w-14 place-items-center rounded-2xl bg-gradient-to-br from-mint/20 to-iris/20 text-fg ring-1 ring-fg/15"><Upload size={22} /></motion.div>
                <span className="mt-4 font-medium text-fg">Drag the invoice here, or click to choose</span>
                <span className="mt-1 text-xs text-fg-3">Static samples in <span className="font-mono">demo-data/</span> (already registered on Fuji, so use the fresh button below):</span>
                <span className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {DEMO_FILES.map((f) => <span key={f} className={`rounded-md px-2 py-0.5 font-mono text-[10.5px] ring-1 ${f.includes("forged") ? "bg-rose/10 text-rose ring-rose/25" : "bg-fg/5 text-fg-2 ring-fg/10"}`}>{f}</span>)}
                </span>
              </label>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-3">
                <span className="text-xs text-fg-3">No file handy?</span>
                <Button onClick={useFresh}><Sparkles size={15} /> Use the fresh demo invoice ({freshKind === "classic" ? "layout A" : "layout B"})</Button>
              </div>
              <div className="mt-3"><ErrorNote>{err}</ErrorNote></div>
            </Card>
          </motion.div>
        )}

        {(phase === "uploading" || phase === "extracting" || ((phase === "review" || phase === "submitting") && ex)) && (
          <motion.div key="xray" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -12 }} transition={{ duration: 0.45, ease }}
            className="grid gap-6 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
            <XRay preview={preview} scanning={phase === "uploading" || phase === "extracting"} qr={ex?.qr_found} tamper={fields.total?.warnings?.includes("PRINTED_VALUE_DIFFERS_FROM_FBR_QR")} />
            {phase === "uploading" || phase === "extracting" ? (
              <Pipeline ex={null} />
            ) : (
              <Card eyebrow="AI proposes · sources verify · you confirm" title="Review the extracted fields"
                right={<Button variant="ghost" onClick={reset}>Start over</Button>}>
                <Pipeline ex={ex} compact />
                {ex.warnings?.filter((w: string) => !w.startsWith("AI_UNAVAILABLE")).length > 0 && (
                  <div className="mt-4 rounded-xl bg-amber/10 px-3 py-2 text-sm text-amber ring-1 ring-amber/25">
                    Document checks: {ex.warnings.filter((w: string) => !w.startsWith("AI_UNAVAILABLE")).join(", ")}
                  </div>
                )}
                <div className="mt-5 grid gap-x-5 gap-y-4 sm:grid-cols-2">
                  {FORM.map((fld, i) => {
                    const m = fields[fld.src];
                    const tamper = m?.warnings?.includes("PRINTED_VALUE_DIFFERS_FROM_FBR_QR");
                    const flagged = m && (m.confidence < 0.8 || m.warnings.some((w) => w !== "SCAN_READING_DIFFERS_FROM_FBR_QR"));
                    return (
                      <motion.div key={fld.key} initial={{ opacity: 0, y: 10, filter: "blur(4px)" }} animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                        transition={{ delay: 0.15 + i * 0.05, duration: 0.45, ease }}>
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-fg-2">{fld.label}</label>
                          {m && (m.value != null || m.warnings.length > 0) && <ConfRing value={m.confidence} color={confColor(m.confidence, m.warnings)} />}
                        </div>
                        <motion.input animate={tamper ? { boxShadow: ["0 0 0 0 rgba(255,64,88,0)", "0 0 0 6px rgba(255,64,88,0.18)", "0 0 0 0 rgba(255,64,88,0)"] } : {}}
                          transition={tamper ? { duration: 1.6, repeat: Infinity } : {}}
                          className={`w-full tabular-nums ${tamper ? "!border-rose/70" : flagged ? "!border-amber/50" : ""}`}
                          value={form[fld.key] ?? ""} placeholder={fld.kind === "date" ? "YYYY-MM-DD" : ""}
                          onChange={(e) => setForm({ ...form, [fld.key]: e.target.value })} />
                        <div className="mt-1 flex flex-wrap gap-1 text-[10.5px] text-fg-3">
                          {m?.sources?.map((s) => <span key={s} className="rounded bg-fg/[0.06] px-1.5 py-px">{SOURCE_LABEL[s] ?? s}</span>)}
                          {tamper && <span className="font-medium text-rose">Printed value ≠ FBR QR. Possible tampering.</span>}
                          {m?.warnings?.filter((w) => w !== "PRINTED_VALUE_DIFFERS_FROM_FBR_QR").map((w) => <span key={w} className="text-amber">{w.replaceAll("_", " ").toLowerCase()}</span>)}
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
                <div className="mt-6 flex items-center gap-3">
                  <Button onClick={confirm} disabled={phase === "submitting"}>
                    {phase === "submitting" ? <><Spinner /> Checking the shared registry…</> : "Confirm & submit →"}
                  </Button>
                  <ErrorNote>{err}</ErrorNote>
                </div>
              </Card>
            )}
          </motion.div>
        )}

        {phase === "done" && result && (
          <motion.div key="done" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.45, ease }}>
            {result.outcome === "EXACT_MATCH" ? <MatchFound rid={result.receivable_id} onReset={reset} /> : <CaseProgress caseId={result.case.id} onReset={reset} />}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ───────────────────────────── X-ray document view ───────────────────────────── */
function XRay({ preview, scanning, qr, tamper }: { preview: string | null; scanning: boolean; qr?: boolean; tamper?: boolean }) {
  return (
    <div className="panel relative overflow-hidden p-3">
      <div className="mb-2 flex items-center justify-between px-1 text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">
        <span>Document</span>
        <span className={scanning ? "text-mint" : tamper ? "text-rose" : "text-fg-3"}>{scanning ? "scanning…" : tamper ? "tamper signal" : "read"}</span>
      </div>
      <div className="relative aspect-[1/1.414] overflow-hidden rounded-xl bg-fg/[0.03]">
        {preview ? (
          <motion.img src={preview} alt="Uploaded invoice" className="h-full w-full object-cover object-top"
            initial={{ opacity: 0, scale: 1.04, filter: "grayscale(1) blur(6px)" }} animate={{ opacity: 1, scale: 1, filter: scanning ? "grayscale(0.6) blur(0px)" : "grayscale(0) blur(0px)" }}
            transition={{ duration: 0.8, ease }} />
        ) : (
          <div className="grid h-full place-items-center"><Spinner className="text-fg-3" /></div>
        )}
        {scanning && (
          <>
            <div className="absolute inset-0 bg-ink/30" />
            <div className="absolute inset-0 [background-image:linear-gradient(rgb(29_138_82/0.07)_1px,transparent_1px)] [background-size:100%_14px]" />
            <span className="absolute inset-x-0 h-16 bg-gradient-to-b from-transparent via-mint/35 to-transparent animate-scan" />
            <span className="absolute inset-x-0 h-px bg-mint shadow-[0_0_18px_2px_rgb(29_138_82/0.8)] animate-scan" />
          </>
        )}
        <AnimatePresence>
          {qr && !scanning && (
            <motion.span initial={{ opacity: 0, scale: 1.6 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 200, damping: 16 }}
              className="absolute bottom-[8%] left-[3%] h-[16%] w-[24%] rounded-md border-2 border-mint shadow-[0_0_24px_rgb(29_138_82/0.6)]">
              <span className="absolute -top-5 left-0 rounded bg-mint px-1.5 font-mono text-[9px] font-semibold text-ink">FBR QR ✓</span>
            </motion.span>
          )}
        </AnimatePresence>
        {tamper && !scanning && (
          <motion.span animate={{ opacity: [0.3, 0.9, 0.3] }} transition={{ duration: 1.4, repeat: Infinity }}
            className="absolute right-[4%] top-[44%] h-[6%] w-[40%] rounded-md border-2 border-rose shadow-[0_0_24px_rgb(255_64_88/0.6)]" />
        )}
      </div>
    </div>
  );
}

/* ───────────────────────────── Extraction pipeline ─────────────────────────────
   While the request runs, every stage shimmers. When the response lands, each stage resolves to what really happened. */
function Pipeline({ ex, compact = false }: { ex: any; compact?: boolean }) {
  const runs = ex?.ai_runs ?? [];
  const primary = runs.find((r: any) => r.role === "primary");
  const cross = runs.find((r: any) => r.role === "cross_check");
  const stages = [
    { k: "FBR QR decode", done: ex && (ex.qr_found ? "found" : "none"), ok: ex?.qr_found },
    { k: "PDF text layer", done: ex && (ex.text_layer ? "present" : "scanned image"), ok: ex?.text_layer },
    { k: "Vision model", done: ex && (primary?.error ? "cooling down → fallback" : primary?.model ? `${primary.model.split("/")[1]} · ${primary.latency_ms}ms` : "off"), ok: primary && !primary.error },
    { k: "Cross-check", done: ex && (cross?.skipped ? "skipped: corroborated" : cross?.model ? `${cross.model.split("/")[1]} · ${cross.latency_ms}ms` : cross?.error ? "error" : "n/a"), ok: cross && !cross.error },
    { k: "Reconcile & tamper check", done: ex && `${Object.values(ex.fields).filter((f: any) => f.value != null).length} fields · ${ex.needs_review.length} for review`, ok: true },
  ];
  if (compact) {
    return (
      <div className="flex flex-wrap gap-1.5">
        {stages.map((s, i) => (
          <motion.span key={s.k} initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: i * 0.06 }}
            className={`rounded-lg px-2 py-1 text-[11px] ring-1 ${s.ok ? "bg-mint/[0.07] text-fg-2 ring-mint/20" : "bg-fg/[0.04] text-fg-3 ring-fg/10"}`}>
            <span className={s.ok ? "text-mint" : "text-fg-3"}>{s.ok ? "✓" : "–"}</span> {s.k}: <span className="text-fg">{s.done}</span>
          </motion.span>
        ))}
      </div>
    );
  }
  return (
    <Card eyebrow="Extraction pipeline" title="Reading the invoice" subtitle="Deterministic sources first, AI second. Every field gets cross-checked.">
      <ol className="space-y-2.5">
        {stages.map((s, i) => (
          <motion.li key={s.k} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.12, ease }}
            className="flex items-center gap-3 rounded-xl bg-fg/[0.025] px-3 py-3 ring-1 ring-fg/[0.06]">
            <span className="relative grid h-6 w-6 place-items-center">
              <motion.span className="absolute inset-0 rounded-full border-2 border-mint/70 border-t-transparent" animate={{ rotate: 360 }} transition={{ duration: 0.9, repeat: Infinity, ease: "linear", delay: i * 0.1 }} />
            </span>
            <span className="flex-1 text-sm">{s.k}</span>
            <span className="text-shimmer font-mono text-[11px]">working</span>
          </motion.li>
        ))}
      </ol>
    </Card>
  );
}

/* ───────────────────────────── Match found ───────────────────────────── */
function MatchFound({ rid, onReset }: { rid: string; onReset: () => void }) {
  return (
    <Card eyebrow="Shared identity" title="This receivable is already in the shared registry"
      subtitle="Different-looking document, same underlying invoice: its FBR number and fields map to the same keyed commitment. VerityFlow linked to the existing record and did not create a second one.">
      <div className="flex flex-wrap items-center gap-4">
        <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 220, damping: 14 }}
          className="flex items-center gap-3 rounded-2xl bg-amber/10 px-4 py-3 ring-1 ring-amber/30">
          <Copy size={22} className="text-amber" />
          <div><div className="font-mono text-xs text-amber">EXACT_MATCH</div><div className="font-mono text-sm text-fg">{short(rid, 10)}</div></div>
        </motion.div>
        <Link href={`/app/receivables/${rid}`} className="font-medium text-iris hover:text-white">See its certificate & remaining capacity →</Link>
        <Button variant="secondary" onClick={onReset}>Submit another</Button>
      </div>
    </Card>
  );
}

/* ───────────────────────────── Verification theater ───────────────────────────── */
const NODES = [
  { ct: 1, label: "Identity", x: 70 },
  { ct: 2, label: "Invoice + FBR", x: 230 },
  { ct: 3, label: "Buyer evidence", x: 390 },
  { ct: 4, label: "Duplicate match", x: 550 },
];
const CX = 310, CY = 200;

export function CaseProgress({ caseId, onReset }: { caseId: string; onReset?: () => void }) {
  const { data: c } = usePoll<any>(`/api/cases/${caseId}`, 1500);
  if (!c) return <Card><Spinner /></Card>;
  const atts = (c.attestations ?? []).reduce((m: any, a: any) => ({ ...m, [a.check_type]: a }), {});
  const awaiting = c.stage === "AWAITING_BUYER_ACK";
  const registered = c.status === "REGISTERED";
  const capacity = c.verified_value * c.advance_rate_bps / 10000;
  return (
    <Card eyebrow={`Verification case · ${c.policy_id}`} title={registered ? "Verified and registered on Avalanche" : awaiting ? "Waiting for the buyer" : "Independent verification"}
      right={<Badge tone={statusTone(awaiting ? "WAITING" : c.status)}>{awaiting ? "AWAITING BUYER" : c.status}</Badge>}>
      <AnimatePresence>
        {awaiting && (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}
            className="mb-4 flex items-center gap-3 overflow-hidden rounded-xl bg-[#e7f8ee] px-4 py-3 ring-1 ring-[#25d366]/40">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-[#25d366] text-ink"><MessageCircle size={16} /></span>
            <div className="flex-1 text-sm"><div className="text-fg">Confirmation request sent to the buyer on WhatsApp</div>
              <div className="text-xs text-fg-3">For the demo, switch to the <b className="text-fg-2">Buyer</b> seat (⌘K) to answer.</div></div>
            <span className="flex gap-1">{[0, 1, 2].map((i) => <motion.span key={i} className="h-1.5 w-1.5 rounded-full bg-[#25d366]" animate={{ y: [0, -4, 0] }} transition={{ duration: 0.8, repeat: Infinity, delay: i * 0.15 }} />)}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative mx-auto max-w-2xl">
        <svg viewBox="0 0 620 240" className="w-full">
          <defs>
            <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#1d8a52" /><stop offset="1" stopColor="#2f6db5" /></linearGradient>
            <filter id="glow"><feGaussianBlur stdDeviation="4" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
          </defs>
          {NODES.map((n) => {
            const a = atts[n.ct];
            const d = `M ${n.x} 92 C ${n.x} 150, ${CX} 120, ${CX} ${CY - 24}`;
            const color = !a ? "rgba(255,255,255,0.12)" : a.result === 1 ? "url(#beam)" : a.result === 2 ? "#d1283b" : "#f4b400";
            return (
              <g key={n.ct}>
                <path d={d} stroke="rgba(22,33,28,0.07)" strokeWidth="2" fill="none" />
                {!a && !awaiting && <path d={d} stroke="rgba(126,224,129,0.35)" strokeWidth="2" fill="none" strokeDasharray="4 10"><animate attributeName="stroke-dashoffset" from="28" to="0" dur="0.9s" repeatCount="indefinite" /></path>}
                {a && <motion.path d={d} stroke={color} strokeWidth="2.5" fill="none" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, ease }} />}
                {a && a.result === 1 && (
                  <circle r="4" fill="#1d8a52" filter="url(#glow)">
                    <animateMotion dur="0.9s" repeatCount="1" fill="freeze" path={d} />
                    <animate attributeName="opacity" values="1;1;0" dur="1s" fill="freeze" />
                  </circle>
                )}
              </g>
            );
          })}
          {NODES.map((n) => {
            const a = atts[n.ct];
            const res = a ? ["", "PASS", "FAIL", "REVIEW"][a.result] : awaiting && n.ct === 3 ? "WAIT" : awaiting ? "IDLE" : "RUN";
            const fill = res === "PASS" ? "#1d8a52" : res === "FAIL" ? "#d1283b" : res === "REVIEW" ? "#f4b400" : "#efe9dc";
            return (
              <g key={`n${n.ct}`}>
                {res === "RUN" && <circle cx={n.x} cy="40" r="26" fill="none" stroke="#1d8a52" strokeOpacity="0.4"><animate attributeName="r" values="22;34" dur="1.4s" repeatCount="indefinite" /><animate attributeName="stroke-opacity" values="0.5;0" dur="1.4s" repeatCount="indefinite" /></circle>}
                <motion.circle cx={n.x} cy="40" r="22" fill={fill} fillOpacity={a ? 0.16 : 1} stroke={a ? fill : "rgba(255,255,255,0.15)"} strokeWidth="1.5"
                  animate={a ? { scale: [0.7, 1.15, 1] } : {}} transition={{ duration: 0.5 }} style={{ transformOrigin: `${n.x}px 40px` }} />
                <text x={n.x} y="45" textAnchor="middle" fontSize="15" fill={a ? fill : "#6b776f"}>{res === "PASS" ? "✓" : res === "FAIL" ? "✕" : res === "REVIEW" ? "!" : "…"}</text>
                <text x={n.x} y="80" textAnchor="middle" fontSize="11.5" fill="#44514a">{n.label}</text>
              </g>
            );
          })}
          <g>
            {registered && <rect x={CX - 115} y={CY - 24} width="230" height="48" rx="14" fill="none" stroke="#2f6db5"><animate attributeName="stroke-opacity" values="0.8;0" dur="1.6s" repeatCount="3" /><animate attributeName="stroke-width" values="1;14" dur="1.6s" repeatCount="3" /></rect>}
            <motion.rect x={CX - 115} y={CY - 24} width="230" height="48" rx="14" fill={registered ? "rgba(77,141,255,0.18)" : "rgba(22,33,28,0.03)"}
              stroke={registered ? "#2f6db5" : "rgba(255,255,255,0.15)"} strokeWidth="1.5" filter={registered ? "url(#glow)" : undefined} />
            <rect x={CX - 96} y={CY - 6} width="10" height="10" transform={`rotate(45 ${CX - 91} ${CY - 1})`} fill="#2f6db5" />
            <text x={CX - 74} y={CY - 3} fontSize="12.5" fill="#16211c">VerityRegistry · Avalanche</text>
            <text x={CX - 74} y={CY + 13} fontSize="10" fill={registered ? "#2f6db5" : "#6b776f"} fontFamily="var(--font-geist-mono)">
              {registered ? "4/4 sigs verified on-chain" : c.stage === "REGISTERING" ? "verifying signatures…" : "awaiting attestations"}
            </text>
          </g>
        </svg>
      </div>

      <div className="mt-2 grid gap-2 sm:grid-cols-4">
        {NODES.map((n, i) => {
          const a = atts[n.ct];
          return (
            <motion.div key={n.ct} initial={{ opacity: 0, y: 6 }} animate={{ opacity: a ? 1 : 0.5, y: 0 }} transition={{ delay: i * 0.05 }}
              className="rounded-xl bg-fg/[0.025] p-2.5 text-[10.5px] ring-1 ring-fg/[0.06]">
              {a ? (<>
                <div className="truncate text-fg-2">{a.verifier_name}</div>
                <div className="mt-0.5 font-mono text-fg-3">sig {short(a.signature, 6)}</div>
                {a.reason_codes?.slice(0, 2).map((r: string) => <div key={r} className={`truncate ${a.result === 1 ? "text-mint" : "text-rose"}`}>{r}</div>)}
              </>) : <div className="text-fg-3">{awaiting ? "waiting" : "signing…"}</div>}
            </motion.div>
          );
        })}
      </div>

      {c.reasons?.length > 0 && <div className="mt-4 rounded-xl bg-rose/[0.07] px-3 py-2 text-sm text-rose ring-1 ring-rose/20">{c.reasons.join(" · ")}</div>}

      <AnimatePresence>
        {registered && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2, ease }}
            className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-2xl bg-gradient-to-r from-mint/[0.09] to-iris/[0.09] p-4 ring-1 ring-mint/20">
            <div><div className="font-mono text-[10px] uppercase tracking-widest text-fg-3">Eligible capacity</div>
              <div className="text-2xl font-semibold"><Num value={capacity} format={(n) => pkrShort(n)} /></div></div>
            <div className="text-sm text-fg-2">80% of {pkr(c.verified_value)} · the contract checked all 4 signatures</div>
            <TxLink hash={c.registration_tx?.tx_hash} url={c.registration_tx?.explorer_url} />
            <Link href={`/app/receivables/${c.receivable_id}`} className="ml-auto font-medium text-iris hover:text-white">Open shared receivable →</Link>
          </motion.div>
        )}
      </AnimatePresence>
      {c.status === "DUPLICATE" && c.existing_receivable_id && (
        <div className="mt-4 text-sm text-fg-2">Duplicate of <Link className="text-iris hover:text-white" href={`/app/receivables/${c.existing_receivable_id}`}>{short(c.existing_receivable_id, 8)}</Link></div>
      )}
      {c.stage !== "AWAITING_BUYER_ACK" && <div className="mt-4"><Assistant caseId={c.id} /></div>}
      {onReset && <div className="mt-4"><Button variant="secondary" onClick={onReset}>Submit another</Button></div>}
    </Card>
  );
}

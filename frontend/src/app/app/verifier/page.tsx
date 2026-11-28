"use client";

/* Verifier console (spec §15.4): each node's check type, the minimum evidence it receives, its signing key and
   on-chain authorization, live signing activity, and the review / rejected / pending queues. */

import { AnimatePresence, motion } from "motion/react";
import { AlertTriangle, CheckCircle2, Copy, Fingerprint, KeyRound, MessageCircle, ScanLine, ShieldCheck, XCircle } from "lucide-react";
import Link from "next/link";
import { ease } from "@/components/fx";
import { Badge, Card, Empty, ErrorNote, PageHeader, statusTone } from "@/components/ui";
import { BentoCard } from "@/components/dashboard";
import { short, usePoll } from "@/lib/api";

const ICON = { 1: Fingerprint, 2: ScanLine, 3: MessageCircle, 4: Copy } as Record<number, typeof Fingerprint>;
const when = (t?: number | null) => (t ? new Date(t * 1000).toLocaleTimeString() : "never");

export default function VerifierConsole() {
  const { data, error } = usePoll<any>("/api/verifier/console", 4000);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const nodes: any[] = data?.nodes ?? [];
  const online = nodes.filter((n) => n.online).length;

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader eyebrow={`Verifier console · policy ${data?.policy ?? "VF-BASE-1"}`} title="Four nodes." accent="Each signs only what it checked.">
        Every node receives the minimum evidence for its own check (spec §10.2), signs its result with its own key, and the
        contract only accepts signatures from keys registered for that check type.
      </PageHeader>

      {/* node cards */}
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {(nodes.length ? nodes : [1, 2, 3, 4].map((c) => ({ check_type: c, loading: true }))).map((n: any, i) => {
          const Icon = ICON[n.check_type];
          return (
            <motion.div key={n.check_type} initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07, duration: 0.5, ease }}>
              <BentoCard glow={n.online ? "#1d8a52" : "#d1283b"} className="h-full">
                <div className="flex items-start justify-between">
                  <span className={`grid h-11 w-11 place-items-center rounded-2xl ${n.online ? "bg-mint text-white" : "bg-fg/10 text-fg-3"}`}><Icon size={20} /></span>
                  {n.loading ? <Badge>…</Badge> : n.online ? <Badge tone="green">online</Badge> : <Badge tone="red">offline</Badge>}
                </div>
                <div className="mt-4 text-[18px] font-bold">{n.label ?? "…"}</div>
                <div className="num mt-1 flex items-center gap-1.5 text-[12.5px] text-fg-3"><KeyRound size={13} /> {n.address ? short(n.address, 6) : "—"}</div>
                <div className={`mt-2 inline-flex items-center gap-1.5 text-[13px] font-semibold ${n.authorized_onchain ? "text-mint" : "text-amber"}`}>
                  {n.authorized_onchain ? <ShieldCheck size={14} /> : <AlertTriangle size={14} />}
                  {n.loading ? "…" : n.authorized_onchain ? "Key registered on-chain for this check" : "Key not registered on-chain"}
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center">
                  {[["signed", n.signed], ["pass", n.passed], ["fail", n.failed]].map(([k, v]) => (
                    <div key={k as string} className="rounded-xl bg-white/60 py-2 ring-1 ring-white/80">
                      <div className="num text-[20px] font-semibold">{v ?? "–"}</div>
                      <div className="text-[11.5px] text-fg-3">{k}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 text-[12.5px] font-bold uppercase tracking-[0.1em] text-fg-3">Receives only</div>
                <ul className="mt-1.5 space-y-1 text-[13.5px] text-fg-2">
                  {(n.evidence ?? []).map((e: string) => <li key={e} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-saffron" />{e}</li>)}
                </ul>
                <div className="mt-3 text-[12.5px] text-fg-3">Last signed: {when(n.last_signed_at)}</div>
              </BentoCard>
            </motion.div>
          );
        })}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        {/* live signing feed */}
        <Card eyebrow="Signing log" title="Recent attestations" subtitle={`${online}/4 nodes online · newest first`}>
          {!data ? <Empty>Loading…</Empty> : data.recent.length === 0 ? <Empty>No attestations yet. Submit an invoice as Supplier.</Empty> : (
            <ul className="divide-y divide-fg/[0.07]">
              <AnimatePresence initial={false}>
                {data.recent.map((a: any) => (
                  <motion.li key={a.id} layout initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} className="flex items-start gap-3 py-3">
                    {a.result === "PASS" ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-mint" /> : <XCircle size={18} className="mt-0.5 shrink-0 text-rose" />}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 text-[15px]">
                        <span className="font-semibold">{a.check}</span>
                        <Badge tone={a.result === "PASS" ? "green" : "red"}>{a.result}</Badge>
                        <span className="text-[13px] text-fg-3">case {short(a.case_id, 6)} · {when(a.issued_at)}</span>
                      </div>
                      {a.reasons?.length > 0 && <div className="mt-0.5 text-[13px] text-rose">{a.reasons.join(", ")}</div>}
                      <div className="num mt-0.5 truncate text-[12px] text-fg-3">sig {short(a.signature, 10)} · by {short(a.verifier, 4)} · valid until {when(a.expires_at)}</div>
                    </div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </Card>

        {/* queues */}
        <div className="space-y-6">
          {([["review", "Review & disagreement queue", "Cases where verifiers disagree or evidence is ambiguous. Never auto-approved (FR-DVN-06)."],
             ["rejected", "Rejected", "A critical check failed; no certificate was issued."],
             ["pending", "Pending", "Waiting for a verifier or the buyer."]] as const).map(([k, title, sub]) => (
            <Card key={k} eyebrow="Queue" title={title} subtitle={sub}>
              {!data ? <Empty>Loading…</Empty> : data.queues[k].length === 0 ? <Empty>Empty.</Empty> : (
                <ul className="space-y-2">
                  {data.queues[k].map((c: any) => (
                    <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-white/60 px-3 py-2 ring-1 ring-white/80">
                      <span className="min-w-0">
                        <span className="num block text-[13px]">{short(c.id, 8)}</span>
                        {c.reasons?.length > 0 && <span className="block truncate text-[12.5px] text-fg-3">{c.reasons.join(", ")}</span>}
                      </span>
                      <Badge tone={statusTone(c.status)}>{c.status}</Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          ))}
          <p className="px-1 text-[13px] text-fg-3">A signature proves who made a statement, not that it is true (spec §9.4). See the <Link href="/app/audit" className="font-semibold text-saffron hover:underline">audit log</Link> for every event.</p>
        </div>
      </div>
    </div>
  );
}

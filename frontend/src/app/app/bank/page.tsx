"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Lock } from "lucide-react";
import { InvoiceIntake } from "@/components/InvoiceIntake";
import { ease, Num } from "@/components/fx";
import { Badge, Card, Empty, PageHeader, ReceivableRow, statusTone } from "@/components/ui";
import { api, pkr, short, usePoll, useUserId } from "@/lib/api";

const NAME = (id: string) => `Bank ${id.slice(5).toUpperCase()}`;

export default function BankPage() {
  const user = useUserId();
  const isBank = user.startsWith("bank_");
  const { data: receivables } = usePoll<any[]>(isBank ? "/api/receivables" : null, 3000);
  const { data: mine } = usePoll<any[]>(isBank ? "/api/financing/mine" : null, 3000);
  const { data: own } = usePoll<any[]>(isBank ? `/api/banks/${user}/private` : null, 0);
  const [peek, setPeek] = useState<{ ok: boolean; msg: string } | null>(null);

  if (!isBank) return <Empty>Press ⌘K and switch to Bank A, B or C.</Empty>;
  const rival = user === "bank_a" ? "bank_b" : "bank_a";
  const financed = (mine ?? []).filter((r) => r.status === "FINALIZED").reduce((s, r) => s + r.amount, 0);

  async function tryPeek() {
    setPeek(null);
    try {
      await api(`/api/banks/${rival}/private`);
      setPeek({ ok: false, msg: "Unexpected: access allowed" });
    } catch (e: any) {
      setPeek({ ok: true, msg: e.message });
    }
  }

  return (
    <div>
      <PageHeader eyebrow={`${NAME(user)} · receivables desk`} title="Finance with" accent="the whole picture."
        right={<div className="text-right"><div className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">Your financed book</div>
          <div className="text-3xl font-semibold"><Num value={financed / 100} format={(n) => `PKR ${Math.round(n).toLocaleString("en-PK")}`} /></div></div>}>
        Your credit decision stays yours. VerityFlow tells you whether an invoice is genuine, who verified it, and how much of it is still
        safe to finance across <em className="text-fg">every</em> participating bank.
      </PageHeader>

      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div className="space-y-6">
          <InvoiceIntake actorLabel={NAME(user)} freshKind="modern" />
          <Card eyebrow="Shared registry" title="Receivables on the network" subtitle="Open one to see its certificate and finance a portion.">
            {!receivables?.length ? <Empty>No receivables yet.</Empty> : (
              <div className="space-y-2.5">{receivables.map((r, i) => <ReceivableRow key={r.id} r={r} i={i} />)}</div>
            )}
          </Card>
        </div>
        <div className="space-y-6">
          <Card eyebrow="Only visible to you" title="Your reservations & allocations">
            {!mine?.length ? <Empty>None yet.</Empty> : (
              <ul className="space-y-2">
                {[...mine].reverse().map((r, i) => (
                  <motion.li key={r.id} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04, ease }}
                    className="flex items-center justify-between rounded-xl bg-fg/[0.03] p-3 text-sm ring-1 ring-fg/[0.06]">
                    <div>
                      <div className="font-semibold tabular-nums">{pkr(r.amount)}</div>
                      <Link href={`/app/receivables/${r.receivable_id}`} className="font-mono text-[11px] text-iris hover:text-white">{short(r.receivable_id)}</Link>
                    </div>
                    <Badge tone={statusTone(r.status)}>{r.status}</Badge>
                  </motion.li>
                ))}
              </ul>
            )}
          </Card>

          <Card eyebrow="Bank-confidential" title="Internal credit memo" subtitle="Never shared through VerityFlow, not even as a hash.">
            {own?.[0] ? (
              <div className="relative overflow-hidden rounded-xl bg-fg/[0.03] p-4 ring-1 ring-fg/[0.06]">
                <Lock size={16} className="absolute right-3 top-3 text-fg-3" />
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-fg-3">Internal score</dt><dd className="font-semibold"><Num value={own[0].internal_credit_score} /></dd></div>
                  <div className="flex justify-between"><dt className="text-fg-3">Model</dt><dd>{own[0].model}</dd></div>
                  <div className="flex justify-between"><dt className="text-fg-3">Avg. monthly balance</dt><dd className="tabular-nums">PKR {own[0].avg_monthly_balance_pkr.toLocaleString()}</dd></div>
                </dl>
                <p className="pt-3 text-sm text-fg-2">{own[0].note}</p>
              </div>
            ) : <Empty>—</Empty>}
            <motion.button whileHover={{ x: 3 }} onClick={tryPeek} className="mt-4 text-sm font-medium text-rose">
              Try to read {NAME(rival)}&apos;s memo →
            </motion.button>
            <AnimatePresence>
              {peek && (
                <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1, x: [0, -6, 5, -3, 0] }} exit={{ opacity: 0 }}
                  transition={{ duration: 0.5 }} className="mt-3 rounded-xl bg-rose/[0.08] p-3 text-sm ring-1 ring-rose/30">
                  <div className="font-mono text-xs font-semibold text-rose">HTTP 403 · ACCESS DENIED · AUDITED</div>
                  <div className="mt-1 text-fg-2">{peek.msg}</div>
                </motion.div>
              )}
            </AnimatePresence>
          </Card>
        </div>
      </div>
    </div>
  );
}

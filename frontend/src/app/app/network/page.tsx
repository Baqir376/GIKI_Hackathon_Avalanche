"use client";

/* Network administration (spec §15.5): registered institutions and verifier nodes with their keys and on-chain
   roles (read live from the contract), the active policy, contract/network status, and governance events
   (registrations, revocations, freezes, settlements). */

import { motion } from "motion/react";
import { ArrowUpRight, Building2, FileCheck2, Gavel, KeyRound, Landmark, Scale, ShieldCheck, Workflow } from "lucide-react";
import { ease } from "@/components/fx";
import { Badge, Card, Empty, ErrorNote, PageHeader } from "@/components/ui";
import { BentoCard, Eyebrow } from "@/components/dashboard";
import { short, usePoll } from "@/lib/api";

const ROLE_TONE: Record<string, "green" | "blue" | "amber" | "violet" | "slate" | "red"> = {
  DEFAULT_ADMIN_ROLE: "red", BANK_ROLE: "blue", VERIFIER_ROLE: "green", REGISTRAR_ROLE: "violet", DISPUTE_ROLE: "amber", SETTLEMENT_ROLE: "slate",
};
const ROLE_LABEL: Record<string, string> = {
  DEFAULT_ADMIN_ROLE: "admin", BANK_ROLE: "bank", VERIFIER_ROLE: "verifier", REGISTRAR_ROLE: "registrar", DISPUTE_ROLE: "dispute", SETTLEMENT_ROLE: "settlement",
};
const CHECK = ["", "identity", "invoice + FBR", "buyer ack", "duplicate"];

export default function NetworkAdmin() {
  const { data, error } = usePoll<any>("/api/network", 8000);
  const { data: health } = usePoll<any>("/api/health", 5000);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const accounts: any[] = data?.accounts ?? [];
  const pol = data?.policy ?? {};

  return (
    <div className="mx-auto max-w-[1240px]">
      <PageHeader eyebrow="Network administration · governance" title="Who may do what," accent="read from the chain.">
        Every institution, verifier key and policy limit below is read live from VerityRegistry. Roles are enforced by the
        contract, never by which buttons the UI shows (spec §11.3).
      </PageHeader>

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        {[
          { icon: <Workflow size={18} />, k: "Contract", v: data?.contract ? short(data.contract, 6) : "…", h: health?.chain?.chain_id === 43113 ? "Avalanche Fuji" : `chain ${data?.chain_id ?? "…"}`,
            href: data?.contract ? `https://testnet.snowtrace.io/address/${data.contract}` : undefined },
          { icon: <Scale size={18} />, k: "Verification policy", v: pol.policy_version || pol.id || "…", h: `normalization ${pol.normalization ?? "n2"}` },
          { icon: <FileCheck2 size={18} />, k: "Advance rate", v: `${(pol.advance_rate_bps ?? 8000) / 100}%`, h: `contract cap ${pol.max_advance_rate_bps ? pol.max_advance_rate_bps / 100 + "%" : "…"} · max hold ${pol.max_reservation_ttl ? Math.round(pol.max_reservation_ttl / 3600) + "h" : "…"}` },
          { icon: <Gavel size={18} />, k: "Settlement", v: pol.settlement_supported ? "enabled" : "needs v2", h: pol.settlement_supported ? "recordRepayment on-chain" : "redeploy VerityRegistry v2" },
        ].map((x, i) => (
          <motion.div key={x.k} initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, ease }}>
            <BentoCard className="h-full">
              <div className="flex items-center justify-between"><Eyebrow icon={<span className="text-saffron">{x.icon}</span>}>{x.k}</Eyebrow>
                {x.href && <a href={x.href} target="_blank" rel="noreferrer" className="text-fg-3 hover:text-saffron"><ArrowUpRight size={16} /></a>}</div>
              <div className="num mt-4 text-[24px] font-semibold leading-tight">{x.v}</div>
              <div className="mt-1 text-[13px] text-fg-3">{x.h}</div>
            </BentoCard>
          </motion.div>
        ))}
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <Card eyebrow="Institution & key registry" title="Registered participants" subtitle="Roles are hasRole() reads against the deployed contract.">
          {!data ? <Empty>Reading the contract…</Empty> : accounts.length === 0 ? <Empty>{data.policy?.error ?? "No accounts configured."}</Empty> : (
            <ul className="divide-y divide-fg/[0.07]">
              {accounts.map((a, i) => {
                const isBank = a.roles.includes("BANK_ROLE"), isVer = a.roles.includes("VERIFIER_ROLE");
                return (
                  <motion.li key={a.address} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}
                    className="flex flex-wrap items-center gap-3 py-3">
                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${isBank ? "bg-bank-a/15 text-bank-a" : isVer ? "bg-mint/15 text-mint" : "bg-saffron/10 text-saffron"}`}>
                      {isBank ? <Landmark size={16} /> : isVer ? <ShieldCheck size={16} /> : <Building2 size={16} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold">{a.label}{a.check_type ? <span className="font-normal text-fg-3"> · check {CHECK[a.check_type]}</span> : null}</div>
                      <div className="num flex items-center gap-1 text-[12.5px] text-fg-3"><KeyRound size={12} /> {short(a.address, 8)}</div>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {a.roles.length ? a.roles.map((r: string) => <Badge key={r} tone={ROLE_TONE[r] ?? "slate"}>{ROLE_LABEL[r] ?? r}</Badge>) : <Badge tone="red">no role (revoked)</Badge>}
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          )}
        </Card>

        <Card eyebrow="Governance events" title="Registrations, revocations, freezes, settlements" subtitle="Newest first. On-chain events link to their transaction.">
          {!data ? <Empty>Loading…</Empty> : data.events.length === 0 ? <Empty>No governance events indexed yet.</Empty> : (
            <ul className="space-y-2.5">
              {data.events.slice(0, 16).map((e: any) => (
                <li key={e.id} className="rounded-xl bg-white/60 px-3 py-2.5 ring-1 ring-white/80">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold">{e.type.replaceAll("_", " ")}</span>
                    <span className="text-[12px] text-fg-3">{new Date(e.ts * 1000).toLocaleTimeString()}</span>
                  </div>
                  <div className="mt-0.5 flex items-center justify-between gap-2 text-[12.5px] text-fg-3">
                    <span className="truncate">{e.data?.message ?? e.data?.reason ?? e.data?.resource ?? (e.receivable_id ? `receivable ${short(e.receivable_id, 6)}` : e.actor ?? "")}</span>
                    {e.tx_hash && <a className="num shrink-0 text-saffron hover:underline" href={`${data.explorer_tx_url}${e.tx_hash}`} target="_blank" rel="noreferrer">{short(e.tx_hash, 4)} ↗</a>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      <p className="mt-6 px-1 text-[13px] text-fg-3">
        Production would put admin actions behind multisig governance (spec §11.8). Here a single demo admin key holds the admin, dispute and settlement roles.
      </p>
    </div>
  );
}

"use client";

import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Assistant } from "@/components/Assistant";
import { CapacityBar } from "@/components/CapacityBar";
import { ease, Num, pkrShort } from "@/components/fx";
import { Timeline } from "@/components/Timeline";
import { VesselStage } from "@/components/three/VaultStage";
import { SEAT_COLOR } from "@/lib/flow";
import { Badge, Button, Card, ErrorNote, PageHeader, Spinner, TxLink, TxResultNote, statusTone } from "@/components/ui";
import { api, pkr, short, usePoll, useUserId } from "@/lib/api";
import { recoverAttestationSigner } from "@/lib/verify";

const CHECK = ["", "Identity", "Invoice + FBR", "Buyer evidence", "Duplicate match"];

export default function ReceivablePage() {
  const { id } = useParams<{ id: string }>();
  const user = useUserId();
  const { data: r, error } = usePoll<any>(`/api/receivables/${id}`, 2500);
  const { data: cap, reload: reloadCap } = usePoll<any>(`/api/receivables/${id}/capacity`, 2500);
  const { data: health } = usePoll<any>("/api/health", 0);
  const [reject, setReject] = useState({ key: 0, amount: 0 });

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!r || !cap) return <div className="grid h-64 place-items-center"><Spinner className="text-fg-3" /></div>;
  const isBank = user.startsWith("bank_");

  return (
    <div>
      <PageHeader eyebrow={`Receivable ${short(r.id, 8)}`} title={r.label}
        right={<div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone(cap.status === "FINANCING_ACTIVE" ? "ACTIVE" : cap.status)}>{cap.status}</Badge>
          {cap.frozen && <Badge tone="red">FROZEN · dispute</Badge>}
          <span className="text-sm text-fg-3">due {r.due_date}</span>
          <TxLink hash={r.tx_hash} url={r.explorer_url} />
          {user === "admin" && <AdminFreeze id={r.id} frozen={cap.frozen} />}
        </div>} />

      <Card className="mb-6">
        <div className="grid gap-6 lg:grid-cols-[1fr_220px]">
        <div>
        <div className="mb-7 grid grid-cols-2 gap-6 md:grid-cols-4">
          {[
            { k: "Invoice value", v: <Num value={cap.face_value} format={pkrShort} />, h: "verified by 4 signed checks" },
            { k: "Advance rate", v: `${cap.advance_rate_bps / 100}%`, h: "network policy" },
            { k: "Financed", v: <Num value={cap.allocated} format={pkrShort} />, h: `+ ${pkr(cap.reserved)} reserved` },
            { k: "Still available", v: <Num value={cap.available} format={pkrShort} />, h: "read live from the contract" },
          ].map((s, i) => (
            <motion.div key={s.k} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, ease }}>
              <div className="text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">{s.k}</div>
              <div className={`mt-1.5 text-2xl font-semibold tracking-tight ${s.k === "Still available" && cap.available === 0 ? "text-rose" : ""}`}>{s.v}</div>
              <div className="mt-0.5 text-xs text-fg-3">{s.h}</div>
            </motion.div>
          ))}
        </div>
        <CapacityBar capacity={cap.eligible_capacity} allocated={cap.allocated} reserved={cap.reserved} own={cap.own}
          verifiedValue={cap.verified_value} rejectKey={reject.key} rejectAmount={reject.amount} />
        <div className="mt-6"><Assistant receivableId={r.id} /></div>
        </div>
        <VesselStage className="hidden h-[300px] lg:block" capacity={cap.eligible_capacity} reserved={cap.reserved}
          allocations={cap.own ? [{ color: SEAT_COLOR[user] ?? "#1d8a52", amount: cap.own.allocated }, { color: "#2f6db5", amount: cap.others.allocated }]
            : [{ color: "#1d8a52", amount: cap.allocated }]} />
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          {isBank && <FinancePanel id={r.id} cap={cap} onChange={reloadCap} onReject={(amount) => setReject((p) => ({ key: p.key + 1, amount }))} />}
          <Certificate r={r} health={health} />
          <SettlementPanel id={r.id} canRecord={user === "admin"} onChange={reloadCap} />
        </div>
        <Card eyebrow="Lifecycle" title="Every state change, attributable" className="lg:col-span-2">
          <div className="max-h-[720px] overflow-y-auto pr-1"><Timeline events={[...r.events].reverse()} /></div>
        </Card>
      </div>
    </div>
  );
}

/* FR-FIN-08/09: simulated settlement. Everyone sees each bank's outstanding claim and the repayment history;
   only the settlement actor (network admin seat) can record a repayment, and the contract re-checks the role,
   the replay-protected settlement reference and that the amount doesn't exceed that bank's claim. */
function SettlementPanel({ id, canRecord, onChange }: { id: string; canRecord: boolean; onChange: () => void }) {
  const { data: st, reload } = usePoll<any>(`/api/receivables/${id}/settlement`, 4000);
  const [bank, setBank] = useState("bank_a");
  const [amount, setAmount] = useState("");
  const [ref, setRef] = useState("BUYER-PAY-");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  if (!st) return null;
  const banks = Object.entries(st.outstanding as Record<string, number>);
  const record = async () => {
    setBusy(true); setRes(null);
    try {
      setRes(await api(`/api/receivables/${id}/repayments`, { method: "POST", json: { bank, amount_minor: (parseInt(amount.replace(/,/g, ""), 10) || 0) * 100, reference: ref } }));
    } catch (e: any) { setRes({ ok: false, message: e.message }); }
    finally { setBusy(false); reload(); onChange(); }
  };
  return (
    <Card eyebrow="Settlement · simulated" title="Repayment & release"
      subtitle="When the buyer pays, an authorized settlement actor records it. Repaid principal leaves the bank's claim and becomes capacity again; a claim at zero is released.">
      <div className="grid gap-3 sm:grid-cols-4">
        {banks.map(([org, v]) => (
          <div key={org} className="rounded-xl bg-white/60 p-3 ring-1 ring-white/80">
            <div className="text-[12.5px] font-bold uppercase tracking-[0.1em] text-fg-3">{org.replace("bank_", "Bank ").toUpperCase()}</div>
            <div className="num mt-1 text-[17px] font-semibold">{pkr(v)}</div>
            <div className={`text-[12px] ${v ? "text-fg-3" : "text-mint"}`}>{v ? "outstanding" : "no claim / released"}</div>
          </div>
        ))}
        <div className="rounded-xl bg-mint/10 p-3 ring-1 ring-mint/20">
          <div className="text-[12.5px] font-bold uppercase tracking-[0.1em] text-mint">Repaid</div>
          <div className="num mt-1 text-[17px] font-semibold">{pkr(st.repaid_total)}</div>
          <div className="text-[12px] text-fg-3">principal, total</div>
        </div>
      </div>

      {!st.supported ? (
        <p className="mt-4 rounded-xl bg-amber/10 px-3 py-2 text-[14px] text-amber">The deployed contract is v1 (no <span className="num">recordRepayment</span>). Redeploy VerityRegistry v2 to enable settlement.</p>
      ) : canRecord ? (
        <div className="mt-5 flex flex-wrap items-end gap-3">
          <label className="text-[13px] text-fg-2">Bank<select value={bank} onChange={(e) => setBank(e.target.value)} className="mt-1 block">
            {banks.map(([org]) => <option key={org} value={org}>{org.replace("bank_", "Bank ").toUpperCase()}</option>)}</select></label>
          <label className="text-[13px] text-fg-2">Amount (PKR)<input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2,000,000" className="num mt-1 block w-40" /></label>
          <label className="text-[13px] text-fg-2">Settlement evidence ref<input value={ref} onChange={(e) => setRef(e.target.value)} className="num mt-1 block w-48" /></label>
          <Button onClick={record} disabled={busy || !amount}>{busy ? <><Spinner /> Sending…</> : "Record repayment"}</Button>
        </div>
      ) : (
        <p className="mt-4 text-[14px] text-fg-3">Only the authorized settlement actor (switch to the <b>Network admin</b> seat) can record a repayment. A bank cannot mark its own claim repaid.</p>
      )}
      <AnimatePresence>{res && <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="mt-4"><TxResultNote r={res} /></motion.div>}</AnimatePresence>

      {st.history.length > 0 && (
        <ul className="mt-5 space-y-1.5 text-[13.5px]">
          {st.history.slice(0, 6).map((e: any) => (
            <li key={e.id} className="flex items-center justify-between gap-2">
              <span className={e.type.endsWith("REJECTED") ? "text-rose" : "text-fg-2"}>
                {e.type === "FinancingReleased" ? "Claim released" : e.type === "RepaymentRecorded" ? "Repayment recorded on-chain" : e.data?.message ?? e.type}
                {e.data?.amount ? ` · ${pkr(e.data.amount)}` : ""}{e.data?.bank ? ` · ${e.data.bank.replace("bank_", "Bank ").toUpperCase()}` : ""}
              </span>
              <TxLink hash={e.tx_hash} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-4 text-[12.5px] text-fg-3">Simulated settlement: a transaction cannot prove money reached a bank account (spec §8.7). The evidence reference is committed on-chain as a hash.</p>
    </Card>
  );
}

function FinancePanel({ id, cap, onChange, onReject }: { id: string; cap: any; onChange: () => void; onReject: (amountMinor: number) => void }) {
  const [amount, setAmount] = useState("");
  const [ttl, setTtl] = useState("3600");
  const [busy, setBusy] = useState<string | null>(null);
  const [res, setRes] = useState<any>(null);

  async function run(key: string, fn: () => Promise<any>, amountMinor = 0) {
    setBusy(key);
    setRes(null);
    try {
      const out = await fn();
      setRes(out);
      if (!out.ok && out.error_name === "InsufficientCapacity") onReject(amountMinor);
    } catch (e: any) {
      setRes({ ok: false, message: e.message });
    } finally {
      setBusy(null);
      onChange();
    }
  }

  const amt = parseInt(amount.replace(/,/g, ""), 10) || 0;
  const reserve = () => run("reserve", () => api("/api/financing/reserve", {
    method: "POST", json: { receivable_id: id, amount_pkr: amt, ttl_seconds: parseInt(ttl, 10), idempotency_key: crypto.randomUUID().slice(0, 18) },
  }), amt * 100);

  return (
    <Card eyebrow="Your bank" title="Finance a portion" subtitle="Run your own underwriting. The contract only guarantees that no bank can over-commit this invoice.">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="mb-1 block text-xs font-medium text-fg-2">Amount (PKR)</label>
          <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="5,000,000" className="w-44 tabular-nums" />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-fg-2">Hold for</label>
          <select value={ttl} onChange={(e) => setTtl(e.target.value)}>
            <option value="120">2 minutes (demo expiry)</option>
            <option value="3600">1 hour</option>
            <option value="86400">24 hours</option>
          </select>
        </div>
        <Button onClick={reserve} disabled={!amt || !!busy || cap.frozen}>{busy === "reserve" ? <><Spinner /> Waiting for block…</> : "Reserve capacity"}</Button>
        <div className="flex gap-1">
          {[5_000_000, 3_000_000, 2_000_000].map((v) => (
            <motion.button key={v} whileHover={{ y: -2 }} whileTap={{ scale: 0.95 }} onClick={() => setAmount(v.toLocaleString())}
              className="rounded-lg bg-fg/[0.05] px-2.5 py-1.5 text-xs text-fg-2 ring-1 ring-fg/10 hover:text-fg">{v / 1e6}M</motion.button>
          ))}
        </div>
      </div>
      <div className="mt-4"><TxResultNote r={res} /></div>
      {cap.own_reservations?.length > 0 && (
        <ul className="mt-5 space-y-2">
          <AnimatePresence initial={false}>
            {[...cap.own_reservations].reverse().map((x: any) => {
              const expired = x.status === "ACTIVE" && x.expires_at * 1000 < Date.now();
              return (
                <motion.li key={x.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-fg/[0.03] p-3 text-sm ring-1 ring-fg/[0.06]">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold tabular-nums">{pkr(x.amount)}</span>
                    <Badge tone={statusTone(expired ? "EXPIRED" : x.status)}>{expired ? "EXPIRED · not yet released" : x.status}</Badge>
                    {x.status === "ACTIVE" && !expired && <span className="text-xs text-fg-3">until {new Date(x.expires_at * 1000).toLocaleTimeString()}</span>}
                  </div>
                  {x.status === "ACTIVE" && (
                    <div className="flex gap-2">
                      {!expired && <Button onClick={() => run(x.id + "f", () => api(`/api/financing/${x.id}/finalize`, { method: "POST" }))} disabled={!!busy}>
                        {busy === x.id + "f" ? <Spinner /> : "Finalize (disbursed)"}</Button>}
                      {!expired && <Button variant="secondary" onClick={() => run(x.id + "c", () => api(`/api/financing/${x.id}/cancel`, { method: "POST" }))} disabled={!!busy}>Cancel</Button>}
                      {expired && <Button variant="secondary" onClick={() => run(x.id + "e", () => api(`/api/financing/${x.id}/expire`, { method: "POST" }))} disabled={!!busy}>Release expired</Button>}
                    </div>
                  )}
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
      <p className="mt-4 text-xs text-fg-3">&ldquo;Finalize&rdquo; records the allocation on the ledger. It is a simulated disbursement milestone, not proof of a bank transfer.</p>
    </Card>
  );
}

function Certificate({ r, health }: { r: any; health: any }) {
  const [checked, setChecked] = useState<Record<string, boolean | "pending">>({});
  const [busy, setBusy] = useState(false);

  async function verifyAll() {
    setBusy(true);
    setChecked(Object.fromEntries(r.attestations.map((a: any) => [a.id, "pending"])));
    for (const a of r.attestations) {
      await new Promise((res) => setTimeout(res, 280)); // pace the reveal so each check is visible
      let ok = false;
      try {
        const signer = await recoverAttestationSigner(a, health.chain.chain_id, health.chain.registry);
        ok = signer.toLowerCase() === a.verifier_address.toLowerCase();
      } catch { ok = false; }
      setChecked((c) => ({ ...c, [a.id]: ok }));
    }
    setBusy(false);
  }

  return (
    <Card eyebrow={`Verification certificate · ${r.policy}`} title="Who verified what, with signatures"
      subtitle={<>Certificate hash <span className="font-mono text-fg-2">{short(r.certificate.certificate_hash, 8)}</span> is stored on-chain.</>}
      right={<Button variant="secondary" onClick={verifyAll} disabled={busy || !health}>{busy ? <><Spinner /> Verifying…</> : "Verify in my browser"}</Button>}>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {r.attestations.map((a: any, i: number) => {
          const st = checked[a.id];
          return (
            <motion.div key={a.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.06, ease }}
              className={`relative overflow-hidden rounded-2xl p-4 ring-1 transition ${st === true ? "bg-mint/[0.06] ring-mint/40" : st === false ? "bg-rose/[0.06] ring-rose/40" : "bg-fg/[0.025] ring-fg/[0.07]"}`}>
              {st === "pending" && <span className="absolute inset-0 -translate-x-full animate-[shimmer_1.2s_linear_infinite] bg-gradient-to-r from-transparent via-white/10 to-transparent [animation-name:none]" />}
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold">{CHECK[a.check_type]}</div>
                  <div className="text-xs text-fg-3">{a.verifier_name}</div>
                </div>
                <AnimatePresence mode="wait">
                  <motion.span key={String(st)} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 400, damping: 18 }}>
                    {st === "pending" ? <Spinner className="text-fg-3" /> : st === true ? <Badge tone="green">✓ signer matches</Badge> : st === false ? <Badge tone="red">✕ mismatch</Badge> : <Badge tone="green">PASS</Badge>}
                  </motion.span>
                </AnimatePresence>
              </div>
              <div className="mt-3 space-y-1 font-mono text-[10.5px] text-fg-3">
                <div>signer {short(a.verifier_address)}</div>
                <div>sig {short(a.signature, 10)}</div>
                <div>evidence {short(a.evidence_hash)}</div>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">{a.reason_codes.map((c: string) => <span key={c} className="rounded bg-fg/[0.05] px-1.5 py-px text-[10px] text-fg-2">{c}</span>)}</div>
            </motion.div>
          );
        })}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-fg-3">
        A signature proves <em>who</em> made each claim, not that the claim is true. Trust comes from verifier authorization (checked on-chain),
        evidence quality and accountability. The certificate contains no invoice or bank data.
      </p>
    </Card>
  );
}

function AdminFreeze({ id, frozen }: { id: string; frozen: boolean }) {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<any>(null);
  async function go() {
    setBusy(true);
    try {
      setRes(await api(`/api/receivables/${id}/${frozen ? "unfreeze" : "freeze"}`, { method: "POST", json: { reason: frozen ? "dispute resolved" : "buyer dispute under review" } }));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col items-end gap-2">
      <Button variant={frozen ? "secondary" : "danger"} onClick={go} disabled={busy}>{busy ? <Spinner /> : frozen ? "Lift freeze" : "Freeze (dispute)"}</Button>
      <TxResultNote r={res} />
    </div>
  );
}

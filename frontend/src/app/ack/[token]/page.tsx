"use client";

import { useParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useState } from "react";
import { api, pkr } from "@/lib/api";

const ease = [0.22, 1, 0.36, 1] as const;

/** Mobile landing page opened from the WhatsApp message (light, no app chrome, no login). */
export default function AckPage() {
  const { token } = useParams<{ token: string }>();
  const [info, setInfo] = useState<any>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => { api(`/api/ack/${token}`).then(setInfo).catch((e) => setErr(e.message)); }, [token]);

  async function answer(decision: "CONFIRM" | "DISPUTE") {
    setBusy(true);
    try {
      await api(`/api/ack/${token}`, { method: "POST", json: { decision } });
      setDone(decision);
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const decision = done ?? (info?.answered ? info.decision : null);

  return (
    <div className="min-h-screen bg-[#efeae2]">
      <div className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-5 py-10">
        <motion.div initial={{ opacity: 0, y: 24, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.6, ease }}
          className="overflow-hidden rounded-3xl bg-white text-slate-900 shadow-2xl">
          <div className="flex items-center gap-3 bg-[#075e54] px-5 py-4 text-white">
            <span className="grid h-9 w-9 place-items-center rounded-full bg-fg/15 font-bold">V</span>
            <div><div className="text-sm font-semibold">VerityFlow</div><div className="text-[11px] opacity-80">Invoice confirmation · verified business</div></div>
          </div>
          <div className="p-6">
            {err && <p className="text-rose-600">{err}</p>}
            {!info && !err && <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />}
            {info && (
              <>
                <h1 className="text-xl font-semibold tracking-tight">Do you owe this invoice?</h1>
                <dl className="mt-4 divide-y divide-slate-100 rounded-2xl bg-slate-50 px-4 text-sm">
                  {[["From", info.supplier_name], ["To", info.buyer_name], ["Invoice", info.invoice_number], ["Amount", <b key="a" className="tabular-nums">{pkr(info.total_minor)}</b>], ["Due", info.due_date]].map(([k, v], i) => (
                    <motion.div key={k as string} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.15 + i * 0.06 }}
                      className="flex justify-between gap-4 py-2.5"><dt className="text-slate-500">{k}</dt><dd className="text-right">{v}</dd></motion.div>
                  ))}
                </dl>
                <AnimatePresence mode="wait">
                  {decision ? (
                    <motion.div key="done" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 260, damping: 20 }}
                      className={`mt-6 flex flex-col items-center rounded-2xl p-5 text-center ${decision === "CONFIRM" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
                      <svg viewBox="0 0 52 52" className="h-14 w-14">
                        <motion.circle cx="26" cy="26" r="23" fill="none" stroke="currentColor" strokeWidth="3" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.5 }} />
                        {decision === "CONFIRM"
                          ? <motion.path d="M15 27 l7 7 l15 -16" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.4, duration: 0.4 }} />
                          : <motion.path d="M18 18 L34 34 M34 18 L18 34" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.4, duration: 0.4 }} />}
                      </svg>
                      <div className="mt-2 font-semibold">{decision === "CONFIRM" ? "Confirmed. Thank you." : "Dispute recorded."}</div>
                      <div className="mt-1 text-xs opacity-80">{decision === "CONFIRM" ? "Your signed confirmation is now part of the invoice's verification." : "The supplier and banks will be notified."}</div>
                    </motion.div>
                  ) : (
                    <motion.div key="ask" exit={{ opacity: 0, y: -6 }} className="mt-6 grid grid-cols-2 gap-3">
                      <motion.button whileTap={{ scale: 0.96 }} disabled={busy} onClick={() => answer("DISPUTE")}
                        className="rounded-2xl border border-rose-300 py-3.5 font-semibold text-rose-700 transition hover:bg-rose-50">Dispute</motion.button>
                      <motion.button whileTap={{ scale: 0.96 }} disabled={busy} onClick={() => answer("CONFIRM")}
                        className="rounded-2xl bg-[#25d366] py-3.5 font-semibold text-white shadow-lg shadow-emerald-500/30 transition hover:brightness-105">
                        {busy ? "Signing…" : "Confirm"}</motion.button>
                    </motion.div>
                  )}
                </AnimatePresence>
                <p className="mt-5 text-center text-[11px] leading-relaxed text-slate-400">
                  Your answer is digitally signed and shared with participating banks only as a yes/no claim. Synthetic demo data.
                </p>
              </>
            )}
          </div>
        </motion.div>
      </div>
    </div>
  );
}

"use client";

import { AnimatePresence, motion } from "motion/react";
import { pkr, short } from "@/lib/api";
import { TxLink } from "./ui";

const LABELS: Record<string, (e: any) => string> = {
  VERIFICATION_CASE_CREATED: () => "Verification case opened",
  BUYER_ACK_REQUESTED: (e) => `Buyer asked to confirm via ${e.data?.channel === "whatsapp" ? "WhatsApp" : "secure link"}`,
  BUYER_ACK_RECEIVED: (e) => `Buyer ${e.data?.decision === "CONFIRM" ? "confirmed" : "disputed"} the invoice (${e.data?.channel})`,
  ATTESTATION_SIGNED: (e) => `${e.actor} signed ${e.data?.check} → ${["", "PASS", "FAIL", "REVIEW"][e.data?.result] ?? e.data?.result}`,
  POLICY_DECISION: (e) => `Policy ${e.data?.policy}: ${e.data?.status}`,
  RECEIVABLE_REGISTERED: (e) => `Registered on Avalanche · capacity ${pkr(e.data?.capacity)}`,
  ReceivableRegistered: () => "ReceivableRegistered",
  AttestationAccepted: (e) => `Verifier signature accepted on-chain (check ${e.data?.checkType})`,
  ReservationCreated: (e) => `${bank(e)} reserved ${pkr(e.data?.amount)}`,
  ReservationFinalized: (e) => `${bank(e)} finalized ${pkr(e.data?.amount)}`,
  FinancingAllocated: (e) => `${bank(e)} allocation recorded · total ${pkr(e.data?.totalAllocated)}`,
  ReservationCancelled: (e) => `Reservation cancelled (${pkr(e.data?.amount)})`,
  ReservationExpired: (e) => `Reservation expired, ${pkr(e.data?.amount)} released`,
  ReceivableFrozen: () => "Receivable FROZEN (dispute)",
  ReceivableUnfrozen: () => "Receivable unfrozen",
  RESERVATION_OK: (e) => `${bank(e)} reservation accepted`,
  RESERVATION_REJECTED: (e) => `${bank(e)} reservation rejected: ${e.data?.message}`,
  FINALIZE_OK: (e) => `${bank(e)} finalized financing`,
  DUPLICATE_DETECTED: (e) => `Same receivable submitted again by ${e.actor}; linked, no duplicate created`,
  REGISTRATION_REJECTED: (e) => `Registration rejected: ${e.data?.message}`,
  ACCESS_DENIED: (e) => `Access denied: ${e.actor} → ${e.data?.resource}`,
  INVOICE_UPLOADED: () => "Invoice uploaded to private storage",
  INVOICE_EXTRACTED: (e) => `AI extraction finished (${e.data?.ms} ms)`,
};

function bank(e: any) {
  const a = e.actor as string | undefined;
  return a?.startsWith("bank_") ? `Bank ${a.slice(5).toUpperCase()}` : "A bank";
}

export function Timeline({ events }: { events: any[] }) {
  if (!events?.length) return <p className="text-sm text-fg-3">No events yet.</p>;
  return (
    <ol className="relative space-y-3.5 border-l border-fg/[0.08] pl-5">
      <AnimatePresence initial={false}>
        {events.map((e) => {
          const label = (LABELS[e.type] ?? ((x: any) => x.type))(e);
          const bad = /REJECTED|DENIED|Frozen/i.test(e.type);
          const chain = e.source === "chain";
          return (
            <motion.li key={e.id} layout initial={{ opacity: 0, x: -8, height: 0 }} animate={{ opacity: 1, x: 0, height: "auto" }}
              transition={{ duration: 0.35 }} className="relative">
              <span className={`absolute -left-[25.5px] top-1.5 h-2 w-2 rounded-full ring-4 ring-ink ${chain ? "bg-iris shadow-[0_0_10px_#2f6db5]" : bad ? "bg-rose" : "bg-fg-3"}`} />
              <div className="flex flex-wrap items-center gap-x-2 text-sm">
                <span className={bad ? "text-rose" : "text-fg"}>{label}</span>
                {chain && <span className="rounded bg-iris/10 px-1.5 font-mono text-[9.5px] uppercase tracking-wider text-iris ring-1 ring-iris/25">on-chain</span>}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-[11px] text-fg-3">
                <span>{new Date(e.ts * 1000).toLocaleTimeString()}</span>
                {e.tx_hash && <TxLink hash={e.tx_hash} url={chain || e.tx_hash ? `https://testnet.snowtrace.io/tx/${e.tx_hash}` : undefined} />}
                {e.data?.block && <span className="font-mono">#{e.data.block}</span>}
                {e.data?.reasons?.length ? <span className="truncate">{e.data.reasons.slice(0, 2).join(", ")}</span> : null}
              </div>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ol>
  );
}

export { short };

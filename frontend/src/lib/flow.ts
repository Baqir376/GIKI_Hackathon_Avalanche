"use client";

import { usePoll } from "./api";

export type Step = {
  n: number;
  key: string;
  title: string;
  who: string; // seat id
  whoLabel: string;
  how: string;
  href: string;
  cta: string;
  done: boolean;
  auto?: boolean; // happens by itself once the previous step is done
};

export const SEAT_COLOR: Record<string, string> = {
  supplier: "#1d8a52", buyer: "#b7791f", bank_a: "#1f9e8f", bank_b: "#3b5ba5", bank_c: "#e08e0b", verifier_ops: "#2f6db5", admin: "#5a6660",
};

/** Pure: derive the 7 guided steps from /api/demo/progress (unit-tested). */
export function deriveSteps(p: any): Step[] {
  const rid: string | null = p?.receivable_id ?? null;
  const recv = rid ? `/app/receivables/${rid}` : "/app/registry";
  const steps: Step[] = [
    { n: 1, key: "submit", title: "Supplier submits the invoice", who: "supplier", whoLabel: "Supplier", href: "/app/supplier", cta: "Upload as Supplier",
      how: "Click “Use a fresh demo invoice” (or drop a PDF). AI reads it, the FBR QR verifies it, and you confirm the fields.", done: !!p?.case },
    { n: 2, key: "buyer", title: "Buyer confirms on WhatsApp", who: "buyer", whoLabel: "Buyer", href: "/app/buyer", cta: "Confirm as Buyer",
      how: "The buyer gets a WhatsApp message and taps Confirm. That tap becomes a signed acknowledgment.", done: !!p?.case?.buyer_answered },
    { n: 3, key: "verify", title: "4 verifiers sign, Avalanche registers", who: "supplier", whoLabel: "Automatic", href: "/app/supplier", cta: "Watch it happen",
      how: "Identity, invoice+FBR, buyer and duplicate nodes sign. The contract re-checks every signature and opens 80% capacity.",
      done: p?.case?.status === "REGISTERED" || !!p?.allocations?.bank_a, auto: true },
    { n: 4, key: "bank_a", title: "Bank A finances PKR 5M", who: "bank_a", whoLabel: "Bank A", href: recv, cta: "Finance as Bank A",
      how: "Open the receivable, reserve 5M, then Finalize. The capacity vessel fills.", done: (p?.allocations?.bank_a ?? 0) > 0 },
    { n: 5, key: "bank_b", title: "Bank B gets the same invoice as a different PDF", who: "bank_b", whoLabel: "Bank B", href: "/app/bank", cta: "Continue as Bank B",
      how: "Upload the modern-layout PDF. It's matched to the existing receivable (no duplicate). Then finance 3M.", done: (p?.allocations?.bank_b ?? 0) > 0 },
    { n: 6, key: "bank_c", title: "Bank C asks for 2M, and the contract refuses", who: "bank_c", whoLabel: "Bank C", href: recv, cta: "Try as Bank C",
      how: "Reserve 2M. Avalanche reverts it with InsufficientCapacity, a public transaction anyone can check.", done: !!p?.bank_c_rejected },
    { n: 7, key: "attack", title: "Try to break it", who: "bank_a", whoLabel: "Anyone", href: "/app/attack", cta: "Open Attack Mode",
      how: "Nine real attacks against the live system: forged signatures, races, replays, data peeking. All blocked.", done: p?.attack?.status === "DONE" },
  ];
  return steps;
}

/** The guided demo, derived from REAL backend state (/api/demo/progress), never from local UI state. */
export function useFlow() {
  const { data: p, reload } = usePoll<any>("/api/demo/progress", 2500);
  const steps = deriveSteps(p);
  const next = steps.find((s) => !s.done) ?? null;
  const doneCount = steps.filter((s) => s.done).length;
  return { steps, next, doneCount, progress: p, reload };
}

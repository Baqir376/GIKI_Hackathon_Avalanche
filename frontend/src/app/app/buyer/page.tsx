"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { ease } from "@/components/fx";
import { Card, Empty, PageHeader } from "@/components/ui";
import { pkr, usePoll } from "@/lib/api";

export default function BuyerPage() {
  const { data: pending } = usePoll<any[]>("/api/buyer/pending", 2000);
  return (
    <div>
      <PageHeader eyebrow="Buyer · Demo Retail Co." title="One tap." accent="Signed for every bank.">
        When a supplier finances an invoice you owe, you&apos;re asked once, on WhatsApp. Your tap becomes a signed acknowledgment
        every bank can verify. You never see their underwriting, and they never see your books.
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]">
        <Card eyebrow="Inbox" title="Invoices awaiting your confirmation">
          {!pending?.length ? <Empty>Nothing to confirm right now. Submit an invoice as Supplier and it appears here instantly.</Empty> : (
            <ul className="space-y-2.5">
              <AnimatePresence>
                {pending.map((p, i) => (
                  <motion.li key={p.case_id} layout initial={{ opacity: 0, y: 10, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, x: 40 }}
                    transition={{ delay: i * 0.05, duration: 0.4, ease }}
                    className="flex items-center justify-between gap-4 rounded-2xl bg-fg/[0.03] p-4 ring-1 ring-fg/[0.07]">
                    <div>
                      <div className="font-medium">{p.supplier_name} · {p.invoice_number}</div>
                      <div className="text-sm text-fg-3"><span className="tabular-nums text-fg-2">{pkr(p.total_minor)}</span> · due {p.due_date}</div>
                    </div>
                    <motion.div whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.96 }}>
                      <Link href={`/ack/${p.token}`} className="inline-flex items-center gap-2 rounded-xl bg-[#25d366] px-3.5 py-2 text-sm font-semibold text-ink shadow-[0_8px_24px_-8px_#25d366]">
                        <MessageCircle size={15} /> Open WhatsApp link
                      </Link>
                    </motion.div>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </Card>
        <Card eyebrow="What the bank receives" title="A claim, not your data">
          <div className="space-y-2 font-mono text-[12px]">
            {[["buyer", "Demo Retail Co. (NTN hashed)"], ["claim", "BUYER_ACKNOWLEDGMENT_CONFIRMED"], ["channel", "whatsapp"], ["signature", "EIP-712 · 0x7a3c…e91f"]].map(([k, v], i) => (
              <motion.div key={k} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.08 }}
                className="flex justify-between gap-3 rounded-lg bg-fg/[0.03] px-3 py-2"><span className="text-fg-3">{k}</span><span className="truncate text-mint">{v}</span></motion.div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

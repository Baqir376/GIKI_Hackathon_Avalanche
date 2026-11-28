"use client";

import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { Timeline } from "@/components/Timeline";
import { Badge, Button, Card, Empty, PageHeader } from "@/components/ui";
import { api, usePoll, useUserId } from "@/lib/api";

export default function AuditPage() {
  const user = useUserId();
  const canAudit = user === "admin" || user === "auditor";
  const { data: events } = usePoll<any[]>("/api/events?limit=80", 2500);
  const { data: audit } = usePoll<any[]>(canAudit ? "/api/audit" : null, 3000);
  const [resetting, setResetting] = useState(false);

  return (
    <div>
      <PageHeader eyebrow="Audit & governance" title="Every state change," accent="attributable."
        right={user === "admin" ? (
          <Button variant="secondary" disabled={resetting} onClick={async () => {
            setResetting(true);
            await api("/api/demo/reset", { method: "POST" }).finally(() => setResetting(false));
          }}>{resetting ? "Resetting…" : "Reset off-chain demo data"}</Button>
        ) : undefined}>
        On-chain events are indexed straight from the contract. Access decisions, including every denied cross-bank request, are logged.
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card eyebrow="Live" title="Event stream"><div className="max-h-[70vh] overflow-y-auto pr-1"><Timeline events={events ?? []} /></div></Card>
        <Card eyebrow="Access control" title="Access decisions" subtitle={canAudit ? "Cross-institution attempts are denied and recorded" : "Admin or auditor only. Switch seats with ⌘K."}>
          {!canAudit ? <Empty>Admin or auditor only.</Empty> : !audit?.length ? <Empty>No access decisions yet.</Empty> : (
            <ul className="space-y-1.5 text-sm">
              <AnimatePresence initial={false}>
                {audit.map((a) => (
                  <motion.li key={a.id} layout initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}
                    className="flex items-center justify-between gap-3 rounded-xl bg-fg/[0.025] px-3 py-2 ring-1 ring-fg/[0.05]">
                    <div className="min-w-0"><span className="font-medium">{a.user_id}</span> <span className="text-fg-3">→</span> <span className="font-mono text-xs text-fg-2">{a.resource}</span>
                      {a.reason && <div className="text-xs text-fg-3">{a.reason}</div>}</div>
                    <Badge tone={a.allowed ? "green" : "red"}>{a.allowed ? "ALLOWED" : "DENIED"}</Badge>
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

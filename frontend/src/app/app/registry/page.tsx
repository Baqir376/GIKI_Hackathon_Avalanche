"use client";

import { Card, Empty, PageHeader, ReceivableRow } from "@/components/ui";
import { usePoll } from "@/lib/api";

export default function RegistryPage() {
  const { data } = usePoll<any[]>("/api/receivables", 3000);
  return (
    <div>
      <PageHeader eyebrow="Shared registry" title="What every bank can see." accent="Nothing more.">
        Opaque receivable IDs, signed verification certificates and live financing capacity read from the contract. No invoices,
        no account statements, no credit models.
      </PageHeader>
      <Card>
        {!data?.length ? <Empty>No receivables registered yet. Start as Supplier.</Empty> : (
          <div className="space-y-2.5">{data.map((r, i) => <ReceivableRow key={r.id} r={r} i={i} />)}</div>
        )}
      </Card>
    </div>
  );
}

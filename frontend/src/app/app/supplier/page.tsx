"use client";

import { CaseProgress, InvoiceIntake } from "@/components/InvoiceIntake";
import { Reveal } from "@/components/fx";
import { PageHeader } from "@/components/ui";
import { usePoll } from "@/lib/api";

export default function SupplierPage() {
  const { data: cases } = usePoll<any[]>("/api/cases", 4000);
  const recent = [...(cases ?? [])].filter((c) => !c.sandbox).reverse().slice(0, 3); // hide Attack Mode sandbox cases
  return (
    <div>
      <PageHeader eyebrow="Supplier · Demo Textiles (Pvt) Ltd" title="Turn an unpaid invoice into" accent="working capital.">
        Upload once. Every participating bank can rely on the same signed verification, and nobody can finance it twice.
      </PageHeader>
      <InvoiceIntake actorLabel="supplier" />
      {recent.length > 0 && (
        <div className="mt-14">
          <Reveal><h2 className="mb-4 text-[12.5px] font-bold uppercase tracking-[0.12em] text-fg-3">Your recent verification cases</h2></Reveal>
          <div className="space-y-6">{recent.map((c) => <Reveal key={c.id}><CaseProgress caseId={c.id} /></Reveal>)}</div>
        </div>
      )}
    </div>
  );
}

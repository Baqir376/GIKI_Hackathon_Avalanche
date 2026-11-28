"use client";

import { useState } from "react";
import { motion } from "motion/react";
import { api } from "@/lib/api";
import { Spinner } from "./ui";

/** Plain-language explanation (English / Urdu), grounded only in the system's own records. Read-only. */
export function Assistant({ caseId, receivableId }: { caseId?: string; receivableId?: string }) {
  const [out, setOut] = useState<any>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function ask(language: "en" | "ur") {
    setBusy(language);
    try {
      setOut(await api("/api/assistant/explain", { method: "POST", json: { case_id: caseId, receivable_id: receivableId, language } }));
    } catch (e: any) {
      setOut({ headline: "Assistant unavailable", explanation: [e.message], next_steps: [] });
    } finally {
      setBusy(null);
    }
  }

  const ur = out?.language === "ur";
  return (
    <div className="rounded-2xl bg-violet/[0.06] p-4 ring-1 ring-violet/20">
      <div className="flex flex-wrap items-center gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-violet"><span className="h-1.5 w-1.5 rounded-full bg-violet shadow-[0_0_8px_#3b5ba5]" />Explain this</span>
        <button onClick={() => ask("en")} disabled={!!busy} className="rounded-lg bg-fg/[0.05] px-2.5 py-1 text-xs font-medium text-fg ring-1 ring-fg/10 transition hover:bg-violet/15">
          {busy === "en" ? <Spinner /> : "English"}
        </button>
        <button onClick={() => ask("ur")} disabled={!!busy} className="rounded-lg bg-fg/[0.05] px-2.5 py-1 text-xs font-medium text-fg ring-1 ring-fg/10 transition hover:bg-violet/15">
          {busy === "ur" ? <Spinner /> : "اردو"}
        </button>
        {out?.source && <span className="ml-auto text-[11px] text-fg-3">{out.source === "rules" ? "rule-based" : `AI · ${out.source}`} · read-only, grounded in case records</span>}
      </div>
      {out && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} dir={ur ? "rtl" : "ltr"} className={`mt-3 text-sm text-fg-2 ${ur ? "text-right leading-8" : ""}`}>
          <div className="font-semibold text-fg">{out.headline}</div>
          <ul className={`mt-1 list-disc space-y-0.5 ${ur ? "pr-5" : "pl-5"}`}>{out.explanation?.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul>
          {out.next_steps?.length > 0 && (
            <div className="mt-2"><span className="font-medium text-fg">{ur ? "اگلے اقدامات:" : "Next steps:"}</span>
              <ul className={`list-disc ${ur ? "pr-5" : "pl-5"}`}>{out.next_steps.map((x: string, i: number) => <li key={i}>{x}</li>)}</ul></div>
          )}
        </motion.div>
      )}
    </div>
  );
}

import { describe, expect, it } from "vitest";
import { deriveSteps } from "../flow";

const next = (p: any) => deriveSteps(p).find((s) => !s.done)?.key ?? null;

describe("guided demo steps derive only from backend state", () => {
  it("starts at step 1 with no data", () => {
    expect(next(undefined)).toBe("submit");
    expect(next({ case: null, allocations: {} })).toBe("submit");
  });
  it("advances through the real lifecycle", () => {
    const base = { case: { status: "PENDING", buyer_answered: false }, allocations: {}, receivable_id: null };
    expect(next(base)).toBe("buyer");
    expect(next({ ...base, case: { status: "PENDING", buyer_answered: true } })).toBe("verify");
    const reg = { case: { status: "REGISTERED", buyer_answered: true }, receivable_id: "0xabc", allocations: {} as Record<string, number> };
    expect(next(reg)).toBe("bank_a");
    expect(next({ ...reg, allocations: { bank_a: 5e8 } })).toBe("bank_b");
    expect(next({ ...reg, allocations: { bank_a: 5e8, bank_b: 3e8 } })).toBe("bank_c");
    expect(next({ ...reg, allocations: { bank_a: 5e8, bank_b: 3e8 }, bank_c_rejected: true })).toBe("attack");
    expect(next({ ...reg, allocations: { bank_a: 5e8, bank_b: 3e8 }, bank_c_rejected: true, attack: { status: "DONE" } })).toBeNull();
  });
  it("links bank steps to the live receivable", () => {
    const steps = deriveSteps({ case: { status: "REGISTERED", buyer_answered: true }, receivable_id: "0xabc", allocations: {} });
    expect(steps.find((s) => s.key === "bank_a")!.href).toBe("/app/receivables/0xabc");
    expect(steps.find((s) => s.key === "bank_a")!.who).toBe("bank_a");
  });
  it("never reports a REJECTED case as verified", () => {
    const steps = deriveSteps({ case: { status: "REJECTED", buyer_answered: true }, allocations: {} });
    expect(steps.find((s) => s.key === "verify")!.done).toBe(false);
  });
});

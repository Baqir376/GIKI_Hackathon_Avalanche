/** Pure formatting helpers (unit-tested in src/lib/__tests__). */

/** "10,000,000.50" -> 1000000050 paisa. Never uses floating point for money. */
export function toMinor(v: string): number {
  const [i, f = ""] = v.replace(/[, ]/g, "").split(".");
  return parseInt(i || "0", 10) * 100 + parseInt((f + "00").slice(0, 2), 10);
}

export const pkr = (minor?: number | null) =>
  minor == null ? "—" : `PKR ${(minor / 100).toLocaleString("en-PK", { maximumFractionDigits: 0 })}`;

export const short = (h?: string | null, n = 6) => (h ? `${h.slice(0, n + 2)}…${h.slice(-4)}` : "—");

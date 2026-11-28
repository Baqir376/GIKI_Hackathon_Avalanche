import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { asSeat } from "./helpers";

/** WCAG 2.1 A/AA automated checks (axe-core). Serious/critical violations fail the build. */
const PAGES: [string, string][] = [
  ["/", "supplier"], ["/app", "supplier"], ["/app/supplier", "supplier"], ["/app/bank", "bank_a"],
  ["/app/buyer", "buyer"], ["/app/registry", "bank_a"], ["/app/attack", "bank_a"], ["/app/audit", "admin"],
];

for (const [path, seat] of PAGES) {
  test(`a11y: ${path}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await asSeat(page, path, seat);
    // wait for the page entrance (opacity fade on the route wrapper) to finish, so contrast is measured on the final frame
    await page.waitForFunction(() => {
      for (let e: Element | null = document.querySelector("main"); e; e = e.parentElement) if (getComputedStyle(e).opacity !== "1") return false;
      return true;
    }, null, { timeout: 15_000 });
    await page.waitForTimeout(1500);
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).exclude("canvas").analyze();
    const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    for (const v of serious) console.log(`[${v.impact}] ${v.id}: ${v.help} (${v.nodes.length}) e.g. ${v.nodes[0]?.target}`);
    expect(serious, serious.map((v) => v.id).join(", ")).toEqual([]);
  });
}

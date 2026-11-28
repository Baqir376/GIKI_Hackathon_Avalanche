import { expect, test } from "@playwright/test";
import { asSeat, resetDemo } from "./helpers";

/** Visual regression: pixel snapshots of stable screens (motion reduced). Update baselines with --update-snapshots. */
test.describe("visual", () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await resetDemo(page); // deterministic state: no recent cases, empty inbox
  });

  test("supplier intake", async ({ page }) => {
    await asSeat(page, "/app/supplier", "supplier");
    await page.waitForTimeout(2000);
    await expect(page.locator("main")).toHaveScreenshot("supplier-intake.png", { animations: "disabled" });
  });

  test("buyer inbox", async ({ page }) => {
    await asSeat(page, "/app/buyer", "buyer");
    await page.waitForTimeout(2000);
    await expect(page.locator("main")).toHaveScreenshot("buyer.png", { animations: "disabled" });
  });
});

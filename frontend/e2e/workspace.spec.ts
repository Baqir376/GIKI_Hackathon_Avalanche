import { expect, test } from "@playwright/test";
import { asSeat, trackErrors } from "./helpers";

test.describe("workspace", () => {
  test("guided demo lists seven steps and a next-step pill", async ({ page }) => {
    const errors = trackErrors(page);
    await asSeat(page, "/app", "supplier");
    await expect(page.getByRole("heading", { name: /Seven steps\./ })).toBeVisible();
    for (const t of ["Supplier submits the invoice", "Buyer confirms on WhatsApp", "Bank C asks for 2M"]) {
      await expect(page.getByRole("heading", { name: new RegExp(t) })).toBeVisible();
    }
    await expect(page.locator("header").getByText(/Next:|Demo complete/)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("Ctrl/Cmd+K shortcut toggles the palette", async ({ page }) => {
    // Edge reserves Ctrl+K for its own search when driven by CDP, so dispatch the key to the page directly.
    await asSeat(page, "/app", "supplier");
    // wait for hydration: the next-step pill only renders client-side, after the app has fetched live state
    await expect(page.locator("header").getByText(/Next:|Demo complete/)).toBeVisible();
    // retry: under `next dev` the first visit can hot-reload the page once after compiling, dropping the open palette
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", ctrlKey: true })));
      await expect(page.getByPlaceholder("Switch seat or jump to…")).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(page.getByPlaceholder("Switch seat or jump to…")).toHaveCount(0);
  });

  test("seat switcher palette changes seat and page", async ({ page }) => {
    await asSeat(page, "/app", "supplier");
    await page.getByRole("button", { name: /Acting as/ }).click();
    await page.getByPlaceholder("Switch seat or jump to…").fill("Bank B");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/app\/bank/);
    await expect(page.getByRole("heading", { name: /Finance with/ })).toBeVisible();
  });

  test("old routes redirect into the workspace", async ({ page }) => {
    await page.goto("/supplier");
    await expect(page).toHaveURL(/\/app\/supplier/);
  });

  test("a bank cannot read another bank's memo (UI shows audited 403)", async ({ page }) => {
    await asSeat(page, "/app/bank", "bank_b");
    await page.getByRole("button", { name: /Try to read Bank A/ }).click();
    await expect(page.getByText("HTTP 403 · ACCESS DENIED · AUDITED")).toBeVisible();
  });
});

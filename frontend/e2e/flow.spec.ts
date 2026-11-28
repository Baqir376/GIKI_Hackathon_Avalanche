import { expect, test } from "@playwright/test";
import { asSeat, resetDemo, trackErrors } from "./helpers";

/** The whole demo through the UI only, against the live stack (Avalanche Fuji or local Anvil).
 *  Supplier → Buyer (WhatsApp landing) → 4 signed checks → Bank A 5M → Bank B (different PDF, matched) 3M → Bank C refused. */
test("full guided demo through the UI", async ({ page }) => {
  test.setTimeout(10 * 60_000);
  const errors = trackErrors(page);
  await resetDemo(page);

  // 1 · Supplier submits a fresh invoice
  await asSeat(page, "/app/supplier", "supplier");
  await page.getByRole("button", { name: /Use the fresh demo invoice/ }).click();
  await expect(page.getByText("Review the extracted fields")).toBeVisible({ timeout: 150_000 });
  await page.getByRole("button", { name: /Confirm & submit/ }).click();
  await expect(page.getByText("Waiting for the buyer").first()).toBeVisible({ timeout: 60_000 });

  // 2 · Buyer confirms on the WhatsApp landing page
  await asSeat(page, "/app/buyer", "buyer");
  await page.getByRole("link", { name: /Open WhatsApp link/ }).first().click();
  await expect(page).toHaveURL(/\/ack\//);
  await page.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(page.getByText("Confirmed. Thank you.")).toBeVisible();

  // 3 · verification + on-chain registration happen automatically; the guided pill advances to Bank A
  await asSeat(page, "/app", "supplier");
  await expect(page.locator("header").getByText(/Bank A finances PKR 5M/)).toBeVisible({ timeout: 180_000 });

  // 4 · Bank A reserves + finalizes 5M via the next-step pill
  await page.locator("header").getByRole("button", { name: /Bank A finances/ }).click();
  await expect(page).toHaveURL(/\/app\/receivables\//, { timeout: 90_000 }); // first visit compiles the 3D chunk under next dev
  const receivablePath = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "5M", exact: true }).click();
  await page.getByRole("button", { name: "Reserve capacity" }).click();
  await expect(page.getByText("Confirmed on Avalanche").first()).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: /Finalize \(disbursed\)/ }).click();
  await expect(page.getByRole("button", { name: /Finalize \(disbursed\)/ })).toHaveCount(0, { timeout: 120_000 });

  // 5 · Bank B uploads the SAME invoice in a different layout → matched, then finances 3M
  await asSeat(page, "/app/bank", "bank_b");
  await page.getByRole("button", { name: /Use the fresh demo invoice/ }).click();
  await expect(page.getByText("Review the extracted fields")).toBeVisible({ timeout: 150_000 });
  await page.getByRole("button", { name: /Confirm & submit/ }).click();
  await expect(page.getByText("This receivable is already in the shared registry").first()).toBeVisible({ timeout: 60_000 });
  await asSeat(page, receivablePath, "bank_b");
  await page.getByRole("button", { name: "3M", exact: true }).click();
  await page.getByRole("button", { name: "Reserve capacity" }).click();
  await expect(page.getByText("Confirmed on Avalanche").first()).toBeVisible({ timeout: 120_000 });
  await page.getByRole("button", { name: /Finalize \(disbursed\)/ }).click();
  await expect(page.getByRole("button", { name: /Finalize \(disbursed\)/ })).toHaveCount(0, { timeout: 120_000 });

  // 6 · Bank C asks for 2M and the contract refuses, with a public reverted tx
  await asSeat(page, receivablePath, "bank_c");
  await page.getByRole("button", { name: "2M", exact: true }).click();
  await page.getByRole("button", { name: "Reserve capacity" }).click();
  await expect(page.getByText(/only PKR 0 of eligible capacity remains/).first()).toBeVisible({ timeout: 120_000 });

  // the guided demo now points at the last step
  await asSeat(page, "/app", "supplier");
  await expect(page.locator("header").getByText(/Try to break it/)).toBeVisible({ timeout: 30_000 });
  expect(errors).toEqual([]);
});

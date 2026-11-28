import { expect, test } from "@playwright/test";
import { trackErrors } from "./helpers";

test.describe("marketing site", () => {
  test("loads, tells the story and has no runtime errors", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/?nointro");
    await expect(page).toHaveTitle(/VerityFlow/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("One invoice.");
    await expect(page.getByText("Meet the cast")).toBeAttached();
    await expect(page.getByText("Seven characters.")).toBeAttached();
    expect(errors).toEqual([]);
  });

  test("primary CTA opens the workspace", async ({ page }) => {
    await page.goto("/?nointro");
    await page.getByRole("link", { name: "Open the app" }).first().click();
    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole("heading", { name: /Seven steps\./ })).toBeVisible();
  });

  test("Lite mode removes the 3D canvas (performance safety)", async ({ page }) => {
    await page.goto("/?nointro");
    await page.evaluate(() => localStorage.setItem("vf.quality", "low"));
    await page.reload();
    await page.waitForTimeout(1500);
    await expect(page.locator("canvas")).toHaveCount(0);
    await page.evaluate(() => localStorage.removeItem("vf.quality"));
  });

  test("FAQ answers expand", async ({ page }) => {
    await page.goto("/?nointro");
    const q = page.getByRole("button", { name: /Do banks see each other/ });
    await q.scrollIntoViewIfNeeded();
    await q.click();
    await expect(page.getByText(/Only keyed commitments, signed claims and capacity are shared/)).toBeVisible();
  });
});

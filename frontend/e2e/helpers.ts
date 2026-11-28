import { expect, type Page } from "@playwright/test";

/** Collect uncaught page errors so every test can assert the UI never crashed. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  return errors;
}

/** Open a page in a given seat (bookmarkable ?as=) with the intro skipped. */
export async function asSeat(page: Page, path: string, seat: string) {
  const sep = path.includes("?") ? "&" : "?";
  await page.goto(`${path}${sep}as=${seat}&nointro`);
}

export async function resetDemo(page: Page) {
  const r = await page.request.post("/api/demo/reset", { headers: { "X-Demo-User": "admin" } });
  expect(r.ok()).toBeTruthy();
}

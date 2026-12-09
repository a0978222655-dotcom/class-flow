import { test, expect } from "@playwright/test";

test("全新訪客可直接開啟 ClassFlow，無須 GPT 帳號", async ({
  page,
  context,
}) => {
  expect(await context.cookies()).toHaveLength(0);
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.locator('meta[name="classflow-version"]')).toHaveAttribute(
    "content",
    "2.0.0",
  );
  await expect(page).toHaveURL(
    "https://classflow-coach.a0978222655.chatgpt.site/",
  );
  await expect(page.getByRole("heading", { name: "歡迎回來" })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "登入 ClassFlow" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "安裝 ClassFlow" }),
  ).toBeVisible();
  const manifestUrl = await page
    .locator("link[rel=manifest]")
    .getAttribute("href");
  const manifestResponse = await page.request.get(manifestUrl!);
  expect(manifestResponse.status()).toBe(200);
  const manifest = await manifestResponse.json();
  expect(manifest.display).toBe("standalone");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await page.screenshot({ path: ".qa/pwa-public-desktop.png", fullPage: true });
});
test("公開網址在手機顯示安裝指引並有離線連線頁", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  await page.goto("https://classflow-coach.a0978222655.chatgpt.site/");
  await page.getByRole("button", { name: "安裝 ClassFlow" }).click();
  await expect(
    page.getByRole("heading", { name: "iPhone／iPad" }),
  ).toBeVisible();
  await page.screenshot({ path: ".qa/pwa-public-iphone.png", fullPage: true });
  await page.getByRole("button", { name: "知道了" }).click();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  await context.setOffline(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "先連上網路，再繼續。" }),
  ).toBeVisible();
  await context.close();
});

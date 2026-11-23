import { test, expect } from "@playwright/test";

test("PWA manifest、Apple 設定與各尺寸圖示正確", async ({ page, request }) => {
  await page.goto("/");
  const href = await page.locator('link[rel="manifest"]').getAttribute("href");
  expect(href).toBe("/manifest.webmanifest");
  const response = await request.get(href!);
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/");
  expect(manifest.scope).toBe("/");
  expect(manifest.short_name).toBe("ClassFlow");
  expect(
    manifest.icons.some((i: { purpose: string }) => i.purpose === "maskable"),
  ).toBe(true);
  for (const icon of manifest.icons) {
    const image = await request.get(icon.src);
    expect(image.ok()).toBe(true);
    const png = await image.body(),
      [width, height] = icon.sizes.split("x").map(Number);
    expect(png.readUInt32BE(16)).toBe(width);
    expect(png.readUInt32BE(20)).toBe(height);
  }
  await expect(
    page.locator('meta[name="mobile-web-app-capable"]'),
  ).toHaveAttribute("content", "yes");
  await expect(
    page.locator('meta[name="apple-mobile-web-app-title"]'),
  ).toHaveAttribute("content", "ClassFlow");
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
    "href",
    "/icons/apple-touch-icon.png",
  );
  await expect(page.locator('meta[name="viewport"]')).toHaveAttribute(
    "content",
    /viewport-fit=cover/,
  );
  const apple = await request.get("/icons/apple-touch-icon.png");
  expect((await apple.body()).readUInt32BE(16)).toBe(180);
});

test("離線顯示連線頁，快取只包含公開圖示與離線頁", async ({
  page,
  context,
}) => {
  const canonical = await page.request.get("/offline.html");
  expect(new URL(canonical.url()).pathname).toBe("/offline");
  await page.goto("/");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
  const paths = await page.evaluate(async () => {
    const names = await caches.keys(),
      urls: string[] = [];
    for (const name of names)
      for (const request of await (await caches.open(name)).keys())
        urls.push(new URL(request.url).pathname);
    return urls;
  });
  expect(paths.sort()).toEqual(
    [
      "/offline.html",
      "/icons/icon-192.png",
      "/icons/icon-512.png",
      "/icons/icon-maskable-512.png",
      "/icons/apple-touch-icon.png",
    ].sort(),
  );
  await context.setOffline(true);
  // API calls must fail offline instead of receiving an HTML fallback or a cached response.
  const apiFailed = await page.evaluate(async (url) => {
    try {
      await fetch(url);
      return false;
    } catch {
      return true;
    }
  }, process.env.NEXT_PUBLIC_SUPABASE_URL! + "/auth/v1/settings");
  expect(apiFailed).toBe(true);
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(
    page.getByRole("heading", { name: "先連上網路，再繼續。" }),
  ).toBeVisible();
  await expect(page.getByText("離線時無法新增或儲存資料。")).toBeVisible();
  await page.screenshot({ path: ".qa/pwa-offline.png", fullPage: true });
  await context.setOffline(false);
  await page.getByRole("link", { name: "重新連線" }).click();
  await expect(page.getByRole("heading", { name: "歡迎回來" })).toBeVisible();
});

test("iPhone 顯示加入主畫面指引，手機排版無水平溢出", async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
  });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:3101/");
  await page.getByRole("button", { name: "安裝 ClassFlow" }).click();
  await expect(
    page.getByRole("heading", { name: "iPhone／iPad" }),
  ).toBeVisible();
  await expect(page.getByText(/若看到「以網頁 App 開啟」/)).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({ path: ".qa/pwa-iphone-install.png", fullPage: true });
  await context.close();
});

test("支援的瀏覽器使用原生安裝提示；安裝成功後收起按鈕", async ({ page }) => {
  await page.goto("/");
  await expect(
    page.getByRole("button", { name: "安裝 ClassFlow" }),
  ).toBeVisible();
  await page.evaluate(() => {
    const event = new Event("beforeinstallprompt", { cancelable: true });
    Object.assign(event, {
      prompt: async () => {
        document.documentElement.dataset.installPromptCalled = "yes";
      },
      userChoice: Promise.resolve({ outcome: "accepted", platform: "web" }),
    });
    window.dispatchEvent(event);
  });
  await page.getByRole("button", { name: "安裝 ClassFlow" }).click();
  await expect(page.locator("html")).toHaveAttribute(
    "data-install-prompt-called",
    "yes",
  );
  await expect(
    page.getByRole("button", { name: "安裝 ClassFlow" }),
  ).not.toBeVisible();
});

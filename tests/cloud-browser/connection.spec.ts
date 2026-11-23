import { test, expect } from "@playwright/test";

test("正式產物連接真實 Supabase Auth，登入錯誤正常顯示", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "歡迎回來" })).toBeVisible();
  await expect(page.getByText("雲端服務尚待設定")).not.toBeVisible();
  await expect(
    page.getByRole("button", { name: "登入 ClassFlow" }),
  ).toBeEnabled();
  await page
    .getByLabel("Email")
    .fill("classflow-connection-check@example.invalid");
  await page
    .getByLabel("密碼", { exact: true })
    .fill("ConnectionCheckNotAnAccount123!");
  const request = page.waitForResponse((r) =>
    r.url().includes(".supabase.co/auth/v1/token"),
  );
  await page.getByRole("button", { name: "登入 ClassFlow" }).click();
  const response = await request;
  expect(response.url()).toContain(process.env.NEXT_PUBLIC_SUPABASE_URL!);
  expect(response.status()).toBe(400);
  await expect(page.locator(".error-box[role=alert]")).toContainText(
    "Email 或密碼不正確",
  );
  await page.screenshot({ path: ".qa/cloud-auth-desktop.png", fullPage: true });
});
test("正式產物在手機可註冊，未登入仍受保護", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "免費建立帳號" }).click();
  await expect(
    page.getByRole("button", { name: "建立帳號", exact: true }),
  ).toBeEnabled();
  await expect(page.getByText("雲端服務尚待設定")).not.toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
  await page.screenshot({ path: ".qa/cloud-auth-mobile.png", fullPage: true });
  await page.goto("/dashboard/");
  await expect(page).toHaveURL("http://127.0.0.1:3101/");
  await expect(page.getByRole("heading", { name: "歡迎回來" })).toBeVisible();
});

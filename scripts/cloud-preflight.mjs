import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";

const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
assert.ok(base && key, "請先填寫 .env.local 的 Supabase URL 與公開金鑰");
assert.equal(new URL(base).protocol, "https:", "雲端連線必須使用 HTTPS");
const checks = [];
async function request(path) {
  const response = await fetch(new URL(path, base), {
    headers: { apikey: key },
    signal: AbortSignal.timeout(15000),
  });
  return { status: response.status, body: await response.json() };
}
const settings = await request("/auth/v1/settings");
assert.equal(settings.status, 200, "Supabase Auth 連線失敗或公開金鑰不正確");
assert.equal(settings.body.external.email, true, "Email 登入尚未啟用");
assert.equal(settings.body.disable_signup, false, "Email 註冊尚未啟用");
assert.equal(
  settings.body.mailer_autoconfirm,
  false,
  "本版要求完成 Email 驗證後才能登入",
);
checks.push({
  name: "auth_email_signup_and_confirmation_enabled",
  passed: true,
});

const tables = [
  "profiles",
  "venues",
  "organizations",
  "students",
  "payers",
  "student_payers",
  "lessons",
  "lesson_attendees",
  "recurrence_rules",
  "lesson_change_logs",
  "receivables",
  "invoices",
  "invoice_items",
  "payments",
  "payment_allocations",
  "payment_methods",
  "expenses",
  "refunds",
  "venue_categories",
  "class_types",
  "expense_categories",
  "operation_requests",
];
const results = await Promise.all(
  tables.map(async (table) => {
    const result = await request(`/rest/v1/${table}?select=id&limit=0`);
    assert.ok(
      [401, 403].includes(result.status),
      `${table} 未拒絕匿名讀取，或資料表尚未建立（HTTP ${result.status}）`,
    );
    assert.equal(
      result.body.code,
      "42501",
      `${table} 應回傳權限不足，請檢查 Migration 是否已執行`,
    );
    return {
      name: `table_exists_and_anonymous_read_denied:${table}`,
      passed: true,
    };
  }),
);
checks.push(...results);
const workspace = await request("/rest/v1/rpc/get_workspace");
assert.ok([401, 403].includes(workspace.status));
assert.equal(workspace.body.code, "42501", "工作空間 RPC 應拒絕匿名呼叫");
checks.push({
  name: "workspace_rpc_exists_and_anonymous_access_denied",
  passed: true,
});

await mkdir(".qa", { recursive: true });
await writeFile(
  ".qa/cloud-preflight.json",
  JSON.stringify(
    {
      checked_at: new Date().toISOString(),
      project: new URL(base).hostname,
      checks,
      pending: [
        "authenticated_A_B_RLS",
        "real_email_delivery_and_redirect",
        "authenticated_storage_upload_and_signed_url",
        "physical_device_sync",
      ],
    },
    null,
    2,
  ),
);
for (const check of checks) process.stdout.write(`PASS ${check.name}\n`);
process.stdout.write(
  "此檢查只驗證真實雲端連線與匿名權限；已登入帳號間的隔離須另執行 test:cloud。\n",
);

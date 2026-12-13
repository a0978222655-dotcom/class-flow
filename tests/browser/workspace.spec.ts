import { test, expect, type Page, type CDPSession } from "@playwright/test";
import { emptyData } from "../../src/lib/types";
import { today } from "../../src/lib/dates";
// Isolated browser fixtures. They are never imported by the application or published build.
const uid = "11111111-1111-4111-8111-111111111111",
  payer = "22222222-2222-4222-8222-222222222222",
  venue = "33333333-3333-4333-8333-333333333333",
  lesson = "44444444-4444-4444-8444-444444444444",
  receivable = "55555555-5555-4555-8555-555555555555";
const day = today();
const user = {
  id: uid,
  email: "test@example.invalid",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
function fixtures() {
  return {
    ...structuredClone(emptyData),
    profiles: [{ id: uid, name: "測試教練", phone: "", default_rate: 80000 }],
    payers: [
      {
        id: payer,
        user_id: uid,
        name: "測試付款單位",
        kind: "organization",
        archived: false,
        contact: "",
        notes: "",
      },
    ],
    venues: [
      {
        id: venue,
        user_id: uid,
        name: "測試體育中心",
        kind: "center",
        color: "#46a78e",
        city: "台中市",
        address: "測試地址",
        archived: false,
        default_rate: 80000,
        default_session_rate: 100000,
        default_minutes: 120,
        billing: "organization",
        payer_id: payer,
        organization_id: null,
        rent: 0,
        commission_bps: 0,
        collection: "self",
      },
    ],
    lessons: [
      {
        id: lesson,
        user_id: uid,
        name: "測試肌力課",
        kind: "organization",
        category: "肌力",
        venue_id: venue,
        payer_id: payer,
        organization_id: null,
        temporary_client: "測試團體",
        starts_at: day + "T06:00:00+08:00",
        ends_at: day + "T08:00:00+08:00",
        status: "completed",
        completed_at: day + "T08:00:00+08:00",
        billing: "organization",
        unit_price: 80000,
        headcount: 15,
        use_attendance: false,
        collection: "self",
        rent: 0,
        commission_bps: 0,
        other_cost: 0,
        gross: 160000,
        teacher_due: 160000,
        commission: 0,
        cash_cost: 0,
        cancellation_fee: 0,
        waived: false,
        notes: "",
        recurrence_id: null,
        version: 1,
      },
    ],
    receivables: [
      {
        id: receivable,
        user_id: uid,
        lesson_id: lesson,
        payer_id: payer,
        amount: 160000,
        recognized_on: day,
      },
    ],
    payment_methods: [
      {
        id: "66666666-6666-4666-8666-666666666666",
        user_id: uid,
        bank_name: "測試銀行",
        bank_code: "000",
        account_name: "測試教練",
        account_number: "0000000000",
        qr_path: uid + "/qr/test.png",
        is_default: true,
        archived: false,
        notes: "",
      },
    ],
  };
}
interface MockOptions {
  venue?: Record<string, unknown>;
  lesson?: Record<string, unknown>;
  saveError?: string;
  conflictOnce?: boolean;
  lostResponse?: boolean;
  failReadAfterSave?: boolean;
  gate?: Promise<void>;
  noProfile?: boolean;
  noPayers?: boolean;
  receivable?: Record<string, unknown>;
  credit?: number;
  allocatedCredit?: boolean;
  sharedCredit?: boolean;
  existingInvoice?: boolean;
  sharedInvoice?: boolean;
  withExpense?: boolean;
  paymentLostResponse?: boolean;
  failReadAfterPayment?: boolean;
  extraLessons?: number;
  monthly?: boolean;
  failWorkspace?: boolean;
}
async function mock(
  page: Page,
  authenticated = true,
  options: MockOptions = {},
) {
  const state = fixtures() as unknown as Record<
    string,
    Record<string, unknown>[]
  >;
  state.class_types = [
    {
      id: "88888888-8888-4888-8888-888888888888",
      user_id: uid,
      name: "團體課程",
      legacy_kind: "group",
      sort_order: 1,
      is_active: true,
    },
    {
      id: "88888888-8888-4888-8888-888888888889",
      user_id: uid,
      name: "一對一",
      legacy_kind: "individual",
      sort_order: 2,
      is_active: true,
    },
  ];
  state.venue_categories = [
    {
      id: "99999999-9999-4999-8999-999999999999",
      user_id: uid,
      name: "體育中心",
      legacy_kind: "center",
      sort_order: 1,
      is_active: true,
    },
  ];
  Object.assign(state.venues[0], {
    default_settlement: "prepaid",
    due_days: 5,
    reminder_days: 3,
    monthly_day: 5,
    monthly_months: 1,
    ...options.venue,
  });
  if (options.monthly) {
    const original = state.lessons[0];
    state.lessons = [];
    state.receivables = [];
    for (let i = 1; i <= 10; i++) {
      const id = crypto.randomUUID();
      state.lessons.push({
        ...original,
        id,
        name: "月結測試課程 " + i,
        starts_at: "2025-12-" + String(i).padStart(2, "0") + "T09:00:00+08:00",
        ends_at: "2025-12-" + String(i).padStart(2, "0") + "T10:00:00+08:00",
        unit_price: 50000,
        teacher_due: 50000,
        gross: 50000,
        status: "scheduled",
        settlement_type: "monthly",
        due_date: "2026-01-05",
        reminder_date: "2026-01-02",
      });
      state.receivables.push({
        id: crypto.randomUUID(),
        user_id: uid,
        lesson_id: id,
        payer_id: payer,
        amount: 50000,
        recognized_on: null,
      });
    }
  }
  if (options.lesson) Object.assign(state.lessons[0], options.lesson);
  for (let i = 1; i <= (options.extraLessons ?? 0); i++) {
    const first = state.lessons[0];
    state.lessons.push({
      ...first,
      id: crypto.randomUUID(),
      name: `滑動測試課程 ${i}`,
      starts_at: new Date(
        Date.parse(String(first.starts_at)) + i * 1800000,
      ).toISOString(),
      ends_at: new Date(
        Date.parse(String(first.ends_at)) + i * 1800000,
      ).toISOString(),
    });
  }
  if (options.receivable)
    Object.assign(state.receivables[0], options.receivable);
  if (options.lesson && "payer_id" in options.lesson)
    state.receivables[0].payer_id = options.lesson.payer_id;
  if (options.noPayers) state.payers = [];
  if (options.credit)
    state.payments.push({
      id: "77777777-7777-4777-8777-777777777777",
      user_id: uid,
      payer_id: payer,
      amount: options.credit,
      paid_on: day,
      method: "transfer",
      notes: "預收測試",
      proof_path: null,
      voided_at: null,
    });
  if (options.credit && options.allocatedCredit) {
    state.payment_allocations.push({
      id: crypto.randomUUID(),
      user_id: uid,
      payment_id: "77777777-7777-4777-8777-777777777777",
      receivable_id: receivable,
      amount: options.sharedCredit ? options.credit / 2 : options.credit,
      allocated_on: day,
    });
  }
  if (options.existingInvoice) {
    const invoiceId = "99999999-9999-4999-8999-999999999999";
    state.invoices.push({
      id: invoiceId, user_id: uid, number: "CF-TEST", payer_id: payer,
      title: "測試帳單", due_on: day, total: 160000, teacher_name: "測試教練",
      payer_name: "測試付款單位", bank_snapshot: null, notes: "", voided_at: null,
    });
    state.invoice_items.push({
      id: crypto.randomUUID(), user_id: uid, invoice_id: invoiceId,
      receivable_id: receivable, lesson_id: lesson, description: "測試肌力課",
      starts_at: day + "T06:00:00+08:00", minutes: 120, amount: 160000,
    });
    if (options.sharedInvoice) state.invoice_items.push({
      id: crypto.randomUUID(), user_id: uid, invoice_id: invoiceId,
      receivable_id: crypto.randomUUID(), lesson_id: crypto.randomUUID(),
      description: "其他課程", starts_at: day + "T10:00:00+08:00", minutes: 60, amount: 80000,
    });
  }
  if (options.withExpense) state.expenses.push({
    id: crypto.randomUUID(), user_id: uid, name: "測試交通費", amount: 20000,
    incurred_on: day, category: "交通費", venue_id: venue, lesson_id: lesson,
    notes: "測試支出備註", auto_generated: false, voided_at: null,
  });
  if (options.noProfile) state.profiles = [];
  const qrPng = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 120;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, 120, 120);
    ctx.fillStyle = "#111";
    for (let i = 0; i < 10; i++)
      for (let j = 0; j < 10; j++)
        if ((i + j) % 3) ctx.fillRect(i * 10 + 10, j * 10 + 10, 8, 8);
    return c.toDataURL("image/png").split(",")[1];
  });
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  if (authenticated)
    await page.addInitScript(
      ({ user }) => {
        const payload = btoa(
          JSON.stringify({
            exp: Math.floor(Date.now() / 1000) + 3600,
            sub: user.id,
            aud: "authenticated",
          }),
        );
        localStorage.setItem(
          "sb-classflow-test-auth-token",
          JSON.stringify({
            access_token: "eyJhbGciOiJIUzI1NiJ9." + payload + ".test",
            refresh_token: "test-refresh",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            expires_in: 3600,
            token_type: "bearer",
            user,
          }),
        );
      },
      { user },
    );
  await page.route("https://classflow-test.supabase.co/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    if (
      request.method() === "POST" &&
      url.pathname.includes("/storage/v1/object/sign/")
    )
      return route.fulfill({
        json: {
          signedURL: "/object/sign/classflow-private/qr-test.png?token=test",
        },
      });
    if (url.pathname.includes("/storage/v1/object/"))
      return route.fulfill({
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
        body: Buffer.from(qrPng, "base64"),
      });
    if (url.pathname.includes("/auth/v1/user"))
      return route.fulfill({ json: user });
    if (url.pathname.includes("/auth/v1/token"))
      return route.fulfill({
        status: 400,
        json: { message: "Invalid login credentials" },
      });
    const rpcName = url.pathname.split("/rpc/")[1];
    if (rpcName === "get_workspace") {
      if (options.failWorkspace)
        return route.fulfill({
          status: 503,
          json: { message: "Failed to fetch" },
        });
      if (
        options.failReadAfterPayment &&
        calls.some((c) =>
          ["record_payment", "allocate_credit_v2"].includes(c.name),
        )
      )
        return route.fulfill({
          status: 503,
          json: { message: "Failed to fetch" },
        });
      if (
        options.failReadAfterSave &&
        calls.some((c) => c.name === "save_lesson")
      )
        return route.fulfill({
          status: 503,
          json: { message: "Failed to fetch" },
        });
      const { profiles, ...data } = state;
      return route.fulfill({ json: { profile: profiles[0] ?? null, data } });
    }
    if (rpcName) {
      const args = request.postDataJSON();
      calls.push({ name: rpcName, args });
      if (rpcName === "save_course") {
        if (options.saveError)
          return route.fulfill({
            status: 400,
            json: { code: "P0001", message: options.saveError },
          });
        const info = args.p_data as Record<string, unknown>,
          id = String(args.p_lesson_id);
        let current = state.lessons.find((l) => l.id === id);
        const selectedVenue = state.venues.find((v) => v.id === info.venue_id);
        let pid = info.payer_id || selectedVenue?.payer_id;
        if (!pid && selectedVenue) {
          pid = crypto.randomUUID();
          state.payers.push({
            id: pid,
            user_id: uid,
            name: selectedVenue.name,
            kind: "organization",
            archived: false,
            notes: "",
            contact: "",
          });
          selectedVenue.payer_id = pid;
        }
        const unit = Number(info.unit_price),
          duration =
            (Date.parse(String(info.ends_at)) -
              Date.parse(String(info.starts_at))) /
            3600000;
        const amount =
          info.payment_status === "waived"
            ? 0
            : info.status === "cancelled"
              ? Number(info.cancellation_fee)
              : info.billing === "hourly" || info.billing === "organization"
                ? Math.round(unit * duration)
                : info.billing === "person"
                  ? unit * Number(info.headcount)
                  : unit;
        if (!current) {
          current = { id, user_id: uid, version: 0 };
          state.lessons.push(current);
        }
        Object.assign(current, info, {
          payer_id: pid ?? null,
          version: Number(current.version) + 1,
          teacher_due: amount,
          gross: amount,
          cash_cost: 0,
        });
        let r = state.receivables.find((r) => r.lesson_id === id);
        if (!r) {
          r = { id: crypto.randomUUID(), lesson_id: id, user_id: uid };
          state.receivables.push(r);
        }
        Object.assign(r, {
          payer_id: pid ?? null,
          amount,
          recognized_on:
            info.status === "completed"
              ? String(info.ends_at).slice(0, 10)
              : null,
        });
        const received = state.payment_allocations
          .filter((a) => a.receivable_id === r.id)
          .reduce((n, a) => n + Number(a.amount), 0);
        const remaining = amount - received;
        if (
          info.payment_status === "paid" &&
          remaining > 0 &&
          !state.payments.some((p) => p.id === args.p_payment_id)
        ) {
          state.payments.push({
            id: args.p_payment_id,
            user_id: uid,
            payer_id: pid,
            amount: remaining,
            paid_on: args.p_paid_on,
            method: args.p_method,
            voided_at: null,
            notes: "",
          });
          state.payment_allocations.push({
            id: crypto.randomUUID(),
            user_id: uid,
            payment_id: args.p_payment_id,
            receivable_id: r.id,
            amount: remaining,
            allocated_on: args.p_paid_on,
          });
        }
        return route.fulfill({ json: id });
      }
      if (rpcName === "save_venue") {
        const info = args.p_data;
        let current = state.venues.find((v) => v.id === args.p_id);
        if (!current) {
          current = { id: args.p_id, user_id: uid };
          state.venues.push(current);
        }
        Object.assign(current, info);
        if (!current.payer_id) {
          const p = {
            id: crypto.randomUUID(),
            user_id: uid,
            name: current.name,
            kind: "organization",
            archived: false,
          };
          state.payers.push(p);
          current.payer_id = p.id;
        }
        return route.fulfill({ json: args.p_id });
      }
      if (
        rpcName === "create_invoice" &&
        !state.invoices.some((i) => i.id === args.p_id)
      ) {
        const selected = state.receivables.filter((r) =>
          args.p_receivable_ids.includes(r.id),
        );
        state.invoices.push({
          id: args.p_id,
          user_id: uid,
          number: "CF-TEST",
          title: args.p_title,
          payer_id: args.p_payer_id,
          due_on: args.p_due_on,
          total: selected.reduce((s, r) => s + Number(r.amount), 0),
          teacher_name: "測試教練",
          payer_name: state.payers.find((p) => p.id === args.p_payer_id)?.name,
          bank_snapshot: null,
          notes: args.p_notes,
          created_at: new Date().toISOString(),
          voided_at: null,
        });
        for (const r of selected) {
          const l = state.lessons.find((l) => l.id === r.lesson_id)!;
          state.invoice_items.push({
            id: crypto.randomUUID(),
            user_id: uid,
            invoice_id: args.p_id,
            receivable_id: r.id,
            lesson_id: l.id,
            description: l.name,
            starts_at: l.starts_at,
            minutes: 60,
            amount: r.amount,
          });
        }
      }
      if (rpcName === "save_lesson") {
        await options.gate;
        const current = state.lessons.find((l) => l.id === args.p_id);
        if (options.conflictOnce && current) {
          options.conflictOnce = false;
          current.version = Number(current.version) + 1;
          return route.fulfill({
            status: 409,
            json: {
              code: "P0001",
              message: "課程已更新或無存取權，請重新載入",
            },
          });
        }
        if (options.saveError)
          return route.fulfill({
            status: 400,
            json: { code: "P0001", message: options.saveError },
          });
        if (current) {
          Object.assign(current, args.p_data, {
            version: Number(current.version) + 1,
          });
          state.lesson_change_logs.unshift({
            id: crypto.randomUUID(),
            lesson_id: lesson,
            entity: "lessons",
            action: "UPDATE",
            created_at: new Date().toISOString(),
            after_data: args.p_data,
          });
          const r = state.receivables.find((r) => r.lesson_id === args.p_id);
          if (r) {
            r.payer_id = current.payer_id;
            r.recognized_on = current.status === "completed" ? day : null;
          }
        }
        if (options.lostResponse)
          return route.fulfill({
            status: 503,
            json: { message: "Failed to fetch" },
          });
      }
      if (
        rpcName === "record_payment" &&
        !state.payments.some((p) => p.id === args.p_id)
      ) {
        state.payments.push({
          id: args.p_id,
          user_id: uid,
          payer_id: args.p_payer_id,
          amount: args.p_amount,
          paid_on: args.p_paid_on,
          method: args.p_method,
          notes: args.p_notes,
          proof_path: args.p_proof_path,
          voided_at: null,
        });
        for (const a of args.p_allocations)
          state.payment_allocations.push({
            id: crypto.randomUUID(),
            payment_id: args.p_id,
            ...a,
            allocated_on: args.p_paid_on,
          });
      }
      if (rpcName === "void_record" && args.p_table === "invoices") {
        const invoice = state.invoices.find((i) => i.id === args.p_id);
        if (invoice) invoice.voided_at = new Date().toISOString();
      }
      if (rpcName === "void_record" && args.p_table === "payments") {
        const payment = state.payments.find((p) => p.id === args.p_id);
        if (payment) payment.voided_at = new Date().toISOString();
      }
      if (rpcName === "allocate_credit_v2")
        for (const a of args.p_allocations)
          state.payment_allocations.push({
            id: crypto.randomUUID(),
            payment_id: args.p_payment_id,
            ...a,
            allocated_on: day,
          });
      if (
        options.paymentLostResponse &&
        ["record_payment", "allocate_credit_v2"].includes(rpcName)
      )
        return route.fulfill({
          status: 503,
          json: { message: "Failed to fetch" },
        });
      return route.fulfill({ json: args.p_id ?? args.p_request_id ?? null });
    }
    const table = url.pathname.split("/rest/v1/")[1];
    if (
      request.method() === "POST" &&
      [
        "payers",
        "class_types",
        "venue_categories",
        "expense_categories",
      ].includes(table)
    ) {
      const record = request.postDataJSON();
      calls.push({ name: "table:" + table, args: record });
      const existing = state[table].find((p) => p.id === record.id);
      if (existing) Object.assign(existing, record);
      else
        state[table].push({
          contact: "",
          notes: "",
          archived: false,
          ...record,
        });
      return route.fulfill({ json: null, status: 201 });
    }
    if (request.method() !== "GET")
      return route.fulfill({ json: null, status: 201 });
    if (table === "profiles") return route.fulfill({ json: state.profiles[0] });
    return route.fulfill({ json: state[table] ?? [] });
  });
  return calls;
}
async function noOverflow(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1,
    ),
  ).toBe(true);
}
test("V2 平板首頁僅三項指標與六個導覽，月曆使用五週與場地色", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await mock(page);
  await page.goto("/dashboard/");
  await expect(page.locator(".metric")).toHaveCount(3);
  await expect(page.locator("aside nav a")).toHaveCount(6);
  await expect(page.locator("aside nav")).not.toContainText("學生");
  await expect(page.getByText("獨立教練", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: ".qa/v2-overview-tablet.png", fullPage: true });
  await page.goto("/calendar/");
  await expect(page.locator(".fc-dayGridMonth-view")).toBeVisible();
  // December 2026 starts on Tuesday and fits five Monday-first weeks.
  await expect(
    page.locator(".fc-daygrid-body > table > tbody > tr"),
  ).toHaveCount(5);
  const event = page.locator(".fc-daygrid-event").first();
  await expect(event).toBeVisible();
  await expect(event).toHaveCSS("background-color", "rgb(70, 167, 142)");
  await expect(event).toHaveCSS("border-top-left-radius", "4px");
  await expect(event).toHaveCSS("border-bottom-right-radius", "4px");
  const title = event.locator(".calendar-event > strong");
  const time = event.locator(".calendar-event > span");
  await expect(title).toHaveText("測試肌力課");
  await expect(time).toHaveText("6:00");
  await expect(event.locator(".calendar-event")).toHaveCSS("flex-direction", "row");
  await expect(event.locator(".calendar-event")).toHaveCSS("flex-wrap", "nowrap");
  await expect(title).toHaveCSS(
    "color",
    await time.evaluate((element) => getComputedStyle(element).color),
  );
  await noOverflow(page);
  await page.screenshot({ path: ".qa/v2-calendar-tablet.png", fullPage: true });
});

test("總覽本月未收款整張卡片可開啟明細並點整列查看課程", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await mock(page);
  await page.goto("/dashboard/");
  await page.getByRole("button", { name: /本月未收款項/ }).click();
  const dialog = page.getByRole("dialog", { name: "本月未收款項明細" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("測試肌力課", { exact: true })).toBeVisible();
  await expect(dialog.getByText("測試付款單位", { exact: true })).toBeVisible();
  await dialog.getByRole("row").filter({ hasText: "測試肌力課" }).getByRole("cell").last().click();
  await expect(page.getByRole("dialog", { name: "測試肌力課" })).toBeVisible();
});

for (const status of ["cancelled", "rescheduled"] as const) {
  test(`平板首次載入時隱藏既有 ${status} 課程但保留歷史清單`, async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await mock(page, true, { lesson: { status } });
    await page.goto("/calendar/");
    await expect(page.locator(".fc-dayGridMonth-view")).toBeVisible();
    await expect(page.locator(".fc-daygrid-event")).toHaveCount(0);
    await page.getByRole("button", { name: "歷史清單", exact: true }).click();
    await page.getByLabel("依狀態篩選").selectOption(status);
    await expect(page.getByRole("button", { name: "測試肌力課", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "行事曆", exact: true }).click();
    await expect(page.getByLabel("依狀態篩選")).toHaveValue("");
    await expect(page.locator(".fc-daygrid-event")).toHaveCount(0);
  });
}

for (const route of ["/dashboard/", "/reports/"]) {
  test(`三種財務卡片可深入原始紀錄 ${route}`, async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1180 });
    await mock(page, true, { credit: 40000, allocatedCredit: true, withExpense: true });
    await page.goto(route);
    const prefix = route === "/dashboard/" ? "本月" : "期間";
    await page.getByRole("button", { name: new RegExp(prefix + "未收款項") }).click();
    let dialog = page.getByRole("dialog", { name: prefix + "未收款項明細" });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("row").filter({ hasText: "測試肌力課" }).getByRole("cell").last().click();
    await expect(page.getByRole("dialog", { name: "測試肌力課" })).toBeVisible();
    await page.getByRole("button", { name: "關閉", exact: true }).click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "關閉", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(route === "/dashboard/" ? "本月已完成收款" : "期間已收款項") }).click();
    dialog = page.getByRole("dialog", { name: prefix + "已收款項明細" });
    await dialog.getByRole("row").filter({ hasText: "測試付款單位" }).getByRole("cell").last().click();
    await expect(page.getByRole("dialog", { name: "收款明細" })).toBeVisible();
    await page.getByRole("button", { name: "測試肌力課", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "測試肌力課" })).toBeVisible();
    await page.getByRole("button", { name: "關閉", exact: true }).click();
    await page.getByRole("button", { name: "返回明細清單", exact: true }).click();
    await dialog.getByRole("button", { name: "關閉", exact: true }).click();
    await page.getByRole("button", { name: new RegExp(prefix + "雜物支出") }).click();
    dialog = page.getByRole("dialog", { name: prefix + "雜物支出明細" });
    await dialog.getByRole("row").filter({ hasText: "測試交通費" }).getByRole("cell").last().click();
    await expect(page.getByRole("dialog", { name: "支出明細" })).toBeVisible();
    await expect(page.getByText("測試支出備註", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "編輯支出", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "編輯支出" })).toBeVisible();
  });
}

test("財務報表未收款卡片可開啟同期間明細", async ({ page }) => {
  await mock(page);
  await page.goto("/reports/");
  await page.getByRole("button", { name: /期間未收款項/ }).click();
  const dialog = page.getByRole("dialog", { name: "期間未收款項明細" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText("測試肌力課", { exact: true })).toBeVisible();
  await expect(dialog.getByText("測試體育中心", { exact: true })).toBeVisible();
  await expect(dialog.getByText("測試付款單位", { exact: true })).toBeVisible();
});

test("取消課程後從行事曆移除，重新載入仍隱藏並保留歷史紀錄", async ({
  page,
}) => {
  await mock(page, true, { lesson: { status: "scheduled" } });
  await page.goto("/calendar/");
  const event = page.locator(".fc-daygrid-event");
  await expect(event).toHaveCount(1);
  await event.first().click();
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "取消課程", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("從行事曆移除");
  await page.getByRole("button", { name: "關閉視窗", exact: true }).click();
  await expect(event).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".fc-dayGridMonth-view")).toBeVisible();
  await expect(event).toHaveCount(0);
  await page.getByRole("button", { name: "歷史清單", exact: true }).click();
  await page.getByLabel("依狀態篩選").selectOption("cancelled");
  await expect(page.getByRole("button", { name: "測試肌力課", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "行事曆", exact: true }).click();
  await expect(page.getByLabel("依狀態篩選")).toHaveValue("");
  await expect(event).toHaveCount(0);
});

test("已有帳單的課程可從取消流程作廢帳單，再取消課程", async ({ page }) => {
  const calls = await mock(page, true, { existingInvoice: true });
  await openLesson(page);
  await page.getByRole("button", { name: "取消課程", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "作廢帳單" })).toBeVisible();
  await page.getByRole("radio").check();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "確認作廢帳單", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("帳單已作廢");
  expect(calls.find((c) => c.name === "void_record")?.args).toMatchObject({
    p_table: "invoices", p_id: "99999999-9999-4999-8999-999999999999",
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "取消課程", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("從行事曆移除");
});

test("不從單堂課程直接作廢共用帳單", async ({ page }) => {
  const calls = await mock(page, true, { existingInvoice: true, sharedInvoice: true });
  await openLesson(page);
  await page.getByRole("button", { name: "作廢帳單", exact: true }).click();
  await expect(page.getByRole("radio")).toBeDisabled();
  await expect(page.getByRole("button", { name: "確認作廢帳單" })).toBeDisabled();
  expect(calls.filter((c) => c.name === "void_record")).toHaveLength(0);
});

test("課程明細可直接作廢錯誤收款，再取消課程", async ({ page }) => {
  const calls = await mock(page, true, { credit: 160000, allocatedCredit: true });
  await openLesson(page);
  await page.getByRole("button", { name: "作廢收款", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "作廢錯誤收款" })).toBeVisible();
  await page.getByRole("radio").check();
  await page.getByLabel("作廢原因 *").fill("誤登記收款");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "確認作廢", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("收款已作廢");
  expect(calls.filter((c) => c.name === "void_record")).toHaveLength(1);
  expect(calls.find((c) => c.name === "void_record")?.args).toMatchObject({
    p_table: "payments",
    p_id: "77777777-7777-4777-8777-777777777777",
  });
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "取消課程", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("從行事曆移除");
});

test("課程明細不允許作廢包含未分配預收款的整筆收款", async ({ page }) => {
  const calls = await mock(page, true, {
    credit: 160000,
    allocatedCredit: true,
    sharedCredit: true,
  });
  await openLesson(page);
  await page.getByRole("button", { name: "作廢收款", exact: true }).click();
  await expect(page.getByRole("radio")).toBeDisabled();
  await expect(page.getByRole("button", { name: "確認作廢", exact: true })).toBeDisabled();
  expect(calls.filter((c) => c.name === "void_record")).toHaveLength(0);
});

test("待收款可點整列開啟課程明細", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await mock(page);
  await page.goto("/payments/");
  const row = page.getByRole("row").filter({
    has: page.getByRole("button", { name: "測試肌力課", exact: true }),
  });
  await expect(row).toBeVisible();
  await row.getByRole("cell").last().click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("測試肌力課");
});

test("V2 新課程直接預收500，繼承場地規則，一次交易儲存並可完成而不重複入帳", async ({
  page,
}) => {
  const calls = await mock(page, true, {
    venue: {
      billing: "session",
      default_session_rate: 50000,
      default_minutes: 60,
    },
  });
  await page.goto("/calendar/");
  await page.getByRole("button", { name: "新增課程", exact: true }).click();
  await page.getByLabel("課程日期 *", { exact: true }).fill("2026-01-20");
  await page
    .getByRole("combobox", { name: "授課場地", exact: true })
    .selectOption(venue);
  await expect(page.getByLabel("每堂費用（NT$）*")).toHaveValue("500");
  await expect(page.getByLabel("收款期限", { exact: true })).toHaveValue(
    "2026-01-15",
  );
  await page
    .getByRole("combobox", { name: "收款狀態", exact: true })
    .selectOption("paid");
  await page.getByLabel("實際收款日期 *").fill("2026-01-15");
  await page.getByRole("checkbox", { name: /已實際收到/ }).check();
  await page.getByRole("button", { name: "儲存課程", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const writes = calls.filter((c) => c.name === "save_course");
  expect(writes).toHaveLength(1);
  expect(writes[0].args.p_paid_on).toBe("2026-01-15");
  expect(writes[0].args.p_data).toMatchObject({
    payer_id: payer,
    color: null,
    payment_status: "paid",
    status: "scheduled",
    unit_price: 50000,
  });
  expect(calls.filter((c) => c.name === "record_payment")).toHaveLength(0);
  await page.getByRole("button", { name: "歷史清單", exact: true }).click();
  await page
    .getByRole("button", { name: "測試體育中心｜墊上", exact: true })
    .click();
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(
    page.locator(".modal-body").getByText("已完成", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "關閉視窗", exact: true }).click();
  await page.goto("/payments/");
  await page.getByRole("button", { name: "收款紀錄", exact: true }).click();
  await expect(page.locator(".table-scroll tbody tr")).toHaveCount(1);
  await expect(page.locator(".table-scroll tbody")).toContainText("$500");
});

test("V2 月結十堂500產生5000帳單，整月收款只有一筆與十筆分配", async ({
  page,
}) => {
  const calls = await mock(page, true, { monthly: true });
  await page.goto("/payments/");
  await page.locator(".monthly-panel .reminder-row").click();
  await expect(page.locator(".modal-body tbody tr")).toHaveCount(10);
  await expect(page.locator(".modal-footer")).toContainText("$5,000");
  await page.getByRole("button", { name: "建立月結帳單" }).click();
  await expect(page.getByLabel("繳款期限 *")).toHaveValue("2026-01-05");
  await page.getByRole("button", { name: "儲存帳單" }).click();
  await expect(page.getByRole("dialog")).toContainText("CF-TEST");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "關閉", exact: true })
    .click();
  const invoice = calls.find((c) => c.name === "create_invoice")!;
  expect(invoice.args.p_receivable_ids).toHaveLength(10);
  expect(invoice.args.p_due_on).toBe("2026-01-05");
  await page.locator(".monthly-panel .reminder-row").click();
  await page.getByRole("button", { name: "登記整月收款" }).click();
  await expect(page.getByLabel("實際收到金額")).toHaveValue("5000");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "確認登記收款", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const payments = calls.filter((c) => c.name === "record_payment");
  expect(payments).toHaveLength(1);
  expect(payments[0].args.p_amount).toBe(500000);
  expect(payments[0].args.p_allocations).toHaveLength(10);
  await expect(page.locator(".monthly-panel")).toHaveCount(0);
  await page.getByRole("button", { name: "歷史帳單", exact: true }).click();
  await expect(page.locator(".table-scroll tbody")).toContainText("已收款");
});

test("V2 鐘點與人數費用預覽，課程顏色可覆寫，分類可新增排序停用", async ({
  page,
}) => {
  await mock(page);
  await page.goto("/calendar/");
  await page.getByRole("button", { name: "新增課程", exact: true }).click();
  await page.getByLabel("開始時間 *").fill("09:00");
  await page.getByLabel("結束時間 *").fill("10:30");
  await page
    .getByRole("combobox", { name: "計費方式", exact: true })
    .selectOption("hourly");
  await page.getByLabel("每小時費用（NT$）*").fill("600");
  await expect(page.locator(".compact-price")).toContainText("$900");
  await page
    .getByRole("combobox", { name: "計費方式", exact: true })
    .selectOption("person");
  await page.getByLabel("每人費用（NT$）*").fill("200");
  await page.getByLabel("計費人數 *").fill("8");
  await expect(page.locator(".compact-price")).toContainText("$1,600");
  await page.getByText("付款人、顏色與更多設定", { exact: true }).click();
  await page.getByRole("checkbox", { name: "使用場地顏色" }).uncheck();
  await page
    .getByRole("button", { name: "課程顏色 #8454c5", exact: true })
    .click();
  await expect(page.getByLabel("自訂課程顏色")).toHaveValue("#8454c5");
  await page.goto("/settings/");
  await page.getByRole("button", { name: "新增課程類型" }).click();
  await page.getByLabel("名稱 *", { exact: true }).fill("長者器械");
  await page.getByLabel("排序", { exact: true }).fill("0");
  await page.getByRole("button", { name: "儲存分類" }).click();
  await expect(page.locator(".catalog-row").first()).toContainText("長者器械");
  await page.locator(".catalog-row").first().click();
  await page.getByRole("checkbox", { name: "啟用", exact: true }).uncheck();
  await page.getByRole("button", { name: "儲存分類" }).click();
  await expect(page.locator(".catalog-row").first()).toContainText("已停用");
});

test("V2 同步失敗保留資料、禁止寫入，重新連線後恢復", async ({ page }) => {
  const options: MockOptions = {};
  const calls = await mock(page, true, options);
  await page.goto("/dashboard/");
  await expect(
    page.getByText("測試肌力課", { exact: true }).first(),
  ).toBeVisible();
  options.failWorkspace = true;
  await page.getByRole("button", { name: "重新整理雲端資料" }).click();
  await expect(page.locator(".workspace-error")).toContainText("保留");
  await expect(
    page.getByText("測試肌力課", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: "新增課程", exact: true }).click();
  await page
    .getByRole("combobox", { name: "授課場地", exact: true })
    .selectOption(venue);
  await page.getByRole("button", { name: "儲存課程", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "尚未完成雲端同步",
  );
  expect(calls.filter((c) => c.name === "save_course")).toHaveLength(0);
  await page.getByRole("button", { name: "取消", exact: true }).click();
  options.failWorkspace = false;
  await page.getByRole("button", { name: "重新連線", exact: true }).click();
  await expect(page.locator(".workspace-error")).toHaveCount(0);
  await expect(
    page.getByText("測試肌力課", { exact: true }).first(),
  ).toBeVisible();
});

test("V2 財務報表三項指標與 CSV、PNG 可下載", async ({ page }) => {
  await mock(page, true, { credit: 50000 });
  await page.goto("/reports/");
  await expect(page.locator(".metric")).toHaveCount(3);
  await expect(page.locator(".metric").first()).toContainText("$500");
  await page.screenshot({ path: ".qa/v2-report-tablet.png", fullPage: true });
  await page.getByText("匯出報表", { exact: true }).click();
  const [csvDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "匯出 CSV" }).click(),
  ]);
  await csvDownload.saveAs(".qa/v2-report.csv");
  const [pngDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "匯出報表圖片" }).click(),
  ]);
  await pngDownload.saveAs(".qa/v2-report.png");
  expect(pngDownload.suggestedFilename()).toMatch(/\.png$/);
});

test("V2 編輯失敗不能以同名舊課程誤判成功", async ({ page }) => {
  const calls = await mock(page, true, { saveError: "伺服器拒絕課程修改" });
  await openLesson(page);
  await page.getByRole("button", { name: "編輯／改期", exact: true }).click();
  await page.getByLabel("備註", { exact: true }).fill("這次變更必須真正儲存");
  await page.getByRole("button", { name: "儲存變更", exact: true }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "伺服器拒絕課程修改",
  );
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(calls.filter((c) => c.name === "save_course")).toHaveLength(1);
});

test("登入錯誤與忘記密碼流程具備提示", async ({ page }) => {
  await mock(page, false);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "歡迎回來" })).toBeVisible();
  await page.getByLabel("Email").fill("test@example.invalid");
  await page.getByLabel("密碼", { exact: true }).fill("invalidpassword");
  await page.getByRole("button", { name: "登入 ClassFlow" }).click();
  await expect(page.locator(".error-box[role=alert]")).toContainText(
    "Email 或密碼不正確",
  );
  await page.getByRole("button", { name: "忘記密碼？" }).click();
  await expect(
    page.getByRole("button", { name: "寄送重設密碼信" }),
  ).toBeVisible();
  await page.screenshot({ path: ".qa/auth-desktop.png", fullPage: true });
});
test("桌面全部頁面、排課表單與收款分配", async ({ page }) => {
  const calls = await mock(page);
  await page.goto("/dashboard/");
  await expect(page.getByRole("heading", { name: "總覽" })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: ".qa/dashboard-desktop.png", fullPage: true });
  await page
    .getByRole("button", { name: "新增課程", exact: true })
    .first()
    .click();
  await page.getByText("付款人、顏色與更多設定", { exact: true }).click();
  await page.getByLabel("課程名稱").fill("瀏覽器驗收課程");
  await page
    .getByRole("combobox", { name: "授課場地", exact: true })
    .selectOption(venue);

  await page.getByRole("button", { name: "儲存課程", exact: true }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  expect(
    calls.some(
      (c) =>
        c.name === "save_course" &&
        c.args.p_data &&
        (c.args.p_data as Record<string, unknown>).unit_price === 80000,
    ),
  ).toBe(true);
  for (const [route, heading] of [
    ["calendar", "課程日曆"],
    ["students", "舊學生與客戶紀錄"],
    ["venues", "場地與付款人"],
    ["payments", "收款與帳單"],
    ["reports", "財務報表"],
    ["settings", "設定"],
  ]) {
    await page.goto("/" + route + "/");
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeVisible();
    await noOverflow(page);
  }
  await page.goto("/payments/");
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await page
    .getByRole("combobox", { name: "付款人 *", exact: true })
    .selectOption(payer);
  await page.getByLabel("實際收到金額").fill("1000");
  await page.getByRole("button", { name: "依課程順序自動分配" }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "確認登記收款" }).click();
  await expect(page.getByRole("dialog")).not.toBeVisible();
  const payment = calls.find((c) => c.name === "record_payment");
  expect(payment?.args.p_amount).toBe(100000);
  expect(payment?.args.p_allocations).toEqual([
    { receivable_id: receivable, amount: 100000 },
  ]);
});
test("帳單 PNG 包含中文、QR 並可下載", async ({ page }) => {
  await mock(page);
  await page.goto("/payments/");
  await page.getByRole("button", { name: "產生帳單", exact: true }).click();
  await page
    .getByRole("combobox", { name: "付款人 *", exact: true })
    .selectOption(payer);
  await page.getByRole("button", { name: "全選可開立課程" }).click();
  await page.getByRole("button", { name: "產生 PNG 預覽" }).click();
  await expect(page.getByRole("img", { name: /收款帳單預覽/ })).toBeVisible();
  const downloaded = page.waitForEvent("download");
  await page.getByRole("button", { name: "下載 PNG", exact: true }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toBe("CF-PREVIEW.png");
  await file.saveAs(".qa/invoice.png");
  await page.screenshot({ path: ".qa/invoice-preview.png", fullPage: true });
});
test("手機 390px 全頁面無水平溢出，抽屜與表單可操作", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page);
  await page.goto("/dashboard/");
  await expect(page.getByRole("heading", { name: "總覽" })).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: ".qa/dashboard-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "更多", exact: true }).click();
  await expect(page.locator(".sidebar-open")).toBeVisible();
  await page.getByRole("button", { name: "關閉導覽" }).click();
  for (const route of [
    "calendar",
    "students",
    "venues",
    "payments",
    "reports",
    "settings",
  ]) {
    await page.goto("/" + route + "/");
    await expect(page.locator(".page-title h1")).toBeVisible();
    await noOverflow(page);
  }
  await page.goto("/calendar/");
  await expect(page.locator(".fc-dayGridMonth-view")).toBeVisible();
  await page.getByRole("button", { name: "新增課程", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await noOverflow(page);
  await page.screenshot({ path: ".qa/lesson-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "關閉", exact: true }).click();
});

test("離線時阻擋收款送出，恢復連線不會自動補送", async ({ page, context }) => {
  const calls = await mock(page);
  await page.goto("/payments/");
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await page
    .getByRole("combobox", { name: "付款人 *", exact: true })
    .selectOption(payer);
  await page.getByLabel("實際收到金額").fill("1000");
  await page.getByRole("button", { name: "依課程順序自動分配" }).click();
  await page.getByRole("checkbox").check();
  await context.setOffline(true);
  await page.getByRole("button", { name: "確認登記收款" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "目前沒有網路，無法儲存變更。請連線後再試。" }),
  ).toBeVisible();
  expect(calls.filter((c) => c.name === "record_payment")).toHaveLength(0);
  await expect(page.getByRole("dialog")).toBeVisible();
  await context.setOffline(false);
  await expect(page.locator(".connection-banner")).not.toBeVisible();
  expect(calls.filter((c) => c.name === "record_payment")).toHaveLength(0);
});

const pastLesson = () => ({
  status: "scheduled",
  completed_at: null,
  starts_at: new Date(Date.now() - 7200000).toISOString(),
  ends_at: new Date(Date.now() - 3600000).toISOString(),
});
async function openLesson(page: Page) {
  await page.goto("/calendar/");
  await page.getByRole("button", { name: "歷史清單", exact: true }).click();
  await page.getByRole("button", { name: "測試肌力課", exact: true }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
}
async function stableBox(page: Page) {
  return {
    dialog: await page.getByRole("dialog").boundingBox(),
    actions: await page.locator(".lesson-actions").boundingBox(),
    button: await page.locator(".lesson-actions > button").nth(1).boundingBox(),
    scroll: await page.locator(".modal-body").evaluate((n) => n.scrollTop),
  };
}
test("平板完成課程：送出、確認與歷史新增均不移動視窗，重新載入仍為已完成", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const calls = await mock(page, true, { lesson: pastLesson(), gate });
  await openLesson(page);
  await page.locator(".modal-body").evaluate((n) => {
    n.scrollTop = 200;
  });
  const before = await stableBox(page);
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("正在儲存");
  expect(await stableBox(page)).toEqual(before);
  await expect(
    page.getByRole("button", { name: "標記完成", exact: true }),
  ).toBeDisabled();
  release();
  await expect(page.locator(".lesson-feedback")).toContainText(
    "已確認雲端儲存",
  );
  expect(await stableBox(page)).toEqual(before);
  await expect(
    page.getByRole("button", { name: "已完成", exact: true }),
  ).toBeDisabled();
  expect(calls.filter((c) => c.name === "save_lesson")).toHaveLength(1);
  await page.screenshot({ path: ".qa/lesson-tablet-fixed.png" });
  await page.reload();
  await page.getByRole("button", { name: "歷史清單", exact: true }).click();
  await page.getByRole("button", { name: "測試肌力課", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "已完成", exact: true }),
  ).toBeDisabled();
});
test("手機未結束課程：原因在固定視窗內顯示，可直接編輯實際時間", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = await mock(page, true, {
    lesson: {
      ...pastLesson(),
      ends_at: new Date(Date.now() + 3600000).toISOString(),
    },
  });
  await openLesson(page);
  const before = await stableBox(page);
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("目前尚未結束");
  expect(await stableBox(page)).toEqual(before);
  expect(calls.filter((c) => c.name === "save_lesson")).toHaveLength(0);
  await noOverflow(page);
  await page.screenshot({ path: ".qa/lesson-phone-validation.png" });
  await page.getByRole("button", { name: "編輯／改期", exact: true }).click();
  await expect(page.getByLabel("課程名稱")).toHaveValue("測試肌力課");
});
test("後端拒絕儲存：錯誤在視窗內可見且不移動按鈕", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await mock(page, true, {
    lesson: pastLesson(),
    saveError: "帳單已鎖定，請先作廢帳單",
  });
  await openLesson(page);
  const before = await stableBox(page);
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("帳單已鎖定");
  expect(await stableBox(page)).toEqual(before);
  await expect(
    page.getByRole("button", { name: "標記完成", exact: true }),
  ).toBeEnabled();
});
test("儲存後讀取失敗：重新確認只讀取結果，不重複送出", async ({ page }) => {
  const options: MockOptions = {
    lesson: pastLesson(),
    failReadAfterSave: true,
  };
  const calls = await mock(page, true, options);
  await openLesson(page);
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText(
    "暫時無法讀取雲端結果",
  );
  await expect(page.locator(".lesson-feedback")).not.toContainText(
    "已確認雲端儲存",
  );
  await page.getByRole("button", { name: "重新確認", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText(
    "目前無法確認雲端結果",
  );
  options.failReadAfterSave = false;
  await page.getByRole("button", { name: "重新確認", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText(
    "已確認雲端儲存",
  );
  await expect(
    page.getByRole("button", { name: "已完成", exact: true }),
  ).toBeDisabled();
  expect(calls.filter((c) => c.name === "save_lesson")).toHaveLength(1);
});
test("儲存回應遺失但實際已提交：以雲端結果確認，不重複寫入", async ({
  page,
}) => {
  const calls = await mock(page, true, {
    lesson: pastLesson(),
    lostResponse: true,
  });
  await openLesson(page);
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText(
    "已確認雲端儲存",
  );
  expect(calls.filter((c) => c.name === "save_lesson")).toHaveLength(1);
});
test("其他裝置更新版本：顯示衝突並取得新版本，重試可以儲存", async ({
  page,
}) => {
  const calls = await mock(page, true, {
    lesson: pastLesson(),
    conflictOnce: true,
  });
  await openLesson(page);
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText("課程已更新");
  await page.getByRole("button", { name: "標記完成", exact: true }).click();
  await expect(page.locator(".lesson-feedback")).toContainText(
    "已確認雲端儲存",
  );
  expect(
    calls.filter((c) => c.name === "save_lesson").map((c) => c.args.p_version),
  ).toEqual([1, 2]);
});
test("平板直橫向固定導覽、全頁無溢出，背景重新整理保留行事曆與表單", async ({
  page,
}) => {
  await mock(page);
  for (const size of [
    { width: 768, height: 1024 },
    { width: 1024, height: 768 },
    { width: 1366, height: 1024 },
  ]) {
    await page.setViewportSize(size);
    for (const route of [
      "dashboard",
      "calendar",
      "students",
      "venues",
      "payments",
      "reports",
      "settings",
    ]) {
      await page.goto(`/${route}/`);
      await expect(page.locator(".page-title h1")).toBeVisible();
      await expect(page.locator(".sidebar")).toHaveCSS("width", "128px");
      await noOverflow(page);
      if (route === "calendar")
        await page.screenshot({
          path: `.qa/calendar-tablet-${size.width}.png`,
          fullPage: true,
        });
    }
  }
  await page.goto("/calendar/");
  await expect(page.locator(".fc-dayGridMonth-view")).toBeVisible();
  await page.getByRole("button", { name: "下個", exact: true }).click();
  const selected = await page.locator(".fc-toolbar-title").textContent();
  await page.getByRole("button", { name: "新增課程", exact: true }).click();
  await page.getByText("付款人、顏色與更多設定", { exact: true }).click();
  await page.getByLabel("課程名稱").fill("尚未送出的課程");
  const reads = page.waitForResponse((r) =>
    r.url().includes("/rpc/get_workspace"),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await reads;
  await expect(page.getByLabel("課程名稱")).toHaveValue("尚未送出的課程");
  await expect(page.locator(".fc-toolbar-title")).toHaveText(selected!);
  expect(await page.evaluate(() => document.body.style.overflow)).toBe(
    "hidden",
  );
  await page.getByRole("button", { name: "關閉", exact: true }).click();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    "hidden",
  );
});
test("初次設定期間背景更新不會重設輸入內容", async ({ page }) => {
  await mock(page, true, { noProfile: true });
  await page.goto("/dashboard/");
  await page.getByLabel("你的姓名 *").fill("保留中的姓名");
  const reads = page.waitForResponse((r) =>
    r.url().includes("/rpc/get_workspace"),
  );
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await reads;
  await expect(page.getByLabel("你的姓名 *")).toHaveValue("保留中的姓名");
});

const futureLesson = () => {
  const minute = Math.floor(Date.now() / 60000) * 60000;
  return {
    status: "scheduled",
    completed_at: null,
    starts_at: new Date(minute + 86400000).toISOString(),
    ends_at: new Date(minute + 90000000).toISOString(),
    teacher_due: 80000,
    gross: 80000,
  };
};
test("平板未指定付款人：可從未開始課程選擇付款人並預收，餘額保留且重新載入不遺失", async ({
  page,
}) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  const calls = await mock(page, true, {
    lesson: { ...futureLesson(), payer_id: null },
    receivable: { amount: 80000, recognized_on: null },
  });
  await openLesson(page);
  await expect(
    page.getByRole("button", { name: "登記收款", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await page.getByLabel("這堂課的付款人 *").selectOption(payer);
  await page.getByRole("button", { name: "儲存付款人並繼續" }).click();
  await expect(
    page.getByRole("heading", { name: "登記一筆收款" }),
  ).toBeVisible();
  await expect(
    page.getByRole("combobox", { name: "付款人 *", exact: true }),
  ).toHaveValue(payer);
  await expect(page.getByLabel("測試肌力課分配金額")).toHaveValue("800");
  await page.getByLabel("實際收到金額").fill("3200");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "確認登記收款" }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("測試肌力課");
  await expect(
    page.locator(".detail-summary").getByText("$800", { exact: true }),
  ).toHaveCount(2);
  await expect(
    page.getByRole("button", { name: "標記完成", exact: true }),
  ).toBeEnabled();
  const saved = calls.find((c) => c.name === "record_payment")!;
  expect(saved.args.p_amount).toBe(320000);
  expect(saved.args.p_allocations).toEqual([
    { receivable_id: receivable, amount: 80000 },
  ]);
  expect(
    calls.find((c) => c.name === "save_lesson")?.args.p_data,
  ).toMatchObject({ payer_id: payer, status: "scheduled" });
  await page.reload();
  await page.getByRole("button", { name: "歷史清單", exact: true }).click();
  await page.getByRole("button", { name: "測試肌力課", exact: true }).click();
  await expect(
    page.locator(".detail-summary").getByText("$800", { exact: true }),
  ).toHaveCount(2);
  await page.screenshot({ path: ".qa/prepayment-tablet.png" });
});
test("手機可新增付款人、先存整筆預收，再從課程分配而不新增第二筆收款", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const calls = await mock(page, true, {
    lesson: { ...futureLesson(), payer_id: null },
    receivable: { amount: 80000, recognized_on: null },
    noPayers: true,
  });
  await openLesson(page);
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await page.getByLabel("新付款人名稱 *").fill("測試家長付款人");
  await page.getByRole("button", { name: "儲存付款人並繼續" }).click();
  await page.getByLabel("實際收到金額").fill("3200");
  await page
    .getByRole("button", { name: "全部保留為預收款，稍後分配" })
    .click();
  await expect(page.getByLabel("測試肌力課分配金額")).toHaveValue("");
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "確認登記收款" }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("測試肌力課");
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  const payment = calls.find((c) => c.name === "record_payment")!;
  expect(payment.args.p_allocations).toEqual([]);
  expect(calls.filter((c) => c.name === "table:payers")).toHaveLength(1);
  await page.getByLabel("款項來源").selectOption(String(payment.args.p_id));
  await expect(page.getByLabel("測試肌力課分配金額")).toHaveValue("800");
  await noOverflow(page);
  await page.screenshot({ path: ".qa/prepayment-phone.png" });
  await page.getByRole("button", { name: "確認分配", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("測試肌力課");
  expect(calls.filter((c) => c.name === "record_payment")).toHaveLength(1);
  expect(calls.filter((c) => c.name === "allocate_credit_v2")).toHaveLength(1);
  await expect(
    page.locator(".detail-summary").getByText("$800", { exact: true }),
  ).toHaveCount(2);
});
test("既有預收款可分配到未開始課程，回應遺失以已儲存結果確認", async ({
  page,
}) => {
  const calls = await mock(page, true, {
    lesson: futureLesson(),
    receivable: { amount: 80000, recognized_on: null },
    credit: 320000,
    paymentLostResponse: true,
  });
  await openLesson(page);
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await page
    .getByLabel("款項來源")
    .selectOption("77777777-7777-4777-8777-777777777777");
  await expect(page.getByLabel("可分配預收款")).toHaveValue("3200");
  await page.getByRole("button", { name: "確認分配", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("測試肌力課");
  expect(calls.filter((c) => c.name === "record_payment")).toHaveLength(0);
  expect(calls.filter((c) => c.name === "allocate_credit_v2")).toHaveLength(1);
  await expect(
    page.locator(".detail-summary").getByText("$800", { exact: true }),
  ).toHaveCount(2);
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await expect(
    page.getByLabel("款項來源").locator("option").last(),
  ).toContainText("$2,400");
});
test("付款人綁定失敗會顯示原因，不會先寫入收款", async ({ page }) => {
  const calls = await mock(page, true, {
    lesson: { ...futureLesson(), payer_id: null },
    receivable: { amount: 80000, recognized_on: null },
    saveError: "課程已更新或無存取權，請重新載入",
  });
  await openLesson(page);
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await page.getByLabel("這堂課的付款人 *").selectOption(payer);
  await page.getByRole("button", { name: "儲存付款人並繼續" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText(
    "課程已更新",
  );
  expect(
    calls.filter((c) =>
      ["record_payment", "allocate_credit_v2"].includes(c.name),
    ),
  ).toHaveLength(0);
});
test("預收款儲存後讀取失敗，只重新確認而不重送付款", async ({ page }) => {
  const options: MockOptions = {
    lesson: futureLesson(),
    receivable: { amount: 80000, recognized_on: null },
    failReadAfterPayment: true,
  };
  const calls = await mock(page, true, options);
  await openLesson(page);
  await page.getByRole("button", { name: "登記收款", exact: true }).click();
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "確認登記收款" }).click();
  await expect(
    page.getByRole("button", { name: "重新確認", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "重新確認", exact: true }).click();
  await expect(page.locator(".modal-body .error-box")).toContainText(
    "暫時無法確認收款結果",
  );
  options.failReadAfterPayment = false;
  await page.getByRole("button", { name: "重新確認", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveAccessibleName("測試肌力課");
  expect(calls.filter((c) => c.name === "record_payment")).toHaveLength(1);
});

test("手機月曆至少顯示同日三堂課的開始時間與課程名稱", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mock(page, true, { extraLessons: 2 });
  await page.goto("/calendar/");
  const events = page.locator(".fc-dayGridMonth-view .fc-daygrid-event:visible");
  await expect(events).toHaveCount(3);
  const first = events.first();
  await expect(first.locator(".calendar-event > span")).toHaveText("6:00");
  await expect(first.locator(".calendar-event > strong")).toHaveText("測試肌力課");
  await expect(first.locator(".calendar-event")).toHaveCSS("flex-direction", "row");
  await expect(first.locator(".calendar-event")).toHaveAttribute("title", /6:00.*測試肌力課/);
  await noOverflow(page);
});
test("行事曆有課、無課、切換月份與視圖時維持固定尺寸", async ({ page }) => {
  await mock(page, true, { extraLessons: 24 });
  for (const size of [
    { width: 390, height: 844 },
    { width: 820, height: 1180 },
    { width: 1024, height: 768 },
  ]) {
    await page.setViewportSize(size);
    await page.goto("/calendar/");
    await expect(page.locator(".fc-event").first()).toBeVisible();
    const calendar = page.locator(".calendar-panel");
    const height = (await calendar.boundingBox())!.height;
    await page
      .getByLabel("搜尋課程", { exact: true })
      .fill("完全沒有符合的課程");
    await expect(page.locator(".fc-event")).toHaveCount(0);
    expect(
      Math.abs((await calendar.boundingBox())!.height - height),
    ).toBeLessThan(1);
    await page.locator(".fc-dayGridMonth-button").click();
    const monthHeight = (await calendar.boundingBox())!.height;
    const cellHeight = (await page
      .locator(".fc-daygrid-day")
      .first()
      .boundingBox())!.height;
    await page.locator(".fc-next-button").click();
    expect(
      Math.abs((await calendar.boundingBox())!.height - monthHeight),
    ).toBeLessThan(1);
    await page.getByLabel("搜尋課程", { exact: true }).fill("");
    await page.locator(".fc-prev-button").click();
    await expect
      .poll(
        async () =>
          (await page.locator(".fc-event").count()) +
          (await page.locator(".fc-daygrid-more-link").count()),
      )
      .toBeGreaterThan(0);
    expect(
      Math.abs((await calendar.boundingBox())!.height - monthHeight),
    ).toBeLessThan(1);
    expect(
      Math.abs(
        (await page.locator(".fc-daygrid-day").first().boundingBox())!.height -
          cellHeight,
      ),
    ).toBeLessThan(1);
    const geometry = await page
      .locator(".fc-daygrid-event:visible, .fc-daygrid-more-link:visible")
      .evaluateAll((nodes) =>
        nodes.map((n) => ({
          bottom: n.getBoundingClientRect().bottom,
          cellBottom: n.closest("td")!.getBoundingClientRect().bottom,
        })),
      );
    for (const box of geometry)
      expect(box.bottom).toBeLessThanOrEqual(box.cellBottom + 1);
    if (size.width === 390)
      await page.screenshot({
        path: ".qa/v2-calendar-phone.png",
        fullPage: true,
      });
  }
});

test("手機觸控可捲動課表與頁面，課程視窗只捲內容，關閉後恢復原位置", async ({
  browser,
}) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await mock(page, true, { extraLessons: 24 });
  const cdp = await context.newCDPSession(page);
  await page.goto("/calendar/");
  await expect(page.locator(".fc-dayGridMonth-view")).toBeVisible();
  await page.locator(".fc-listWeek-button").click();
  await expect(page.locator(".fc-listWeek-view")).toBeVisible();
  await page.locator(".fc").scrollIntoViewIfNeeded();
  const scroller = page.locator(".fc-scroller").last();
  const box = await scroller.boundingBox();
  const startY = await scroller.evaluate((n) => n.scrollTop);
  await swipeUp(
    page,
    cdp,
    Math.round(box!.x + box!.width / 2),
    Math.min(650, Math.round(box!.y + box!.height / 2)),
    225,
  );
  await expect
    .poll(() => scroller.evaluate((n) => n.scrollTop))
    .toBeGreaterThan(startY + 50);
  await scroller.evaluate((n) => {
    n.scrollTop = n.scrollHeight;
  });
  const edgeY = await page.evaluate(() => window.scrollY);
  const edgeBox = (await scroller.boundingBox())!;
  await swipeUp(
    page,
    cdp,
    Math.round(edgeBox.x + edgeBox.width / 2),
    Math.min(650, Math.round(edgeBox.y + edgeBox.height / 2)),
    200,
  );
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(edgeY + 20);
  await page.getByLabel("搜尋課程", { exact: true }).fill("不存在的課程");
  await page.evaluate(() => window.scrollTo(0, 0));
  const emptyBox = (await page.locator(".fc-list-empty").boundingBox())!;
  await swipeUp(
    page,
    cdp,
    Math.round(emptyBox.x + emptyBox.width / 2),
    Math.min(650, Math.round(emptyBox.y + 50)),
    220,
  );
  await expect
    .poll(() => page.evaluate(() => window.scrollY))
    .toBeGreaterThan(20);
  await page.getByLabel("搜尋課程", { exact: true }).fill("");
  await page.getByRole("button", { name: "歷史清單", exact: true }).click();
  const lessonButton = page.getByRole("button", {
    name: "測試肌力課",
    exact: true,
  });
  await lessonButton.scrollIntoViewIfNeeded();
  const originalY = await page.evaluate(() => window.scrollY);
  const originalMain = await page.locator(".app-main").boundingBox();
  await lessonButton.click();
  expect(await page.locator(".app-main").boundingBox()).toEqual(originalMain);
  const backgroundY = await page.evaluate(() => window.scrollY);
  const body = page.locator(".modal-body");
  await body.evaluate((n) => {
    n.scrollTop = 0;
  });
  const modalBox = (await body.boundingBox())!;
  await swipeUp(
    page,
    cdp,
    Math.round(modalBox.x + modalBox.width / 2),
    Math.round(modalBox.y + modalBox.height * 0.8),
    220,
  );
  await expect
    .poll(() => body.evaluate((n) => n.scrollTop))
    .toBeGreaterThan(40);
  expect(await page.evaluate(() => window.scrollY)).toBe(backgroundY);
  await page.getByRole("button", { name: "編輯／改期", exact: true }).click();
  await page.getByRole("button", { name: "關閉", exact: true }).click();
  await page.getByRole("button", { name: "關閉視窗", exact: true }).click();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe(
    "hidden",
  );
  expect(await page.evaluate(() => window.scrollY)).toBe(originalY);
  await context.close();
});

async function swipeUp(
  page: Page,
  cdp: CDPSession,
  x: number,
  y: number,
  distance: number,
) {
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchStart",
    touchPoints: [{ x, y, id: 1 }],
  });
  for (let i = 1; i <= 15; i++) {
    await cdp.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y - (distance * i) / 15, id: 1 }],
    });
    await page.evaluate(() => new Promise(requestAnimationFrame));
  }
  await cdp.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
}

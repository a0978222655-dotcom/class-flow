import { before, beforeEach, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { report, lessonPaid, paymentCredit } from "../src/lib/finance";
import { emptyData, type DataSet } from "../src/lib/types";
import { today } from "../src/lib/dates";
const db = new PGlite();
const A = randomUUID(),
  B = randomUUID(),
  payer = randomUUID();
async function actor(id: string) {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`,
  );
}
async function call(name: string, args: unknown[]) {
  const placeholders = args.map((_, i) => "$" + (i + 1)).join(",");
  return db.query<{ result: unknown }>(
    `select public.${name}(${placeholders}) as result`,
    args,
  );
}
const base = (payerId = payer) => ({
  name: "測試課程",
  category: "測試",
  kind: "group",
  venue_id: null,
  payer_id: payerId,
  organization_id: null,
  temporary_client: "測試團體",
  starts_at: "2026-01-05T06:00:00Z",
  ends_at: "2026-01-05T08:00:00Z",
  status: "completed",
  billing: "organization",
  unit_price: 80000,
  headcount: 15,
  use_attendance: false,
  collection: "self",
  rent: 0,
  commission_bps: 0,
  other_cost: 0,
  cancellation_fee: 0,
  waived: false,
  notes: "",
});
before(async () => {
  await db.exec(
    `create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text); alter table storage.objects enable row level security; create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$; grant usage on schema public,auth,storage to authenticated,anon; grant select,insert on storage.objects to authenticated;`,
  );
  await db.exec(
    await readFile(
      new URL(
        "../supabase/migrations/202611230001_classflow.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await db.exec(await readFile(new URL("../supabase/migrations/20261213140903_add_line_pay_payment_method.sql", import.meta.url), "utf8"));
  await db.query("insert into auth.users values($1),($2)", [A, B]);
  await actor(A);
  await db.query("insert into public.profiles(id,name) values($1,'測試教練')", [
    A,
  ]);
  await db.query(
    "insert into public.payers(id,name,kind) values($1,'測試單位','organization')",
    [payer],
  );
});
after(async () => {
  await db.close();
});

test("PostgreSQL：LINE Pay 收款可登記並保留原收款方式", async () => {
  await actor(A);
  const payment = randomUUID();
  await call("record_payment", [payment, payer, 80000, today(), "line_pay", "LINE Pay 測試", null, []]);
  const r = await db.query<{ method: string }>("select method from payments where id=$1", [payment]);
  assert.equal(r.rows[0].method, "line_pay");
  await assert.rejects(call("record_payment", [randomUUID(), payer, 80000, today(), "invalid_method", "", null, []]));
});

test("PostgreSQL：未開始課程補付款人後可預收，超額留作預收，完成不再新增實收", async () => {
  await actor(A);
  const id = randomUUID(),
    payment = randomUUID(),
    minute = Math.floor(Date.now() / 60000) * 60000;
  const payload = {
    ...base(),
    payer_id: null,
    status: "scheduled",
    billing: "hourly",
    starts_at: new Date(minute + 86400000).toISOString(),
    ends_at: new Date(minute + 90000000).toISOString(),
  };
  await call("save_lesson", [id, payload, [], null, true]);
  await call("save_lesson", [id, { ...payload, payer_id: payer }, [], 1, true]);
  const r = (
    await db.query<{ id: string; payer_id: string; recognized_on: null }>(
      "select id,payer_id,recognized_on from receivables where lesson_id=$1",
      [id],
    )
  ).rows[0];
  assert.equal(r.payer_id, payer);
  assert.equal(r.recognized_on, null);
  const args = [
    payment,
    payer,
    320000,
    today(),
    "transfer",
    "預收四堂",
    null,
    [{ receivable_id: r.id, amount: 80000 }],
  ];
  await call("record_payment", args);
  await call("record_payment", args);
  const snapshot = async () => {
    const d = (
      (await call("get_workspace", [])).rows[0].result as { data: DataSet }
    ).data;
    return {
      ...emptyData,
      lessons: d.lessons.filter((l) => l.id === id),
      receivables: d.receivables.filter((x) => x.lesson_id === id),
      payments: d.payments.filter((p) => p.id === payment),
      payment_allocations: d.payment_allocations.filter(
        (a) => a.payment_id === payment,
      ),
    };
  };
  const before = await snapshot();
  assert.equal(before.payments.length, 1);
  assert.equal(before.payment_allocations.length, 1);
  assert.equal(lessonPaid(before, before.lessons[0]), 80000);
  assert.equal(paymentCredit(before, payment), 240000);
  const totals = report(before, "2026-01-01", today());
  assert.equal(totals.earned, 0);
  assert.equal(totals.receipts, 320000);
  assert.equal(totals.advances, 320000);
  assert.equal(totals.count, 0);
  await call("save_lesson", [
    id,
    {
      ...payload,
      payer_id: payer,
      starts_at: "2026-01-05T06:00:00Z",
      ends_at: "2026-01-05T07:00:00Z",
      status: "completed",
    },
    [],
    2,
    true,
  ]);
  const after = await snapshot(),
    completed = report(after, "2026-01-01", today());
  assert.equal(after.payments.length, 1);
  assert.equal(completed.receipts, 320000);
  assert.equal(completed.earned, 80000);
  assert.equal(completed.advances, 240000);
  assert.equal(completed.count, 1);
});

test("PostgreSQL：既有預收款分配未開始課程，不新增付款，超額與錯付款人全部回滾", async () => {
  await actor(A);
  const payment = randomUUID(),
    minute = Math.floor(Date.now() / 60000) * 60000;
  const payload = {
    ...base(),
    status: "scheduled",
    billing: "session",
    starts_at: new Date(minute + 86400000).toISOString(),
    ends_at: new Date(minute + 90000000).toISOString(),
  };
  const ids = [randomUUID(), randomUUID()];
  for (const id of ids)
    await call("save_lesson", [id, payload, [], null, true]);
  const rows = (
    await db.query<{ id: string }>(
      "select id from receivables where lesson_id=any($1::uuid[]) order by id",
      [ids],
    )
  ).rows;
  await call("record_payment", [
    payment,
    payer,
    320000,
    today(),
    "transfer",
    "整筆預收",
    null,
    [],
  ]);
  await call("allocate_credit", [
    payment,
    rows.map((r) => ({ receivable_id: r.id, amount: 80000 })),
  ]);
  await assert.rejects(
    call("allocate_credit", [
      payment,
      [{ receivable_id: rows[0].id, amount: 1 }],
    ]),
    /超過未收金額/,
  );
  const otherPayer = randomUUID(),
    otherLesson = randomUUID();
  await db.query(
    "insert into payers(id,name,kind) values($1,'不同付款人','person')",
    [otherPayer],
  );
  await call("save_lesson", [
    otherLesson,
    { ...payload, payer_id: otherPayer },
    [],
    null,
    true,
  ]);
  const other = (
    await db.query<{ id: string }>(
      "select id from receivables where lesson_id=$1",
      [otherLesson],
    )
  ).rows[0];
  await assert.rejects(
    call("allocate_credit", [
      payment,
      [{ receivable_id: other.id, amount: 80000 }],
    ]),
    /預收款不足或分配超過未收金額/,
  );
  assert.equal(
    (await db.query("select id from payments where id=$1", [payment])).rows
      .length,
    1,
  );
  assert.equal(
    (
      await db.query("select id from payment_allocations where payment_id=$1", [
        payment,
      ])
    ).rows.length,
    2,
  );
  assert.equal(
    (
      await db.query<{ amount: number }>(
        "select sum(amount)::float8 amount from payment_allocations where payment_id=$1",
        [payment],
      )
    ).rows[0].amount,
    160000,
  );
});

test("PostgreSQL：無付款人與學生名單的臨時課程可完成，版本及應收一致持久保存", async () => {
  await actor(A);
  const id = randomUUID(),
    payload = {
      ...base(),
      payer_id: null,
      status: "scheduled",
      billing: "session",
      unit_price: 80000,
    };
  await call("save_lesson", [id, payload, [], null, true]);
  await call("save_lesson", [
    id,
    { ...payload, status: "completed" },
    [],
    1,
    true,
  ]);
  const workspace = (await call("get_workspace", [])).rows[0].result as {
    data: {
      lessons: {
        id: string;
        status: string;
        version: number;
        teacher_due: number;
        completed_at: string;
      }[];
      receivables: {
        lesson_id: string;
        amount: number;
        recognized_on: string;
      }[];
    };
  };
  const saved = workspace.data.lessons.find((l) => l.id === id)!;
  assert.equal(saved.status, "completed");
  assert.equal(saved.version, 2);
  assert.equal(saved.teacher_due, 80000);
  assert.equal(
    new Date(saved.completed_at).toISOString(),
    payload.ends_at.replace("Z", ".000Z"),
  );
  assert.equal(
    workspace.data.receivables.find((r) => r.lesson_id === id)?.recognized_on,
    "2026-01-05",
  );
  await assert.rejects(
    call("save_lesson", [id, { ...payload, status: "completed" }, [], 1, true]),
    /課程已更新/,
  );
  const rows = await db.query<{ version: number; amount: number }>(
    "select l.version,r.amount::float8 from lessons l join receivables r on r.lesson_id=l.id where l.id=$1",
    [id],
  );
  assert.deepEqual(rows.rows[0], { version: 2, amount: 80000 });
});

test("PostgreSQL：未結束課程拒絕完成且全部回滾，修正實際時間後可完成", async () => {
  await actor(A);
  const id = randomUUID(),
    minute = Math.floor(Date.now() / 60000) * 60000,
    start = new Date(minute + 86400000).toISOString(),
    end = new Date(minute + 90000000).toISOString();
  const payload = {
    ...base(),
    starts_at: start,
    ends_at: end,
    status: "scheduled",
  };
  await call("save_lesson", [id, payload, [], null, true]);
  const beforeLogs = (
    await db.query("select id from lesson_change_logs where lesson_id=$1", [id])
  ).rows.length;
  await assert.rejects(
    call("save_lesson", [id, { ...payload, status: "completed" }, [], 1, true]),
    /尚未結束/,
  );
  const saved = (
    await db.query<{
      status: string;
      version: number;
      recognized_on: string | null;
    }>(
      "select l.status,l.version,r.recognized_on from lessons l join receivables r on r.lesson_id=l.id where l.id=$1",
      [id],
    )
  ).rows[0];
  assert.deepEqual(saved, {
    status: "scheduled",
    version: 1,
    recognized_on: null,
  });
  assert.equal(
    (
      await db.query("select id from lesson_change_logs where lesson_id=$1", [
        id,
      ])
    ).rows.length,
    beforeLogs,
  );
  await call("save_lesson", [
    id,
    { ...base(), status: "completed" },
    [],
    1,
    true,
  ]);
  assert.equal(
    (
      await db.query<{ status: string }>(
        "select status from lessons where id=$1",
        [id],
      )
    ).rows[0].status,
    "completed",
  );
});
test("PostgreSQL：單一快照遵守 RLS，完整返回所有表而非 1000 筆截斷", async () => {
  await db.query(
    "insert into students(name,user_id) select '資料量測試-'||n,$1 from generate_series(1,1001) n",
    [A],
  );
  const snapshot = await call("get_workspace", []);
  const result = snapshot.rows[0].result as {
    profile: { id: string };
    data: { payers: { id: string }[]; students: unknown[] };
  };
  assert.equal(result.profile.id, A);
  assert.equal(result.data.payers[0].id, payer);
  assert.equal(result.data.students.length, 1001);
  await actor(B);
  const other = await call("get_workspace", []);
  const isolated = other.rows[0].result as {
    profile: null;
    data: { payers: unknown[] };
  };
  assert.equal(isolated.profile, null);
  assert.equal(isolated.data.payers.length, 0);
});
beforeEach(async () => {
  await actor(A);
});
test("PostgreSQL：月結四堂 6400、部分收款 3000、尚未收 3400", async () => {
  const ids: string[] = [];
  for (let i = 0; i < 4; i++) {
    const id = randomUUID();
    ids.push(id);
    const p = base();
    p.starts_at = `2026-01-${String(5 + 7 * i).padStart(2, "0")}T06:00:00Z`;
    p.ends_at = `2026-01-${String(5 + 7 * i).padStart(2, "0")}T08:00:00Z`;
    await call("save_lesson", [id, p, [], null, false]);
  }
  const rs = await db.query<{ id: string; amount: number }>(
    "select id,amount::float8 from receivables where lesson_id=any($1)",
    [ids],
  );
  assert.equal(
    rs.rows.reduce((a, r) => a + r.amount, 0),
    640000,
  );
  const payment = randomUUID();
  await call("record_payment", [
    payment,
    payer,
    300000,
    "2026-01-30",
    "transfer",
    "",
    null,
    [
      { receivable_id: rs.rows[0].id, amount: 160000 },
      { receivable_id: rs.rows[1].id, amount: 140000 },
    ],
  ]);
  const out = await db
    .query<{ remaining: number }>(
      "select sum(amount-private.paid(id))::float8 remaining from receivables where lesson_id=any($1)",
      [ids],
    )
    .catch(async () => {
      await db.exec("reset role");
      return db.query<{ remaining: number }>(
        "select sum(amount-private.paid(id))::float8 remaining from receivables where lesson_id=any($1)",
        [ids],
      );
    });
  assert.equal(out.rows[0].remaining, 340000);
  await actor(A);
});
test("PostgreSQL：RLS 與跨帳號外鍵、RPC 禁止越權", async () => {
  const {
    rows: [l],
  } = await db.query<{ id: string }>("select id from lessons limit 1");
  await actor(B);
  assert.equal((await db.query("select * from lessons")).rows.length, 0);
  assert.equal(
    (
      await db.query("update payers set name=$1 where id=$2 returning id", [
        "他人",
        payer,
      ])
    ).rows.length,
    0,
  );
  await assert.rejects(
    db.query("insert into students(name,user_id) values('越權',$1)", [A]),
    /row-level security/,
  );
  await assert.rejects(
    call("save_lesson", [l.id, base(), [], 1, true]),
    /無存取權/,
  );
  await assert.rejects(
    call("save_lesson", [randomUUID(), base(), [], null, true]),
    /foreign key/,
  );
  await assert.rejects(
    db.query("delete from payers where id=$1", [payer]),
    /permission denied/,
  );
  await actor(A);
});
test("PostgreSQL：代收抽成、固定成本精確且不重複", async () => {
  const id = randomUUID();
  await call("save_lesson", [
    id,
    {
      ...base(),
      billing: "session",
      unit_price: 200000,
      commission_bps: 2000,
      rent: 30000,
      collection: "agency",
    },
    [],
    null,
    true,
  ]);
  const {
    rows: [l],
  } = await db.query<{ teacher_due: number; cash_cost: number }>(
    "select teacher_due::float8,cash_cost::float8 from lessons where id=$1",
    [id],
  );
  assert.equal(l.teacher_due, 160000);
  assert.equal(l.cash_cost, 30000);
  await assert.rejects(
    call("save_expense", [
      randomUUID(),
      {
        name: "重複場租",
        amount: 30000,
        incurred_on: "2026-01-05",
        category: "場地租金",
        lesson_id: id,
      },
    ]),
    /重複扣除/,
  );
});
test("PostgreSQL：交易失敗全部回滾、重試付款不重複", async () => {
  const {
    rows: [r],
  } = await db.query<{ id: string }>(
    "select id from receivables where amount>0 limit 1",
  );
  const id = randomUUID();
  await assert.rejects(
    call("record_payment", [
      id,
      payer,
      999999999,
      "2026-01-30",
      "cash",
      "",
      null,
      [{ receivable_id: r.id, amount: 999999999 }],
    ]),
  );
  assert.equal(
    (await db.query("select * from payments where id=$1", [id])).rows.length,
    0,
  );
  const valid = randomUUID();
  const args = [valid, payer, 10000, "2026-01-30", "cash", "", null, []];
  await call("record_payment", args);
  await call("record_payment", args);
  assert.equal(
    (await db.query("select * from payments where id=$1", [valid])).rows.length,
    1,
  );
  await call("refund_payment", [
    randomUUID(),
    valid,
    null,
    5000,
    "2026-02-01",
    "退還預付款",
  ]);
  await assert.rejects(
    call("refund_payment", [
      randomUUID(),
      valid,
      null,
      6000,
      "2026-02-01",
      "超額退款",
    ]),
    /可退餘額/,
  );
});
test("PostgreSQL：重複排課冪等、衝突保護與版本衝突", async () => {
  const request = randomUUID(),
    data = {
      ...base(),
      starts_at: "2027-02-01T11:00:00Z",
      ends_at: "2027-02-01T12:00:00Z",
      status: "scheduled",
    };
  await call("save_series", [request, data, [], [1], "2027-02-28", false]);
  await call("save_series", [request, data, [], [1], "2027-02-28", false]);
  const { rows } = await db.query<{ id: string }>(
    "select id from lessons where recurrence_id=$1",
    [request],
  );
  assert.equal(rows.length, 4);
  await assert.rejects(
    call("save_lesson", [randomUUID(), data, [], null, false]),
    /TIME_CONFLICT/,
  );
  await assert.rejects(
    call("save_lesson", [rows[0].id, data, [], 999, true]),
    /已更新/,
  );
});
test("PostgreSQL：帳單快照鎖定價格、作廢保留歷史", async () => {
  const lesson = randomUUID();
  const p = { ...base(), billing: "session", unit_price: 100000 };
  await call("save_lesson", [lesson, p, [], null, true]);
  const {
    rows: [r],
  } = await db.query<{ id: string }>(
    "select id from receivables where lesson_id=$1",
    [lesson],
  );
  const id = randomUUID();
  await call("create_invoice", [
    id,
    payer,
    "測試帳單",
    "2026-02-10",
    [r.id],
    null,
    "",
  ]);
  await assert.rejects(
    call("save_lesson", [lesson, { ...p, unit_price: 200000 }, [], 1, true]),
    /有效帳單/,
  );
  await call("void_record", ["invoices", id, "重開"]);
  await call("save_lesson", [
    lesson,
    { ...p, unit_price: 200000 },
    [],
    1,
    true,
  ]);
  assert.equal(
    (
      await db.query<{ amount: number }>(
        "select amount::float8 from invoice_items where invoice_id=$1",
        [id],
      )
    ).rows[0].amount,
    100000,
  );
});
test("PostgreSQL：Storage 只能讀取本人圖片，禁止匿名", async () => {
  await db.query(
    "insert into storage.objects(bucket_id,name) values('classflow-private',$1)",
    [A + "/qr/test.png"],
  );
  await actor(B);
  assert.equal(
    (await db.query("select * from storage.objects")).rows.length,
    0,
  );
  await assert.rejects(
    db.query(
      "insert into storage.objects(bucket_id,name) values('classflow-private',$1)",
      [A + "/qr/stolen.png"],
    ),
    /row-level security/,
  );
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("select * from lessons"), /permission denied/);
  await actor(A);
});

test("PostgreSQL：團體 8 人／實到 6 人，移除名單保留歷史且不再計費", async () => {
  const people: {
    student_id: string;
    attendance: string;
    billable: boolean;
  }[] = [];
  for (let i = 0; i < 8; i++) {
    const id = randomUUID();
    await db.query("insert into students(id,name) values($1,$2)", [
      id,
      `團體測試-${i}`,
    ]);
    people.push({
      student_id: id,
      attendance: i < 6 ? "present" : "absent",
      billable: true,
    });
  }
  const id = randomUUID(),
    payload = {
      ...base(),
      billing: "person",
      unit_price: 30000,
      headcount: 8,
      use_attendance: true,
    };
  await call("save_lesson", [id, payload, people, null, true]);
  assert.equal(
    (
      await db.query<{ amount: number }>(
        "select amount::float8 from receivables where lesson_id=$1",
        [id],
      )
    ).rows[0].amount,
    180000,
  );
  await call("save_lesson", [id, payload, people.slice(1), 1, true]);
  assert.equal(
    (
      await db.query<{ amount: number }>(
        "select amount::float8 from receivables where lesson_id=$1",
        [id],
      )
    ).rows[0].amount,
    150000,
  );
  assert.equal(
    (
      await db.query(
        "select * from lesson_attendees where lesson_id=$1 and archived",
        [id],
      )
    ).rows.length,
    1,
  );
  await db.query("update students set default_rate=900000 where id=$1", [
    people[1].student_id,
  ]);
  assert.equal(
    (
      await db.query<{ amount: number }>(
        "select amount::float8 from receivables where lesson_id=$1",
        [id],
      )
    ).rows[0].amount,
    150000,
  );
});
test("PostgreSQL：未來系列改期與取消為原子操作，保留較早單堂課程", async () => {
  const request = randomUUID(),
    payload = {
      ...base(),
      starts_at: "2027-06-02T11:00:00Z",
      ends_at: "2027-06-02T12:00:00Z",
      status: "scheduled",
    };
  await call("save_series", [request, payload, [], [3], "2027-06-30", false]);
  const { rows } = await db.query<{ id: string }>(
    "select id from lessons where recurrence_id=$1 order by starts_at",
    [request],
  );
  assert.equal(rows.length, 5);
  await call("update_future_lessons", [
    rows[1].id,
    {
      ...payload,
      starts_at: "2027-06-09T12:00:00Z",
      ends_at: "2027-06-09T13:00:00Z",
    },
    [],
    1,
    false,
  ]);
  assert.equal(
    (
      await db.query<{ starts_at: Date }>(
        "select starts_at from lessons where id=$1",
        [rows[1].id],
      )
    ).rows[0].starts_at.toISOString(),
    "2027-06-09T12:00:00.000Z",
  );
  await call("update_future_lessons", [
    rows[1].id,
    {
      ...payload,
      starts_at: "2027-06-09T12:00:00Z",
      ends_at: "2027-06-09T13:00:00Z",
      status: "cancelled",
    },
    [],
    2,
    true,
  ]);
  assert.equal(
    (
      await db.query(
        "select * from lessons where recurrence_id=$1 and status=$2",
        [request, "cancelled"],
      )
    ).rows.length,
    4,
  );
  assert.equal(
    (
      await db.query(
        "select * from lessons where recurrence_id=$1 and status=$2",
        [request, "scheduled"],
      )
    ).rows.length,
    1,
  );
});
test("PostgreSQL：取消費、已收退款與付款人修改保護", async () => {
  const id = randomUUID(),
    payload = {
      ...base(),
      billing: "session",
      unit_price: 100000,
      rent: 10000,
    };
  await call("save_lesson", [id, payload, [], null, true]);
  const {
    rows: [r],
  } = await db.query<{ id: string }>(
    "select id from receivables where lesson_id=$1",
    [id],
  );
  const p = randomUUID();
  await call("record_payment", [
    p,
    payer,
    60000,
    "2026-02-01",
    "cash",
    "",
    null,
    [{ receivable_id: r.id, amount: 60000 }],
  ]);
  const other = randomUUID();
  await db.query(
    "insert into payers(id,name,kind) values($1,'另一付款人','person')",
    [other],
  );
  await assert.rejects(
    call("save_lesson", [id, { ...payload, payer_id: other }, [], 1, true]),
    /付款分配/,
  );
  await assert.rejects(
    call("save_lesson", [
      id,
      { ...payload, status: "cancelled", cancellation_fee: 20000 },
      [],
      1,
      true,
    ]),
    /小於已收款/,
  );
  const {
    rows: [a],
  } = await db.query<{ id: string }>(
    "select id from payment_allocations where payment_id=$1",
    [p],
  );
  await call("refund_payment", [
    randomUUID(),
    p,
    a.id,
    40000,
    "2026-02-02",
    "取消課程退差額",
  ]);
  await call("save_lesson", [
    id,
    { ...payload, status: "cancelled", cancellation_fee: 20000 },
    [],
    1,
    true,
  ]);
  const {
    rows: [result],
  } = await db.query<{ amount: number; recognized_on: Date }>(
    "select amount::float8,recognized_on from receivables where lesson_id=$1",
    [id],
  );
  assert.equal(result.amount, 20000);
  assert.ok(result.recognized_on);
  assert.equal(
    (
      await db.query(
        "select * from expenses where lesson_id=$1 and voided_at is null",
        [id],
      )
    ).rows.length,
    0,
  );
});
test("PostgreSQL：可分配預收款不新增付款，超額分配回滾", async () => {
  const id = randomUUID(),
    p = randomUUID();
  await call("save_lesson", [
    id,
    { ...base(), billing: "session", unit_price: 20000 },
    [],
    null,
    true,
  ]);
  const {
    rows: [r],
  } = await db.query<{ id: string }>(
    "select id from receivables where lesson_id=$1",
    [id],
  );
  await call("record_payment", [
    p,
    payer,
    30000,
    "2026-02-01",
    "transfer",
    "",
    null,
    [],
  ]);
  await call("allocate_credit", [p, [{ receivable_id: r.id, amount: 15000 }]]);
  await assert.rejects(
    call("allocate_credit", [p, [{ receivable_id: r.id, amount: 6000 }]]),
    /未收金額/,
  );
  await call("allocate_credit", [p, [{ receivable_id: r.id, amount: 5000 }]]);
  assert.equal(
    (await db.query("select * from payments where id=$1", [p])).rows.length,
    1,
  );
  assert.equal(
    (
      await db.query<{ total: number }>(
        "select sum(amount)::float8 total from payment_allocations where payment_id=$1",
        [p],
      )
    ).rows[0].total,
    20000,
  );
});
test("PostgreSQL：學生與付款人關聯一起儲存，越權關聯全部回滾", async () => {
  const id = randomUUID(),
    payload = { name: "關聯測試", default_rate: 100000, archived: false };
  await call("save_student", [id, payload, [payer]]);
  assert.equal(
    (await db.query("select * from student_payers where student_id=$1", [id]))
      .rows.length,
    1,
  );
  await call("save_student", [id, payload, []]);
  assert.equal(
    (await db.query("select * from student_payers where student_id=$1", [id]))
      .rows.length,
    0,
  );
  await actor(B);
  const other = randomUUID();
  await db.query(
    "insert into payers(id,name,kind) values($1,'他帳付款人','person')",
    [other],
  );
  await actor(A);
  const denied = randomUUID();
  await assert.rejects(
    call("save_student", [denied, payload, [other]]),
    /foreign key/,
  );
  assert.equal(
    (await db.query("select * from students where id=$1", [denied])).rows
      .length,
    0,
  );
});

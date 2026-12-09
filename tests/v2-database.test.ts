import { before, after, test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
const db = new PGlite(),
  A = randomUUID(),
  B = randomUUID();
async function actor(id: string) {
  await db.exec(
    `reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`,
  );
}
async function call(name: string, args: unknown[]) {
  return (
    await db.query<{ result: unknown }>(
      `select public.${name}(${args.map((_, i) => `$${i + 1}`).join(",")}) result`,
      args,
    )
  ).rows[0].result;
}
before(async () => {
  await db.exec(
    `create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; create schema storage; create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]); create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text); alter table storage.objects enable row level security; create function storage.foldername(text) returns text[] language sql immutable as $$ select string_to_array($1,'/') $$; grant usage on schema public,auth,storage to authenticated,anon; grant select,insert on storage.objects to authenticated;`,
  );
  for (const file of (
    await readdir(new URL("../supabase/migrations/", import.meta.url))
  )
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await db.exec(
      await readFile(
        new URL("../supabase/migrations/" + file, import.meta.url),
        "utf8",
      ),
    );
  await db.query("insert into auth.users values($1),($2)", [A, B]);
  await actor(A);
  await db.query("insert into profiles(id,name) values($1,'測試老師')", [A]);
  await actor(B);
  await db.query("insert into profiles(id,name) values($1,'其他帳號')", [B]);
  await actor(A);
});
after(() => db.close());
const base = () => ({
  name: "測試器械課",
  category: "器械",
  course_kind: "equipment",
  kind: "group",
  venue_id: null,
  payer_id: null,
  organization_id: null,
  temporary_client: "",
  starts_at: "2026-01-20T01:00:00Z",
  ends_at: "2026-01-20T02:00:00Z",
  status: "scheduled",
  billing: "session",
  unit_price: 50000,
  headcount: 1,
  use_attendance: false,
  collection: "self",
  rent: 0,
  commission_bps: 0,
  other_cost: 0,
  cancellation_fee: 0,
  waived: false,
  notes: "",
  payment_status: "unpaid",
  settlement_type: "prepaid",
  due_date: "2026-01-15",
  reminder_date: "2026-01-12",
});
async function venue(extra: Record<string, unknown> = {}) {
  const id = randomUUID();
  await call("save_venue", [
    id,
    {
      name: "測試場地 " + id.slice(0, 6),
      kind: "community",
      color: "#21876f",
      default_session_rate: 50000,
      ...extra,
    },
  ]);
  return (
    await db.query<{ id: string; payer_id: string; color: string }>(
      "select id,payer_id,color from venues where id=$1",
      [id],
    )
  ).rows[0];
}
test("V2 PostgreSQL：無付款人的場地自動建立付款人，跨帳號資料隔離與預設目錄", async () => {
  const v = await venue();
  assert.ok(v.payer_id);
  assert.equal((await db.query("select id from class_types")).rows.length, 6);
  await actor(B);
  assert.equal(
    (await db.query("select id from venues where id=$1", [v.id])).rows.length,
    0,
  );
  await assert.rejects(
    call("save_venue", [v.id, { name: "越權修改" }]),
    /無存取權/,
  );
  await actor(A);
});
test("V2 PostgreSQL：儲存預付課程與收款為同一交易；重試不重複入帳，完成也不增加實收", async () => {
  const v = await venue(),
    id = randomUUID(),
    req = randomUUID(),
    payment = randomUUID(),
    payload = { ...base(), venue_id: v.id, payment_status: "paid" };
  const args = [
    req,
    id,
    payload,
    [],
    null,
    true,
    payment,
    "2026-01-15",
    "transfer",
  ];
  await call("save_course", args);
  await call("save_course", args);
  const r = (
    await db.query<{
      status: string;
      payer_id: string;
      due_date: Date;
      amount: number;
    }>(
      "select l.status,l.payer_id,l.due_date,r.amount::float8 from lessons l join receivables r on r.lesson_id=l.id where l.id=$1",
      [id],
    )
  ).rows[0];
  assert.equal(r.status, "scheduled");
  assert.equal(r.payer_id, v.payer_id);
  assert.equal(r.amount, 50000);
  assert.equal(
    (await db.query("select id from payments where id=$1", [payment])).rows
      .length,
    1,
  );
  await call("save_course", [
    randomUUID(),
    id,
    { ...payload, status: "completed" },
    [],
    1,
    true,
    randomUUID(),
    "2026-01-20",
    "transfer",
  ]);
  assert.equal(
    (await db.query("select id from payments where id=$1", [payment])).rows
      .length,
    1,
  );
  assert.equal(
    (
      await db.query<{ sum: number }>(
        "select sum(amount)::float8 sum from payment_allocations where receivable_id=(select id from receivables where lesson_id=$1)",
        [id],
      )
    ).rows[0].sum,
    50000,
  );
});
test("V2 PostgreSQL：收款日期錯誤會將課程及收款一起回滾", async () => {
  const v = await venue(),
    id = randomUUID();
  await assert.rejects(
    call("save_course", [
      randomUUID(),
      id,
      { ...base(), venue_id: v.id, payment_status: "paid" },
      [],
      null,
      true,
      randomUUID(),
      "2999-01-01",
      "cash",
    ]),
    /日期/,
  );
  assert.equal(
    (await db.query("select id from lessons where id=$1", [id])).rows.length,
    0,
  );
});
test("V2 PostgreSQL：月結跨年與二月不存在日期，保留自訂顏色與場地預設的繼承", async () => {
  const v = await venue({ default_settlement: "monthly", monthly_day: 5 }),
    id = randomUUID();
  const info = {
    ...base(),
    venue_id: v.id,
    settlement_type: "monthly",
    starts_at: "2026-12-10T01:00:00Z",
    ends_at: "2026-12-10T02:00:00Z",
    due_date: null,
    reminder_date: null,
    color: "#8454c5",
  };
  await call("save_course", [randomUUID(), id, info, [], null, true]);
  const due = (
    await db.query<{ due: string; remind: string; color: string }>(
      "select due_date::text due,reminder_date::text remind,color from lessons where id=$1",
      [id],
    )
  ).rows[0];
  assert.deepEqual(due, {
    due: "2027-01-05",
    remind: "2027-01-02",
    color: "#8454c5",
  });
  const other = randomUUID();
  await call("save_course", [
    randomUUID(),
    other,
    {
      ...info,
      starts_at: "2027-01-10T01:00:00Z",
      ends_at: "2027-01-10T02:00:00Z",
      monthly_day: 30,
      color: null,
    },
    [],
    null,
    true,
  ]);
  assert.equal(
    (
      await db.query<{ due: string }>(
        "select due_date::text due from lessons where id=$1",
        [other],
      )
    ).rows[0].due,
    "2027-02-28",
  );
});
test("V2 PostgreSQL：已收款取消或調低費用必須先退款，原收款與退款紀錄保留", async () => {
  const v = await venue(),
    id = randomUUID(),
    payment = randomUUID(),
    payload = { ...base(), venue_id: v.id, payment_status: "paid" };
  await call("save_course", [
    randomUUID(),
    id,
    payload,
    [],
    null,
    true,
    payment,
    "2026-01-15",
    "cash",
  ]);
  await assert.rejects(
    call("save_course", [
      randomUUID(),
      id,
      { ...payload, status: "cancelled" },
      [],
      1,
      true,
    ]),
    /退款/,
  );
  const allocation = (
    await db.query<{ id: string }>(
      "select id from payment_allocations where payment_id=$1",
      [payment],
    )
  ).rows[0];
  await call("refund_payment", [
    randomUUID(),
    payment,
    allocation.id,
    50000,
    "2026-01-20",
    "課程取消",
  ]);
  await call("save_course", [
    randomUUID(),
    id,
    { ...payload, status: "cancelled", payment_status: "unpaid" },
    [],
    1,
    true,
  ]);
  assert.equal(
    (await db.query("select id from payments where id=$1", [payment])).rows
      .length,
    1,
  );
  assert.equal(
    (await db.query("select id from refunds where payment_id=$1", [payment]))
      .rows.length,
    1,
  );
});

test("V2 PostgreSQL：十堂月結共5000，一次收款只新增一筆，帳單包含十堂且保持快照", async () => {
  await actor(A);
  const v = await venue({ default_settlement: "monthly", monthly_day: 5 }),
    ids: string[] = [];
  for (let i = 1; i <= 10; i++) {
    const id = randomUUID();
    ids.push(id);
    await call("save_course", [
      randomUUID(),
      id,
      {
        ...base(),
        venue_id: v.id,
        starts_at: `2025-12-${String(i).padStart(2, "0")}T01:00:00Z`,
        ends_at: `2025-12-${String(i).padStart(2, "0")}T02:00:00Z`,
        settlement_type: "monthly",
        due_date: null,
        reminder_date: null,
      },
      [],
      null,
      true,
    ]);
  }
  const rows = (
    await db.query<{ id: string; amount: number; due: string }>(
      "select r.id,r.amount::float8,l.due_date::text due from receivables r join lessons l on l.id=r.lesson_id where l.id=any($1::uuid[])",
      [ids],
    )
  ).rows;
  assert.equal(rows.length, 10);
  assert.equal(
    rows.reduce((s, r) => s + r.amount, 0),
    500000,
  );
  assert.ok(rows.every((r) => r.due === "2026-01-05"));
  const invoice = randomUUID();
  await call("create_invoice", [
    invoice,
    v.payer_id,
    "測試月結",
    "2026-01-05",
    rows.map((r) => r.id),
    null,
    "",
  ]);
  const payment = randomUUID(),
    args = [
      payment,
      v.payer_id,
      500000,
      "2026-01-05",
      "transfer",
      "整月收款",
      null,
      rows.map((r) => ({ receivable_id: r.id, amount: r.amount })),
    ];
  await call("record_payment", args);
  await call("record_payment", args);
  assert.equal(
    (await db.query("select id from payments where id=$1", [payment])).rows
      .length,
    1,
  );
  assert.equal(
    (
      await db.query("select id from invoice_items where invoice_id=$1", [
        invoice,
      ])
    ).rows.length,
    10,
  );
  await call("save_venue", [
    v.id,
    {
      name: "新的場地名稱",
      kind: "center",
      default_session_rate: 90000,
      color: "#c34866",
    },
  ]);
  assert.equal(
    (
      await db.query<{ total: number }>(
        "select total::float8 from invoices where id=$1",
        [invoice],
      )
    ).rows[0].total,
    500000,
  );
  assert.ok(
    (
      await db.query<{ unit_price: number }>(
        "select unit_price::float8 from lessons where id=any($1::uuid[])",
        [ids],
      )
    ).rows.every((l) => l.unit_price === 50000),
  );
});
test("V2 PostgreSQL：鐘點費1.5小時為900、人數計費8人為1600；歷史單位鐘點費不改寫", async () => {
  await actor(A);
  const v = await venue();
  for (const [billing, unit, heads, end, expected] of [
    ["hourly", 60000, 1, "02:30", 90000],
    ["person", 20000, 8, "02:00", 160000],
  ] as const) {
    const id = randomUUID();
    await call("save_course", [
      randomUUID(),
      id,
      {
        ...base(),
        venue_id: v.id,
        billing,
        unit_price: unit,
        headcount: heads,
        ends_at: `2026-01-20T${end}:00Z`,
      },
      [],
      null,
      true,
    ]);
    assert.equal(
      (
        await db.query<{ amount: number }>(
          "select amount::float8 from receivables where lesson_id=$1",
          [id],
        )
      ).rows[0].amount,
      expected,
    );
  }
  const id = randomUUID(),
    legacy = {
      ...base(),
      payer_id: v.payer_id,
      temporary_client: "舊資料",
      billing: "organization",
      unit_price: 80000,
    };
  await call("save_lesson", [id, legacy, [], null, true]);
  await call("save_course", [
    randomUUID(),
    id,
    { ...legacy, color: "#c47524" },
    [],
    1,
    true,
  ]);
  assert.equal(
    (
      await db.query<{ amount: number }>(
        "select amount::float8 from receivables where lesson_id=$1",
        [id],
      )
    ).rows[0].amount,
    80000,
  );
});
test("V2 PostgreSQL：重複預收課程與整批改期保持逐堂期限，一次收款且重放不重複", async () => {
  await actor(A);
  const v = await venue(),
    id = randomUUID(),
    request = randomUUID(),
    payment = randomUUID();
  const info = { ...base(), venue_id: v.id, payment_status: "paid" };
  const args = [
    request,
    id,
    info,
    [],
    null,
    true,
    payment,
    "2026-01-15",
    "transfer",
    [2],
    "2026-02-03",
    "repeat",
  ];
  await call("save_course", args);
  await call("save_course", args);
  const rows = (
    await db.query<{ id: string; due: string; version: number }>(
      "select id,due_date::text due,version from lessons where recurrence_id=$1 order by starts_at",
      [request],
    )
  ).rows;
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => r.due),
    ["2026-01-15", "2026-01-22", "2026-01-29"],
  );
  assert.equal(
    (
      await db.query<{ amount: number }>(
        "select amount::float8 from payments where id=$1",
        [payment],
      )
    ).rows[0].amount,
    150000,
  );
  await assert.rejects(
    call("save_course", [
      request,
      id,
      { ...info, notes: "different" },
      [],
      null,
      true,
      payment,
      "2026-01-15",
      "transfer",
      [2],
      "2026-02-03",
      "repeat",
    ]),
    /已儲存/,
  );
  const editRequest = randomUUID();
  const edit = {
    ...info,
    starts_at: "2026-01-21T01:00:00Z",
    ends_at: "2026-01-21T02:00:00Z",
    due_days: 5,
  };
  const future = [
    editRequest,
    id,
    edit,
    [],
    rows[0].version,
    true,
    null,
    null,
    "transfer",
    null,
    null,
    "future",
  ];
  await call("save_course", future);
  await call("save_course", future);
  assert.deepEqual(
    (
      await db.query<{ due: string }>(
        "select due_date::text due from lessons where recurrence_id=$1 order by starts_at",
        [request],
      )
    ).rows.map((r) => r.due),
    ["2026-01-16", "2026-01-23", "2026-01-30"],
  );
  assert.equal(
    (await db.query("select id from payments where id=$1", [payment])).rows
      .length,
    1,
  );
});

test("V2 PostgreSQL：已完成預收課程的未來系列可獨立保留未收，已收的目標不能清除", async () => {
  await actor(A);
  const v = await venue(),
    id = randomUUID(),
    req = randomUUID();
  const info = { ...base(), venue_id: v.id };
  await call("save_course", [
    req,
    id,
    info,
    [],
    null,
    true,
    null,
    null,
    "transfer",
    [2],
    "2026-01-27",
    "repeat",
  ]);
  await call("save_course", [
    randomUUID(),
    id,
    { ...info, payment_status: "paid" },
    [],
    1,
    true,
    randomUUID(),
    "2026-01-15",
    "transfer",
  ]);
  const anchor = (
    await db.query<{ version: number }>(
      "select version from lessons where id=$1",
      [id],
    )
  ).rows[0];
  await call("save_lesson", [
    id,
    {
      ...info,
      status: "completed",
      payer_id: v.payer_id,
      temporary_client: "測試",
    },
    [],
    anchor.version,
    true,
  ]);
  const current = (
    await db.query<{ version: number }>(
      "select version from lessons where id=$1",
      [id],
    )
  ).rows[0];
  await call("save_course", [
    randomUUID(),
    id,
    { ...info, name: "未來未收課程" },
    [],
    current.version,
    true,
    null,
    null,
    "transfer",
    null,
    null,
    "future",
  ]);
  const future = (
    await db.query<{ id: string; version: number; name: string }>(
      "select id,version,name from lessons where recurrence_id=$1 and status='scheduled'",
      [req],
    )
  ).rows[0];
  assert.equal(future.name, "未來未收課程");
  const futureInfo = { ...info, starts_at:"2026-01-27T01:00:00Z", ends_at:"2026-01-27T02:00:00Z" };
  await call("save_course", [
    randomUUID(),
    future.id,
    { ...futureInfo, payment_status: "paid" },
    [],
    future.version,
    true,
    randomUUID(),
    "2026-01-15",
    "transfer",
  ]);
  const latest = (
    await db.query<{ version: number }>(
      "select version from lessons where id=$1",
      [future.id],
    )
  ).rows[0];
  await assert.rejects(
    call("save_course", [
      randomUUID(),
      future.id,
      futureInfo,
      [],
      latest.version,
      true,
      null,
      null,
      "transfer",
      null,
      null,
      "future",
    ]),
    /已有收款/,
  );
});

test("V2 PostgreSQL：預收分配請求冪等，重複回應不重複分配，操作紀錄不能直接偽造", async () => {
  await actor(A);
  const v = await venue(),
    id = randomUUID(),
    p = randomUUID(),
    request = randomUUID();
  await call("save_course", [
    randomUUID(),
    id,
    { ...base(), venue_id: v.id },
    [],
    null,
    true,
  ]);
  const r = (
    await db.query<{ id: string }>(
      "select id from receivables where lesson_id=$1",
      [id],
    )
  ).rows[0];
  await call("record_payment", [
    p,
    v.payer_id,
    100000,
    "2026-01-15",
    "cash",
    "預收",
    null,
    [],
  ]);
  const args = [request, p, [{ receivable_id: r.id, amount: 20000 }]];
  await call("allocate_credit_v2", args);
  await call("allocate_credit_v2", args);
  assert.equal(
    (
      await db.query("select id from payment_allocations where payment_id=$1", [
        p,
      ])
    ).rows.length,
    1,
  );
  await assert.rejects(
    db.query(
      "insert into operation_requests(id,operation,payload_hash,result) values($1,'fake','x','{}')",
      [randomUUID()],
    ),
    /permission denied/,
  );
  await actor(B);
  await assert.rejects(
    call("allocate_credit_v2", [
      randomUUID(),
      p,
      [{ receivable_id: r.id, amount: 1 }],
    ]),
    /no rows|無存取權/,
  );
  await actor(A);
});

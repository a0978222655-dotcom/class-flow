"use client";
import { useState } from "react";
import {
  Plus,
  Download,
  Banknote,
  Wallet,
  Clock3,
  TrendingUp,
} from "lucide-react";
import type { Expense } from "@/lib/types";
import { report, csv, download, allocated } from "@/lib/finance";
import { cents, decimal, money, sum } from "@/lib/money";
import { localDate, rangeFor, today } from "@/lib/dates";
import { useApp, rpc } from "./provider";
import { Button, Field, Modal, PageTitle, Metric, Empty, Badge } from "./ui";
import { CashChart, DistributionChart } from "./charts";
import { VoidDialog } from "./payments";
export function ExpenseForm({
  expense,
  onClose,
}: {
  expense?: Expense;
  onClose: () => void;
}) {
  const { data, busy, run, notify } = useApp();
  const [id] = useState(() => expense?.id ?? crypto.randomUUID());
  return (
    <Modal title={expense ? "編輯支出" : "記錄一筆支出"} onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          try {
            const payload = {
              name: String(f.get("name")).trim(),
              amount: cents(String(f.get("amount"))),
              incurred_on: f.get("date"),
              category: f.get("category"),
              venue_id: f.get("venue_id") || null,
              lesson_id: f.get("lesson_id") || null,
              notes: f.get("notes"),
            };
            const ok = await run(
              () => rpc("save_expense", { p_id: id, p_data: payload }),
              "支出已記錄",
            );
            if (ok) onClose();
          } catch (e) {
            notify(e instanceof Error ? e.message : "請確認支出資料", true);
          }
        }}
      >
        <div className="form-grid">
          <Field label="支出名稱 *">
            <input
              name="name"
              defaultValue={expense?.name}
              required
              maxLength={100}
            />
          </Field>
          <Field label="金額（NT$）*">
            <input
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={expense ? decimal(expense.amount) : ""}
              required
            />
          </Field>
          <Field label="發生日期 *">
            <input
              name="date"
              type="date"
              defaultValue={expense?.incurred_on ?? today()}
              required
            />
          </Field>
          <Field label="支出類別">
            <select
              name="category"
              defaultValue={expense?.category ?? "交通費"}
            >
              {[
                "交通費",
                "場地租金",
                "教材費",
                "器材費",
                "工作室抽成",
                "其他",
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
          <Field label="相關場地">
            <select name="venue_id" defaultValue={expense?.venue_id ?? ""}>
              <option value="">未指定</option>
              {data.venues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="相關課程">
            <select name="lesson_id" defaultValue={expense?.lesson_id ?? ""}>
              <option value="">未指定</option>
              {data.lessons.map((l) => (
                <option key={l.id} value={l.id}>
                  {localDate(l.starts_at)} · {l.name}
                </option>
              ))}
            </select>
          </Field>
          <div className="span-2">
            <Field label="備註">
              <textarea
                name="notes"
                maxLength={4000}
                defaultValue={expense?.notes}
              />
            </Field>
          </div>
        </div>
        <p className="notice-muted" style={{ marginTop: 15 }}>
          已在課程填寫的場租、抽成與其他成本，完成課程後會自動入帳。請勿再手動新增相同成本。
        </p>
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button type="submit" busy={busy}>
            儲存支出
          </Button>
        </div>
      </form>
    </Modal>
  );
}
export function monthlySeries(
  data: Parameters<typeof report>[0],
  to: string,
  venue = "",
) {
  const end = new Date(to + "T12:00:00");
  return Array.from({ length: 6 }, (_, i) => {
    const start = new Date(end.getFullYear(), end.getMonth() - 5 + i, 1),
      finish = new Date(start.getFullYear(), start.getMonth() + 1, 0),
      fmt = (d: Date) =>
        `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const r = report(data, fmt(start), fmt(finish), venue);
    return {
      name: `${start.getMonth() + 1} 月`,
      receipts: r.receipts,
      costs: r.costs,
      earned: r.earned,
    };
  });
}
export function ReportsPage() {
  const { data } = useApp();
  const [from, setFrom] = useState(rangeFor("month")[0]),
    [to, setTo] = useState(rangeFor("month")[1]),
    [preset, setPreset] = useState("month"),
    [venue, setVenue] = useState(""),
    [tab, setTab] = useState("overview"),
    [editing, setEditing] = useState<Expense | "new" | null>(null),
    [voiding, setVoiding] = useState<string | null>(null),
    [exportKind, setExportKind] = useState("lessons");
  const r = report(data, from, to, venue),
    expenses = data.expenses
      .filter(
        (e) =>
          e.incurred_on >= from &&
          e.incurred_on <= to &&
          (!venue || e.venue_id === venue),
      )
      .sort((a, b) => b.incurred_on.localeCompare(a.incurred_on));
  const venues = [
    ...data.venues.map((v) => ({ id: v.id, name: v.name })),
    { id: "__none", name: "未指定場地" },
  ].filter((v) => !venue || v.id === venue);
  const recognized = data.receivables.filter(
    (r) =>
      r.recognized_on &&
      r.recognized_on >= from &&
      r.recognized_on <= to &&
      data.lessons.some(
        (l) => l.id === r.lesson_id && (!venue || l.venue_id === venue),
      ),
  );
  const categories = Array.from(
    new Set(data.lessons.map((l) => l.category || "未分類")),
  ).map((name) => ({
    name,
    value: sum(
      recognized
        .filter((r) =>
          data.lessons.some(
            (l) => l.id === r.lesson_id && (l.category || "未分類") === name,
          ),
        )
        .map((r) => r.amount),
    ),
  }));
  const exportData = () => {
    let text = "";
    if (exportKind === "lessons")
      text = csv(
        [
          "課程名稱",
          "開始時間（台北）",
          "結束時間（台北）",
          "場地",
          "狀態",
          "對外收費（元）",
          "老師應收（元）",
          "成本（元）",
        ],
        data.lessons
          .filter(
            (l) =>
              localDate(l.starts_at) >= from &&
              localDate(l.starts_at) <= to &&
              (!venue || l.venue_id === venue),
          )
          .map((l) => [
            l.name,
            new Date(l.starts_at).toLocaleString("sv-SE", {
              timeZone: "Asia/Taipei",
            }),
            new Date(l.ends_at).toLocaleString("sv-SE", {
              timeZone: "Asia/Taipei",
            }),
            data.venues.find((v) => v.id === l.venue_id)?.name ?? "",
            l.status,
            decimal(l.gross),
            decimal(l.teacher_due),
            decimal(l.cash_cost),
          ]),
      );
    if (exportKind === "payments")
      text = csv(
        ["收款ID", "付款人", "日期", "金額（元）", "方式", "狀態", "備註"],
        data.payments
          .filter(
            (p) =>
              p.paid_on >= from &&
              p.paid_on <= to &&
              (!venue ||
                data.payment_allocations.some(
                  (a) =>
                    a.payment_id === p.id &&
                    data.receivables.some(
                      (r) =>
                        r.id === a.receivable_id &&
                        data.lessons.some(
                          (l) => l.id === r.lesson_id && l.venue_id === venue,
                        ),
                    ),
                )),
          )
          .map((p) => [
            p.id,
            data.payers.find((x) => x.id === p.payer_id)?.name ?? "",
            p.paid_on,
            decimal(p.amount),
            p.method,
            p.voided_at ? "作廢" : "有效",
            p.notes,
          ]),
      );
    if (exportKind === "expenses")
      text = csv(
        [
          "名稱",
          "發生日期",
          "類別",
          "金額（元）",
          "場地",
          "來源",
          "狀態",
          "備註",
        ],
        expenses.map((e) => [
          e.name,
          e.incurred_on,
          e.category,
          decimal(e.amount),
          data.venues.find((v) => v.id === e.venue_id)?.name ?? "",
          e.auto_generated ? "課程自動成本" : "手動",
          e.voided_at ? "作廢" : "有效",
          e.notes,
        ]),
      );
    if (exportKind === "refunds")
      text = csv(
        ["收款ID", "退款日期", "金額（元）", "原因"],
        data.refunds
          .filter(
            (f) =>
              f.refunded_on >= from &&
              f.refunded_on <= to &&
              (!venue ||
                data.payment_allocations.some(
                  (a) =>
                    a.id === f.allocation_id &&
                    data.receivables.some(
                      (r) =>
                        r.id === a.receivable_id &&
                        data.lessons.some(
                          (l) => l.id === r.lesson_id && l.venue_id === venue,
                        ),
                    ),
                )),
          )
          .map((f) => [
            f.payment_id,
            f.refunded_on,
            decimal(f.amount),
            f.reason,
          ]),
      );
    download(
      `ClassFlow-${exportKind}-${from}-${to}.csv`,
      new Blob([text], { type: "text/csv;charset=utf-8" }),
    );
  };
  return (
    <>
      <PageTitle
        eyebrow="FINANCIAL INSIGHTS"
        title="財務報表"
        description="看懂每一份投入，讓教學事業走得更穩。"
      >
        <Button onClick={() => setEditing("new")}>
          <Plus size={17} />
          新增支出
        </Button>
      </PageTitle>
      <div className="toolbar">
        <select
          aria-label="日期區間"
          value={preset}
          onChange={(e) => {
            setPreset(e.target.value);
            if (e.target.value !== "custom") {
              const range = rangeFor(e.target.value);
              setFrom(range[0]);
              setTo(range[1]);
            }
          }}
        >
          <option value="today">今日</option>
          <option value="week">本週</option>
          <option value="month">本月</option>
          <option value="last">上個月</option>
          <option value="year">本年度</option>
          <option value="custom">自訂區間</option>
        </select>
        <input
          type="date"
          aria-label="起始日期"
          value={from}
          max={to}
          onChange={(e) => {
            setFrom(e.target.value);
            setPreset("custom");
          }}
        />
        <span className="muted">至</span>
        <input
          type="date"
          aria-label="結束日期"
          value={to}
          min={from}
          onChange={(e) => {
            setTo(e.target.value);
            setPreset("custom");
          }}
        />
        <select
          aria-label="場地篩選"
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
        >
          <option value="">所有場地</option>
          {data.venues.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>
      </div>
      <div className="metrics">
        <Metric
          label="已完成課程應收"
          value={money(r.earned)}
          detail="依完成日期及已產生取消費統計"
          icon={<Banknote size={18} />}
        />
        <Metric
          label={venue ? "已分配實收" : "實際收款"}
          value={money(r.receipts)}
          detail="依付款日期，扣除期間內退款"
          icon={<Wallet size={18} />}
          tone="green"
        />
        <Metric
          label="截至期末尚未收款"
          value={money(r.outstanding)}
          detail="包括之前期間已產生而尚欠的款項"
          icon={<Clock3 size={18} />}
          tone="orange"
        />
        <Metric
          label="實收減支出"
          value={money(r.net)}
          detail={`期間支出 ${money(r.costs)}`}
          icon={<TrendingUp size={18} />}
          tone="purple"
        />
      </div>
      <div className="panel" style={{ marginBottom: 24 }}>
        <div className="summary-strip">
          <span>
            完成課程<strong>{r.count} 堂</strong>
          </span>
          <span>
            授課時數<strong>{r.hours.toFixed(1)} 小時</strong>
          </span>
          <span>
            平均每堂<strong>{money(r.average)}</strong>
          </span>
          <span>
            平均授課時薪<strong>{money(r.hourly)}</strong>
          </span>
          <span>
            預收及未分配<strong>{money(r.advances)}</strong>
          </span>
        </div>
        <div className="panel-body notice-muted">
          應收以完成課程與取消費入帳日計算；實收以付款日計算；預收款不當作已完成課程收入。成本包含完成課程自動場租、老師自行收款的抽成與手動支出。工作室代收已扣除的抽成不再列入現金支出。
          {venue &&
            "場地實收僅統計已分配到該場地課程的款項，未分配預收款仍保留於整體報表。"}
        </div>
      </div>
      <div className="tabs">
        <button
          className={tab === "overview" ? "active" : ""}
          onClick={() => setTab("overview")}
        >
          收益分析
        </button>
        <button
          className={tab === "expenses" ? "active" : ""}
          onClick={() => setTab("expenses")}
        >
          支出明細
        </button>
        <button
          className={tab === "export" ? "active" : ""}
          onClick={() => setTab("export")}
        >
          資料匯出
        </button>
      </div>
      {tab === "overview" && (
        <>
          <div className="report-charts">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>每月收入與支出</h2>
                  <p>截至所選結束月份的近六個月</p>
                </div>
              </div>
              <CashChart values={monthlySeries(data, to, venue)} />
            </section>
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>依課程種類收入</h2>
                  <p>所選日期區間的已產生應收</p>
                </div>
              </div>
              <DistributionChart values={categories} />
            </section>
          </div>
          <div className="report-charts">
            <section className="panel">
              <div className="panel-header">
                <div>
                  <h2>場地收益</h2>
                  <p>點擊場地篩選與檢視相關帳目</p>
                </div>
              </div>
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>場地</th>
                      <th className="right">應收</th>
                      <th className="right">成本</th>
                      <th className="right">扣成本後</th>
                    </tr>
                  </thead>
                  <tbody>
                    {venues.map((v) => {
                      const ids = new Set(
                        data.lessons
                          .filter((l) =>
                            v.id === "__none"
                              ? !l.venue_id
                              : l.venue_id === v.id,
                          )
                          .map((l) => l.id),
                      );
                      const due = sum(
                          recognized
                            .filter((r) => ids.has(r.lesson_id))
                            .map((r) => r.amount),
                        ),
                        cost = sum(
                          expenses
                            .filter(
                              (e) =>
                                !e.voided_at &&
                                (v.id === "__none"
                                  ? !e.venue_id
                                  : e.venue_id === v.id),
                            )
                            .map((e) => e.amount),
                        );
                      return (
                        <tr key={v.id}>
                          <td>
                            <button
                              className="text-btn"
                              onClick={() =>
                                v.id !== "__none" && setVenue(v.id)
                              }
                            >
                              {v.name}
                            </button>
                          </td>
                          <td className="amount">{money(due)}</td>
                          <td className="amount">{money(cost)}</td>
                          <td className="amount">{money(due - cost)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="panel">
              <div className="panel-header">
                <h2>已產生未收款分布</h2>
              </div>
              <DistributionChart
                values={venues.map((v) => ({
                  name: v.name,
                  value: sum(
                    data.receivables
                      .filter(
                        (r) =>
                          r.recognized_on &&
                          r.recognized_on <= to &&
                          data.lessons.some(
                            (l) =>
                              l.id === r.lesson_id &&
                              (v.id === "__none"
                                ? !l.venue_id
                                : l.venue_id === v.id),
                          ),
                      )
                      .map((r) =>
                        Math.max(0, r.amount - allocated(data, r.id, to)),
                      ),
                  ),
                }))}
              />
            </section>
          </div>
        </>
      )}
      {tab === "expenses" && (
        <div className="panel table-scroll">
          {expenses.length ? (
            <table>
              <thead>
                <tr>
                  <th>日期／支出</th>
                  <th>類別</th>
                  <th>來源</th>
                  <th className="right">金額</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {expenses.map((e) => (
                  <tr key={e.id}>
                    <td>
                      {e.name}
                      <small>{e.incurred_on}</small>
                    </td>
                    <td>{e.category}</td>
                    <td>
                      <Badge
                        tone={
                          e.voided_at
                            ? "gray"
                            : e.auto_generated
                              ? "blue"
                              : "green"
                        }
                      >
                        {e.voided_at
                          ? "已作廢"
                          : e.auto_generated
                            ? "課程自動記錄"
                            : "手動記錄"}
                      </Badge>
                    </td>
                    <td className="amount">{money(e.amount)}</td>
                    <td>
                      {!e.auto_generated && !e.voided_at && (
                        <div className="actions">
                          <button
                            className="text-btn"
                            onClick={() => setEditing(e)}
                          >
                            編輯
                          </button>
                          <button
                            className="text-btn danger-text"
                            onClick={() => setVoiding(e.id)}
                          >
                            作廢
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <Empty
              title="這段時間沒有支出"
              text="手動新增支出，或在課程中設定場租與抽成。"
            />
          )}
        </div>
      )}
      {tab === "export" && (
        <div className="panel panel-body">
          <h2>匯出你的資料</h2>
          <p className="notice-muted">
            依上方日期區間與場地匯出 UTF-8 BOM CSV，可由 Excel
            正確開啟繁體中文。收款匯出保留原始付款總額，一筆付款僅出現一次；退款另行匯出，以利核對。
          </p>
          <div className="toolbar">
            <select
              aria-label="匯出類型"
              value={exportKind}
              onChange={(e) => setExportKind(e.target.value)}
            >
              <option value="lessons">課程紀錄</option>
              <option value="payments">收款紀錄</option>
              <option value="expenses">支出紀錄</option>
              <option value="refunds">退款紀錄</option>
            </select>
            <Button onClick={exportData}>
              <Download size={16} />
              下載 CSV
            </Button>
          </div>
        </div>
      )}
      {editing && (
        <ExpenseForm
          expense={editing === "new" ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {voiding && (
        <VoidDialog
          table="expenses"
          id={voiding}
          onClose={() => setVoiding(null)}
        />
      )}
    </>
  );
}

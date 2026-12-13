"use client";
import {
  ResponsiveContainer,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  BarChart,
  Bar,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { money } from "@/lib/money";
const colors = [
  "#5f8bee",
  "#78bda8",
  "#ad96d7",
  "#e5b56f",
  "#8cadd6",
  "#aab8ca",
];
export function CashChart({
  values,
}: {
  values: { name: string; receipts: number; costs: number; earned: number }[];
}) {
  if (!values.some((v) => v.receipts || v.costs || v.earned))
    return (
      <div className="chart-empty">
        開始記錄課程與收支，趨勢就會出現在這裡。
      </div>
    );
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={values}
          barGap={5}
          margin={{ top: 10, right: 15, left: -7, bottom: 0 }}
        >
          <CartesianGrid
            strokeDasharray="3 5"
            vertical={false}
            stroke="#edf1f7"
          />
          <XAxis
            dataKey="name"
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#a1adc0", fontSize: 12 }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fill: "#a1adc0", fontSize: 12 }}
            tickFormatter={(v) => new Intl.NumberFormat("zh-TW", { maximumFractionDigits: 0 }).format(Number(v) / 100)}
          />
          <Tooltip
            formatter={(v) => money(Number(v))}
            contentStyle={{
              border: "1px solid #e6edf7",
              borderRadius: 9,
              fontSize: 12,
            }}
            cursor={{ fill: "#f5f8fe" }}
          />
          <Legend
            iconType="circle"
            iconSize={6}
            wrapperStyle={{ fontSize: 12, color: "#97a6bd", paddingTop: 10 }}
          />
          <Bar
            dataKey="earned"
            name="淨收入"
            fill="#9cb8f4"
            radius={[4, 4, 0, 0]}
            maxBarSize={19}
            isAnimationActive={false}
          />
          <Bar
            dataKey="receipts"
            name="實際收款"
            fill="#5f8bee"
            radius={[4, 4, 0, 0]}
            maxBarSize={19}
            isAnimationActive={false}
          />
          <Bar
            dataKey="costs"
            name="支出成本"
            fill="#bed9d1"
            radius={[4, 4, 0, 0]}
            maxBarSize={19}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
export function DistributionChart({
  values,
}: {
  values: { name: string; value: number }[];
}) {
  const positive = values.filter((v) => v.value > 0);
  if (!positive.length)
    return <div className="chart-empty">目前區間尚無資料。</div>;
  return (
    <div className="chart-box">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={positive}
            dataKey="value"
            nameKey="name"
            innerRadius={50}
            outerRadius={77}
            paddingAngle={4}
            stroke="none"
            isAnimationActive={false}
          >
            {positive.map((v, i) => (
              <Cell key={v.name} fill={colors[i % colors.length]} />
            ))}
          </Pie>
          <Tooltip
            formatter={(v) => money(Number(v))}
            contentStyle={{
              border: "1px solid #e6edf7",
              borderRadius: 9,
              fontSize: 12,
            }}
          />
          <Legend
            iconType="circle"
            iconSize={7}
            wrapperStyle={{ fontSize: 12, color: "#8a9bb4" }}
          />
        </PieChart>
      </ResponsiveContainer>
    </div>
  );
}

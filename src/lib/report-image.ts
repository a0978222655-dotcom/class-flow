import { money } from "./money";
export async function reportImage({
  from,
  to,
  venue,
  metrics,
  series,
}: {
  from: string;
  to: string;
  venue: string;
  metrics: { receipts: number; outstanding: number; costs: number };
  series: { name: string; receipts: number; costs: number; earned: number }[];
}) {
  const c = document.createElement("canvas");
  c.width = Math.max(1200, 110 + series.length * 110);
  c.height = 900;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = "#1c2941";
  ctx.font = 'bold 36px "Microsoft JhengHei",sans-serif';
  ctx.fillText("ClassFlow 財務報表", 55, 75);
  ctx.font = '22px "Microsoft JhengHei",sans-serif';
  ctx.fillStyle = "#526176";
  ctx.fillText(`${from} 至 ${to} · ${venue}`, 55, 120);
  const cards = [
    ["期間已收款項", metrics.receipts],
    ["期間未收款項", metrics.outstanding],
    ["期間雜物支出", metrics.costs],
  ] as const;
  cards.forEach(([label, value], i) => {
    const x = 55 + i * 370;
    ctx.fillStyle = "#f1f5fc";
    ctx.fillRect(x, 165, 350, 145);
    ctx.fillStyle = "#526176";
    ctx.font = '22px "Microsoft JhengHei",sans-serif';
    ctx.fillText(label, x + 22, 210);
    ctx.fillStyle = "#1c2941";
    ctx.font = 'bold 34px "Microsoft JhengHei",sans-serif';
    ctx.fillText(money(value), x + 22, 270);
  });
  ctx.font = 'bold 25px "Microsoft JhengHei",sans-serif';
  ctx.fillText("每月收款、支出與淨收入", 55, 365);
  const max = Math.max(
    1,
    ...series.flatMap((x) => [
      Math.abs(x.receipts),
      Math.abs(x.costs),
      Math.abs(x.earned),
    ]),
  );
  const colors = ["#3469ef", "#21876f", "#8454c5"];
  ctx.strokeStyle = "#d8e1ed";
  ctx.beginPath();
  ctx.moveTo(55, 650);
  ctx.lineTo(c.width - 55, 650);
  ctx.stroke();
  series.forEach((s, i) => {
    const x = 75 + i * ((c.width - 110) / Math.max(1, series.length));
    [s.receipts, s.costs, s.earned].forEach((v, j) => {
      ctx.fillStyle = colors[j];
      const h = (v / max) * (v < 0 ? 100 : 230);
      ctx.fillRect(x + j * 35, h >= 0 ? 650 - h : 650, 25, Math.abs(h));
    });
    ctx.fillStyle = "#526176";
    ctx.font = '18px "Microsoft JhengHei",sans-serif';
    ctx.fillText(s.name, x, 790);
  });
  ["收款", "支出", "淨收入"].forEach((label, i) => {
    ctx.fillStyle = colors[i];
    ctx.fillRect(55 + i * 190, 835, 18, 18);
    ctx.fillStyle = "#526176";
    ctx.font = '18px "Microsoft JhengHei",sans-serif';
    ctx.fillText(label, 85 + i * 190, 852);
  });
  return new Promise<Blob>((resolve, reject) =>
    c.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("圖片產生失敗"))),
      "image/png",
    ),
  );
}

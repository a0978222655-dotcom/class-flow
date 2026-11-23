import { dateLabel, timeLabel } from "./dates";
import { money, sum } from "./money";
import { allocated } from "./finance";
import type { DataSet, Invoice, InvoiceItem } from "./types";
import { signedImage } from "./storage";
export interface InvoiceImageInput {
  invoice: Invoice;
  items: InvoiceItem[];
  data: DataSet;
}
// Canvas renders only the invoice fields, never the application DOM or other students.
export async function invoiceImages({
  invoice,
  items,
  data,
}: InvoiceImageInput): Promise<Blob[]> {
  await document.fonts.ready;
  let qr: HTMLImageElement | null = null;
  if (invoice.bank_snapshot?.qr_path) {
    const url = await signedImage(invoice.bank_snapshot.qr_path);
    qr = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("QR Code 圖片載入失敗，請重試"));
      img.src = url;
    });
  }
  const paid = sum(items.map((i) => allocated(data, i.receivable_id))),
    blobs: Blob[] = [],
    pages = Math.max(1, Math.ceil(items.length / 35));
  for (let page = 0; page < pages; page++) {
    const subset = items.slice(page * 35, (page + 1) * 35),
      width = 900,
      height = 950 + subset.length * 78;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("此瀏覽器不支援帳單圖片產生");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    const font = "'Microsoft JhengHei','Noto Sans TC',sans-serif";
    const text = (
      value: string,
      x: number,
      y: number,
      size = 22,
      color = "#435774",
      bold = false,
      maxWidth = 750,
    ) => {
      ctx.font = `${bold ? "600" : "400"} ${size}px ${font}`;
      ctx.fillStyle = color;
      ctx.fillText(value, x, y, maxWidth);
    };
    ctx.fillStyle = "#3469ef";
    ctx.fillRect(0, 0, width, 12);
    text("ClassFlow", 64, 88, 28, "#3469ef", true);
    text("課程收款通知", 64, 148, 37, "#233855", true);
    text(invoice.title, 64, 197, 25);
    text(`致 ${invoice.payer_name}`, 64, 249, 24, "#233855", true);
    text(`授課老師：${invoice.teacher_name}`, 64, 289, 20, "#8090a7");
    text(invoice.number, 64, 330, 17, "#9aa6b8");
    text(
      `繳款期限：${invoice.due_on}　${pages > 1 ? `第 ${page + 1} / ${pages} 頁` : ""}`,
      450,
      330,
      17,
      "#9aa6b8",
      false,
      390,
    );
    ctx.fillStyle = "#f4f7fc";
    ctx.fillRect(55, 357, 790, 46);
    text("課程日期 / 名稱", 72, 387, 18, "#8090a7");
    text("時數", 595, 387, 18, "#8090a7");
    text("應收金額", 705, 387, 18, "#8090a7");
    let y = 445;
    for (const i of subset) {
      text(
        `${dateLabel(i.starts_at)}　${timeLabel(i.starts_at)}`,
        72,
        y,
        17,
        "#8c9cb3",
      );
      text(i.description, 72, y + 30, 21, "#435774", false, 490);
      text(`${i.minutes / 60}`, 600, y + 17, 20);
      text(money(i.amount), 703, y + 17, 21, "#435774", true, 140);
      ctx.strokeStyle = "#edf1f7";
      ctx.beginPath();
      ctx.moveTo(64, y + 49);
      ctx.lineTo(836, y + 49);
      ctx.stroke();
      y += 78;
    }
    y += 19;
    const hours = items.reduce((a, i) => a + i.minutes, 0) / 60;
    text(`總授課 ${hours} 小時`, 72, y, 20, "#8c9cb3");
    text(`應收 ${money(invoice.total)}`, 490, y, 22, "#435774", true, 340);
    y += 43;
    text(`已收 ${money(paid)}`, 490, y, 22, "#8090a7", false, 340);
    y += 43;
    ctx.fillStyle = "#eff4ff";
    ctx.fillRect(55, y - 10, 790, 65);
    text("尚待付款", 76, y + 32, 22, "#5074ac");
    text(
      money(Math.max(0, invoice.total - paid)),
      590,
      y + 33,
      32,
      "#3469ef",
      true,
      240,
    );
    y += 102;
    const bank = invoice.bank_snapshot;
    if (bank) {
      text(
        `${bank.bank_name}（${bank.bank_code}）`,
        72,
        y,
        22,
        "#435774",
        true,
        540,
      );
      text(`戶名：${bank.account_name}`, 72, y + 40, 20, "#8090a7", false, 540);
      text(
        `帳號：${bank.account_number}`,
        72,
        y + 80,
        24,
        "#435774",
        false,
        540,
      );
      if (qr) {
        const side = 142,
          ratio = Math.min(side / qr.naturalWidth, side / qr.naturalHeight),
          w = qr.naturalWidth * ratio,
          h = qr.naturalHeight * ratio;
        ctx.drawImage(qr, 663 + (side - w) / 2, y - 18 + (side - h) / 2, w, h);
      }
    } else text("請與老師確認付款方式。", 72, y, 21, "#8090a7");
    const note =
      invoice.notes || bank?.notes || "謝謝你的信任，期待下一次課堂見。";
    // Wrap notes; never allow overflow into the footer.
    const line1 = note.slice(0, 39),
      line2 = note.slice(39, 78);
    text(line1, 72, height - 95, 17, "#8e9db4");
    if (line2)
      text(
        line2 + (note.length > 78 ? "…" : ""),
        72,
        height - 68,
        17,
        "#8e9db4",
      );
    text(
      "ClassFlow · 本圖為課程收款通知，非統一發票",
      72,
      height - 29,
      13,
      "#b0baca",
    );
    blobs.push(
      await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (blob) => (blob ? resolve(blob) : reject(new Error("PNG 產生失敗"))),
          "image/png",
        ),
      ),
    );
  }
  return blobs;
}

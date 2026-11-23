"use client";
import { Button } from "@/components/ui";
export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="loading-page">
      <h1>頁面暫時無法顯示</h1>
      <p>請重試或重新整理。已儲存的資料仍保留於雲端。</p>
      <Button onClick={reset}>重新載入頁面</Button>
    </main>
  );
}

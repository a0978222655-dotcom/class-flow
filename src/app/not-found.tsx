import Link from "next/link";
export default function NotFound() {
  return (
    <main className="loading-page">
      <h1>找不到這個頁面</h1>
      <p>這個網址可能已變更，請回到工作空間。</p>
      <Link href="/dashboard/" className="btn btn-primary">
        返回總覽
      </Link>
    </main>
  );
}

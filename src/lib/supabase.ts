import { createClient, type SupabaseClient } from "@supabase/supabase-js";
let singleton: SupabaseClient | null = null;
export const configured = Boolean(
  process.env.NEXT_PUBLIC_SUPABASE_URL &&
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
export function supabase(): SupabaseClient {
  if (!configured)
    throw new Error("尚未設定 Supabase，請依 README 完成雲端連線。");
  return (singleton ??= createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    },
  ));
}
export function errorText(error: unknown) {
  const code =
    typeof error === "object" && error && "code" in error
      ? String(error.code)
      : "";
  if (code === "23503")
    return "關聯資料不存在或不屬於此帳號，請重新整理後再試。";
  if (code === "23514") return "輸入超出允許範圍，請檢查金額、日期與必填欄位。";
  if (code === "23505") return "此筆資料已存在，請重新整理確認，避免重複新增。";
  if (code === "42501") return "此操作沒有存取權限，請確認登入狀態與資料歸屬。";
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "object" && error && "message" in error
        ? String(error.message)
        : String(error);
  if (/fetch|network|Failed to fetch/i.test(message))
    return "目前無法確認雲端結果，請檢查網路後重新確認。";
  if (/abort|timeout/i.test(message))
    return "連線逾時，請檢查網路並重新確認雲端結果。";
  if (/Invalid login credentials/.test(message)) return "Email 或密碼不正確。";
  if (/Email not confirmed/.test(message))
    return "請先開啟驗證信，完成信箱驗證。";
  if (/User already registered/i.test(message))
    return "此 Email 已註冊，請登入或使用忘記密碼。";
  if (/rate limit|too many requests/i.test(message))
    return "操作較頻繁，請稍候再試。";
  if (/Auth session missing|refresh token.*invalid/i.test(message))
    return "登入或重設密碼連結已失效，請重新登入或申請重設信。";
  if (/JWT|session.*expired/i.test(message)) return "登入已過期，請重新登入。";
  return message;
}

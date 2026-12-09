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
  const authErrors: Record<string, string> = {
    invalid_credentials: "Email 或密碼不正確，請使用原帳號登入或重設密碼。",
    email_not_confirmed: "此帳號尚未完成信箱驗證，請開啟原驗證信。",
    user_banned: "此帳號目前暫停登入，請檢查帳號設定。",
    session_not_found: "登入階段已失效，請重新登入原帳號。",
    refresh_token_not_found: "登入已過期，請重新登入原帳號。",
    over_request_rate_limit: "操作較頻繁，請稍候再試。",
    over_email_send_rate_limit: "寄信次數已達限制，請稍候再申請。",
    unexpected_failure: "雲端服務暫時異常，請重新檢查連線後再試。",
  };
  if (authErrors[code]) return authErrors[code];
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
export async function checkConnection() {
  if (!configured) throw new Error("尚未設定雲端連線，請保留原專案設定。");
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`,
      {
        headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY! },
        signal: controller.signal,
        cache: "no-store",
      },
    );
    if (!response.ok)
      throw new Error(
        response.status >= 500
          ? "雲端服務暫時無法連線，請稍後再試；若持續發生，請檢查 Supabase 專案是否暫停。"
          : "雲端連線設定無法使用，請檢查原專案網址及公開金鑰。",
      );
  } finally {
    clearTimeout(timer);
  }
}

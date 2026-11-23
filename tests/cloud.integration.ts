import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
  key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const required = [
  url,
  key,
  process.env.CLASSFLOW_TEST_EMAIL_A,
  process.env.CLASSFLOW_TEST_PASSWORD_A,
  process.env.CLASSFLOW_TEST_EMAIL_B,
  process.env.CLASSFLOW_TEST_PASSWORD_B,
];
test(
  "真實 Supabase：跨 session 同步與 A/B 帳號 RLS 隔離（保留封存測試紀錄）",
  {
    skip:
      !url || !key
        ? "尚未提供 Supabase 公開連線設定"
        : required.slice(2).some((v) => !v)
          ? "尚未提供兩組已驗證的可拋棄測試帳號"
          : false,
  },
  async () => {
    const options = {
      auth: { persistSession: false, autoRefreshToken: false },
    };
    const a = createClient(url!, key!, options),
      a2 = createClient(url!, key!, options),
      b = createClient(url!, key!, options);
    const login = async (client: typeof a, email: string, password: string) => {
      const { data, error } = await client.auth.signInWithPassword({
        email,
        password,
      });
      if (error) throw error;
      return data.user!.id;
    };
    const aid = await login(a, required[2]!, required[3]!);
    await login(a2, required[2]!, required[3]!);
    await login(b, required[4]!, required[5]!);
    const id = randomUUID();
    try {
      const inserted = await a
        .from("students")
        .insert({ id, user_id: aid, name: "可拋棄整合測試-" + id.slice(0, 6) });
      assert.equal(inserted.error, null);
      assert.equal(
        (await a2.from("students").select("id").eq("id", id)).data?.length,
        1,
      );
      assert.equal(
        (await b.from("students").select("id").eq("id", id)).data?.length,
        0,
      );
      assert.equal(
        (
          await b
            .from("students")
            .update({ name: "越權" })
            .eq("id", id)
            .select("id")
        ).data?.length,
        0,
      );
      assert.ok(
        (await b.from("students").insert({ user_id: aid, name: "越權" })).error,
      );
      assert.ok(
        (
          await b.rpc("save_lesson", {
            p_id: randomUUID(),
            p_data: { name: "越權" },
            p_attendees: [],
          })
        ).error,
      );
      const snapshot = await a2.rpc("get_workspace");
      assert.equal(snapshot.error, null);
      assert.ok(
        snapshot.data.data.students.some((s: { id: string }) => s.id === id),
      );
      const path = aid + "/proof/integration-" + id + ".png";
      const png = Buffer.from(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j1ioAAAAASUVORK5CYII=",
        "base64",
      );
      assert.equal(
        (
          await a.storage
            .from("classflow-private")
            .upload(path, png, { contentType: "image/png" })
        ).error,
        null,
      );
      assert.equal(
        (await a.storage.from("classflow-private").createSignedUrl(path, 60))
          .error,
        null,
      );
      assert.ok(
        (await b.storage.from("classflow-private").createSignedUrl(path, 60))
          .error,
      );
      assert.ok(
        (
          await b.storage
            .from("classflow-private")
            .upload(aid + "/proof/forbidden-" + id + ".png", png, {
              contentType: "image/png",
            })
        ).error,
      );
    } finally {
      await a.from("students").update({ archived: true }).eq("id", id);
      await Promise.all([
        a.auth.signOut(),
        a2.auth.signOut(),
        b.auth.signOut(),
      ]);
    }
  },
);

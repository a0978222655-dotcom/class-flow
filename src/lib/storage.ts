import { supabase } from "./supabase";
export const BUCKET = "classflow-private";
export async function uploadImage(
  userId: string,
  kind: "qr" | "proof",
  file: File,
) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type))
    throw new Error("請上傳 PNG、JPEG 或 WebP 圖片");
  if (file.size > 5 * 1024 * 1024) throw new Error("圖片不能超過 5 MB");
  const path = `${userId}/${kind}/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg"}`;
  const { error } = await supabase()
    .storage.from(BUCKET)
    .upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}
export async function signedImage(path: string) {
  const { data, error } = await supabase()
    .storage.from(BUCKET)
    .createSignedUrl(path, 300);
  if (error) throw error;
  return data.signedUrl;
}

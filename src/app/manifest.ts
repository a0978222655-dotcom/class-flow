import type { MetadataRoute } from "next";
export const dynamic = "force-static";
export default function manifest(): MetadataRoute.Manifest {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  return {
    id: base + "/",
    name: "ClassFlow｜個人教練排課與財務管理",
    short_name: "ClassFlow",
    description: "隨手安排課程、管理學生與追蹤收款，讓教學日常更從容。",
    lang: "zh-Hant-TW",
    dir: "ltr",
    start_url: base + "/",
    scope: base + "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f7f9fc",
    theme_color: "#3469ef",
    categories: ["education", "productivity", "finance"],
    prefer_related_applications: false,
    icons: [
      {
        src: base + "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: base + "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: base + "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "行事曆排課",
        short_name: "排課",
        url: base + "/calendar/",
        icons: [{ src: base + "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "收款與帳單",
        short_name: "收款",
        url: base + "/payments/",
        icons: [{ src: base + "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}

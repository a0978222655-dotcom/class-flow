import type { Metadata, Viewport } from "next";
import { AppProvider } from "@/components/provider";
import { PwaProvider } from "@/components/pwa";
import "./globals.css";
const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
export const metadata: Metadata = {
  title: "ClassFlow｜個人教練排課與財務管理",
  description:
    "每一堂課，每一筆收入，都井然有序。個人老師與教練的私人雲端工作空間。",
  applicationName: "ClassFlow",
  other: { "classflow-version": "2.0.0" },
  appleWebApp: { capable: true, title: "ClassFlow", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: {
    icon: base + "/icon.svg",
    apple: [
      {
        url: base + "/icons/apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#3469ef",
  colorScheme: "light",
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body>
        <PwaProvider>
          <AppProvider>{children}</AppProvider>
        </PwaProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import { AppProvider } from "@/components/provider";
import "./globals.css";
export const metadata: Metadata = {
  title: "ClassFlow｜個人教練排課與財務管理",
  description:
    "每一堂課，每一筆收入，都井然有序。個人老師與教練的私人雲端工作空間。",
  icons: { icon: "/icon.svg" },
};
export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body>
        <AppProvider>{children}</AppProvider>
      </body>
    </html>
  );
}

import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { DemoRibbon } from "@/components/layout/DemoRibbon";
import "./globals.css";

// 全站皆依登入狀態與資料庫即時渲染（不在 build 時預先產生含資料的頁面）
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: {
    default: "GameLink｜每一次冒險，都值得被收藏。",
    template: "%s｜GameLink",
  },
  description: "GameLink－結合 NFT 會員獎勵機制之遊戲 CRM 商業模式（期末專題原型，所有交易皆為模擬）。",
  applicationName: "GameLink",
};

export const viewport: Viewport = {
  themeColor: "#080D1B",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body className="flex min-h-dvh flex-col antialiased">
        <a
          href="#main"
          className="sr-only z-50 rounded-lg bg-brand px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
        >
          跳到主要內容
        </a>
        <DemoRibbon />
        {children}
      </body>
    </html>
  );
}

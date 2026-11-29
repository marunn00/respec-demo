import type { Metadata, Viewport } from "next";
import { galmuri11 } from "@/lib/fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: "re:spec v2 — 2.5D 멀티 AI 펫",
  description:
    "인사이드 아웃처럼 목표·사주·일상을 함께하는 2.5D 픽셀 멀티 AI 펫 동반자",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className={galmuri11.variable}>{children}</body>
    </html>
  );
}

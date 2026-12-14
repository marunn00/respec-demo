import type { Metadata, Viewport } from "next";
import { galmuri11 } from "@/lib/fonts";
import { pretendard } from "./appFonts";
import "./globals.css";
import "../styles/tokens.css";
import "../styles/app.css";
import "../styles/screens.css";
import "../styles/hud.css";
import "../styles/onboarding.css";
import "../styles/ring.css";
import "../styles/life.css";
import "../styles/bento.css";
import "../styles/qa.css";
import "../styles/weather.css";
import "../styles/layout.css";
import "../styles/deadlines.css";
import "../styles/ux-pass.css";

export const metadata: Metadata = {
  title: "re:spec",
  description: "먼저 말을 거는 AI 펫들이 사는 작은 섬 마을. 사주·식단·날씨를 함께 챙겨요.",
  applicationName: "re:spec",
  appleWebApp: {
    capable: true,
    title: "re:spec",
    statusBarStyle: "default",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/icons/favicon-64.png", sizes: "64x64", type: "image/png" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eef3f1" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1626" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ko">
      <body className={`${galmuri11.variable} ${pretendard.variable}`}>{children}</body>
    </html>
  );
}

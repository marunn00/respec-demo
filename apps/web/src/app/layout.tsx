import type { Metadata } from "next";
import { galmuri11 } from "@/lib/fonts";

export const metadata: Metadata = {
  title: "re:spec v2",
  description: "Inside Out multi-pet AI companion and 2.5D room",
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

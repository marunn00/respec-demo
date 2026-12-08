import localFont from "next/font/local";

/** App UI typeface. Pretendard, SIL OFL 1.1 (github.com/orioncactus/pretendard). */
export const pretendard = localFont({
  src: "../../public/fonts/PretendardVariable.woff2",
  variable: "--font-pretendard",
  display: "swap",
  weight: "45 920",
  preload: true,
  fallback: ["-apple-system", "BlinkMacSystemFont", "Apple SD Gothic Neo", "Noto Sans KR", "system-ui", "sans-serif"],
});

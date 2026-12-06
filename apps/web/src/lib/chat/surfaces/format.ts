/** ISO values stay in bindings/actions; visible dates use Korean month/day labels. */
export function surfaceDate(date: string, weekday: "long" | "short" | false = false): string {
  const d = new Date(`${date}T12:00:00Z`);
  const day = ["일", "월", "화", "수", "목", "금", "토"][d.getUTCDay()];
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일${weekday ? ` ${day}${weekday === "long" ? "요일" : ""}` : ""}`;
}
import { outfitFor } from "../../weather/mapping";


export function surfaceKeyword(theme: string): string { return theme.split("·")[0].trim(); }
export function shortOutfit(min: number, max: number): string {
  const copy: Record<string, string> = {
    "반팔이랑 반바지면 충분해": "반팔과 반바지", "반팔에 얇은 셔츠 하나 챙기자": "반팔과 얇은 셔츠",
    "얇은 가디건이나 긴팔이 딱이야": "얇은 가디건이나 긴팔", "얇은 니트나 맨투맨 입자": "얇은 니트나 맨투맨",
    "자켓이나 가디건 걸치고 나가": "재킷이나 가디건", "트렌치코트나 야상이 좋겠어": "트렌치코트나 야상",
    "코트에 니트 꼭 챙겨": "코트와 니트", "패딩이랑 목도리로 꽁꽁 싸매": "패딩과 목도리",
  };
  const full = outfitFor(min, max); return copy[full] ?? full;
}

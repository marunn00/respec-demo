/** Korean third-person diary sentences ("콩이가 텃밭을 가꿨어"). */
import type { PetActivityKind } from "../../contracts";
import { ACTIVITIES } from "./catalog";

function hasBatchim(word: string): boolean {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 !== 0;
}

/** Subject particle: 콩이 → 콩이가, 다온 → 다온이. */
export function subj(name: string): string {
  return `${name}${hasBatchim(name) ? "이" : "가"}`;
}
/** Comitative: 별이 → 별이랑, 다온 → 다온이랑. */
export function withP(name: string): string {
  return `${name}${hasBatchim(name) ? "이랑" : "랑"}`;
}
/** Object particle. */
export function obj(name: string): string {
  return `${name}${hasBatchim(name) ? "을" : "를"}`;
}

export function activityDiaryText(
  kind: PetActivityKind,
  name: string,
  opts: { partnerName?: string | null; host?: boolean } = {}
): string {
  const p = opts.partnerName;
  if (kind === "chat_friend" && p) return `${subj(name)} 광장 분수에서 ${withP(p)} 수다를 떨었어`;
  if (kind === "visit_friend" && p) {
    return opts.host ? `${subj(name)} 놀러 온 ${obj(p)} 반갑게 맞이했어` : `${subj(name)} ${p}네 집에 놀러 갔어`;
  }
  return `${subj(name)} ${ACTIVITIES[kind].diary}`;
}

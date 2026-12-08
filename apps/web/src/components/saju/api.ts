"use client";

import type { SajuV2Payload } from "@/lib/saju/view";

export type SajuViewKind = "chart" | "daewoon" | "today" | "week" | "month" | "newyear";

async function parse<T>(res: Response): Promise<T> {
  const json = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(json.error ?? `http_${res.status}`);
  return json;
}

export async function fetchSajuView(
  nickname: string,
  petId: number,
  kind: SajuViewKind,
  params: Record<string, string | number | undefined> = {}
): Promise<SajuV2Payload> {
  const q = new URLSearchParams({ nickname, kind });
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") q.set(k, String(v));
  const res = await fetch(`/api/pets/${petId}/life/reading?${q.toString()}`, { cache: "no-store" });
  return (await parse<{ view: SajuV2Payload }>(res)).view;
}

export async function postSajuCompat(
  nickname: string,
  petId: number,
  body: { targetName?: string; targetBirthDate: string; targetBirthHour?: number | null; narrate?: boolean }
): Promise<SajuV2Payload> {
  const res = await fetch(`/api/pets/${petId}/life/reading`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ nickname, kind: "compat", ...body }),
  });
  const json = await parse<{ v2: SajuV2Payload }>(res);
  return json.v2;
}

export const SAJU_ERROR_KO: Record<string, string> = {
  gender_required: "대운 방향을 정하려면 성별을 골라 주세요.",
  invalid_birthdate: "생년월일을 다시 확인해 주세요.",
  target_birthdate_required: "상대 생년월일을 입력해 주세요.",
  pet_not_found: "펫을 찾을 수 없어요.",
};

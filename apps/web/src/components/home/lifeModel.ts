/** View models for the pet life-sim: current activity, needs, diary (contracts: PetActivityDto, PetNeedsDto, PetDiaryEntryDto). */
import type { PetActivityDto, PetDiaryEntryDto, PetNeedsDto, VillagePetInput } from "@/lib/contracts";

/** What the engine needs to animate; null once the activity has ended (the server will send the next one). */
export function activityForEngine(activity: PetActivityDto | null | undefined, now: Date): VillagePetInput["activity"] {
  if (!activity) return null;
  const end = new Date(activity.endsAt).getTime();
  if (Number.isFinite(end) && end <= now.getTime()) return null;
  return {
    kind: activity.kind,
    spot: activity.spot,
    emote: activity.emote ?? null,
    thought: activity.thought ?? null,
    withPetId: activity.withPetId ?? null,
  };
}

/** "텃밭에 물 주는 중 · 6분 남음" (or "· 곧 끝나요" in the last minute). null when there is nothing live. */
export function activityLine(activity: PetActivityDto | null | undefined, now: Date): { label: string; left: string | null } | null {
  if (!activity?.label) return null;
  const end = new Date(activity.endsAt).getTime();
  if (!Number.isFinite(end)) return { label: activity.label, left: null };
  const ms = end - now.getTime();
  if (ms <= 0) return null;
  const min = Math.ceil(ms / 60_000);
  let left: string;
  if (ms < 60_000) left = "곧 끝나요";
  else if (min < 60) left = `${min}분 남음`;
  else {
    const h = Math.floor(min / 60);
    const m = min % 60;
    left = m ? `${h}시간 ${m}분 남음` : `${h}시간 남음`;
  }
  return { label: activity.label, left };
}

export interface NeedBar {
  key: keyof PetNeedsDto;
  label: string;
  value: number;
  /** soft = gently low (never alarming per UX principle 6) */
  soft: boolean;
}

const NEED_LABELS: [keyof PetNeedsDto, string][] = [
  ["hunger", "배부름"],
  ["energy", "기운"],
  ["fun", "재미"],
  ["social", "어울림"],
];

export function needBars(needs: PetNeedsDto | null | undefined): NeedBar[] | null {
  if (!needs) return null;
  return NEED_LABELS.map(([key, label]) => {
    const raw = Number(needs[key]);
    const value = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0;
    return { key, label, value, soft: value < 30 };
  });
}

/** Newest first; drops entries without text. */
export function sortDiary(entries: PetDiaryEntryDto[] | null | undefined): PetDiaryEntryDto[] {
  return [...(entries ?? [])]
    .filter((e) => e.text && e.text.trim())
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

/** KST "오후 2:05" for a diary line. */
export function diaryTime(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 9 * 3600_000);
  if (Number.isNaN(d.getTime())) return "";
  const h = d.getUTCHours();
  return `${h < 12 ? "오전" : "오후"} ${h % 12 === 0 ? 12 : h % 12}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Only today's (KST) entries for "오늘 ○○의 하루". */
export function todaysDiary(entries: PetDiaryEntryDto[], now: Date): PetDiaryEntryDto[] {
  const day = (t: number) => new Date(t + 9 * 3600_000).toISOString().slice(0, 10);
  const today = day(now.getTime());
  return sortDiary(entries).filter((e) => day(new Date(e.at).getTime()) === today);
}

export interface RotatingCard {
  kind: string;
  petId: number | null;
  text: string;
}

/**
 * Today-card rotation: only when nothing urgent (next plan / resting) the card also cycles through
 * the two newest diary lines. Urgent cards (unread, install, reunion, adopt) never rotate.
 */
export function todayRotation<T extends RotatingCard>(
  base: T,
  diary: { petId: number; entry: PetDiaryEntryDto }[]
): (T | { kind: "diary"; petId: number; text: string })[] {
  if (base.kind !== "next" && base.kind !== "rest") return [base];
  return [base, ...diary.slice(0, 2).map((d) => ({ kind: "diary" as const, petId: d.petId, text: d.entry.text }))];
}

/** The two newest diary lines across pets, for the today-card rotation. */
export function latestDiaryLines(
  byPet: Record<number, PetDiaryEntryDto[] | null | undefined>,
  limit = 2
): { petId: number; entry: PetDiaryEntryDto }[] {
  const all: { petId: number; entry: PetDiaryEntryDto }[] = [];
  for (const [id, entries] of Object.entries(byPet)) {
    for (const e of sortDiary(entries)) all.push({ petId: Number(id), entry: e });
  }
  return all.sort((a, b) => new Date(b.entry.at).getTime() - new Date(a.entry.at).getTime()).slice(0, limit);
}

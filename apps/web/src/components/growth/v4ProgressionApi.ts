import { getPetDiary } from "@/lib/apiClient";
import type { PetProgressionDto } from "@/lib/contracts";
import type { PetSummary } from "@/lib/pets";

function defaultNextFormHint(pet: PetSummary): string | null {
  if (pet.formStage >= 3) return null;
  if (pet.category === "meal") {
    return pet.formStage === 1
      ? "끼니와 물 기록을 꾸준히 남기면 다음 단계로 자라요"
      : "균형 잡힌 식사를 이어 가면 각성형에 가까워져요";
  }
  if (pet.category === "weather") {
    return pet.formStage === 1
      ? "날씨를 자주 확인하고 외출을 챙기면 다음 단계가 열려요"
      : "계절의 변화를 함께 맞으면 각성형에 가까워져요";
  }
  if (pet.category === "saju" || pet.category === "compat" || pet.category === "love") {
    return pet.formStage === 1
      ? "오늘 기운을 보고 이야기를 나누면 다음 단계로 자라요"
      : "밤에 기운을 3번 더 살피면 별빛 형질에 가까워져요";
  }
  return pet.formStage === 1
    ? "작은 할 일을 차곡차곡 끝내면 다음 단계로 자라요"
    : "꾸준한 기록이 모이면 각성형으로 성장해요";
}

function buildFallbackProgression(
  pet: PetSummary,
  recentFromDiary: { label: string; xp: number; bondXp: number; at: string }[]
): PetProgressionDto {
  const xpInLevel = pet.xp % 50;
  const xpToNext = Math.max(1, 50 - xpInLevel);
  const bondLevel = Math.min(10, Math.max(1, Math.floor(pet.level / 2) + Math.min(3, Math.floor(pet.streak / 2)) + 1));
  const bondXp = ((pet.xp * 2) % 100);
  const bondToNext = Math.max(1, 100 - bondXp);

  const fallbackRecent: PetProgressionDto["recent"] = recentFromDiary.length
    ? recentFromDiary
    : [
        {
          label:
            pet.category === "meal"
              ? "식사 · 물 돌보기"
              : pet.category === "weather"
                ? "오늘 날씨 확인"
                : pet.category === "saju"
                  ? "오늘의 기운 보기"
                  : "함께 보낸 하루",
          xp: Math.min(20, Math.max(8, pet.xp)),
          bondXp: 6,
          at: pet.updatedAt,
        },
      ];

  return {
    petId: pet.id,
    level: pet.level,
    xp: pet.xp,
    xpToNext,
    bondLevel,
    bondXp,
    bondToNext,
    formStage: pet.formStage,
    nextFormHint: defaultNextFormHint(pet),
    recent: fallbackRecent,
  };
}

export async function fetchPetProgression(
  nickname: string,
  pet: PetSummary
): Promise<PetProgressionDto> {
  // V4-WIRE: GET /api/pets/${pet.id}/progression?nickname=...
  try {
    const res = await fetch(
      `/api/pets/${pet.id}/progression?nickname=${encodeURIComponent(nickname)}`,
      { cache: "no-store" }
    );
    if (res.ok) {
      const data = (await res.json()) as { ok?: boolean; progression?: PetProgressionDto };
      if (data.ok && data.progression) return data.progression;
    }
  } catch {
    // fallback below
  }

  let diaryRecent: { label: string; xp: number; bondXp: number; at: string }[] = [];
  try {
    const diary = await getPetDiary(nickname, pet.id, 4);
    if (diary && diary.length > 0) {
      diaryRecent = diary.slice(0, 4).map((d) => ({
        label: d.text,
        xp: d.kind === "user_event" ? 12 : 6,
        bondXp: d.kind === "user_event" ? 5 : 3,
        at: d.at,
      }));
    }
  } catch {
    // ignore
  }
  return buildFallbackProgression(pet, diaryRecent);
}

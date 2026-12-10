import type { InboxThreadDto, PetDiaryEntryDto } from "@/lib/contracts";
import { josa } from "@/components/shell/josa";
import { nextPlanLine, type AgentLifeState } from "./homeModel";
import { activityLine } from "./lifeModel";

export interface RadioPet {
  id: number;
  name: string;
}

export type RadioKind = "doing" | "diary" | "message" | "next" | "mood";

export interface RadioItem {
  key: string;
  petId: number;
  kind: RadioKind;
  text: string;
}

const DAY = 86_400_000;

function moodLine(needs: AgentLifeState["needs"]): string | null {
  if (!needs) return null;
  const rows: [number, string][] = [
    [needs.hunger, "배가 고픈가 봐요"],
    [needs.energy, "조금 졸린가 봐요"],
    [needs.fun, "심심한가 봐요"],
    [needs.social, "보고 싶어 해요"],
  ];
  const low = rows.reduce((a, b) => (b[0] < a[0] ? b : a));
  return low[0] < 35 ? low[1] : null;
}

/**
 * "별숲 라디오": the pets' news as one ticker line (activity, today's diary, last word, next plan).
 * Pets are interleaved so one chatty pet never fills the whole loop.
 */
export function buildRadioItems(input: {
  pets: RadioPet[];
  lifeStates: Record<number, AgentLifeState | null | undefined>;
  threads: InboxThreadDto[];
  diary: Record<number, PetDiaryEntryDto[] | null | undefined>;
  now: Date;
  max?: number;
  /** the user's nickname on their birthday: the loop opens with the party */
  birthdayOf?: string | null;
}): RadioItem[] {
  const { pets, lifeStates, threads, diary, now } = input;
  const perPet: RadioItem[][] = pets.map((pet) => {
    const out: RadioItem[] = [];
    const life = lifeStates[pet.id] ?? null;
    const doing = activityLine(life?.activity, now);
    const thought = life?.activity?.thought?.trim();
    // only the pet's own words, not the activity label (it could disagree with what the sprite shows)
    if (doing && thought) {
      out.push({ key: `${pet.id}:doing:${thought}`, petId: pet.id, kind: "doing", text: `${pet.name} “${thought}”` });
    }
    const t = threads.find((x) => x.petId === pet.id)?.lastMessage;
    if (t && now.getTime() - new Date(t.createdAt).getTime() < DAY) {
      const first = t.content.split("\n")[0].trim();
      if (first) out.push({ key: `${pet.id}:msg:${t.id}`, petId: pet.id, kind: "message", text: `${pet.name}: ${first}` });
    }
    const today = new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10);
    for (const e of (diary[pet.id] ?? []).slice(0, 2)) {
      const day = new Date(new Date(e.at).getTime() + 9 * 3600_000).toISOString().slice(0, 10);
      if (day !== today || !e.text?.trim()) continue;
      out.push({ key: `${pet.id}:diary:${e.id}`, petId: pet.id, kind: "diary", text: `${pet.name} 일기 · ${e.text.trim()}` });
    }
    const mood = moodLine(life?.needs);
    if (mood) out.push({ key: `${pet.id}:mood`, petId: pet.id, kind: "mood", text: `${josa(pet.name, "이/가")} ${mood}` });
    const next = nextPlanLine(life, now);
    if (next) out.push({ key: `${pet.id}:next:${next}`, petId: pet.id, kind: "next", text: `${pet.name} · 다음 ${next}` });
    return out;
  });
  const merged: RadioItem[] = [];
  for (let i = 0; perPet.some((l) => l.length > i); i++) {
    for (const list of perPet) if (list[i]) merged.push(list[i]);
  }
  if (input.birthdayOf && pets.length) {
    merged.unshift({
      key: "birthday",
      petId: pets[0].id,
      kind: "mood",
      text: `오늘은 ${input.birthdayOf}님 생일! ${pets.map((p) => p.name).join(", ")}${pets.length > 1 ? " 모두" : ""} 축하하는 중`,
    });
  }
  return merged.slice(0, input.max ?? 10);
}

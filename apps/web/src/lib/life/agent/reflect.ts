/**
 * Reflection at the pet's sleep slot: one LLM call turns the day's conversation into 1–2
 * memory notes (what worked, user preferences) that feed tomorrow's agenda. Deterministic
 * summary when the LLM is unavailable.
 */
import { prisma } from "../../db";
import { callLlmJson, type LlmCallConfig } from "../../llm/client";
import { checkRisk } from "../../safety";
import { kstInstant, shiftKstDate } from "../clock";
import { cleanPetText } from "./policy";

const REFLECT_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  properties: {
    notes: {
      type: "array",
      maxItems: 2,
      items: {
        type: "object",
        additionalProperties: false,
        properties: { content: { type: "string" } },
        required: ["content"],
      },
    },
  },
  required: ["notes"],
};

export interface ReflectResult {
  notes: string[];
  source: "agent" | "rules";
}

/** Summarises `date` (KST) for a pet into ≤2 PetMemory rows keyed reflect_<date>_<n>. */
export async function reflectDay(petId: number, date: string, config?: LlmCallConfig): Promise<ReflectResult> {
  const start = kstInstant(date, "00:00");
  const end = kstInstant(shiftKstDate(date, 1), "00:00");
  const [pet, messages, meals] = await Promise.all([
    prisma.pet.findUnique({ where: { id: petId }, select: { name: true, category: true } }),
    prisma.chatMessage.findMany({
      where: { petId, createdAt: { gte: start, lt: end } },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
    prisma.mealLog.count({ where: { petId, date } }),
  ]);
  if (!pet) return { notes: [], source: "rules" };

  const userMsgs = messages.filter((m) => m.role === "user");
  const proactive = messages.filter((m) => m.isProactive);
  if (userMsgs.length === 0 && proactive.length === 0 && meals === 0) return { notes: [], source: "rules" };

  const transcript = messages
    .map((m) => `${m.role === "user" ? "사용자" : pet.name}${m.isProactive ? "(먼저)" : ""}: ${m.content.slice(0, 80)}`)
    .join("\n");

  const FAILED = Symbol("failed");
  const res = await callLlmJson<string[] | typeof FAILED>({
    kind: "chat",
    system: `너는 펫 "${pet.name}"이야. 오늘 대화를 보고 내일 사용자를 더 잘 챙기기 위해 기억할 점을 1~2개 써.
각 note는 40자 이내 한국어 한 문장. 예: "점심 알림엔 사진으로 바로 답해 줌", "밤 11시 이후엔 답이 없음".
점수·칼로리 숫자·이모지 금지.`,
    messages: [{ role: "user", content: `${date} 대화:\n${transcript || "(대화 없음)"}\n식사 기록 ${meals}번` }],
    schema: REFLECT_SCHEMA,
    validate: (raw) => {
      const notes = (raw as { notes?: { content?: unknown }[] }).notes;
      if (!Array.isArray(notes)) throw new Error("reflect_not_array");
      const out = notes
        .map((n) => cleanPetText(typeof n?.content === "string" ? n.content : "").slice(0, 60))
        .filter((t) => t.length >= 4 && !checkRisk(t).risk)
        .slice(0, 2);
      if (out.length === 0) throw new Error("reflect_empty");
      return out;
    },
    fallback: () => FAILED,
    config: { temperature: 0.1, maxTokens: 200, ...config },
  });

  let notes: string[];
  let source: ReflectResult["source"];
  if (res.data !== FAILED && res.source !== "template") {
    notes = res.data as string[];
    source = "agent";
  } else {
    const replied = userMsgs.length > 0;
    notes = [
      `${date.slice(5)}: 먼저 연락 ${proactive.length}번, ${replied ? `답장 ${userMsgs.length}번` : "답장 없음"}${pet.category === "meal" ? `, 식사 기록 ${meals}번` : ""}`,
    ];
    source = "rules";
  }

  for (const [i, content] of notes.entries()) {
    const key = `reflect_${date}_${i + 1}`;
    const memory = await prisma.petMemory.upsert({
      where: { petId_key: { petId, key } },
      create: { petId, key, content, importance: 1 },
      update: { content },
    });
    await prisma.petMemoryDetail.upsert({ where: { memoryId: memory.id }, create: { memoryId: memory.id, petId, kind: "reflection", source: "pet" }, update: { kind: "reflection" } });
  }
  return { notes, source };
}

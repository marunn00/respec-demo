/**
 * 사주 펫 해설 (반말). Facts come only from the deterministic engine; the LLM may only rephrase.
 * Any LLM output that mentions a 간지/number not in the fact sheet, uses banned fatalistic words,
 * or contains emoji is rejected and the template is used instead.
 */
import { callLlmJson, type LlmSource } from "@/lib/llm/client";
import { PET_VOICE_RULE } from "@/lib/llm/voice";
import { ELEMENT_EASY_LABELS, ELEMENT_TRAIT_HINTS, type FiveElement } from "@/lib/saju";
import type { SajuChartV2 } from "./chart";
import type { CompatibilityV2 } from "./compat";
import type { DaewoonResult } from "./daewoon";
import { FORTUNE_AREA_KO, FORTUNE_AREAS, type FortuneScoreResult } from "./luck";

export type NarrativeKind = "chart" | "daewoon" | "today" | "compat";

export interface NarrativeInput {
  kind: NarrativeKind;
  petName?: string;
  chart?: SajuChartV2;
  daewoon?: DaewoonResult;
  today?: FortuneScoreResult;
  compat?: CompatibilityV2;
  targetName?: string | null;
}

export interface NarrativeResult {
  text: string;
  source: LlmSource | "template";
  facts: string[];
}

/** 사망·질병·사고 예언, 이별 압박, 숙명론 표현은 쓰지 않는다. */
export const BANNED_PATTERNS: RegExp[] = [
  /죽|사망|수명|단명|요절/,
  /질병|병에\s*걸|암\b|수술|입원|병원/,
  /사고(가|를|수|날)|다치|부상|교통사고/,
  /이혼|파혼|헤어져야|헤어지게|이별수|결혼\s*(못|안\s*돼|늦)/,
  /운명이\s*정해|팔자가\s*나쁘|피할\s*수\s*없|저주|재앙|흉하다|망한다/,
];

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
/** 간지 토큰: 앞이 한글이 아니고 뒤가 공백·문장부호·조사/운 단어인 두 글자 (일반 낱말 속 '기자' 등은 제외). */
const GANZHI =
  /(?<![가-힣])[갑을병정무기경신임계][자축인묘진사오미신유술해](?=$|[\s,.!?)'"]|일진|대운|일주|월주|년주|시주|운|이야|이고|이라|야|년|월|일)/g;

function el(e: FiveElement): string {
  return `${ELEMENT_TRAIT_HINTS[e]}(${ELEMENT_EASY_LABELS[e]})`;
}

function topArea(t: FortuneScoreResult): string {
  return FORTUNE_AREA_KO[[...FORTUNE_AREAS].sort((a, b) => t.scores[b] - t.scores[a])[0]];
}
function lowArea(t: FortuneScoreResult): string {
  return FORTUNE_AREA_KO[[...FORTUNE_AREAS].sort((a, b) => t.scores[a] - t.scores[b])[0]];
}

export function buildFacts(input: NarrativeInput): string[] {
  const f: string[] = [];
  if (input.chart) {
    const c = input.chart;
    const known = c.columns.filter((x) => x.known).map((x) => `${x.label} ${x.stem?.char}${x.branch?.char}`);
    f.push(`원국: ${known.join(", ")}${c.threePillarMode ? " (시주 모름)" : ""}`);
    f.push(`일간: ${c.dayMaster.stem} — ${c.dayMaster.title}`);
    f.push(`세력: ${c.strength.band}`);
    f.push(`용신: ${el(c.yongsin.yongsin)} (${c.yongsin.method}, 신뢰도 ${c.yongsin.confidenceLabel})`);
    if (c.shinsal.length > 0) f.push(`신살: ${c.shinsal.map((s) => `${s.name}(${s.easy})`).join(", ")}`);
  }
  if (input.today) {
    const t = input.today;
    f.push(`오늘 일진: ${t.day.pillar}, 천간 십성 ${t.day.stemTenGod}, 12운성 ${t.day.twelveStage}`);
    f.push(`가장 좋은 분야: ${topArea(t)}, 살살 챙길 분야: ${lowArea(t)}`);
    f.push(`행운: 색 ${t.lucky.color}, 숫자 ${t.lucky.number}, 방향 ${t.lucky.direction}`);
    f.push(`조언: ${t.advice}`);
  }
  if (input.daewoon) {
    const d = input.daewoon;
    const cur = d.currentIndex !== null ? d.pillars[d.currentIndex] : null;
    f.push(`대운수 ${d.daewoonsu}, ${d.direction === "forward" ? "순행" : "역행"}, 대운은 10년마다 바뀜`);
    if (cur) f.push(`지금 대운: ${cur.pillar} (${cur.startAge}~${cur.endAge}세), 천간 십성 ${cur.stemTenGod}`);
    else f.push("아직 첫 대운 전");
  }
  if (input.compat) {
    const c = input.compat;
    f.push(`궁합 등급: ${c.grade}`);
    f.push(`장점: ${c.strengths.map((k) => c.text[k]).join(" ")}`);
    if (c.cautions.length > 0) f.push(`조율 포인트: ${c.cautions.map((k) => c.text[k]).join(" ")}`);
  }
  return f;
}

export function templateNarrative(input: NarrativeInput): string {
  if (input.kind === "today" && input.today) {
    const t = input.today;
    return `오늘 일진은 ${t.day.pillar}이야. ${topArea(t)} 쪽 흐름이 제일 좋아 보여. ${lowArea(t)}은 살살 챙기자. 행운 색은 ${t.lucky.color}, 방향은 ${t.lucky.direction}! ${t.advice}`;
  }
  if (input.kind === "daewoon" && input.daewoon) {
    const d = input.daewoon;
    const cur = d.currentIndex !== null ? d.pillars[d.currentIndex] : null;
    if (!cur) return `대운은 ${d.daewoonsu}살 무렵부터 10년씩 바뀌어. 지금은 첫 대운이 오기 전이라 타고난 월주 기운으로 지내는 중이야.`;
    return `지금은 ${cur.pillar} 대운이야. ${cur.startAge}살부터 ${cur.endAge}살까지 이어지는 10년 흐름이고, ${cur.stemTenGod} 기운이 중심이야. 정해진 길이 아니라 날씨 같은 거니까, 나한테 맞는 우산만 챙기면 돼.`;
  }
  if (input.kind === "compat" && input.compat) {
    const c = input.compat;
    const s = c.strengths.map((k) => c.text[k])[0] ?? "";
    const caution = c.cautions.map((k) => c.text[k])[0];
    return `${input.targetName ? `${input.targetName}랑은 ` : ""}'${c.grade}' 궁합이야. ${s}${caution ? ` 그리고 ${caution}` : ""} 궁합은 재미로 보는 거고, 관계는 둘이 만들어 가는 거야.`;
  }
  if (input.chart) {
    const c = input.chart;
    const star = c.shinsal.find((s) => s.tone === "gift") ?? c.shinsal[0];
    return `너는 ${c.dayMaster.stem} 일간, '${c.dayMaster.title}' 타입이야. ${el(c.yongsin.yongsin)} 기운이 너를 편하게 해 줘.${star ? ` ${star.name}도 있어서 ${star.easy}이 있어.` : ""}${c.threePillarMode ? " 태어난 시간을 알면 더 자세히 봐 줄게." : ""}`;
  }
  return "오늘도 네 속도대로 가면 돼.";
}

/** LLM 출력 검증: 허용된 간지·숫자만, 금지어·이모지 없음, 길이 제한. */
export function validateNarrative(text: unknown, facts: string[]): string {
  if (typeof text !== "string") throw new Error("not_text");
  const t = text.trim();
  if (t.length < 10 || t.length > 320) throw new Error("bad_length");
  if (EMOJI.test(t)) throw new Error("emoji");
  for (const re of BANNED_PATTERNS) if (re.test(t)) throw new Error("banned");
  const factText = facts.join(" ");
  for (const m of t.match(GANZHI) ?? []) {
    if (!factText.includes(m)) throw new Error(`unknown_pillar:${m}`);
  }
  for (const n of t.match(/\d+/g) ?? []) {
    if (!new RegExp(`(^|\\D)${n}(\\D|$)`).test(factText)) throw new Error(`unknown_number:${n}`);
  }
  if (/(습니다|세요|해요|입니다)/.test(t)) throw new Error("not_banmal");
  return t;
}

export async function narrateSaju(
  input: NarrativeInput,
  options: { useLlm?: boolean } = {}
): Promise<NarrativeResult> {
  const facts = buildFacts(input);
  const fallback = templateNarrative(input);
  if (!options.useLlm) return { text: fallback, source: "template", facts };
  const res = await callLlmJson<{ text: string }>({
    kind: "reading",
    system:
      "너는 사주 펫이야. 친구에게 말하듯 반말로 2~3문장만 말해. 아래 사실만 써. 사실에 없는 간지, 숫자, 점수는 절대 만들지 마. " +
      "죽음·병·사고·이별·결혼 압박·숙명론은 말하지 마. 재미와 자기이해로, 바로 해 볼 수 있는 행동 하나로 끝내. 이모지 금지. " + PET_VOICE_RULE,
    messages: [
      {
        role: "user",
        content: `${input.petName ? `펫 이름: ${input.petName}\n` : ""}종류: ${input.kind}\n사실:\n- ${facts.join("\n- ")}\nJSON {"text": "..."} 로만 답해.`,
      },
    ],
    schema: {
      type: "object",
      properties: { text: { type: "string" } },
      required: ["text"],
    },
    fallback: () => ({ text: fallback }),
    validate: (raw) => ({ text: validateNarrative((raw as { text?: unknown })?.text, facts) }),
    config: { timeoutMs: 12_000 },
  });
  return { text: res.data.text, source: res.source, facts };
}

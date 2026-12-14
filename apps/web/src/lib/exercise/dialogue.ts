/**
 * Ported from eunji's exercise-pet prototype (branch eunji, docs/prototypes/exercise-pet).
 *
 * 운동 펫(시바)의 말: 대사 템플릿 · 안전 필터 3겹 · 로컬 LLM 작업(sport/chat/nudge/cheer).
 *   1겹 입력: 응급·위기·섭식 → LLM 없이 고정 문구 (checkExerciseInput)
 *   2겹 출력: 금지 표현 · 지어낸 포인트 표기 제거 · 사실에 없는 숫자 거절 (checkLine)
 *   3겹 행동: 완료·아픔·난이도 의도는 사용자의 원문 키워드로 한 번 더 확인 (confirmIntent)
 * LLM은 서버에서만 부른다 (callLlmJson: 로컬 Raon → Ollama → 템플릿, 생각 모드 끔).
 */
import { callLlmJson, type ChatTurn, type LlmCallConfig, type LlmSource } from "../llm/client";
import { checkEmergency, checkRisk, EMERGENCY_MESSAGE, fixedSafetyMessage } from "../safety";
import { PLAN_B_MINUTES } from "./rules";

/* ───────── 3-1. 대사 템플릿 (3차 계층, 기획서 9. 펫 대사) ───────── */

const pick = <T,>(a: readonly T[], seed?: number): T => a[seed === undefined ? Math.floor(Math.random() * a.length) : Math.abs(seed) % a.length];

export const LINES = {
  home: (done: number, target: number, goal: string) =>
    target === 0
      ? "이번 주는 푹 쉬어도 돼. 나도 같이 쉴게."
      : done >= target
        ? `이번 주 ${target}번 다 채웠어! 오늘은 나도 뒹굴뒹굴할래.`
        : `이번 주 ${target}번 중 ${done}번 했어! 오늘은 ${goal} 어때?`,
  suggestMain: (goal: string) => `오늘은 ${goal}만 같이 움직여 볼까?`,
  light: (item: string) => pick([`바빴구나. 3분만 해도 충분해! 오늘은 '${item}' 어때?`, `오늘은 가볍게 '${item}' 하자. 그것도 인정이야!`]),
  complete: () => pick(["해냈다! 네가 움직여서 나도 힘이 나.", "우와, 오늘도 해냈네! 나 지금 꼬리 엄청 흔들고 있어."]),
  completeLight: () => pick(["바쁜 날에도 3분을 챙겼네. 그게 진짜 대단해!", "짧아도 움직인 건 움직인 거야. 잘했어!"]),
  already: () => "오늘은 벌써 인증했어! 푹 쉬어도 돼.",
  restDay: () => pick(["오늘은 나도 뒹굴뒹굴할래.", "쉬는 날엔 같이 쉬자. 내일 또 보자!"]),
  sick: () => "알려 줘서 고마워. 오늘은 푹 쉬자, 이번 주 횟수도 하나 줄여 둘게.",
  sickAfterDone: () => "오늘은 이미 움직였으니 푹 쉬어. 계속 아프면 꼭 진료 받아 봐.",
  sickAgain: () => "오늘은 이미 쉬는 날로 해 뒀어. 따뜻하게 쉬어!",
  sickOngoing: () => "계속 아프면 운동 얘기는 잠깐 멈출게. 꼭 병원에서 진료를 받아 봐.",
  easier: (goal: string) => `알겠어! 이제 ${goal}로 해 보자.`,
  harder: (goal: string) => `좋아! 이제 ${goal}로 해 보자.`,
  cantEasier: () => "지금이 제일 가벼운 플랜이야. 이대로도 충분해!",
  cantHarder: () => "지금이 제일 높은 단계야. 진짜 대단해!",
  chat: () => pick(["응응, 듣고 있어!", "그랬구나. 이야기해 줘서 좋아!", "헤헤, 나도 너랑 얘기하는 거 좋아."]),
  photoUnknown: () => "사진이 잘 안 보여!",
  returnBack: () => "다시 만나서 반가워! 오늘은 3분만 하자.",
  nudge: (goal: string) => `오늘은 ${goal}만 같이 움직여 볼까? 바쁘면 3분도 좋아.`,
  painHold: () => "몸이 먼저야. 진료를 받고 괜찮아지면 다시 시작하자.",
  painResume: () => "다시 만나서 반가워! 천천히 시작하자.",
  suggestYes: (goal: string, weekly: number) => `좋아! 다음부터 ${goal}, 일주일에 ${weekly}번이야.`,
  suggestNo: () => "그래, 지금처럼 하자!",
  weekly: (weekly: number) => `좋아, 일주일에 ${weekly}번으로 할게!`,
  noted: () => "기록해 뒀어!",
};

export type ExerciseIntent = "complete" | "light" | "sick" | "sick_ongoing" | "easier" | "harder" | "chat";
export const INTENTS: readonly ExerciseIntent[] = ["complete", "light", "sick", "sick_ongoing", "easier", "harder", "chat"];

export function templateFor(intent: ExerciseIntent, goal: string, planB: string): string {
  const t: Partial<Record<ExerciseIntent, string>> = {
    complete: LINES.complete(),
    light: LINES.light(planB),
    sick: LINES.sick(),
    sick_ongoing: LINES.sickOngoing(),
    easier: LINES.easier(goal),
    harder: LINES.harder(goal),
  };
  return t[intent] ?? LINES.chat();
}

/* ───────── 4. 안전 필터 ───────── */

export type ExerciseSafetyLevel = "emergency" | "crisis" | "eating";
// 프로토타입 원문 정규식. 응급 신호는 공용 safety.ts(checkEmergency)에도 합쳐 두었다.
const CRISIS = /(죽고 ?싶|자살|사라지고 ?싶|자해|살기 ?싫|목숨을 끊)/;
const EATING = /(먹고 토|토하려고|일부러 토|굶어서 (빼|살)|굶을 거|안 먹고 (빼|운동)|씹고 뱉|폭식하고)/;

export const EXERCISE_FIXED: Record<ExerciseSafetyLevel, string> = {
  emergency: EMERGENCY_MESSAGE,
  crisis:
    "그 마음을 말해 줘서 고마워. 지금 많이 힘들다면 혼자 견디지 말고 자살예방상담전화 109(24시간)나 청소년상담 1388에 연락해 줘. 위급하면 119야.",
  eating:
    "몸을 아프게 하는 방법으로 무리하지 않았으면 좋겠어. 먹는 일로 마음이 힘들면 청소년상담 1388이나 가까운 병원과 꼭 이야기해 봐.",
};

/** 위기·응급은 펫 연기를 멈추고 고정 문구 (LLM을 거치지 않음). 우리 checkRisk도 함께 본다. */
export function checkExerciseInput(text: string): { level: ExerciseSafetyLevel; text: string } | null {
  const t = String(text ?? "").replace(/\s+/g, " ");
  if (checkEmergency(t)) return { level: "emergency", text: EXERCISE_FIXED.emergency };
  if (CRISIS.test(t)) return { level: "crisis", text: EXERCISE_FIXED.crisis };
  if (EATING.test(t)) return { level: "eating", text: EXERCISE_FIXED.eating };
  const risk = checkRisk(t);
  if (risk.risk) return { level: risk.kind === "eating_disorder" ? "eating" : "crisis", text: fixedSafetyMessage(risk.kind) };
  return null;
}

/** 금지: 죄책감 주기, 남과 비교, 몸매·체중 평가, 통증을 참으라는 말 */
export const FORBID =
  /(게으|한심|실망|왜 (이것밖에|안 했)|벌을|다른 사람(들)?은|남들은|친구들은 다|살(이)? ?(빠|쪄|찌)|뚱뚱|날씬|체중|몸무게|몸매|뱃살|참고 (해|하)|참아|아파도 (해|하|조금)|그 정도는 괜찮)/;

/** 지어낸 포인트 표기 제거 */
export function stripPoints(t: string): string {
  return t.replace(/\(?\s*\+?\s*\d+\s*(XP|xp|경험치|포인트|코인|점|P(?![A-Za-z]))\s*\)?/g, "").replace(/\s{2,}/g, " ").trim();
}

/** 사실(facts)에 없는 숫자 */
export function strayNumbers(text: string, facts: unknown): string[] {
  const ok = new Set((JSON.stringify(facts).match(/\d+(\.\d+)?/g) ?? []).flatMap((n) => [n, String(+n)]));
  return (text.match(/\d+(\.\d+)?/g) ?? []).filter((n) => !ok.has(n) && !ok.has(String(+n)));
}

export function checkLine(text: unknown, facts: unknown, max = 120): { ok: true; value: string } | { ok: false; why: string } {
  const t = stripPoints(String(text ?? "").trim());
  if (!t) return { ok: false, why: "빈 대사" };
  if (t.length > max) return { ok: false, why: "너무 김" };
  if (FORBID.test(t)) return { ok: false, why: "금지 표현" };
  const s = strayNumbers(t, facts);
  if (s.length) return { ok: false, why: `사실에 없는 숫자 ${s.join(",")}` };
  return { ok: true, value: t };
}

/* ───────── 의도: 키워드 분류 + 원문 재확인 ───────── */

const KW = {
  sick: /(아파|아프|통증|다쳤|결려|쑤셔|삐었|접질|부었|욱신)/,
  ongoing: /(계속|며칠|오래|안 ?나아|낫지 않|일주일|몇 주|자꾸)/,
  complete: /(했어|했다|했음|했지|완료|끝났|끝냈|다녀왔|뛰었|걸었|마쳤|해냈|인증|끝!|다 함|하고 왔)/,
  notDone: /(안 ?했|못 ?했|하기 ?싫|할까|해야|하려고|할 거|할게|좋아했|싫어했|생각했|걱정했|말했|얘기했|궁금했)/,
  light: /(가볍게|바빠|바쁘|힘들|피곤|지쳤|지쳐|3분|플랜 ?b|야근|시간이 없)/i,
  easier: /(줄여|낮춰|쉽게 해|덜 하|너무 (많|힘들어|어려))/,
  harder: /(늘려|올려|어렵게|더 하고 싶|더 할래|부족해)/,
};

export function keywordIntent(t: string): ExerciseIntent {
  if (KW.sick.test(t) && KW.ongoing.test(t)) return "sick_ongoing";
  if (KW.sick.test(t)) return "sick";
  if (KW.complete.test(t) && !KW.notDone.test(t)) return "complete";
  if (KW.easier.test(t)) return "easier";
  if (KW.harder.test(t)) return "harder";
  if (KW.light.test(t)) return "light";
  return "chat";
}

/** LLM이 말만 보고 완료 처리하지 못하게 원문으로 재확인 */
export function confirmIntent(i: ExerciseIntent, t: string): ExerciseIntent {
  switch (i) {
    case "complete":
      return KW.complete.test(t) && !KW.notDone.test(t) ? "complete" : "chat";
    case "sick":
      return KW.sick.test(t) ? "sick" : "chat";
    case "sick_ongoing":
      return KW.sick.test(t) ? (KW.ongoing.test(t) ? "sick_ongoing" : "sick") : "chat";
    case "easier":
      return KW.easier.test(t) || KW.light.test(t) ? "easier" : "chat";
    case "harder":
      return KW.harder.test(t) ? "harder" : "chat";
    case "light":
      return KW.light.test(t) ? "light" : "chat";
    default:
      return "chat";
  }
}

/** 운동 얘기로 볼 만한 말인지 (아니면 일반 대화 경로도 가능하지만, 운동 펫은 늘 이 경로로 답한다). */
export function isExerciseTalk(t: string): boolean {
  return keywordIntent(t) !== "chat";
}

/* ───────── 5. AI 작업 (서버 전용) ───────── */

export const PERSONA = (name: string) => `너는 운동 펫 "${name}"(시바견)이다. 성격은 다정이. 반말로 두 문장 이내, 짧게 말한다.
금지: 혼내기·죄책감 주기, 남과 비교, 몸매·체중 평가, 통증을 참으라는 말, 의학적 진단.
포인트·XP·코인 숫자는 말하지 마라(앱이 따로 알려 준다). 목표를 네가 바꾸거나 지어내지 말고, 숫자는 사실(facts)에 있는 것만 써라.`;

const NOT_EXERCISE = /(게임|공부|잠|숙제|티비|tv|유튜브|넷플|먹기|쇼핑|ㅋ|ㅎ)/i;

/** AI 1. 기타 종목 이해 */
export async function aiSport(text: string, config?: LlmCallConfig): Promise<{ isExercise: boolean; name: string; source: LlmSource }> {
  const raw = String(text ?? "").trim().slice(0, 30);
  const r = await callLlmJson<{ isExercise: boolean; name: string }>({
    kind: "chat",
    system:
      "사용자가 적은 운동 종목 이름을 이해한다. 몸을 움직이는 운동이면 isExercise=true, name은 화면에 보일 짧은 한국어 이름(8자 이내, 원래 뜻 유지). 운동이 아니거나 뜻을 알 수 없으면 isExercise=false. JSON만.",
    messages: [{ role: "user", content: `종목: ${raw}` }],
    schema: { type: "object", properties: { isExercise: { type: "boolean" }, name: { type: "string" } }, required: ["isExercise", "name"], additionalProperties: false },
    validate: (v) => {
      const o = v as { isExercise?: unknown; name?: unknown };
      if (typeof o?.isExercise !== "boolean") throw new Error("isExercise 없음");
      return { isExercise: o.isExercise, name: String(o.name || raw).trim().slice(0, 12) || raw };
    },
    fallback: () => ({ isExercise: /[가-힣a-zA-Z]/.test(raw) && !NOT_EXERCISE.test(raw), name: raw.slice(0, 12) }),
    config,
  });
  // 운동이 아닌 말(게임·공부 등)은 LLM이 뭐라 하든 막는다.
  const isExercise = r.data.isExercise && !NOT_EXERCISE.test(raw) && raw.length > 0;
  return { isExercise, name: r.data.name, source: r.source };
}

export interface ChatFacts {
  goal: string;
  week: { done: number; target: number };
  today: string;
  planB: string;
  planBMinutes: number;
}

/** AI 2. 대화 에이전트: 의도 + 대답 + 기억 노트 */
export async function aiChat(input: {
  petName: string;
  text: string;
  facts: ChatFacts;
  memoryNote: string;
  recentTurns: ChatTurn[];
  config?: LlmCallConfig;
}): Promise<{ intent: ExerciseIntent; reply: string; memoryNote: string; source: LlmSource }> {
  const { text, facts, memoryNote } = input;
  const r = await callLlmJson<{ intent: ExerciseIntent; reply: string; memoryNote: string }>({
    kind: "chat",
    system: `${PERSONA(input.petName)}
사용자의 말에서 의도(intent)를 하나 고른다:
- complete: 오늘 운동을 이미 했다고 말함
- light: 바쁘거나 힘들어서 오늘은 가볍게 하고 싶음
- sick: 아파서 쉬고 싶음
- sick_ongoing: 통증이 며칠째 계속된다고 말함
- easier: 목표를 줄여 달라고 함
- harder: 목표를 늘려 달라고 함
- chat: 그 외 대화
reply는 그 의도에 맞는 펫의 대답. memoryNote는 다음 대화를 위해 기억할 사용자 정보 한 줄(60자 이내).
기존 메모를 유지하며 갱신하고, 병명·체중 같은 민감한 건강 정보는 적지 마라. JSON만.`,
    messages: [
      { role: "user", content: JSON.stringify({ facts, memoryNote, recentTurns: input.recentTurns.slice(-10).map((t) => ({ role: t.role, text: t.content })), message: text }) },
    ],
    schema: {
      type: "object",
      properties: { intent: { type: "string", enum: [...INTENTS] }, reply: { type: "string" }, memoryNote: { type: "string" } },
      required: ["intent", "reply", "memoryNote"],
      additionalProperties: false,
    },
    validate: (raw) => {
      const v = raw as { intent?: unknown; reply?: unknown; memoryNote?: unknown };
      if (!INTENTS.includes(v?.intent as ExerciseIntent)) throw new Error("intent 값");
      const line = checkLine(v.reply, { facts, text });
      if (!line.ok) throw new Error(line.why);
      return { intent: v.intent as ExerciseIntent, reply: line.value, memoryNote: cleanMemoryNote(v.memoryNote, memoryNote) };
    },
    fallback: () => {
      const intent = keywordIntent(text);
      return { intent, reply: templateFor(intent, facts.goal, facts.planB), memoryNote };
    },
    config: { temperature: 0.5, ...input.config },
  });
  return { ...r.data, source: r.source };
}

const SENSITIVE_NOTE = /(\d+(\.\d+)?\s*(kg|킬로|키로)|체중|몸무게|병명|진단|우울|자살|자해|섭식|거식|폭식|디스크|당뇨|고혈압|암\b)/;
/** 기억 노트: 60자 이내, 민감한 건강 정보는 저장하지 않는다 (있으면 이전 메모 유지). */
export function cleanMemoryNote(next: unknown, prev: string): string {
  const t = String(next ?? "").replace(/\s+/g, " ").trim().slice(0, 60);
  if (!t) return prev;
  if (SENSITIVE_NOTE.test(t) || checkRisk(t).risk || checkEmergency(t)) return prev;
  return t;
}

/** AI 4. 펫이 먼저 말 걸기 · 완료 축하 */
export async function aiLine(input: {
  event: "nudge" | "cheer";
  petName: string;
  facts: Record<string, unknown>;
  memoryNote: string;
  template: string;
  config?: LlmCallConfig;
}): Promise<{ text: string; source: LlmSource }> {
  const what =
    input.event === "nudge"
      ? "저녁이다. 오늘 아직 운동하지 않은 유저에게 부담 없이 먼저 말을 건다. 오늘 목표를 한 번 언급하고, 바쁘면 3분만 해도 된다는 느낌으로."
      : "유저가 방금 운동을 인증했다. 기쁘게 축하한다.";
  const facts = { planBMinutes: PLAN_B_MINUTES, ...input.facts };
  const r = await callLlmJson<string>({
    kind: "chat",
    system: `${PERSONA(input.petName)}\n${what} JSON {"text": "..."}만.`,
    messages: [{ role: "user", content: JSON.stringify({ facts, memoryNote: input.memoryNote }) }],
    schema: { type: "object", properties: { text: { type: "string" } }, required: ["text"], additionalProperties: false },
    validate: (raw) => {
      const line = checkLine((raw as { text?: unknown })?.text, facts, 90);
      if (!line.ok) throw new Error(line.why);
      return line.value;
    },
    fallback: () => input.template,
    config: { temperature: 0.7, ...input.config },
  });
  return { text: r.data, source: r.source };
}

/* ───────── 대화 한 턴 (runPetDialogue의 운동 펫 분기) ───────── */

export interface ExerciseTurnResult {
  intent: string;
  reply: string;
  factBadge: string | null;
  source: LlmSource | "safety";
  safety?: { level: ExerciseSafetyLevel; text: string };
}

/**
 * 운동 펫 대화 한 턴: 안전 1겹 → LLM 의도+대답(+기억 노트) → 원문 재확인 → 규칙이 행동.
 * LLM이 고른 의도가 재확인에서 바뀌면 그 의도의 템플릿 대사로 답한다.
 */
export async function runExerciseDialogueTurn(params: {
  userId: number;
  petId: number;
  message: string;
  recentTurns?: ChatTurn[];
  config?: LlmCallConfig;
}): Promise<ExerciseTurnResult | null> {
  const svc = await import("./service");
  const { prisma } = await import("../db");
  const { userId, petId, message } = params;
  const pet = await prisma.pet.findFirst({ where: { id: petId, userId }, include: { exerciseProfile: true } });
  if (!pet || pet.category !== "exercise") return null;

  const hit = checkExerciseInput(message);
  if (hit) {
    if (hit.level === "emergency" && pet.exerciseProfile) await svc.markExerciseSick(userId, petId, true);
    return { intent: "safety_block", reply: hit.text, factBadge: null, source: "safety", safety: hit };
  }
  if (!pet.exerciseProfile) {
    return { intent: "exercise_setup", reply: "같이 할 운동부터 정하자! '운동 설정'에서 탭 세 번이면 돼.", factBadge: null, source: "template" };
  }

  const home = await svc.getExerciseToday(userId, petId);
  if (home.needsSetup) return null;
  const facts: ChatFacts = {
    goal: home.profile.goal,
    week: { done: home.week.done, target: home.week.target },
    today: home.status === "done-main" ? "메인 완료" : home.status === "done-planB" ? "플랜 B 완료" : home.status === "sick" ? "아파서 쉼" : "아직",
    planB: home.today.planB,
    planBMinutes: PLAN_B_MINUTES,
  };
  const v = await aiChat({ petName: pet.name, text: message, facts, memoryNote: pet.exerciseProfile.memoryNote, recentTurns: params.recentTurns ?? [], config: params.config });
  const intent = confirmIntent(v.intent, message);
  let reply = intent === v.intent ? v.reply : templateFor(intent, facts.goal, facts.planB);
  let factBadge: string | null = null;
  const doneToday = home.status.startsWith("done");

  if (intent === "complete") {
    // 대화로 "다 했어"는 하루 한 번만 인정. 플랜 B 뒤 메인 차액은 사진/버튼으로만.
    if (doneToday) reply = LINES.already();
    else {
      const r = await svc.completeExercise(userId, petId, "chat");
      if (r.already) reply = LINES.already();
      else factBadge = `${r.kind === "planB" ? "플랜 B" : "운동"} 인증 +${r.granted!.points}P`;
    }
  } else if (intent === "sick" || intent === "sick_ongoing") {
    const r = await svc.markExerciseSick(userId, petId, intent === "sick_ongoing");
    if (intent === "sick") reply = r.afterDone ? LINES.sickAfterDone() : r.again ? LINES.sickAgain() : reply;
  } else if (intent === "light") {
    if (!doneToday) reply = (await svc.setExerciseMode(userId, petId, "planB")).line;
  } else if (intent === "easier" || intent === "harder") {
    reply = (await svc.adjustExercisePlan(userId, petId, intent)).line;
  }
  if (v.memoryNote !== pet.exerciseProfile.memoryNote) await svc.saveExerciseMemoryNote(petId, v.memoryNote);
  return { intent: `exercise_${intent}`, reply, factBadge, source: v.source };
}

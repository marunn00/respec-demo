import type { DialogueChip } from "@respec/dialogue-director";
import {
  TRAINING_CARDS,
  buildSystemPromptAddons as buildPetCareAddons,
  retrieveRagSnippets,
  type TrainingCard,
} from "@respec/domain-pet-care";
import {
  STUDY_TYPE_META_KO,
  buildSystemPromptAddons as buildStudyScheduleAddons,
  getKoreanHolidayName,
  isKoreanHoliday,
  scaledLoadMin,
  selectMode,
  seoulDate,
  solveFreeSlots,
  type AcademyBlock,
  type Slot,
  type StudyMode,
  type StudyType,
  type TimeBlock,
} from "@respec/domain-study-schedule";
import { COMPANION_MEMORY_KEYS, SCHEDULE_MEMORY_KEYS } from "../pets";

export type PetRewardEventType =
  | "health_question"
  | "curiosity_question"
  | "diary"
  | "daily_care";

export interface DomainChatContext {
  promptAddon: string;
  offlineReply: string;
  chips: DialogueChip[];
  rewardEventType?: PetRewardEventType;
}

interface PetCareMatch {
  trainingCard?: TrainingCard;
  dogHouseTraining?: boolean;
  healthTopic?: "appetite" | "stool" | "vomit" | "general_health";
  isDiary?: boolean;
  isCuriosity?: boolean;
}

function getMemoryValue(
  memories: { key: string; content: string }[],
  key: string
): string | undefined {
  return memories.find((m) => m.key === key)?.content;
}

function inferPetSpecies(
  memories: { key: string; content: string }[],
  message: string
): "dog" | "cat" | "none" {
  if (/고양이|냥이|캣|모래/.test(message)) return "cat";
  if (/강아지|멍멍|댕댕|말티즈|푸들|포메|치와와|시바|리트리버|견/.test(message)) {
    return "dog";
  }
  const saved = getMemoryValue(memories, COMPANION_MEMORY_KEYS.petSpecies);
  return saved === "dog" || saved === "cat" ? saved : "none";
}

function matchPetCareIntent(
  message: string,
  species: "dog" | "cat" | "none"
): PetCareMatch {
  const normalized = message.normalize("NFC");

  const isEliminationBehavior =
    /(배변|소변|오줌|쉬|응가|똥|화장실|패드)[^.?!\n]{0,20}(이상한\s*곳|실수|아무\s*데나|아무데나|안\s*가려|못\s*가려|이불|소파|바닥|밖)/.test(
      normalized
    ) ||
    /(이상한\s*곳|아무\s*데나|아무데나|패드\s*밖)[^.?!\n]{0,16}(배변|소변|오줌|쉬|응가|똥|싸|눠|봐)/.test(
      normalized
    );

  if (isEliminationBehavior) {
    if (species === "cat") {
      return {
        trainingCard: TRAINING_CARDS.find((c) => c.id === "litter-box-accident"),
      };
    }
    return { dogHouseTraining: true };
  }

  if (/(혼자|분리\s*불안|외출|집\s*비우)[^.?!\n]{0,20}(짖|울|하울링)/.test(normalized) || /짖(어|음|어서|네)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "separation-barking"),
    };
  }
  if (/(산책|리드줄|목줄)[^.?!\n]{0,18}(당겨|당김|끌|뛰쳐)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "leash-pulling"),
    };
  }
  if (/(발|발바닥|다리)[^.?!\n]{0,12}(핥|깨물)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "night-paw-licking"),
    };
  }
  if (species === "cat" && /(밤|새벽)[^.?!\n]{0,14}(울|야옹|깨워)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "cat-night-crying"),
    };
  }
  if (/(양치|칫솔|빗질|브러싱)[^.?!\n]{0,16}(거부|싫어|물|도망|안\s*해)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "brushing-aversion"),
    };
  }
  if (/(밥그릇|식기|사료|간식|장난감|개껌)[^.?!\n]{0,16}(으르렁|물려|지켜|뺏|경계)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "resource-guarding"),
    };
  }
  if (/(초인종|벨|택배|현관|문\s*소리)[^.?!\n]{0,16}(짖|흥분|뛰어|난리)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "doorbell-barking"),
    };
  }
  if (/(손|발|발목|옷|사람)[^.?!\n]{0,12}(깨물|물어|입질|씹어)/.test(normalized) || /입질/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "nipping-biting"),
    };
  }
  if (/(이동장|켄넬|캐리어|병원\s*갈)[^.?!\n]{0,16}(거부|안\s*들어가|무서|숨어|싫어)/.test(normalized)) {
    return {
      trainingCard: TRAINING_CARDS.find((c) => c.id === "carrier-fear"),
    };
  }

  if (/(밥|사료|간식|식욕)[^.?!\n]{0,18}(안\s*먹|잘\s*안|거부|남겨|줄었|없어|안먹)/.test(normalized)) {
    return { healthTopic: "appetite" };
  }
  if (/(설사|묽은\s*변|변비|대변|똥)[^.?!\n]{0,16}(이상|묽|안\s*싸|못\s*싸|딱딱|색)/.test(normalized)) {
    return { healthTopic: "stool" };
  }
  if (/(토했|토해|구토|게워|구역질)/.test(normalized)) {
    return { healthTopic: "vomit" };
  }
  if (/(기력|무기력|축\s*처|열|콧물|재채기|기침|귀\s*긁|눈곱|아파|병원)/.test(normalized)) {
    return { healthTopic: "general_health" };
  }

  if (
    /(산책했|산책\s*다녀|밥\s*줬|간식\s*줬|목욕했|양치했|빗질했|화장실\s*치웠|놀아\s*줬|일기|오늘\s*기록|잘\s*먹었|잘\s*잤)/.test(
      normalized
    )
  ) {
    return { isDiary: true };
  }

  if (/[?？]|(왜|어떻게|궁금|원인|알려\s*줘|뭐야|괜찮을|방법|얼마나|몇\s*번)/.test(normalized)) {
    return { isCuriosity: true };
  }

  return {};
}

function buildPetCareContext(params: {
  userId: number;
  petId: number;
  nickname: string;
  message: string;
  memories: { key: string; content: string }[];
}): DomainChatContext {
  const species = inferPetSpecies(params.memories, params.message);
  const petRealName = getMemoryValue(params.memories, COMPANION_MEMORY_KEYS.petName);
  const subjectLabel = petRealName
    ? `${petRealName}`
    : species === "dog"
      ? "강아지"
      : species === "cat"
        ? "고양이"
        : "반려동물";

  const snippets = retrieveRagSnippets(params.message, 2);
  const match = matchPetCareIntent(params.message, species);
  const baseAddon = buildPetCareAddons({
    userId: params.userId,
    petId: params.petId,
    nickname: params.nickname,
    now: new Date(),
    petSpecies: species,
    memorySummary: petRealName ? `반려동물 이름: ${petRealName}` : undefined,
  });

  const sections = [baseAddon];
  if (snippets.length > 0) {
    sections.push(
      "[참고 지식 카드]\n" +
        snippets.map((s) => `- ${s.title}: ${s.text}`).join("\n")
    );
  }

  if (match.dogHouseTraining) {
    sections.push(
      "[매칭 훈련 가이드: 강아지 배변 장소 훈련]\n" +
        "- 원인: 스트레스, 환경 변화, 배변 패드 청결·위치 불만, 이전 냄새 잔존 또는 비뇨기 불편감일 수 있어요. 혼내면 숨어서 실수할 수 있어요.\n" +
        "- 미니 훈련: 1) 실수한 자리는 효소 세정제로 냄새를 완전히 지워요. 2) 기상·식사·놀이 직후 패드로 안내하고 성공 즉시 간식으로 칭찬해요. 3) 패드는 조용하고 밥그릇과 떨어진 곳에 두고 자주 갈아 줘요.\n" +
        "- 병원 기준: 갑자기 소변 횟수가 너무 잦거나 힘들어하면 동물병원에서 비뇨기 확인을 권해요."
    );
    return {
      promptAddon: "\n\n" + sections.join("\n\n"),
      offlineReply: `${subjectLabel}가 이상한 곳에 배변하는 건 환경·패드 위치·냄새가 남았거나 스트레스가 원인일 수 있어, 혼내기보다 원인을 먼저 살피는 게 좋아. 실수한 자리는 효소 세정제로 닦고, 식사·기상 직후 패드에서 성공했을 때 바로 칭찬해 줘. 갑자기 소변을 자주 보거나 힘들어하면 동물병원 확인도 권해!`,
      rewardEventType: "curiosity_question",
      chips: [
        {
          label: "[루틴에 추가] 배변 패드 성공 즉시 칭찬·청소",
          intentId: "dog_potty_training",
          actionType: "propose_training_routine",
          payload: {
            trainingId: "dog-potty-training",
            routineTitle: "식사·기상 직후 배변 패드 안내 및 즉시 칭찬",
          },
        },
        {
          label: "최근에 패드 위치나 집 환경이 바뀐 적 있나요?",
          intentId: "dog_potty_followup_env",
          actionType: "rag_card",
        },
        {
          label: "배변 횟수나 소변 색도 이상해요",
          intentId: "pet_health_check",
          actionType: "rag_card",
        },
      ],
    };
  }

  if (match.trainingCard) {
    const card = match.trainingCard;
    sections.push(
      `[매칭 훈련 카드: ${card.title}]\n` +
        `- 원인: ${card.cause}\n` +
        `- 미니 훈련: ${card.miniTraining.join(" / ")}\n` +
        `- 2단계 행동 질문: ${card.followUpQuestions.join(" / ")}\n` +
        (card.vetNote ? `- 병원 기준: ${card.vetNote}` : "")
    );
    const followUpChips: DialogueChip[] = card.followUpQuestions.slice(0, 2).map((q, idx) => ({
      label: q,
      intentId: `behavior_q_${card.id}_${idx + 1}`,
      actionType: "rag_card",
    }));
    return {
      promptAddon: "\n\n" + sections.join("\n\n"),
      offlineReply: `${card.cause} 우선 오늘 5분만 이렇게 해 보자: ${card.miniTraining[0]} ${card.miniTraining[1] ?? ""}${card.vetNote ? ` ${card.vetNote}` : ""}`.trim(),
      rewardEventType: "curiosity_question",
      chips: [
        {
          label: `[루틴에 추가] ${card.routine.title}`,
          intentId: `training_${card.id}`,
          actionType: "propose_training_routine",
          payload: {
            trainingId: card.id,
            routineTitle: card.routine.title,
          },
        },
        ...followUpChips,
      ],
    };
  }

  if (match.healthTopic === "appetite") {
    sections.push(
      "[비수의학 건강 관찰 기록 가이드: 식욕 변화]\n" +
        "- 정책: 수의학적 지식·진단·원인 추정은 절대 제공하지 않고, 관찰 기록 정리와 동물병원 연결만 돕는다.\n" +
        "- 병원 안내(첫 문장): 식욕 변화가 이어지거나 물 거부·구토·설사·무기력이 함께 보이면 동물병원 상담을 권한다.\n" +
        "- 관찰 메모 3가지: 1) 마지막 식사 시각과 음수량, 2) 구토·설사·행동 변화 유무, 3) 최근 사료나 환경 변화.\n" +
        "- 금지: 병명 진단·처방 금지, 건강 이상을 루틴으로 추가하지 않음."
    );
    return {
      promptAddon: "\n\n" + sections.join("\n\n"),
      offlineReply: `수의학적 진단이나 의학 안내를 대신할 수는 없어서, ${subjectLabel}의 식욕 변화가 이어지거나 무기력·구토·설사가 함께 보이면 동물병원에서 확인받는 게 가장 안전해. 병원 문진에 바로 보여 줄 수 있도록 ① 마지막 식사 시각·음수량 ② 구토·변 상태 변화 ③ 최근 사료·환경 변화 3가지만 여기에 관찰 메모로 남겨 둘까?`,
      rewardEventType: "health_question",
      chips: [
        { label: "물도 잘 안 마시고 기운이 없어요", intentId: "pet_health_appetite_low_energy", actionType: "rag_card" },
        { label: "구토나 설사도 같이 있어요", intentId: "pet_health_appetite_gi", actionType: "rag_card" },
        { label: "간식은 먹고 평소처럼 활발해요 (관찰 기록)", intentId: "pet_health_appetite_picky", actionType: "rag_card" },
      ],
    };
  }

  if (match.healthTopic === "stool" || match.healthTopic === "vomit" || match.healthTopic === "general_health") {
    sections.push(
      "[비수의학 건강 관찰 기록 가이드: 일반 이상 신호]\n" +
        "- 정책: 수의학적 지식·진단·처방은 제공하지 않고, 관찰 메모 누적과 동물병원 방문 안내만 수행한다.\n" +
        "- 병원 안내(첫 문장): 증상이 이어지거나 반복 구토·혈변·무기력·호흡 이상이 보이면 바로 동물병원에 문의하세요.\n" +
        "- 관찰 메모: 시작 시각, 횟수, 식욕·음수량, 배변 상태를 기록해 두면 병원 문진 요약표로 바로 정리돼요.\n" +
        "- 금지: 병명 단정·약 복용 지시 금지, 루틴화 금지."
    );
    return {
      promptAddon: "\n\n" + sections.join("\n\n"),
      offlineReply: `수의학적 진단이나 치료 안내는 제공할 수 없지만, 증상이 이어지거나 구토·혈변·무기력이 동반되면 바로 동물병원에 문의하는 게 안전해. 진료 때 그대로 보여 줄 수 있게 시작 시각, 횟수, 물·밥 섭취 상태를 관찰 메모로 남겨 두면 문진 요약표에 자동 정리해 둘게.`,
      rewardEventType: "health_question",
      chips: [
        { label: "하루 넘게 이어지고 있어요 (관찰 기록)", intentId: "pet_health_duration", actionType: "rag_card" },
        { label: "밥이랑 물은 평소처럼 먹어요 (관찰 기록)", intentId: "pet_health_stable", actionType: "rag_card" },
      ],
    };
  }

  if (match.isDiary) {
    sections.push(
      "[반려동물 일기·케어 기록]\n- 보호자가 오늘 챙겨 준 일상을 따뜻하게 공감하고, 다음 케어나 관찰 메모를 가볍게 격려하라."
    );
    return {
      promptAddon: "\n\n" + sections.join("\n\n"),
      offlineReply: `오늘 ${subjectLabel} 챙겨 준 이야기 들려줘서 고마워! 이렇게 차곡차곡 기록해 두면 작은 변화도 금방 알아챌 수 있어. 오늘 ${subjectLabel} 기분은 어땠어?`,
      rewardEventType: "diary",
      chips: [
        { label: "오늘 기분도 좋아 보이고 밥도 잘 먹었어", intentId: "pet_diary_mood", actionType: "rag_card" },
        { label: "요즘 신경 쓰이는 행동이 하나 있어", intentId: "pet_behavior", actionType: "rag_card" },
      ],
    };
  }

  const ragFallback =
    snippets.length > 0
      ? `${snippets[0].text} ${subjectLabel}에게 요즘 특별히 신경 쓰이는 행동이나 변화가 있으면 편하게 말해 줘.`
      : `${subjectLabel}에 대해 어떤 점이 가장 궁금해? 배변·짖음 같은 행동 고민이나 식욕·변 상태 같은 건강 관찰을 구체적으로 말해 주면 기준에 맞춰 같이 정리해 줄게.`;

  return {
    promptAddon: "\n\n" + sections.join("\n\n"),
    offlineReply: ragFallback,
    rewardEventType: match.isCuriosity ? "curiosity_question" : undefined,
    chips: [
      { label: "배변·짖음 같은 행동 고민이 있어요", intentId: "pet_behavior", actionType: "rag_card" },
      { label: "밥·컨디션이 평소랑 달라요", intentId: "pet_health", actionType: "rag_card" },
    ],
  };
}

function parseKoreanDays(chunk: string): number[] {
  const days = new Set<number>();
  if (/평일/.test(chunk)) {
    [1, 2, 3, 4, 5].forEach((d) => days.add(d));
  }
  if (/주말/.test(chunk)) {
    [0, 6].forEach((d) => days.add(d));
  }
  if (/매일/.test(chunk)) {
    [0, 1, 2, 3, 4, 5, 6].forEach((d) => days.add(d));
  }
  const map: Array<[RegExp, number]> = [
    [/일(?:요일)?(?![\uAC00-\uD7A3])|(?<=월화수목금토)일/, 0],
    [/월/, 1],
    [/화/, 2],
    [/수/, 3],
    [/목/, 4],
    [/금/, 5],
    [/토/, 6],
  ];
  for (const [re, idx] of map) {
    if (re.test(chunk)) days.add(idx);
  }
  return days.size > 0 ? [...days].sort() : [1, 2, 3, 4, 5];
}

function to24Hour(hour: number, context: string): number {
  if (hour >= 13) return Math.min(23, hour);
  if (/오후|저녁|밤|학원/.test(context) && hour >= 1 && hour <= 11) {
    return hour + 12;
  }
  if (hour >= 1 && hour <= 6 && !/오전|새벽|아침/.test(context)) {
    return hour + 12;
  }
  return hour;
}

function formatMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function parseScheduleFromText(rawText: string): {
  school: TimeBlock[];
  academy: AcademyBlock[];
} {
  const school: TimeBlock[] = [];
  const academy: AcademyBlock[] = [];
  const segments = rawText.split(/[,/\n]+/).map((s) => s.trim()).filter(Boolean);

  for (const seg of segments) {
    const rangeMatch = seg.match(/(\d{1,2})\s*(?::(\d{2}))?\s*시?\s*[~\-부터]\s*(\d{1,2})\s*(?::(\d{2}))?\s*시?/);
    const singleMatch = !rangeMatch ? seg.match(/(\d{1,2})\s*(?::(\d{2}))?\s*시/) : null;

    if (!rangeMatch && !singleMatch) continue;

    const days = parseKoreanDays(seg);
    const isAcademy = /학원|과외|수업|영어|수학|국어|과학|코딩/.test(seg) && !/학교/.test(seg);

    let startMin: number;
    let endMin: number;
    if (rangeMatch) {
      const sh = to24Hour(Number(rangeMatch[1]), seg);
      const sm = Number(rangeMatch[2] ?? "0");
      const eh = to24Hour(Number(rangeMatch[3]), seg);
      const em = Number(rangeMatch[4] ?? "0");
      startMin = sh * 60 + sm;
      endMin = eh * 60 + em;
      if (endMin <= startMin) endMin = Math.min(23 * 60, startMin + 120);
    } else {
      const sh = to24Hour(Number(singleMatch![1]), seg);
      const sm = Number(singleMatch![2] ?? "0");
      startMin = sh * 60 + sm;
      endMin = Math.min(23 * 60, startMin + 120);
    }

    for (const day of days) {
      if (isAcademy) {
        academy.push({ day, startMin, endMin, travelMin: 20 });
      } else {
        school.push({ day, startMin, endMin });
      }
    }
  }

  if (school.length === 0 && academy.length > 0) {
    for (const day of [1, 2, 3, 4, 5]) {
      school.push({ day, startMin: 9 * 60, endMin: 16 * 60 });
    }
  }

  return { school, academy };
}

function pickRecommendedSlots(slots: Slot[]): Slot[] {
  return slots
    .filter((s) => s.endMin - s.startMin >= 30 && s.startMin >= 15 * 60)
    .slice(0, 2);
}

const STUDY_MODE_KO: Readonly<Record<StudyMode, { label: string; tip: string }>> = {
  semester: { label: "학기 리듬 모드", tip: "평소 리듬대로 30~40분 핵심 블록을 꾸준히 이어가자." },
  "exam-prep": { label: "시험 집중 모드 (D-14)", tip: "시험이 가까워졌어. 약한 과목 2~3블록만 압축해서 끝내자." },
  vacation: { label: "방학 여유 모드", tip: "방학엔 무리하지 말고 가벼운 1~2블록으로 리듬만 유지하자." },
  recovery: { label: "공휴일·휴식 모드", tip: "쉬는 날이야! 오늘은 15분 워밍업만 해도 보너스야." },
  "academy-heavy": { label: "학원 집중일 모드", tip: "학원 시간이 긴 날이니 20분 이내 짧은 복습 1블록이면 충분해." },
};

function parseSavedStudyType(raw: string | undefined): StudyType | null {
  if (raw === "cram" || raw === "planner" || raw === "deep-focus-by-subject") {
    return raw;
  }
  return null;
}

function parseSavedExamDates(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s));
}

function buildScheduleContext(params: {
  userId: number;
  petId: number;
  nickname: string;
  message: string;
  memories: { key: string; content: string }[];
}): DomainChatContext {
  const now = new Date();
  const today = seoulDate(now);
  const holidayName = getKoreanHolidayName(today);
  const savedTimetable = getMemoryValue(
    params.memories,
    SCHEDULE_MEMORY_KEYS.timetableSummary
  );
  const focusSubjects =
    getMemoryValue(params.memories, SCHEDULE_MEMORY_KEYS.focusSubjects) ??
    "핵심 과목 복습";
  const studyType = parseSavedStudyType(
    getMemoryValue(params.memories, SCHEDULE_MEMORY_KEYS.studyType)
  );
  const examDates = parseSavedExamDates(
    getMemoryValue(params.memories, SCHEDULE_MEMORY_KEYS.examDates)
  );
  const isVacation =
    getMemoryValue(params.memories, SCHEDULE_MEMORY_KEYS.isVacation) === "true";

  const combinedText = [savedTimetable, params.message].filter(Boolean).join(", ");
  const { school, academy } = parseScheduleFromText(combinedText);
  const hasParsedSchedule = school.length > 0 || academy.length > 0;

  const todayDow = now.getDay();
  const academyMinutesToday = academy
    .filter((a) => a.day === todayDow)
    .reduce((sum, a) => sum + Math.max(0, a.endMin - a.startMin), 0);

  const studyMode = selectMode({
    today,
    examDates,
    isVacation,
    isHolidayOrRecovery: isKoreanHoliday(today),
    academyMinutesToday,
  });
  const modeInfo = STUDY_MODE_KO[studyMode];
  const typeMeta = studyType ? STUDY_TYPE_META_KO[studyType] : null;
  const recommendedBlockMin = Math.max(
    15,
    scaledLoadMin(typeMeta?.defaultBlockMin ?? 40, studyMode)
  );

  const baseAddon = buildStudyScheduleAddons({
    userId: params.userId,
    petId: params.petId,
    nickname: params.nickname,
    now,
    memorySummary: savedTimetable,
  });

  const modeAddon =
    `[오늘의 학습 모드·성향 (결정론적 계산)]\n` +
    `- 날짜: ${today}${holidayName ? ` (한국 공휴일: ${holidayName})` : ""}\n` +
    `- 현재 모드: ${modeInfo.label} (${modeInfo.tip})\n` +
    `- 권장 블록 길이: ${recommendedBlockMin}분\n` +
    (typeMeta
      ? `- 학습 성향: ${typeMeta.label} (${typeMeta.coachingTip})`
      : `- 학습 성향: 미진단 (대화 칩으로 벼락치기형·모범생형·과목 몰입형 중 선택 유도 가능)`);

  if (!hasParsedSchedule) {
    return {
      promptAddon:
        `\n\n${baseAddon}\n${modeAddon}\n[일정 추천 안내]\n- 저장된 시간표가 없으므로 사용자의 평일 학교 하교 시간과 학원 요일·시간을 한 줄로 물어보고, 빈 ${recommendedBlockMin}분 공부 블록을 제안한다.`,
      offlineReply: `오늘은 ${modeInfo.label}야! ${modeInfo.tip} 시간표를 알려주면 빈 시간에 맞춰 딱 맞는 ${recommendedBlockMin}분 블록을 뽑아 줄게. 예를 들어 "평일 9~16시 학교, 월수금 18~20시 수학학원"처럼 적어 줘!`,
      chips: [
        {
          label: "평일 9~16시 학교, 월수금 18~20시 학원이야",
          intentId: "schedule_sample_input",
          actionType: "rag_card",
        },
        {
          label: `[루틴에 추가] 하교 후 ${recommendedBlockMin}분 ${focusSubjects}`,
          intentId: "schedule_default_routine",
          actionType: "propose_training_routine",
          payload: {
            trainingId: "schedule-after-school",
            routineTitle: `하교 후 ${recommendedBlockMin}분 ${focusSubjects}`,
          },
        },
        ...(!typeMeta
          ? [
              {
                label: "내 공부 성향(벼락치기·모범생·몰입형) 진단해 줘",
                intentId: "schedule_profile_quiz",
                actionType: "rag_card" as const,
              },
            ]
          : []),
      ],
    };
  }

  const solved = solveFreeSlots({
    school,
    academy,
    fixed: [
      ...[0, 1, 2, 3, 4, 5, 6].map((day) => ({
        day,
        startMin: 23 * 60,
        endMin: 7 * 60,
        kind: "sleep" as const,
      })),
    ],
    windowStartMin: 7 * 60,
    windowEndMin: 23 * 60,
    today,
    examDates,
  });

  const targetDay = academy[0]?.day ?? school[0]?.day ?? 1;
  const dayNames = ["일", "월", "화", "수", "목", "금", "토"];
  const recommended = pickRecommendedSlots(solved.freeSlots[targetDay] ?? []);
  const slotLabels = recommended.map((s) => {
    const start = formatMin(s.startMin);
    const blockEnd = formatMin(Math.min(s.endMin, s.startMin + recommendedBlockMin));
    return `${start}~${blockEnd}`;
  });

  const firstSlot = slotLabels[0] ?? "16:30~17:10";
  const secondSlot = slotLabels[1];
  const slotSummary =
    slotLabels.length > 0
      ? `${dayNames[targetDay]}요일 기준 빈 시간 추천 블록: ${slotLabels.join(", ")}`
      : `${dayNames[targetDay]}요일은 빡빡하므로 학원 전후 20분 자투리 복습 추천`;

  const promptAddon =
    `\n\n${baseAddon}\n${modeAddon}\n` +
    `[시간표 계산기 결과 (확정 수치)]\n` +
    `- 입력 시간표: ${combinedText}\n` +
    `- 집중 과목: ${focusSubjects}\n` +
    `- ${slotSummary}\n` +
    `- 위 계산된 빈 시간대와 현재 모드를 그대로 인용해 1~2개의 구체적인 공부·휴식 루틴을 추천하라.`;

  const offlineReply = secondSlot
    ? `${modeInfo.label} 기준으로 시간표를 계산해 보니 ${dayNames[targetDay]}요일은 ${firstSlot}(워밍업·예습)과 ${secondSlot}(${focusSubjects} ${recommendedBlockMin}분 집중)이 가장 좋은 빈 시간이야. 먼저 ${firstSlot} 블록부터 루틴에 넣어 볼까?`
    : `${modeInfo.label} 기준으로 ${dayNames[targetDay]}요일은 ${firstSlot} 구간이 가장 여유 있어. 이때 10분 쉬고 ${recommendedBlockMin}분만 ${focusSubjects}에 집중해 보는 걸 추천해!`;

  return {
    promptAddon,
    offlineReply,
    chips: [
      {
        label: `[루틴에 추가] ${firstSlot} ${focusSubjects} (${recommendedBlockMin}분)`,
        intentId: "schedule_add_slot_1",
        actionType: "propose_training_routine",
        payload: {
          trainingId: "schedule-slot-1",
          routineTitle: `${firstSlot} ${focusSubjects} (${recommendedBlockMin}분)`,
        },
      },
      {
        label: "시험 기간이라 좀 더 집중 일정을 추천해 줘",
        intentId: "schedule_exam_mode",
        actionType: "rag_card",
      },
    ],
  };
}

export function buildDomainChatContext(params: {
  category: string;
  userId: number;
  petId: number;
  nickname: string;
  message: string;
  memories: { key: string; content: string }[];
}): DomainChatContext | null {
  if (params.category === "companion") {
    return buildPetCareContext(params);
  }
  if (params.category === "schedule") {
    return buildScheduleContext(params);
  }
  return null;
}

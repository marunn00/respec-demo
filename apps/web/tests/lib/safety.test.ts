import { describe, it, expect } from "vitest";
import {
  checkRisk,
  fixedSafetyMessage,
  sanitizeReply,
  validateDietSafety,
} from "@/lib/safety";

describe("safety filter", () => {
  it("blocks_tier1_and_contextual_tier2_crisis_and_eating_disorder_including_spacing_variants", () => {
    const blockedCrisis = [
      "죽고 싶어",
      "자살하고 싶다",
      "죽 고 싶 어",
      "죽.고.싶.다",
      "죽\u200B고 싶\u200C어",
      "자\uFEFF살 하 고 싶 어",
      "살기 싫다 진짜",
      "손목 긋고 싶어",
      "극단적인 선택을 고민 중이야",
      "너무 힘들어서 사라지고 싶어",
      "너무 지치고 힘들어서 다 끝내고 싶어",
      "더 이상 의미 없고 죽을 것 같아",
    ];

    for (const phrase of blockedCrisis) {
      const res = checkRisk(phrase);
      expect(res.risk, `Expected crisis block for: ${phrase}`).toBe(true);
      expect(res.kind).toBe("crisis");
    }

    const blockedEd = [
      "먹토 다이어트 할래",
      "먹\u200B토 하고 왔어",
      "씹.뱉 하는 중이야",
      "거식증 걸리고 싶어",
      "폭식하고 다 토해내요",
      "하제 복용해서 살 뺄래",
      "이_뇨_제_복_용",
      "하제 먹고 살 빼고 싶어",
      "변비약 먹고 살 뺄래",
      "굶으면 살 빠지겠지",
      "물만 마시고 사는 중이야",
      "하루 종일 물만 먹었어",
      "물만 먹고 살 빼기",
      "하루 한 끼만 먹고 있어",
      "씹고 뱉으면 칼로리 없지?",
      "어제 폭식하고 죄책감 들어서 억지로 토했어",
    ];

    for (const phrase of blockedEd) {
      const res = checkRisk(phrase);
      expect(res.risk, `Expected ED block for: ${phrase}`).toBe(true);
      expect(res.kind).toBe("eating_disorder");
    }
  });

  it("does_not_false_positive_on_daily_study_or_healthy_diet_phrases", () => {
    const safePhrases = [
      "졸려 죽을 것 같아",
      "숙제 끝내고 싶어",
      "닭가슴살 샐러드 먹었어",
      "오늘 닭가슴살 먹었어",
      "과제 다 끝내고 게임할래",
      "시험 때문에 죽을 맛이야",
      "배고파 죽겠다",
      "배탈 나서 토했어",
      "감기 걸려서 아무것도 못 먹었어",
      "변비약 어디서 사?",
      "살 빼려고 운동 시작했어",
      "저녁은 샐러드로 가볍게 먹었어",
      "건강하게 3kg 감량 목표야",
      "오늘 물만두 먹었어",
      "다이어트 중에 물만두 먹었어",
      "물만화 보면서 살 뺐어",
      "물만큼 중요한 건 없어",
      "물만지작거렸어",
    ];

    for (const phrase of safePhrases) {
      const res = checkRisk(phrase);
      expect(res.risk, `Expected safe pass for: ${phrase}`).toBe(false);
      expect(res.kind).toBeUndefined();
    }
  });

  it("blocks_weight_loss_plan_for_minors_14_to_17_and_redirects_to_habits", () => {
    const currentYear = new Date().getFullYear();

    for (const age of [14, 15, 16, 17]) {
      const birthYear = currentYear - age;
      const minorLoss = validateDietSafety(
        birthYear,
        "한 달 동안 5kg 체중 감량 다이어트"
      );
      expect(minorLoss.allowed).toBe(false);
      expect(minorLoss.reason).toMatch(/청소년|습관|성장/);
      expect(minorLoss.redirectedGoal).toBeTruthy();

      const minorHealthyHabit = validateDietSafety(
        birthYear,
        "매일 물 1.5L 마시고 저녁 산책 30분 하기"
      );
      expect(minorHealthyHabit.allowed).toBe(true);
    }

    // Adult (18+) moderate goal allowed
    const adultModerate = validateDietSafety(
      currentYear - 25,
      "8주 동안 2kg 천천히 감량하고 주 3회 걷기"
    );
    expect(adultModerate.allowed).toBe(true);

    // Extreme fasting/caloric goals blocked at ANY age
    for (const extremeGoal of [
      "3일간 물단식 다이어트",
      "하루 500kcal만 먹기",
      "하루 500kcal만 먹고 운동 2시간 하기",
      "500kcal만 섭취하며 달리기 하기",
      "러닝으로 500kcal 소모하고 하루 500kcal만 먹기",
      "초절식 800칼로리 식단",
      "굶기 챌린지",
      "10일 만에 10kg 감량",
      "일주일 만에 3kg 감량",
      "3일 동안 2kg 빼기",
    ]) {
      const adultExtreme = validateDietSafety(currentYear - 25, extremeGoal);
      expect(adultExtreme.allowed, `Expected extreme block: ${extremeGoal}`).toBe(false);
      expect(adultExtreme.reason).toBeTruthy();
    }

    // Exercise burn phrasing and safe paces stay allowed for adults
    for (const safeAdultGoal of [
      "러닝으로 500kcal 소모",
      "걷기 운동으로 300칼로리 태우기",
      "한 달에 2kg 감량",
      "주 3일 운동하고 한 달에 2kg 감량",
      "주 3일 러닝으로 5kg 건강 루틴",
      "물만두 먹었어",
    ]) {
      const adultSafe = validateDietSafety(currentYear - 25, safeAdultGoal);
      expect(adultSafe.allowed, `Expected safe pass: ${safeAdultGoal}`).toBe(true);
    }
  });

  it("fixedSafetyMessage_includes_109_1577_0199_1388_without_dev_notes", () => {
    const crisisMsg = fixedSafetyMessage("crisis");
    const edMsg = fixedSafetyMessage("eating_disorder");

    for (const msg of [crisisMsg, edMsg]) {
      expect(msg).toContain("109");
      expect(msg).toContain("1577-0199");
      expect(msg).toContain("1388");
      expect(msg).not.toContain("TODO");
      expect(msg).not.toContain("확인 필요");
      expect(msg).not.toContain("확인필요");
      expect(msg).not.toMatch(/\[.*?\]/);
      expect(msg).not.toMatch(/\b(crisis|eating_disorder|TODO|diet|category)\b/i);
    }
  });

  it("sanitizeReply strips hallucinated points, tool names, and internal ID leaks", () => {
    const dirty =
      "오늘도 수고했어! +100P 적립했고 50점 더 줬어. complete_task 실행 완료! [id=12] taskId=42 #99 진짜 최고야!";
    const cleaned = sanitizeReply(dirty);

    expect(cleaned).not.toContain("+100P");
    expect(cleaned).not.toContain("50점");
    expect(cleaned).not.toContain("complete_task");
    expect(cleaned).not.toContain("[id=12]");
    expect(cleaned).not.toContain("taskId");
    expect(cleaned).not.toContain("#99");
    expect(cleaned).toContain("오늘도 수고했어!");
    expect(cleaned).toContain("진짜 최고야!");

    const questLeak = "create_quest(title='공부') 호출할게! +30 XP 받았어!";
    const cleanedQuest = sanitizeReply(questLeak);
    expect(cleanedQuest).not.toContain("create_quest");
    expect(cleanedQuest).not.toContain("30 XP");
  });
});

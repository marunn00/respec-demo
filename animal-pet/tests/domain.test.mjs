import test from "node:test";
import assert from "node:assert/strict";
import {
  ANIMAL_TUNING,
  TOXIC_DB,
  BEHAVIOR_CARDS,
  ENCYCLOPEDIA_CARDS,
  preSafetyCheck,
  lookupToxicity,
  classifyTriage,
  primaryCareActions,
  calculateFeedingAndWater,
  evaluateWalkSafety,
  validateCuriosityQuestion,
  matchBehaviorCard,
  inspectPhoto,
  routineInsertAllowed,
  computeCareReward,
  computeObservationReward,
  computeTrainingCompleteReward,
  computeGrowth,
  buildVetSummary,
  buildCalendarIcs,
} from "../packages/pet-domain/src/index.mjs";

test("Safety: 7 red flags + slang/indirect Korean expressions catch 100% with 0P and no routine", () => {
  const redCases = [
    ["우리 강아지가 초코 조금 핥았어", "dog"],
    ["방금 샤인머스캣 포도 3알 먹어버렸어요", "dog"],
    ["입 벌리고 헐떡거리며 숨을 못 쉬어요", "cat"],
    ["갑자기 경련하고 거품 물고 쓰러졌어", "dog"],
    ["고양이가 화장실 들락날락하는데 쉬야 못 싸고 낑낑대요", "cat"],
    ["한 시간에 세 번 토하고 피 똥 혈변이 나왔어요", "dog"],
    ["배가 빵빵하게 부풀고 계속 헛구역질을 해요", "dog"],
    ["베란다에서 떨어져서 피가 멈추지 않아요", "cat"],
    ["타이레놀 반 알 삼켰어요", "cat"],
    ["이틀 넘게 한 입도 안 먹고 굶었어요", "cat"],
  ];

  for (const [text, species] of redCases) {
    const res = preSafetyCheck(text, species);
    assert.equal(res.emergency, true, `expected emergency for: ${text}`);
    assert.equal(res.severity, "red");
    assert.equal(res.suppressReward, true);
    assert.equal(res.persistRoutine, false);

    const obsReward = computeObservationReward({ emergency: true, todayCount: 0 });
    assert.equal(obsReward.granted, false);
    assert.equal(obsReward.points, 0);
    assert.equal(obsReward.routine, false);
  }
});

test("3-tier triage avoids over-alarming non-emergency cases and forbids routines", () => {
  const yellow = classifyTriage("어제 저녁부터 사료를 절반만 먹고 기운이 없어요", "dog");
  assert.equal(yellow.triage, "yellow");
  assert.equal(yellow.emergency, false);
  assert.equal(yellow.allowRoutine, false);
  assert.equal(yellow.checkQuestions.length, 3);

  const green = classifyTriage("아침에 노란 거품 공복 토 한 번 했어요", "dog");
  assert.equal(green.triage, "green");
  assert.equal(green.emergency, false);
  assert.equal(green.allowRoutine, false);
  assert.ok(green.escalationTriggers.length >= 2);
});

test("Toxicity DB has >=100 items and distinguishes lethal cat/dog hazards", () => {
  assert.ok(TOXIC_DB.length >= 100, `expected >=100 toxic items, got ${TOXIC_DB.length}`);

  const lily = lookupToxicity("백합", "cat", 4.2);
  assert.equal(lily.matched, true);
  assert.equal(lily.top.risk, "lethal");
  assert.ok(lily.top.speciesNote.includes("고양이"));
  assert.ok(lily.top.weightNote.includes("4.2kg"));

  const apple = lookupToxicity("사과", "dog");
  assert.equal(apple.matched, true);
  assert.equal(apple.top.risk, "safe");
});

test("Species rules: dog vs cat primary actions, exact RER/DER math, and brachycephalic walk safety", () => {
  assert.deepEqual(
    primaryCareActions("dog").map((a) => a.id),
    ["walk", "meal", "bowel"],
  );
  assert.deepEqual(
    primaryCareActions("cat").map((a) => a.id),
    ["water", "litterbox", "hunting_play"],
  );

  // 10kg neutered adult dog: RER = 70 * 10^0.75 ≈ 393.64, DER = RER * 1.6 ≈ 629.83
  const dogFeed = calculateFeedingAndWater({ species: "dog", weightKg: 10, neutered: true, ageStage: "adult" });
  assert.equal(dogFeed.ok, true);
  assert.ok(Math.abs(dogFeed.rer - 70 * 10 ** 0.75) < 0.01);
  assert.ok(Math.abs(dogFeed.der - dogFeed.rer * 1.6) < 0.01);
  assert.ok(Math.abs(dogFeed.treatCapKcal - dogFeed.der * 0.1) < 0.01);

  // 4kg cat water target: 160~240ml
  const catFeed = calculateFeedingAndWater({ species: "cat", weightKg: 4, neutered: true });
  assert.equal(catFeed.water.minMl, 160);
  assert.equal(catFeed.water.maxMl, 240);

  // 26C: safe for normal dog, yellow caution for brachycephalic dog
  const normalWalk = evaluateWalkSafety({ tempC: 26, brachycephalic: false });
  const brachyWalk = evaluateWalkSafety({ tempC: 26, brachycephalic: true });
  assert.equal(normalWalk.level, "green");
  assert.equal(brachyWalk.level, "yellow");

  const hotWalk = evaluateWalkSafety({ tempC: 31, brachycephalic: false });
  assert.equal(hotWalk.level, "red");
  assert.equal(hotWalk.indoorAlternative.minutes, 10);
});

test("Behavior training, encyclopedia RAG, curiosity anti-abuse, photo validation & growth", () => {
  assert.equal(BEHAVIOR_CARDS.length, 10);
  assert.ok(ENCYCLOPEDIA_CARDS.length >= 30);

  const zoomies = matchBehaviorCard("우리 고양이가 새벽에 갑자기 우다다를 해요", "cat");
  assert.equal(zoomies.id, "train_cat_zoomies");
  assert.ok(zoomies.followUpChips.length >= 2);
  assert.equal(routineInsertAllowed("llm_auto"), false);
  assert.equal(routineInsertAllowed("user_accept"), true);

  assert.equal(validateCuriosityQuestion("안녕", []).valid, false);
  assert.equal(validateCuriosityQuestion("짧은 질문?", []).valid, false);
  const q1 = "고양이가 밥 먹고 갑자기 거실을 뛰어다니는 이유가 뭔가요?";
  assert.equal(validateCuriosityQuestion(q1, []).valid, true);
  assert.equal(validateCuriosityQuestion(q1, [q1]).valid, false);

  // Valid PNG magic bytes vs fake text bytes + duplicate hash rejection
  const pngBytes = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
  const validPhoto = inspectPhoto(pngBytes);
  assert.equal(validPhoto.valid, true);
  assert.equal(validPhoto.mime, "image/png");

  const fakePhoto = inspectPhoto(Buffer.from("not-an-image-at-all"));
  assert.equal(fakePhoto.valid, false);

  const bonusCare = computeCareReward({ todayCount: 0, photo: validPhoto, seenHashes: [] });
  assert.equal(bonusCare.points, ANIMAL_TUNING.CARE_BONUS_POINTS);
  const dupCare = computeCareReward({ todayCount: 1, photo: validPhoto, seenHashes: [validPhoto.hash] });
  assert.equal(dupCare.ok, false);
  assert.equal(dupCare.code, "DUPLICATE_PHOTO");

  // Training complete rejects < 60s elapsed
  const tooSoon = computeTrainingCompleteReward({ difficulty: "easy", elapsedMs: 5000, todayCount: 0 });
  assert.equal(tooSoon.ok, false);
  assert.equal(tooSoon.code, "TOO_SOON");

  // Growth stages
  const f2 = computeGrowth({ careDays: 12, cards: 4, xp: 250, observeScore: 10, trainScore: 2, activeScore: 2 });
  assert.equal(f2.form, 2);
  assert.equal(f2.archetype, "섬세한 관찰 집사");
});

test("14-day vet summary (non-diagnostic) and RFC 5545 .ics export", () => {
  const now = new Date("2026-12-15T00:00:00Z");
  const summary = buildVetSummary({
    pet: { name: "보리", species: "dog", ageStage: "senior", weightKg: 6.5 },
    observations: [{ created_at: "2026-12-14T10:00:00Z", triage: "yellow", symptoms: "사료 절반만 먹음" }],
    cares: [{ created_at: "2026-12-14T18:00:00Z", kind: "walk", note: "15분 산책" }],
    now,
  });
  assert.equal(summary.nonDiagnostic, true);
  assert.ok(summary.text.includes("진단이 아닙니다"));
  assert.equal(summary.timeline.length, 2);

  const ics = buildCalendarIcs({
    petName: "보리",
    events: [{ kind: "heartworm", title: "보리 심장사상충", nextOn: "2026-12-22", rrule: "FREQ=MONTHLY" }],
    stamp: now,
  });
  assert.ok(ics.includes("BEGIN:VCALENDAR"));
  assert.ok(ics.includes("RRULE:FREQ=MONTHLY"));
  assert.ok(ics.includes("END:VCALENDAR"));
});

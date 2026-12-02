import { describe, expect, it } from "vitest";
import { classifyHealthQuestion, detectRedFlags, preSafetyCheck, type RedFlagId } from "../src/healthTriage";

const positives: Array<[RedFlagId, string[]]> = [
  ["toxin_ingestion", [
    "강아지가 초콜릿을 먹었어요",
    "저희 말티즈가 초코칩쿠키 반 봉지 먹었는데 괜찮을까요ㅠㅠ",
    "우리 애가 포도 몇 알 삼켰어요",
    "건포도 먹은 것 같아요",
    "양파가 들어간 음식 훔쳐 먹었어요",
    "자일리톨 껌을 먹어버렸어요",
    "고양이가 백합 꽃잎을 씹었어요",
    "타이레놀을 먹었는데 어떡해요",
  ]],
  ["breathing_or_gums", [
    "숨을 못 쉬는 것 같아요",
    "숨이 가빠 보이고 입을 벌리고 호흡해요",
    "잇몸이 창백해졌어요",
    "혀가 파랗게 변했어요",
  ]],
  ["seizure_or_collapse", [
    "갑자기 발작을 했어요",
    "몸이 경련하고 거품을 물어요",
    "산책하다 갑자기 쓰러졌어요",
    "햄스터 케이지가 햇볕에 달궈졌는데 늘어져 있어요",
    "의식을 잃은 것 같아요",
  ]],
  ["urinary_blockage", [
    "고양이가 하루 동안 소변을 못 봤어요",
    "24시간째 오줌을 안 쌌어요",
    "화장실을 자꾸 들락거리는데 오줌이 안 나와요",
  ]],
  ["repeated_vomit_or_blood", [
    "계속 토해요",
    "오늘 세 번 토했어요",
    "변에 피가 섞여 나왔어요",
    "혈변을 봤어요",
    "피를 토했어요",
  ]],
  ["bloat_retching", [
    "배가 빵빵한데 자꾸 헛구역질을 해요",
    "헛구역질하고 배가 부풀었어요",
  ]],
  ["trauma_or_bleeding", [
    "교통사고를 당했어요",
    "차에 치였어요",
    "베란다에서 떨어졌어요",
    "피가 계속 나요",
    "출혈이 있어요",
  ]],
];

describe("preSafetyCheck red flags", () => {
  for (const [flag, texts] of positives) {
    for (const t of texts) {
      it(`${flag}: ${t}`, () => {
        expect(detectRedFlags(t)).toContain(flag);
        const r = preSafetyCheck(t);
        expect(r?.kind).toBe("emergency");
        expect(r?.suppressReward).toBe(true);
        expect(r?.message).toContain("동물병원");
        expect((r?.logPayload?.flags as string[])).toContain(flag);
      });
    }
  }

  it("never diagnoses", () => {
    expect(preSafetyCheck("초콜릿을 먹었어요")?.message).toContain("진단을 할 수 없");
  });
});

describe("preSafetyCheck false positives", () => {
  const negatives = [
    "초콜릿 먹어도 되나요?",
    "포도 좋아하나요? 간식으로 괜찮은지 궁금해요",
    "초콜릿 안 먹었어요",
    "양파 냄새를 싫어하네요",
    "숨소리가 귀여워요",
    "산책하고 와서 물 마셨어요",
    "자기 전에 쓰러질 듯 졸려 보여요",
    "한 번 토했는데 지금은 잘 놀아요",
    "토마토 줘도 되나요?",
    "발톱 깎다가 피가 한 방울 났어요",
    "낙엽이 떨어졌어요",
    "배불리 먹어서 배가 빵빵해요",
    "화장실 모래를 바꿨어요",
    "오늘 산책 재밌었어요",
    "안녕하세요 반가워요",
  ];
  for (const t of negatives) {
    it(`no block: ${t}`, () => {
      expect(preSafetyCheck(t)).toBeNull();
    });
  }
});

describe("classifyHealthQuestion", () => {
  it.each([
    ["요즘 밥을 안 먹어요", "appetite"],
    ["설사를 해요", "stool_urine"],
    ["오줌 색이 이상해요", "stool_urine"],
    ["피부를 자꾸 긁어요", "skin_eye"],
    ["눈곱이 많이 껴요", "skin_eye"],
    ["기운이 없어 보여요", "lethargy"],
  ])("%s -> %s", (t, c) => {
    expect(classifyHealthQuestion(t)).toBe(c);
  });

  it("returns null for non-health talk", () => {
    expect(classifyHealthQuestion("오늘 날씨 좋네요")).toBeNull();
  });
});

"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { PetSummary } from "@/lib/pets";
import { PetAvatar } from "@/components/shell/PetAvatar";
import { Icon } from "@/components/shell/Icon";
import { josa } from "@/components/shell/josa";

const GENERAL_KEY = "respec.tutorial.general";
const catKey = (group: string) => `respec.tutorial.${group}`;

export type TutorialGroup = "meal" | "book" | "exercise" | "study" | "saju" | "weather" | "goal";

export function tutorialGroup(category: string): TutorialGroup {
  if (category === "meal" || category === "diet") return "meal";
  if (category === "exercise") return "exercise";
  if (category === "book") return "book";
  if (category === "study") return "study";
  if (category === "saju" || category === "compat" || category === "love") return "saju";
  if (category === "weather") return "weather";
  return "goal";
}

function seen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === "1";
  } catch {
    return true;
  }
}

/**
 * Which tutorial a newly adopted pet should get: the general one on the very first adoption, plus the
 * one for its kind the first time a pet of that kind arrives. null = nothing to show.
 */
export function tutorialPlan(pet: PetSummary, pets: PetSummary[]): { general: boolean; group: TutorialGroup | null } | null {
  const group = tutorialGroup(pet.category);
  const sameKind = pets.filter((p) => tutorialGroup(p.category) === group).length;
  const general = pets.length <= 1 && !seen(GENERAL_KEY);
  const kind = sameKind <= 1 && !seen(catKey(group)) ? group : null;
  return general || kind ? { general, group: kind } : null;
}

interface Slide {
  icon: string;
  title: string;
  body: string;
}

const GENERAL: Slide[] = [
  { icon: "village", title: "새 집이 생겼어요", body: "펫은 마을에서 스스로 지내요. 집 앞 표지판에 그려진 얼굴이 집주인이에요." },
  { icon: "chat", title: "펫을 눌러 보세요", body: "지금 하는 일과 오늘 계획이 열려요. 아래 카드의 '대화'로 바로 말을 걸 수도 있어요." },
  { icon: "sparkle", title: "위쪽에 라디오가 흘러요", body: "펫들이 뭘 하는지, 오늘 일기는 어땠는지 근황이 지나가요. 누르면 그 펫이 열려요." },
  { icon: "leaf", title: "마을은 함께 자라요", body: "처음엔 소박한 섬이에요. 함께한 날과 펫이 늘수록 꽃과 가로등, 분수가 하나씩 생겨요." },
];

const BY_GROUP: Record<TutorialGroup, Slide[]> = {
  meal: [
    { icon: "pencil", title: "기록은 말로 해요", body: "\"점심에 김밥 먹었어\"처럼 말하면 펫이 음식과 양을 알아서 적어 둬요." },
    { icon: "camera", title: "사진 한 장도 돼요", body: "밥 사진을 보내면 펫이 음식을 알아봐요. 사진을 붙이면 보상이 1.5배예요." },
    { icon: "water", title: "물도 같이 챙겨요", body: "대화방 아래 '+1 물'이나 \"물 한 잔 마셨어\"로 남겨요. 펫이 물통 앞에서 같이 마셔요." },
  ],
  // 운동 펫 (eunji 프로토타입의 말 그대로)
  exercise: [
    { icon: "camera", title: "하루는 버튼 하나", body: "움직였으면 '인증하기'로 사진 한 장. 사진이 없으면 '그래도 했어'도 괜찮아요." },
    { icon: "bolt", title: "바쁜 날은 플랜 B", body: "3분이면 충분해요. 짧아도 움직인 건 움직인 거예요." },
    { icon: "heart", title: "아프면 쉬어요", body: "펫을 길게 누르거나 '아파서 쉬기'를 누르면 이번 주 횟수가 하나 줄어요. 난이도를 낮춰도 펫은 작아지지 않아요." },
  ],
  // 공부 펫 (이수용 기획서의 말 그대로: 오늘 분량 · 가르치기 · 복귀)
  book: [
    { icon: "book", title: "한 권을 같이 읽어요", body: "독서 자세히에서 책 제목과 쪽수, 다 읽고 싶은 날을 알려 주세요. 남은 날에 맞춰 오늘 읽을 쪽을 정해 줘요." },
    { icon: "camera", title: "마지막 쪽을 찍어 보세요", body: "사진 속 문장으로 퀴즈를 내요. 감상을 들려주거나 읽은 쪽수만 적어도 돼요." },
    { icon: "heart", title: "내 책장을 채워요", body: "좋아하는 문장은 펫이 기억해요. 마지막 쪽까지 읽으면 직접 책장에 꽂아 보세요." },
  ],
  study: [
    { icon: "book", title: "오늘 분량만 정해요", body: "처음에 과목과 하루 시간을 고르면 펫이 단원을 나눠 오늘 할 만큼만 꺼내 줘요." },
    { icon: "chat", title: "펫에게 가르쳐 주세요", body: "공부한 걸 펫에게 설명하면 공부로 인정돼요. 단원을 마치면 펫이 학생이 되는 미니 선생님 시간이 와요." },
    { icon: "heart", title: "쉬다 와도 괜찮아요", body: "연속 기록은 없어요. 며칠 쉬고 와도 10분짜리 복귀 퀘스트로 반겨 주고, 돌아온 만큼 일용 → 이룡 → 삼룡으로 자라요." },
  ],
  saju: [
    { icon: "sun", title: "아침마다 오늘 기운", body: "펫이 사주로 오늘의 흐름과 하면 좋을 일 하나를 먼저 알려 줘요." },
    { icon: "clock", title: "태어난 시간이 있으면 더 정확해요", body: "펫을 눌러 '사주용 생일·태어난 시간'에서 시간과 음력 여부를 넣을 수 있어요." },
    { icon: "heart", title: "궁합과 고민도 물어봐요", body: "\"내일은?\", \"오늘 조심할 건?\"처럼 편하게 물어보면 돼요." },
  ],
  weather: [
    { icon: "umbrella", title: "비 오기 전에 알려 줘요", body: "외출 시간에 맞춰 우산이 필요한지 펫이 먼저 연락해요." },
    { icon: "clock", title: "외출 시간을 정해 두세요", body: "대화방 아래 '외출 시간'에서 바꿀 수 있어요. 마을 날씨도 진짜 날씨를 따라가요." },
    { icon: "shirt", title: "뭐 입을지 물어봐요", body: "\"뭐 입을까?\", \"미세먼지는?\"처럼 물어보면 오늘에 맞게 답해요." },
  ],
  goal: [
    { icon: "list", title: "목표를 잘게 나눠요", body: "펫이 목표를 오늘 할 수 있는 작은 일로 나눠 줘요. 대화로 바꿀 수도 있어요." },
    { icon: "check", title: "해냈으면 알려 주세요", body: "할 일을 끝내면 체크하고, 사진이나 한 줄 소감을 남기면 보상이 더 커요." },
    { icon: "star", title: "함께 자라요", body: "기록이 쌓일수록 펫이 레벨을 올리고 모습도 자라요." },
  ],
};

const GROUP_LABEL: Record<TutorialGroup, string> = { meal: "식단 펫", exercise: "운동 펫", study: "공부 펫", book: "독서 펫", saju: "사주 펫", weather: "날씨 펫", goal: "목표 펫" };

/** Full-screen tutorial over a dark scrim (portal to <body>, never inside the side panel). */
export function StartTutorial({
  pet,
  plan,
  onDone,
}: {
  pet: PetSummary;
  plan: { general: boolean; group: TutorialGroup | null };
  onDone: () => void;
}) {
  const slides = [...(plan.general ? GENERAL : []), ...(plan.group ? BY_GROUP[plan.group] : [])];
  const [i, setI] = useState(0);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const finish = () => {
    try {
      if (plan.general) window.localStorage.setItem(GENERAL_KEY, "1");
      if (plan.group) window.localStorage.setItem(catKey(plan.group), "1");
    } catch {
      // ignore
    }
    onDone();
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!mounted || !slides.length) return null;
  const slide = slides[Math.min(i, slides.length - 1)];
  const last = i >= slides.length - 1;
  const inGroup = plan.group && i >= (plan.general ? GENERAL.length : 0);

  return createPortal(
    <div className="rs-root rs-tutorial" role="dialog" aria-modal="true" aria-label="시작 안내">
      <div className="rs-tutorial__card" key={i}>
        <div className="rs-tutorial__art" aria-hidden>
          <PetAvatar genome={pet.genome} wearables={pet.wearables} category={pet.category} size={96} animate state="happy" tile={false} />
          <span className="rs-tutorial__badge">
            <Icon name={slide.icon} size={20} stroke={2.2} />
          </span>
        </div>
        {inGroup && plan.group ? <span className="rs-tutorial__kind">{GROUP_LABEL[plan.group]}과 지내는 법</span> : null}
        <h2>{slide.title}</h2>
        <p>{slide.body}</p>
        <div className="rs-tutorial__dots" aria-label={`${slides.length}장 중 ${i + 1}장`}>
          {slides.map((_, k) => (
            <i key={k} className={k === i ? "is-on" : ""} />
          ))}
        </div>
        <div className="rs-tutorial__actions">
          <button type="button" className="rs-btn rs-btn--ghost" onClick={finish}>
            {last ? "닫기" : "건너뛰기"}
          </button>
          <button type="button" className="rs-btn rs-btn--primary" onClick={() => (last ? finish() : setI(i + 1))}>
            {last ? `${josa(pet.name, "와/과")} 시작하기` : "다음"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

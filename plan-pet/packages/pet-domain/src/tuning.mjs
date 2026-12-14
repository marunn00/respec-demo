/**
 * 화면·시간표·보상에서 쓰는 상한값.
 * 날짜와 점수는 모델이 아니라 이 값으로만 계산한다.
 */
export const PLAN_TUNING = {
  // 400ms가 넘기 전에 로딩 힌트를 띄워야 학생이 멈춘 줄 알고 나가지 않는다.
  UI_LOADING_HINT_MS: 400,
  // 토스트는 읽히되 다음 카드를 가리지 않도록 2.4초만 유지한다.
  UI_TOAST_MS: 2400,
  // 말풍선은 한 문장을 소리 내 읽을 시간(약 5.5초)만 남긴다.
  UI_SPEECH_BUBBLE_MS: 5500,
  // 펫이 너무 자주 걸으면 타이머가 산만해져 4.2초 간격으로 둔다.
  UI_PET_WALK_INTERVAL_MS: 4200,
  // 학원 직후 바로 공부를 넣지 않도록 이동·식사 기본 여유를 20분으로 둔다.
  TRAVEL_BUFFER_MIN: 20,
  // 수면 창 기본값. 이 구간과 겹치는 추천 블록은 만들지 않는다.
  SLEEP_START: "23:30",
  SLEEP_END: "07:00",
  SLEEP_START_MIN: 23 * 60 + 30,
  SLEEP_END_MIN: 7 * 60,
  // 5분 미만은 켜 두기 오남용이라 인정하지 않는다.
  TIMER_MIN_VALID_MIN: 5,
  // 자리 비움이 5분을 넘을 때만 집중 시간에서 뺀다. 짧은 화장실은 깎지 않는다.
  AWAY_DEDUCTION_MIN: 5,
  // 직전 블록 종료 후 10분은 연속 클릭 보상을 막는다.
  REWARD_COOLDOWN_MIN: 10,
  // 하루 보상 블록 상한. 벼락치기형은 4, 그 외는 5까지.
  REWARD_DAILY_CAP: 4,
  REWARD_DAILY_CAP_MAX: 5,
  // 시험 2주 전부터 대비 모드, 1주 전부터는 가속 단계.
  EXAM_D14_DAYS: 14,
  EXAM_D7_DAYS: 7,
  // 관심도가 이 값 이상이면 선호 과목을 60~90분 딥워크로 늘린다.
  AFFINITY_DEEP_THRESHOLD: 8,
  AFFINITY_EXTEND: 3,
  AFFINITY_COMPLETION: 2,
  AFFINITY_QUESTION: 2,
  AFFINITY_REFLECTION: 1,
  COMPLETION_RATE_FOR_AFFINITY: 0.8,
  // 시험 D-14에는 선호 과목이 전체의 45%를 넘지 않게 막는다.
  EXAM_FAVORITE_CAP: 0.45,
  DEEP_WORK_MIN: 60,
  DEEP_WORK_MAX: 90,
  WARMUP_MIN: 15,
  // 마지막 인정 블록 이후 이틀 이상 비면 오늘 목표는 절반, 하한 10분.
  COMEBACK_GAP_DAYS: 2,
  COMEBACK_MIN_MINUTES: 10,
  // 휴일·회복은 평시 목표의 40%(30~50% 구간 중앙)만 잡는다.
  HOLIDAY_LOAD_RATIO: 0.4,
  // 모범생형은 가용 집중 시간의 20%를 비워 둔다.
  STEADY_BUFFER_RATIO: 0.2,
  // 학교+학원 고정이 9시간이면 신규 장블록을 넣지 않는다.
  ACADEMY_HEAVY_MIN: 9 * 60,
  // 평일 연속 과로 3일이면 다음날은 회복으로 돌린다.
  OVERWORK_DAYS: 3,
  // 로컬 앱 탐침은 미설치여도 0.5초 안에 포기한다.
  PROBE_TIMEOUT_MS: 500,
  // 힌트 문장은 8초 안에 못 오면 템플릿으로 내린다.
  LLM_TIMEOUT_MS: 8000,
  // iPad 단축어는 10분 미만 스치기를 공부로 보지 않는다.
  SHORTCUT_MIN_DWELL_MIN: 10,
  // 자투리 15~25분, 집중 45~90분만 추천 슬롯으로 쓴다.
  MICRO_MIN: 15,
  MICRO_MAX: 25,
  FOCUS_MIN: 45,
  FOCUS_MAX: 90,
  // 하루 계획 카드 상한. 압도감을 막기 위한 노출 개수와 별개로 생성도 이 안에 둔다.
  PLAN_BLOCK_CAP: 4,
};

export function cloneTuning(overrides = {}) {
  return { ...PLAN_TUNING, ...overrides };
}

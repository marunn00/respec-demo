/**
 * 화면 감각·안전 임계·보상 상한을 한곳에 모은 값.
 * 요청마다 숫자를 흩어두면 응급 기준과 보상 한도가 어긋나므로, 서버 계산과 설정 화면이 이 표만 본다.
 */
export const ANIMAL_TUNING = Object.freeze({
  // 0.4초가 지나도 답이 없으면 "적고 있어요"를 띄운다. 그보다 빠르면 깜빡임만 된다.
  UI_LOADING_HINT_MS: 400,
  // 토스트가 2.4초면 읽히고, 다음 행동을 가리지 않는다.
  UI_TOAST_MS: 2400,
  // 말풍선은 한 문장을 소리 내어 읽을 시간.
  UI_SPEECH_BUBBLE_MS: 5200,
  // 펫이 방을 한 바퀴 도는 간격. 너무 빠르면 산만하다.
  UI_PET_WALK_INTERVAL_MS: 4200,
  // 창밖 날씨 입자가 튀지 않을 프레임 간격.
  UI_WEATHER_FRAME_MS: 80,
  // 터치 실수 방지. 플랫폼 최소 권장 크기.
  BUTTON_MIN_PX: 44,

  // 기상·지도 요청이 이 시간을 넘기면 끊고 실내 안내로 돌아간다.
  CONNECTOR_TIMEOUT_MS: 3000,
  // 로컬 도우미가 멈춰도 화면이 기다리지 않게 하는 상한.
  LLM_TIMEOUT_MS: 8000,
  // 잠금 대기 상한. 순환 대기를 시간으로도 끊는다.
  LOCK_TIMEOUT_MS: 2500,

  // 공백을 뺀 15자 미만은 인사·도배로 보고 호기심 보상을 주지 않는다.
  CURIOSITY_MIN_LENGTH: 15,
  // 같은 날 질문과 토큰이 70% 이상 겹치면 한 질문을 반복한 것으로 본다.
  SIMILARITY_DEDUPE_THRESHOLD: 0.7,

  CARE_BASE_POINTS: 15,
  // 15의 50% 가산은 22.5지만, 공개 보상표는 22로 고정한다.
  CARE_BONUS_POINTS: 22,
  CARE_BASE_XP: 25,
  CARE_DAILY_CAP: 3,
  REFLECTION_MIN_CHARS: 20,

  CURIOSITY_POINTS: 10,
  CURIOSITY_XP: 20,
  CURIOSITY_DAILY_CAP: 2,

  OBSERVATION_POINTS: 10,
  OBSERVATION_XP: 20,
  OBSERVATION_DAILY_CAP: 2,
  OBSERVATION_DETAIL_BONUS: 5,

  TRAIN_ACCEPT_POINTS: 5,
  TRAIN_COMPLETE_DAILY_CAP: 3,
  // 누르자마자 완료 보상을 받지 못하게 하는 최소 경과.
  TRAIN_MIN_ELAPSED_MS: 60_000,
  TRAIN_POINTS: Object.freeze({ easy: 10, mid: 20, hard: 30 }),

  MILESTONE_POINTS: Object.freeze({ 3: 30, 7: 60, 21: 150 }),
  FORM2_CARE_DAYS: 12,
  FORM2_UNDERSTANDING: 40,
  FORM3_CARE_DAYS: 50,
  FORM3_UNDERSTANDING: 200,
  FORM3_CARDS: 15,
  XP_PER_LEVEL: 100,

  // 일반 반려견은 28도부터 아스팔트 화상을 경고한다.
  WALK_HEAT_C: 28,
  // 단두종은 열 발산이 어려워 25도부터 주의로 내린다.
  WALK_HEAT_BRACHY_C: 25,
  WALK_COLD_C: 0,
  // 영하 8도 아래는 단시간에도 저체온 위험이 커져 빨강으로 올린다.
  WALK_COLD_RED_C: -8,
  WALK_RAIN_YELLOW_MM: 1,
  WALK_RAIN_RED_MM: 10,
  WALK_UV_YELLOW: 8,
  WALK_UV_RED: 11,
  // 국내 미세먼지 '나쁨' 하한에 맞춘 주의선.
  WALK_PM25_YELLOW: 36,
  WALK_PM25_RED: 76,
  WALK_WIND_YELLOW_KMH: 40,

  CLINIC_RADIUS_M: 3000,
  TREAT_CAP_RATIO: 0.1,
  // 고양이 음수 참고 구간. 개체 차이가 있어 처방 용량이 아니다.
  CAT_WATER_ML_PER_KG_MIN: 40,
  CAT_WATER_ML_PER_KG_MAX: 60,
});

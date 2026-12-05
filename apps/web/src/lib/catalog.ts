import type { CatalogItem, PetCategory, SpeciesId, StarterRoomConfig } from "./types";
import { RECOMMENDED_SPECIES } from "./contracts";

export const CATALOG_ITEMS: readonly CatalogItem[] = [
  // Room Themes (6)
  {
    id: "theme_study",
    name: "따뜻한 서재",
    type: "room_theme",
    price: 120,
    category: "study",
    description: "원목 책장과 스탠드 불빛이 어우러진 집중 서재 테마",
    paletteHex: "#c98b58",
  },
  {
    id: "theme_gym",
    name: "홈트 스튜디오",
    type: "room_theme",
    price: 120,
    category: "diet",
    description: "우드 플로어와 산뜻한 조명이 돋보이는 피트니스 스튜디오",
    paletteHex: "#5da978",
  },
  {
    id: "theme_observatory",
    name: "밤하늘 천문대",
    type: "room_theme",
    price: 180,
    category: "saju",
    description: "별자리 창과 달빛이 비치는 신비로운 천문대 테마",
    paletteHex: "#4b69b8",
  },
  {
    id: "theme_rooftop",
    name: "루프탑 테라스",
    type: "room_theme",
    price: 160,
    category: "travel",
    description: "밤바람이 통하는 감성 루프탑 캠프 & 여행 라운지",
    paletteHex: "#5f9ea0",
  },
  {
    id: "theme_teahouse",
    name: "신비한 사주 다실",
    type: "room_theme",
    price: 180,
    category: "compat",
    description: "병풍과 은은한 차향이 감도는 고요한 동양풍 다실",
    paletteHex: "#9b7252",
  },
  {
    id: "theme_cozy_loft",
    name: "코지 네오 로프트",
    type: "room_theme",
    price: 150,
    category: "custom",
    description: "어떤 목표든 포근하게 어울리는 테라리움 다락방",
    paletteHex: "#8d7b68",
  },

  // Furniture (20 >= 18)
  {
    id: "desk_oak",
    name: "오크 원목 책상",
    type: "furniture",
    price: 80,
    category: "study",
    description: "탄탄한 오크 원목으로 만든 집중 작업 책상",
    paletteHex: "#9e6b43",
  },
  {
    id: "lamp_desk",
    name: "빈티지 데스크 램프",
    type: "furniture",
    price: 50,
    category: "study",
    description: "밤 시간대에 따뜻한 불빛을 밝혀 주는 스탠드 조명",
    emitsLight: true,
    paletteHex: "#f3c15a",
  },
  {
    id: "bookshelf_tall",
    name: "높은 원목 책장",
    type: "furniture",
    price: 110,
    category: "study",
    description: "전공 서적과 노트가 가득 꽂힌 3단 책장",
    paletteHex: "#7d5233",
  },
  {
    id: "chair_wood",
    name: "원목 작업 의자",
    type: "furniture",
    price: 60,
    category: "study",
    description: "오래 앉아도 편안한 패브릭 방석 원목 의자",
    paletteHex: "#b37c4d",
  },
  {
    id: "books_stack",
    name: "쌓인 전공 서적",
    type: "furniture",
    price: 40,
    category: "cert",
    description: "시험과 자격증 준비의 흔적이 담긴 책 더미",
    paletteHex: "#6f8695",
  },
  {
    id: "bed_cozy",
    name: "포근한 패브릭 침대",
    type: "furniture",
    price: 140,
    category: "custom",
    description: "하루 마무리를 함께하는 푹신한 싱글 침대",
    paletteHex: "#8597b0",
  },
  {
    id: "rug_woven",
    name: "체크 직조 러그",
    type: "furniture",
    price: 45,
    category: "custom",
    description: "방 분위기를 한층 따뜻하게 감싸는 바닥 러그",
    paletteHex: "#c96f53",
  },
  {
    id: "plant_monstera",
    name: "몬스테라 화분",
    type: "furniture",
    price: 55,
    category: "custom",
    description: "테라코타 화분에 담긴 싱그러운 관엽 식물",
    paletteHex: "#4e8f58",
  },
  {
    id: "dumbbell_rack",
    name: "아령 거치대",
    type: "furniture",
    price: 75,
    category: "diet",
    description: "단계별 무게가 정리된 홈트레이닝 덤벨 랙",
    paletteHex: "#55606e",
  },
  {
    id: "yoga_mat",
    name: "피트니스 요가매트",
    type: "furniture",
    price: 50,
    category: "diet",
    description: "스트레칭과 코어 운동을 위한 쿠션 매트",
    paletteHex: "#4ca393",
  },
  {
    id: "water_station",
    name: "워터 디스펜서",
    type: "furniture",
    price: 65,
    category: "diet",
    description: "수분 보충 습관을 지켜주는 미니 워터 스테이션",
    paletteHex: "#68b5d6",
  },
  {
    id: "crystal_orb",
    name: "점성술 수정구",
    type: "furniture",
    price: 120,
    category: "saju",
    description: "밤에 은은한 별빛을 뿜어내는 오행 수정구",
    emitsLight: true,
    paletteHex: "#7b9be6",
  },
  {
    id: "folding_screen",
    name: "전통 사군자 병풍",
    type: "furniture",
    price: 130,
    category: "compat",
    description: "고즈넉한 동양풍 포인트가 되는 4폭 병풍",
    paletteHex: "#d5c7a9",
  },
  {
    id: "tea_table",
    name: "다도 찻상",
    type: "furniture",
    price: 90,
    category: "saju",
    description: "따뜻한 차와 다기가 올려진 낮은 원목 찻상",
    paletteHex: "#875d3f",
  },
  {
    id: "lantern_paper",
    name: "한지 무드등",
    type: "furniture",
    price: 65,
    category: "saju",
    description: "밤시간에 은은한 온기를 전하는 전통 한지 등",
    emitsLight: true,
    paletteHex: "#f0c975",
  },
  {
    id: "coffee_machine",
    name: "에스프레소 머신",
    type: "furniture",
    price: 110,
    category: "travel",
    description: "모닝 루틴을 깨워주는 레트로 커피 머신",
    paletteHex: "#c95348",
  },
  {
    id: "camp_chair",
    name: "캠핑 접이식 의자",
    type: "furniture",
    price: 70,
    category: "travel",
    description: "테라스와 야외 감성을 살려주는 캔버스 캠핑 의자",
    paletteHex: "#c78f4a",
  },
  {
    id: "globe_antique",
    name: "빈티지 지구본",
    type: "furniture",
    price: 85,
    category: "travel",
    description: "다음 여행지를 함께 고르는 황동 프레임 지구본",
    paletteHex: "#5b89a6",
  },
  {
    id: "neon_sign",
    name: "픽셀 네온 사인",
    type: "furniture",
    price: 100,
    category: "custom",
    description: "밤이 되면 반짝이는 도트 라이트 네온 오브제",
    emitsLight: true,
    paletteHex: "#62d2c8",
  },
  {
    id: "cushion_cat",
    name: "별빛 쿠션",
    type: "furniture",
    price: 55,
    category: "love",
    description: "펫이 기대어 쉬기 좋은 포근한 자수 쿠션",
    paletteHex: "#d47d8c",
  },

  // Wearables (13 >= 12, across head, face, back)
  {
    id: "hat_beret",
    name: "네이비 베레모",
    type: "wearable",
    slot: "head",
    price: 60,
    category: "study",
    description: "지적인 분위기를 더해 주는 클래식 울 베레모",
    paletteHex: "#314975",
  },
  {
    id: "hat_crown",
    name: "황금 미니 왕관",
    type: "wearable",
    slot: "head",
    price: 180,
    category: "all",
    description: "목표 완주와 진화를 기념하는 빛나는 미니 크라운",
    paletteHex: "#e6b83d",
  },
  {
    id: "hat_headset",
    name: "스튜디오 헤드셋",
    type: "wearable",
    slot: "head",
    price: 90,
    category: "study",
    description: "몰입 모드를 켜 주는 레트로 픽셀 헤드셋",
    paletteHex: "#46556e",
  },
  {
    id: "hat_cap",
    name: "레트로 볼캡",
    type: "wearable",
    slot: "head",
    price: 55,
    category: "diet",
    description: "산책과 러닝에 어울리는 경쾌한 투톤 볼캡",
    paletteHex: "#d4644e",
  },
  {
    id: "hat_ribbon",
    name: "별빛 리본",
    type: "wearable",
    slot: "head",
    price: 65,
    category: "love",
    description: "귀 옆에 앙증맞게 묶어주는 포인트 리본",
    paletteHex: "#d66b88",
  },
  {
    id: "glasses_round",
    name: "동글이 안경",
    type: "wearable",
    slot: "face",
    price: 50,
    category: "study",
    description: "차분하고 똑똑한 인상을 주는 얇은 금속테 안경",
    paletteHex: "#b8c4d4",
  },
  {
    id: "glasses_sunglasses",
    name: "픽셀 선글라스",
    type: "wearable",
    slot: "face",
    price: 80,
    category: "travel",
    description: "햇살 가득한 루프탑과 여행에 어울리는 선글라스",
    paletteHex: "#2a2f3a",
  },
  {
    id: "face_blush",
    name: "복숭아 볼터치",
    type: "wearable",
    slot: "face",
    price: 45,
    category: "love",
    description: "수줍고 따뜻한 표정을 완성하는 2px 볼터치",
    paletteHex: "#e88894",
  },
  {
    id: "face_monocle",
    name: "황금 모노클",
    type: "wearable",
    slot: "face",
    price: 110,
    category: "saju",
    description: "사주와 운명의 결을 살피는 고전 황동 모노클",
    paletteHex: "#d9a944",
  },
  {
    id: "cape_star",
    name: "별자리 망토",
    type: "wearable",
    slot: "back",
    price: 130,
    category: "saju",
    description: "은하수 도트가 수놓인 신비로운 남색 망토",
    paletteHex: "#3b4e8f",
  },
  {
    id: "back_backpack",
    name: "탐험가 백팩",
    type: "wearable",
    slot: "back",
    price: 85,
    category: "travel",
    description: "어디든 떠날 수 있게 짐을 챙긴 캔버스 배낭",
    paletteHex: "#9e6b43",
  },
  {
    id: "back_book",
    name: "부유하는 마법서",
    type: "wearable",
    slot: "back",
    price: 140,
    category: "cert",
    description: "등 뒤에서 둥둥 떠다니며 지식을 기록하는 고서",
    paletteHex: "#6678b5",
  },
  {
    id: "back_charm",
    name: "행운 노리개 부적",
    type: "wearable",
    slot: "back",
    price: 95,
    category: "compat",
    description: "좋은 기운과 인연을 불러오는 전통 매듭 노리개",
    paletteHex: "#c95b49",
  },
];

export const STARTER_ROOM_BY_CATEGORY: Record<PetCategory, StarterRoomConfig> = {
  study: {
    themeId: "theme_study",
    furniture: [
      { itemId: "desk_oak", x: 2, y: 1, rotation: 0 },
      { itemId: "lamp_desk", x: 1, y: 1, rotation: 0 },
    ],
  },
  cert: {
    themeId: "theme_study",
    furniture: [
      { itemId: "desk_oak", x: 2, y: 1, rotation: 0 },
      { itemId: "books_stack", x: 3, y: 1, rotation: 0 },
    ],
  },
  diet: {
    themeId: "theme_gym",
    furniture: [
      { itemId: "yoga_mat", x: 3, y: 3, rotation: 0 },
      { itemId: "dumbbell_rack", x: 1, y: 1, rotation: 0 },
    ],
  },
  meal: {
    themeId: "theme_cozy_loft",
    furniture: [
      { itemId: "tea_table", x: 3, y: 3, rotation: 0 },
      { itemId: "water_station", x: 6, y: 1, rotation: 0 },
    ],
  },
  travel: {
    themeId: "theme_rooftop",
    furniture: [
      { itemId: "camp_chair", x: 2, y: 2, rotation: 90 },
      { itemId: "globe_antique", x: 5, y: 1, rotation: 0 },
    ],
  },
  bucket: {
    themeId: "theme_cozy_loft",
    furniture: [
      { itemId: "plant_monstera", x: 1, y: 1, rotation: 0 },
      { itemId: "lamp_desk", x: 5, y: 1, rotation: 0 },
    ],
  },
  custom: {
    themeId: "theme_cozy_loft",
    furniture: [
      { itemId: "rug_woven", x: 3, y: 3, rotation: 0 },
      { itemId: "lamp_desk", x: 1, y: 1, rotation: 0 },
    ],
  },
  saju: {
    themeId: "theme_observatory",
    furniture: [
      { itemId: "crystal_orb", x: 3, y: 1, rotation: 0 },
      { itemId: "lantern_paper", x: 1, y: 1, rotation: 0 },
    ],
  },
  // Weather pet: a sky-watching rooftop nook — window seat, globe, plants and a cosy rug.
  weather: {
    themeId: "theme_rooftop",
    furniture: [
      { itemId: "camp_chair", x: 3, y: 1, rotation: 0 },
      { itemId: "globe_antique", x: 1, y: 1, rotation: 0 },
      { itemId: "plant_monstera", x: 6, y: 1, rotation: 0 },
      { itemId: "rug_woven", x: 3, y: 5, rotation: 0 },
    ],
  },
  compat: {
    themeId: "theme_teahouse",
    furniture: [
      { itemId: "tea_table", x: 3, y: 2, rotation: 0 },
      { itemId: "lantern_paper", x: 1, y: 1, rotation: 0 },
    ],
  },
  love: {
    themeId: "theme_teahouse",
    furniture: [
      { itemId: "cushion_cat", x: 3, y: 3, rotation: 0 },
      { itemId: "lantern_paper", x: 1, y: 1, rotation: 0 },
    ],
  },
  custom_life: {
    themeId: "theme_observatory",
    furniture: [
      { itemId: "tea_table", x: 3, y: 2, rotation: 0 },
      { itemId: "plant_monstera", x: 1, y: 1, rotation: 0 },
    ],
  },
};

const CATALOG_MAP = new Map<string, CatalogItem>(
  CATALOG_ITEMS.map((item) => [item.id, item])
);

export function getCatalogItem(itemId: string): CatalogItem | undefined {
  return CATALOG_MAP.get(itemId);
}

// ---------------------------------------------------------------------------
// Species (designer pets v4)
// ---------------------------------------------------------------------------

export const SPECIES_CATALOG: { id: SpeciesId; label: string }[] = [
  { id: "panda", label: "판다" },
  { id: "deer", label: "사슴" },
  { id: "penguin", label: "펭귄" },
  { id: "koala", label: "코알라" },
  { id: "axolotl", label: "우파루파" },
  { id: "fox", label: "여우" },
  { id: "cat", label: "고양이" },
  { id: "redpanda", label: "레서판다" },
  { id: "tiger", label: "호랑이" },
  { id: "puppy", label: "강아지" },
  { id: "spirit", label: "정령" },
  { id: "owl", label: "부엉이" },
  { id: "dragon", label: "드래곤" },
  { id: "shiba", label: "시바" },
];

export const SPECIES_IDS: readonly SpeciesId[] = SPECIES_CATALOG.map((s) => s.id);

export function isSpeciesId(value: unknown): value is SpeciesId {
  return typeof value === "string" && (SPECIES_IDS as readonly string[]).includes(value);
}

/** Recommended species for the category first (from RECOMMENDED_SPECIES), then the rest in catalog order. */
export function speciesForCategory(category: PetCategory): SpeciesId[] {
  const recommended = (RECOMMENDED_SPECIES[category] ?? []).filter(isSpeciesId);
  const rest = SPECIES_IDS.filter((id) => !recommended.includes(id));
  return [...recommended, ...rest];
}

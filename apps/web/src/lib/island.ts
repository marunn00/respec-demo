import type { PetCategory, PetTrack, SpeciesId } from "./types";

export type IslandLevel = 1 | 2 | 3 | 4;

export interface IslandTierSpec {
  level: IslandLevel;
  itemId: string | null;
  title: string;
  subtitle: string;
  cost: number;
  residentCap: number;
  unlocksLabel: string;
  landmarks: readonly string[];
  wanderHalfX: number;
  wanderMinZ: number;
  wanderMaxZ: number;
}

export interface IslandResidentOffer {
  id: string;
  name: string;
  species: SpeciesId;
  track: PetTrack;
  category: PetCategory;
  cost: number;
  houseColorLabel: string;
  houseHex: string;
  tagline: string;
  goalTitle?: string;
}

export const ISLAND_TIERS: readonly IslandTierSpec[] = [
  {
    level: 1,
    itemId: null,
    title: "Lv.1 작은 동화 항구 섬",
    subtitle: "알록달록 북유럽 집과 나무 부두가 있는 시작 마을",
    cost: 0,
    residentCap: 8,
    unlocksLabel: "주민 정원 8명 · 컬러 하우스 7채",
    landmarks: ["나무 항구 부두", "알록달록 박공집 마을", "절벽 위 판타지 성채"],
    wanderHalfX: 3.6,
    wanderMinZ: -2.4,
    wanderMaxZ: 2.8,
  },
  {
    level: 2,
    itemId: "island_tier_2",
    title: "Lv.2 꽃언덕 · 풍차 섬",
    subtitle: "서쪽 튤립 꽃언덕과 돌아가는 동화 풍차가 열려요",
    cost: 120,
    residentCap: 10,
    unlocksLabel: "주민 정원 10명 (+2) · 꽃언덕·풍차·새 컬러 하우스",
    landmarks: ["튤립 파스텔 꽃언덕", "회전 동화 풍차", "나무 아치 다리 & 새 집 2채"],
    wanderHalfX: 5.8,
    wanderMinZ: -2.6,
    wanderMaxZ: 3.2,
  },
  {
    level: 3,
    itemId: "island_tier_3",
    title: "Lv.3 무지개 다리 · 수정 호수 섬",
    subtitle: "동쪽 무지개 아치 다리와 둥실 열기구·수정 분수가 펼쳐져요",
    cost: 250,
    residentCap: 13,
    unlocksLabel: "주민 정원 13명 (+3) · 무지개 다리·열기구·수정 분수",
    landmarks: ["파스텔 무지개 아치 다리", "수정 분수 광장", "둥실 파스텔 열기구 & 캔디 하우스"],
    wanderHalfX: 7.4,
    wanderMinZ: -2.8,
    wanderMaxZ: 3.6,
  },
  {
    level: 4,
    itemId: "island_tier_4",
    title: "Lv.4 하늘 정원 · 동화 대광장",
    subtitle: "벚꽃 정원, 별빛 등대, 황금 대광장까지 초대형 동화 군도 완성!",
    cost: 400,
    residentCap: 16,
    unlocksLabel: "주민 정원 16명 (+3) · 동화 등대·벚꽃 정원·별빛 광장",
    landmarks: ["회전 별빛 등대", "벚꽃 파스텔 정원", "황금 동화 대광장"],
    wanderHalfX: 8.6,
    wanderMinZ: -3.0,
    wanderMaxZ: 4.1,
  },
];

export const ISLAND_RESIDENT_CATALOG: readonly IslandResidentOffer[] = [
  {
    id: "res_momo_lumi",
    name: "딸기여우 모모",
    species: "lumi",
    track: "life",
    category: "companion",
    cost: 60,
    houseColorLabel: "딸기크림 하우스",
    houseHex: "#ff8fab",
    tagline: "포근하게 안부를 묻고 반려동물 돌봄·일상을 함께 챙기는 루미",
  },
  {
    id: "res_mango_shiba",
    name: "꿀벌시바 망고",
    species: "shiba",
    track: "goal",
    category: "diet",
    cost: 60,
    houseColorLabel: "버터옐로 하우스",
    houseHex: "#ffd966",
    tagline: "아침 스트레칭과 산책 루틴을 반짝 응원해 주는 에너지 시바",
    goalTitle: "매일 20분 산책과 물 마시기",
  },
  {
    id: "res_berry_cat",
    name: "베레모냥 베리",
    species: "cat",
    track: "goal",
    category: "schedule",
    cost: 70,
    houseColorLabel: "라벤더 하우스",
    houseHex: "#c5a3ff",
    tagline: "학교·학원 시간표와 빈 시간을 깔끔하게 정리해 주는 츤데레 냥이",
    goalTitle: "학교·학원 일정 균형 맞추기",
  },
  {
    id: "res_popo_owl",
    name: "구름부엉 포포",
    species: "owl",
    track: "goal",
    category: "study",
    cost: 70,
    houseColorLabel: "스카이 하우스",
    houseHex: "#8ec5fc",
    tagline: "차분한 목소리로 공부·자격증 계획을 정돈해 주는 서재 지킴이",
    goalTitle: "하루 40분 집중 공부 루틴",
  },
  {
    id: "res_coco_dragon",
    name: "민트용 코코",
    species: "dragon",
    track: "goal",
    category: "travel",
    cost: 80,
    houseColorLabel: "민트 하우스",
    houseHex: "#8ce0c0",
    tagline: "버킷리스트와 설레는 여행 준비를 느긋하게 돕는 꼬마 드래곤",
    goalTitle: "설레는 주말 소풍·여행 준비",
  },
  {
    id: "res_luna_spirit",
    name: "별빛정령 루나",
    species: "spirit",
    track: "life",
    category: "saju",
    cost: 90,
    houseColorLabel: "별빛라일락 하우스",
    houseHex: "#b59dff",
    tagline: "밤하늘 별빛 아래 오늘의 운세와 마음 휴식을 건네는 별정령",
  },
  {
    id: "res_peach_fox",
    name: "살구여우 피치",
    species: "fox",
    track: "goal",
    category: "bucket",
    cost: 80,
    houseColorLabel: "살구피치 하우스",
    houseHex: "#f79c77",
    tagline: "하고 싶은 작은 도전들을 하나씩 이뤄 나가는 든든한 여우 단짝",
    goalTitle: "올해 꼭 해보고 싶은 버킷리스트",
  },
  {
    id: "res_sugar_lumi",
    name: "솜사탕 슈가",
    species: "lumi",
    track: "life",
    category: "love",
    cost: 100,
    houseColorLabel: "코튼캔디 하우스",
    houseHex: "#ffa3d4",
    tagline: "동화 섬의 꽃정원을 가꾸며 따뜻한 인연과 일상을 비추는 주민",
  },
];

export const ISLAND_EXPANSION_ITEM_TYPE = "island_expansion";

export function resolveIslandLevelFromOwnedIds(ownedIds: readonly string[]): IslandLevel {
  const set = new Set(ownedIds);
  if (set.has("island_tier_4")) return 4;
  if (set.has("island_tier_3")) return 3;
  if (set.has("island_tier_2")) return 2;
  return 1;
}

export function getIslandTierSpec(level: IslandLevel): IslandTierSpec {
  return ISLAND_TIERS.find((t) => t.level === level) ?? ISLAND_TIERS[0];
}

export function getNextIslandTier(level: IslandLevel): IslandTierSpec | null {
  const nextLevel = (level + 1) as IslandLevel;
  return ISLAND_TIERS.find((t) => t.level === nextLevel) ?? null;
}

export function getResidentOfferById(id: string): IslandResidentOffer | undefined {
  return ISLAND_RESIDENT_CATALOG.find((r) => r.id === id);
}

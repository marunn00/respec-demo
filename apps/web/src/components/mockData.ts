import { CatalogItem, RoomApiResponse } from "./types";

export const CATALOG: CatalogItem[] = [
  { code: "desk", name: "원목 책상", price: 100, imageUrl: "/assets/item_desk.png", color: "#C68B59", emoji: "🪑" },
  { code: "bed", name: "침대", price: 150, imageUrl: "/assets/item_bed.png", color: "#6C9BCF", emoji: "🛏️" },
  { code: "lamp", name: "조명", price: 50, imageUrl: "/assets/item_lamp.png", color: "#F7C04A", emoji: "💡" },
  { code: "plant", name: "화분", price: 50, imageUrl: "/assets/item_plant.png", color: "#54B435", emoji: "🪴" },
  { code: "rug", name: "러그", price: 50, imageUrl: "/assets/item_rug.png", color: "#E07A5F", emoji: "🧶" },
  { code: "cat", name: "고양이 쿠션", price: 100, imageUrl: "/assets/item_cat.png", color: "#FF9EAA", emoji: "🐱" },
];

export const MOCK_USERS: Record<string, RoomApiResponse> = {
  demo: {
    ok: true,
    user: {
      nickname: "demo",
      points: 100,
      petType: "study",
    },
    placed: [],
    inventory: [
      { id: 101, itemCode: "lamp" },
      { id: 102, itemCode: "plant" },
    ],
    guestbook: [
      { id: 1, authorName: "jisu", message: "demo님 환영해요! 방 예쁘게 꾸며보세요 🌟", createdAt: "2026-11-22T12:00:00.000Z" },
    ],
  },
  jisu: {
    ok: true,
    user: {
      nickname: "jisu",
      points: 250,
      petType: "study",
    },
    placed: [
      { id: 1, itemCode: "desk", x: 3, y: 4, isPlaced: true },
      { id: 2, itemCode: "lamp", x: 4, y: 4, isPlaced: true },
      { id: 3, itemCode: "rug", x: 3, y: 5, isPlaced: true },
    ],
    inventory: [],
    guestbook: [
      { id: 1, authorName: "hyunwoo", message: "책상 배치 센스 최고!", createdAt: "2026-11-22T10:30:00.000Z" },
    ],
  },
  hyunwoo: {
    ok: true,
    user: {
      nickname: "hyunwoo",
      points: 120,
      petType: "study",
    },
    placed: [
      { id: 4, itemCode: "bed", x: 1, y: 1, isPlaced: true },
      { id: 5, itemCode: "plant", x: 6, y: 2, isPlaced: true },
      { id: 6, itemCode: "cat", x: 2, y: 5, isPlaced: true },
    ],
    inventory: [],
    guestbook: [
      { id: 2, authorName: "jisu", message: "고양이 쿠션 너무 귀여워요", createdAt: "2026-11-22T11:15:00.000Z" },
    ],
  },
};

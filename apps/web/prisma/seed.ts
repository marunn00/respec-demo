import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const CATALOG = [
  { code: "desk", name: "원목 책상", price: 100, imageUrl: "/assets/item_desk.png" },
  { code: "bed", name: "침대", price: 150, imageUrl: "/assets/item_bed.png" },
  { code: "lamp", name: "조명", price: 50, imageUrl: "/assets/item_lamp.png" },
  { code: "plant", name: "화분", price: 50, imageUrl: "/assets/item_plant.png" },
  { code: "rug", name: "러그", price: 50, imageUrl: "/assets/item_rug.png" },
  { code: "cat", name: "고양이 쿠션", price: 100, imageUrl: "/assets/item_cat.png" },
];

async function main() {
  await prisma.guestbook.deleteMany();
  await prisma.roomItem.deleteMany();
  await prisma.quest.deleteMany();
  await prisma.user.deleteMany();
  await prisma.itemCatalog.deleteMany();

  await prisma.itemCatalog.createMany({ data: CATALOG });

  await prisma.user.create({ data: { nickname: "demo", points: 0 } });

  const jisu = await prisma.user.create({ data: { nickname: "jisu", points: 250 } });
  const hyunwoo = await prisma.user.create({ data: { nickname: "hyunwoo", points: 120 } });

  await prisma.roomItem.createMany({
    data: [
      { userId: jisu.id, itemCode: "desk", x: 3, y: 4, isPlaced: true },
      { userId: jisu.id, itemCode: "lamp", x: 4, y: 4, isPlaced: true },
      { userId: jisu.id, itemCode: "rug", x: 3, y: 5, isPlaced: true },
      { userId: hyunwoo.id, itemCode: "bed", x: 1, y: 1, isPlaced: true },
      { userId: hyunwoo.id, itemCode: "plant", x: 6, y: 2, isPlaced: true },
      { userId: hyunwoo.id, itemCode: "cat", x: 2, y: 5, isPlaced: true },
    ],
  });

  await prisma.guestbook.createMany({
    data: [
      { ownerId: jisu.id, authorName: "hyunwoo", message: "책상 배치 센스 최고!" },
      { ownerId: hyunwoo.id, authorName: "jisu", message: "고양이 쿠션 너무 귀여워요" },
    ],
  });
}

main().finally(() => prisma.$disconnect());

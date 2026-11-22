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
  await prisma.pointLog.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.task.deleteMany();
  await prisma.goal.deleteMany();
  await prisma.user.deleteMany();
  await prisma.itemCatalog.deleteMany();

  await prisma.itemCatalog.createMany({ data: CATALOG });

  await prisma.user.create({ data: { nickname: "demo", points: 0, birthYear: 1995, starterGranted: false } });

  const jisu = await prisma.user.create({ data: { nickname: "jisu", points: 250, birthYear: 2000, starterGranted: true } });
  const hyunwoo = await prisma.user.create({ data: { nickname: "hyunwoo", points: 120, birthYear: 2002, starterGranted: true } });

  const jisuGoal = await prisma.goal.create({
    data: {
      userId: jisu.id,
      title: "매일 코딩 공부",
      category: "study",
      petSpecies: "cat",
      petName: "냥이",
      status: "active",
      planJson: JSON.stringify({
        summary: "매일 1시간씩 코딩하기",
        phases: [
          {
            index: 1,
            title: "기초 다지기",
            weeks: 2,
            tasks: [
              { title: "타입스크립트 기본 문법 복습", difficulty: 1 },
              { title: "알고리즘 문제 1개 풀기", difficulty: 2 },
            ],
          },
        ],
      }),
    },
  });

  await prisma.user.update({
    where: { id: jisu.id },
    data: { activeGoalId: jisuGoal.id },
  });

  const today = new Date();
  await prisma.task.createMany({
    data: [
      {
        goalId: jisuGoal.id,
        title: "타입스크립트 기본 문법 복습",
        phase: 1,
        dueDate: today,
        difficulty: 1,
        points: 10,
        status: "done",
        completedAt: today,
      },
      {
        goalId: jisuGoal.id,
        title: "알고리즘 문제 1개 풀기",
        phase: 1,
        dueDate: today,
        difficulty: 2,
        points: 20,
        status: "todo",
      },
    ],
  });

  const hyunwooGoal = await prisma.goal.create({
    data: {
      userId: hyunwoo.id,
      title: "건강한 다이어트",
      category: "diet",
      petSpecies: "dog",
      petName: "댕댕이",
      status: "active",
      planJson: JSON.stringify({
        summary: "가벼운 운동과 수분 섭취",
        phases: [
          {
            index: 1,
            title: "습관 형성",
            weeks: 2,
            tasks: [
              { title: "물 2L 마시기", difficulty: 1 },
              { title: "저녁 가벼운 산책 30분", difficulty: 2 },
            ],
          },
        ],
      }),
    },
  });

  await prisma.user.update({
    where: { id: hyunwoo.id },
    data: { activeGoalId: hyunwooGoal.id },
  });

  await prisma.task.createMany({
    data: [
      {
        goalId: hyunwooGoal.id,
        title: "물 2L 마시기",
        phase: 1,
        dueDate: today,
        difficulty: 1,
        points: 10,
        status: "todo",
      },
      {
        goalId: hyunwooGoal.id,
        title: "저녁 가벼운 산책 30분",
        phase: 1,
        dueDate: today,
        difficulty: 2,
        points: 20,
        status: "todo",
      },
    ],
  });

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

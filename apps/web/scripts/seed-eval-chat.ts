import { prisma } from "../src/lib/db";
import { getTemplatePlan } from "../src/lib/planning";

async function main() {
  await prisma.chatMessage.deleteMany();
  await prisma.pointLog.deleteMany();
  await prisma.task.deleteMany();
  await prisma.goal.deleteMany();

  const user = await prisma.user.upsert({
    where: { nickname: "demo" },
    update: { points: 0, activeGoalId: null },
    create: { nickname: "demo", points: 0, birthYear: 1995 },
  });

  // 1. Active Goal
  const activeGoal = await prisma.goal.create({
    data: {
      userId: user.id,
      category: "study",
      petSpecies: "cat",
      petName: "나비",
      title: "정보처리기사 및 다이어트",
      status: "active",
    },
  });

  await prisma.user.update({
    where: { id: user.id },
    data: { activeGoalId: activeGoal.id },
  });

  // 2. Initial Tasks for complete_task test cases
  const tasksToCreate = [
    { title: "유산소 30분 달리기", difficulty: 1, points: 10 },
    { title: "영단어 20개 외우기", difficulty: 1, points: 10 },
    { title: "모의고사 1회 풀기", difficulty: 2, points: 20 },
    { title: "스트레칭 15분", difficulty: 1, points: 10 },
    { title: "물 2L 마시기", difficulty: 1, points: 10 },
  ];

  for (const t of tasksToCreate) {
    await prisma.task.create({
      data: {
        goalId: activeGoal.id,
        title: t.title,
        phase: 1,
        dueDate: new Date(),
        difficulty: t.difficulty,
        points: t.points,
        status: "todo",
      },
    });
  }

  // 3. Draft Planning Goal for adjust_plan
  const templatePlan = getTemplatePlan("study", { title: "자격증 플랜" });
  await prisma.goal.create({
    data: {
      userId: user.id,
      category: "study",
      petSpecies: "dog",
      petName: "바둑이",
      title: "초안 계획",
      status: "planning",
      planJson: JSON.stringify(templatePlan),
    },
  });

  // 4. Draft Interview Goal for answer_interview
  await prisma.goal.create({
    data: {
      userId: user.id,
      category: "diet",
      petSpecies: "rabbit",
      petName: "토끼",
      title: "다이어트 인터뷰",
      status: "interview",
      interviewJson: JSON.stringify({}),
    },
  });

  console.log("Evaluation chat state seeded successfully.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

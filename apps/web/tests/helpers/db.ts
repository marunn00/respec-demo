import { execSync } from "child_process";
import path from "path";
import { prisma } from "@/lib/db";

let schemaPushed = false;

export async function resetDb(): Promise<void> {
  if (!schemaPushed) {
    const webRoot = path.resolve(__dirname, "../..");
    execSync("npx prisma db push --force-reset --skip-generate", {
      cwd: webRoot,
      env: {
        ...process.env,
        DATABASE_URL: process.env.DATABASE_URL ?? "file:./test.db",
      },
      stdio: "pipe",
    });
    schemaPushed = true;
  }

  await prisma.weatherCache.deleteMany();
  await prisma.pushSubscription.deleteMany();
  await prisma.petFollowup.deleteMany();
  await prisma.petAgenda.deleteMany();
  await prisma.petLifeState.deleteMany();
  await prisma.petDiaryEntry.deleteMany();
  await prisma.petActivity.deleteMany();
  await prisma.readingLog.deleteMany();
  await prisma.readingBook.deleteMany();
  await prisma.exerciseSuggestion.deleteMany();
  await prisma.exerciseDay.deleteMany();
  await prisma.exerciseProfile.deleteMany();
  await prisma.studyEvidence.deleteMany();
  await prisma.studyTimerSession.deleteMany();
  await prisma.studyReviewPoint.deleteMany();
  await prisma.studyTeacherSession.deleteMany();
  await prisma.studyDailyTask.deleteMany();
  await prisma.studyRewardEvent.deleteMany();
  await prisma.studyUnit.deleteMany();
  await prisma.studyGoal.deleteMany();
  await prisma.studyProfile.deleteMany();
  await prisma.mealSignal.deleteMany();
  await prisma.weightLog.deleteMany();
  await prisma.waterLog.deleteMany();
  await prisma.mealItem.deleteMany();
  await prisma.mealLog.deleteMany();
  await prisma.mealProfile.deleteMany();
  await prisma.customFood.deleteMany();
  await prisma.guestbookEntry.deleteMany();
  await prisma.chatMessage.deleteMany();
  await prisma.evolutionLog.deleteMany();
  await prisma.pointLog.deleteMany();
  await prisma.placedFurniture.deleteMany();
  await prisma.petRoom.deleteMany();
  await prisma.inventoryItem.deleteMany();
  await prisma.lifeReading.deleteMany();
  await prisma.meetingResponse.deleteMany();
  await prisma.meetingPoll.deleteMany();
  await prisma.ingestionDraft.deleteMany();
  await prisma.calendarFeed.deleteMany();
  await prisma.classBlock.deleteMany();
  await prisma.calendarExport.deleteMany();
  await prisma.contact.deleteMany();
  await prisma.task.deleteMany();
  await prisma.goalPlan.deleteMany();
  await prisma.petMemory.deleteMany();
  await prisma.pet.deleteMany();
  await prisma.friendship.deleteMany();
  await prisma.user.deleteMany();
}

export function createJsonRequest(
  url: string,
  body: unknown,
  method = "POST"
): Request {
  return new Request(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

export { prisma };

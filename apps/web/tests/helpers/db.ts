import { execSync } from "child_process";
import path from "path";
import { prisma } from "@/lib/db";

let migrated = false;

const CATALOG = [
  { code: "desk", name: "원목 책상", price: 100, imageUrl: "/assets/item_desk.png" },
  { code: "bed", name: "침대", price: 150, imageUrl: "/assets/item_bed.png" },
  { code: "lamp", name: "조명", price: 50, imageUrl: "/assets/item_lamp.png" },
  { code: "plant", name: "화분", price: 50, imageUrl: "/assets/item_plant.png" },
  { code: "rug", name: "러그", price: 50, imageUrl: "/assets/item_rug.png" },
  { code: "cat", name: "고양이 쿠션", price: 100, imageUrl: "/assets/item_cat.png" },
];

export async function resetDb(): Promise<void> {
  if (!migrated) {
    const webRoot = path.resolve(__dirname, "../..");
    execSync("npx prisma migrate deploy", {
      cwd: webRoot,
      env: {
        ...process.env,
        DATABASE_URL: "file:./test.db",
      },
      stdio: "pipe",
    });
    migrated = true;
  }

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
  await prisma.user.create({ data: { nickname: "demo", points: 0, birthYear: 1995 } });
}

export async function post(
  handler: (request: Request) => Promise<Response>,
  body?: unknown
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): Promise<{ status: number; json: any }> {
  const req = new Request("http://localhost:3000", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await handler(req);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // If response is not JSON
  }
  return { status: res.status, json };
}

export { prisma };

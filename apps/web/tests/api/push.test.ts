import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const sendNotification = vi.fn();
vi.mock("web-push", () => ({ default: { sendNotification: (...args: unknown[]) => sendNotification(...args) } }));

import { createJsonRequest, prisma, resetDb } from "../helpers/db";
import { POST as subscribePost } from "@/app/api/push/subscribe/route";
import { GET as publicKeyGet } from "@/app/api/push/public-key/route";
import { sendPushToUser } from "@/lib/push/send";

const sub = (endpoint: string, auth = "authA") => ({ endpoint, keys: { p256dh: "BPkey", auth } });

beforeAll(async () => {
  await resetDb();
});
beforeEach(async () => {
  await resetDb();
  sendNotification.mockReset();
  await prisma.user.create({ data: { nickname: "pushy", birthYear: 2000 } });
});
afterEach(() => {
  delete process.env.VAPID_PUBLIC_KEY;
  delete process.env.VAPID_PRIVATE_KEY;
});

describe("push API", () => {
  it("public-key returns null when VAPID is unset, the key when set", async () => {
    expect(await (await publicKeyGet()).json()).toEqual({ ok: true, publicKey: null });
    process.env.VAPID_PUBLIC_KEY = "BPublic";
    process.env.VAPID_PRIVATE_KEY = "priv";
    expect((await (await publicKeyGet()).json()).publicKey).toBe("BPublic");
  });

  it("subscribe upserts by endpoint and rejects bad payloads", async () => {
    const url = "http://localhost/api/push/subscribe";
    expect((await subscribePost(createJsonRequest(url, { nickname: "pushy", subscription: sub("https://push.example/a") }))).status).toBe(200);
    expect((await subscribePost(createJsonRequest(url, { nickname: "pushy", subscription: sub("https://push.example/a", "authB") }))).status).toBe(200);
    const rows = await prisma.pushSubscription.findMany();
    expect(rows).toHaveLength(1);
    expect(rows[0].auth).toBe("authB");
    expect((await subscribePost(createJsonRequest(url, { nickname: "pushy", subscription: { endpoint: "http://x" } }))).status).toBe(400);
    expect((await subscribePost(createJsonRequest(url, { nickname: "nobody", subscription: sub("https://push.example/b") }))).status).toBe(404);
  });

  it("sendPushToUser sends to every subscription and prunes 404/410", async () => {
    process.env.VAPID_PUBLIC_KEY = "BPublic";
    process.env.VAPID_PRIVATE_KEY = "priv";
    const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "pushy" } });
    await prisma.pushSubscription.createMany({
      data: [
        { userId: user.id, endpoint: "https://push.example/ok", p256dh: "k", auth: "a" },
        { userId: user.id, endpoint: "https://push.example/gone", p256dh: "k", auth: "a" },
      ],
    });
    sendNotification.mockImplementation(async (s: { endpoint: string }) => {
      if (s.endpoint.endsWith("gone")) throw Object.assign(new Error("Gone"), { statusCode: 410 });
      return { statusCode: 201 };
    });
    const r = await sendPushToUser(user.id, { title: "별이", body: "오늘 기운 왔어", url: "/inbox/1", tag: "pet-1" });
    expect(r).toEqual({ sent: 1, removed: 1 });
    expect((await prisma.pushSubscription.findMany()).map((s) => s.endpoint)).toEqual(["https://push.example/ok"]);
    const payload = JSON.parse(sendNotification.mock.calls[0][1] as string);
    expect(payload).toMatchObject({ title: "별이", url: "/inbox/1", tag: "pet-1" });
  });

  it("is a no-op without VAPID keys", async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { nickname: "pushy" } });
    await prisma.pushSubscription.create({ data: { userId: user.id, endpoint: "https://push.example/ok", p256dh: "k", auth: "a" } });
    expect(await sendPushToUser(user.id, { title: "t", body: "b", url: "/", tag: "x" })).toEqual({ sent: 0, removed: 0 });
    expect(sendNotification).not.toHaveBeenCalled();
  });
});

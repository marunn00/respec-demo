import webpush from "web-push";
import { prisma } from "../db";
import { ApiError } from "../users";
import { getVapidConfig } from "./vapid";

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
}

/**
 * Sends a Web Push to every subscription of a user. Subscriptions the push service reports as
 * gone (404/410) are deleted. No-op when VAPID keys are not configured. Never throws.
 */
export async function sendPushToUser(
  userId: number,
  payload: PushPayload
): Promise<{ sent: number; removed: number; failed?: number }> {
  const vapid = getVapidConfig();
  if (!vapid) return { sent: 0, removed: 0 };

  const subs = await prisma.pushSubscription.findMany({ where: { userId } });
  if (subs.length === 0) return { sent: 0, removed: 0 };

  const body = JSON.stringify({
    title: payload.title,
    body: payload.body.slice(0, 180),
    url: payload.url,
    tag: payload.tag,
  });

  let sent = 0;
  let removed = 0;
  let failed = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          body,
          {
            vapidDetails: { subject: vapid.subject, publicKey: vapid.publicKey, privateKey: vapid.privateKey },
            TTL: 60 * 60,
            urgency: "normal",
            topic: payload.tag.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 32) || undefined,
          }
        );
        sent += 1;
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await prisma.pushSubscription.deleteMany({ where: { id: s.id } });
          removed += 1;
        } else {
          failed += 1;
          console.warn("[push] send failed:", status ?? (err instanceof Error ? err.message : String(err)));
        }
      }
    })
  );
  return { sent, removed, ...(failed ? { failed } : {}) };
}

interface SubscriptionJson {
  endpoint?: unknown;
  keys?: { p256dh?: unknown; auth?: unknown };
}

/** Upserts a browser PushSubscription (by endpoint) for a user. */
export async function savePushSubscription(userId: number, raw: unknown) {
  const sub = (raw ?? {}) as SubscriptionJson;
  const endpoint = typeof sub.endpoint === "string" ? sub.endpoint.trim() : "";
  const p256dh = typeof sub.keys?.p256dh === "string" ? sub.keys.p256dh : "";
  const auth = typeof sub.keys?.auth === "string" ? sub.keys.auth : "";
  if (!/^https:\/\//.test(endpoint) || endpoint.length > 2000 || !p256dh || !auth) {
    throw new ApiError(400, "invalid_subscription");
  }
  return prisma.pushSubscription.upsert({
    where: { endpoint },
    create: { userId, endpoint, p256dh, auth },
    update: { userId, p256dh, auth },
  });
}

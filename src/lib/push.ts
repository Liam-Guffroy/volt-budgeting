import "server-only";
import crypto from "node:crypto";
import { sendNotification } from "web-push";
import type { Reminder } from "./reminders";

/**
 * Notifications to a browser or installed app, over the browser maker's own
 * push service. Those want every message signed with one fixed key pair; it's
 * worked out from APP_SECRET, so there's nothing extra to set up. Another
 * APP_SECRET means other keys: devices then sign up again when they open the
 * reminders card.
 */
let keys: { publicKey: string; privateKey: string } | null = null;

export function pushKeys() {
  if (keys) return keys;
  const secret = process.env.APP_SECRET;
  if (!secret) throw new Error("APP_SECRET is not set");
  const curve = crypto.createECDH("prime256v1");
  // Practically every 32 bytes are a valid key; the counter covers the rest.
  for (let n = 0; ; n++) {
    try {
      const bytes = Buffer.from(crypto.hkdfSync("sha256", secret, "volt", `web-push-${n}`, 32));
      curve.setPrivateKey(bytes);
      keys = { publicKey: curve.getPublicKey("base64url"), privateKey: bytes.toString("base64url") };
      return keys;
    } catch (error) {
      if (n > 5) throw error;
    }
  }
}

/** The push services browsers use; nothing else is ever sent to. */
const HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/,
  /^([a-z0-9-]+\.)*push\.apple\.com$/,
  /^([a-z0-9-]+\.)*notify\.windows\.com$/,
];

export function isPushEndpoint(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.port === "" && HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** "gone": that device doesn't want them any more, forget it. */
export async function push(target: PushTarget, message: Reminder & { tag: string }): Promise<"sent" | "gone" | "failed"> {
  if (!isPushEndpoint(target.endpoint)) return "gone";
  try {
    await sendNotification(
      { endpoint: target.endpoint, keys: { p256dh: target.p256dh, auth: target.auth } },
      JSON.stringify(message),
      {
        vapidDetails: { subject: "https://volt-bdugeting.vercel.app", ...pushKeys() },
        // Off all day? Then it's too late to be of use.
        TTL: 12 * 60 * 60,
        urgency: "high",
        timeout: 10_000,
      },
    );
    return "sent";
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) return "gone";
    console.error("Push failed", status ?? (error as Error).message);
    return "failed";
  }
}

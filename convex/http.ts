import { Hono } from "hono";
import {
  HonoWithConvex,
  HttpRouterWithHono,
} from "convex-helpers/server/hono";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";

const app: HonoWithConvex<ActionCtx> = new Hono();

// --- HMAC verification helpers (Web Crypto API, no Node required) ---

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i++) {
    result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return result === 0;
}

async function computeHmac(
  algorithm: "SHA-256" | "SHA-1",
  secret: string,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: algorithm },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(body),
  );
  return Array.from(new Uint8Array(mac), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

async function verifyGitHubSignature(
  body: string,
  signature: string | undefined,
  secret: string,
): Promise<boolean> {
  if (!signature) return false;
  const expected = await computeHmac("SHA-256", secret, body);
  return timingSafeEqual(signature.replace("sha256=", ""), expected);
}

async function verifyVercelSignature(
  body: string,
  signature: string | undefined,
  secret: string,
): Promise<boolean> {
  if (!signature) return false;
  const expected = await computeHmac("SHA-1", secret, body);
  return timingSafeEqual(signature, expected);
}

// --- Webhook routes ---

app.post("/webhooks/github", async (c) => {
  const signature = c.req.header("X-Hub-Signature-256");
  const body = await c.req.text();
  const hookId = c.req.header("X-GitHub-Hook-ID");

  const registration = await c.env.runQuery(
    internal.setup.getRegistrationByHookId,
    { provider: "github", externalHookId: Number(hookId) },
  );

  if (!registration) {
    return c.json({ error: "Unknown webhook" }, 404);
  }

  if (!(await verifyGitHubSignature(body, signature, registration.secret))) {
    return c.json({ error: "Invalid signature" }, 403);
  }

  const event = c.req.header("X-GitHub-Event");

  // GitHub sends a "ping" event when a webhook is first created
  if (event === "ping") {
    await c.env.runMutation(internal.setup.markWebhookActive, {
      registrationId: registration._id,
    });
    return c.text("pong", 200);
  }

  const payload = JSON.parse(body);
  await c.env.runMutation(internal.github.handleWebhook, {
    event: event ?? "",
    payload,
    userId: registration.userId,
  });

  await c.env.runMutation(internal.setup.touchWebhookPing, {
    registrationId: registration._id,
  });

  return c.text("OK", 200);
});

app.post("/webhooks/vercel", async (c) => {
  const signature = c.req.header("x-vercel-signature");
  const body = await c.req.text();

  const registrations = await c.env.runQuery(
    internal.setup.getRegistrationsByProvider,
    { provider: "vercel" },
  );

  let matched: (typeof registrations)[number] | undefined;
  for (const reg of registrations) {
    if (await verifyVercelSignature(body, signature, reg.secret)) {
      matched = reg;
      break;
    }
  }

  if (!matched) {
    return c.json({ error: "Invalid signature" }, 403);
  }

  const payload = JSON.parse(body);
  await c.env.runMutation(internal.vercel.handleWebhook, {
    type: payload.type,
    payload,
    userId: matched.userId,
  });

  await c.env.runMutation(internal.setup.touchWebhookPing, {
    registrationId: matched._id,
  });

  return c.text("OK", 200);
});

export default new HttpRouterWithHono(app);

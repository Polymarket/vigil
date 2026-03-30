import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { authenticatedAction, authenticatedMutation } from "./lib/withSession";

// --- Internal Queries ---

export const getRegistrationByHookId = internalQuery({
  args: {
    provider: v.union(v.literal("github"), v.literal("vercel")),
    externalHookId: v.number(),
  },
  handler: async (ctx, { provider, externalHookId }) => {
    return await ctx.db
      .query("webhookRegistrations")
      .withIndex("by_provider_externalHookId", (q) =>
        q.eq("provider", provider).eq("externalHookId", externalHookId),
      )
      .unique();
  },
});

export const getRegistrationsByProvider = internalQuery({
  args: {
    provider: v.union(v.literal("github"), v.literal("vercel")),
  },
  handler: async (ctx, { provider }) => {
    return await ctx.db
      .query("webhookRegistrations")
      .withIndex("by_provider_externalHookId", (q) =>
        q.eq("provider", provider),
      )
      .collect();
  },
});

export const getUserSettings = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
  },
});

// --- Internal Mutations ---

export const markWebhookActive = internalMutation({
  args: { registrationId: v.id("webhookRegistrations") },
  handler: async (ctx, { registrationId }) => {
    await ctx.db.patch(registrationId, {
      active: true,
      lastEventAt: Date.now(),
    });
  },
});

export const touchWebhookPing = internalMutation({
  args: { registrationId: v.id("webhookRegistrations") },
  handler: async (ctx, { registrationId }) => {
    await ctx.db.patch(registrationId, { lastEventAt: Date.now() });
  },
});

export const storeRegistration = internalMutation({
  args: {
    userId: v.id("users"),
    provider: v.union(v.literal("github"), v.literal("vercel")),
    scope: v.union(v.literal("org"), v.literal("repo"), v.literal("team")),
    scopeTarget: v.string(),
    secret: v.string(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("webhookRegistrations", {
      userId: args.userId,
      provider: args.provider,
      scope: args.scope,
      scopeTarget: args.scopeTarget,
      secret: args.secret,
      active: false,
      createdAt: Date.now(),
    });
  },
});

// --- Public Actions ---

export const generateWebhookConfig = authenticatedAction({
  args: {
    provider: v.union(v.literal("github"), v.literal("vercel")),
  },
  handler: async (ctx, { userId, provider }) => {
    const settings = await ctx.runQuery(internal.setup.getUserSettings, {
      userId,
    });

    // Generate a random HMAC secret
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    const secret =
      "whsec_" +
      Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

    const siteUrl = process.env.CONVEX_SITE_URL ?? "https://your-deployment.convex.site";
    const webhookUrl = `${siteUrl}/webhooks/${provider}`;

    let scope: "org" | "repo" | "team";
    let scopeTarget: string;
    let instructions: string;

    if (provider === "github") {
      scope = "org";
      scopeTarget = settings?.githubOrg ?? "your-org";

      instructions =
        `──────────────────────────────────────\n` +
        `🔔 Vigil — GitHub Webhook Setup\n` +
        `──────────────────────────────────────\n\n` +
        `Hey! Can you add a webhook to the [${scopeTarget}] GitHub org?\n` +
        `It takes ~30 seconds. Here's exactly what to enter:\n\n` +
        `1. Go to: https://github.com/organizations/${scopeTarget}/settings/hooks/new\n\n` +
        `2. Payload URL:\n` +
        `   ${webhookUrl}\n\n` +
        `3. Content type: application/json\n\n` +
        `4. Secret:\n` +
        `   ${secret}\n\n` +
        `5. Which events? → Select "Let me select individual events", then check:\n` +
        `   ☑ Pushes\n` +
        `   ☑ Pull requests\n` +
        `   ☑ Pull request reviews\n` +
        `   ☑ Check runs\n` +
        `   ☑ Statuses\n\n` +
        `6. Make sure "Active" is checked, then click "Add webhook"\n\n` +
        `That's it! Thanks 🙏\n` +
        `──────────────────────────────────────`;
    } else {
      scope = "team";
      scopeTarget = settings?.vercelTeamId ?? "your-team";

      instructions =
        `──────────────────────────────────────\n` +
        `🔔 Vigil — Vercel Webhook Setup\n` +
        `──────────────────────────────────────\n\n` +
        `Hey! Can you add a webhook to our Vercel team?\n` +
        `It takes ~30 seconds:\n\n` +
        `1. Go to: https://vercel.com/teams/${scopeTarget}/settings/webhooks\n\n` +
        `2. Click "Create Webhook"\n\n` +
        `3. Endpoint URL:\n` +
        `   ${webhookUrl}\n\n` +
        `4. Select these events:\n` +
        `   ☑ Deployment Created\n` +
        `   ☑ Deployment Succeeded\n` +
        `   ☑ Deployment Error\n` +
        `   ☑ Deployment Canceled\n` +
        `   ☑ Deployment Ready\n` +
        `   ☑ Deployment Promoted\n\n` +
        `5. Choose projects: [your selected projects]\n\n` +
        `6. Click "Create Webhook"\n\n` +
        `Note: After creating, Vercel will show a signing secret.\n` +
        `Please send it back to me — I need to paste it into Vigil.\n\n` +
        `Thanks! 🙏\n` +
        `──────────────────────────────────────`;
    }

    // Store the registration
    await ctx.runMutation(internal.setup.storeRegistration, {
      userId,
      provider,
      scope,
      scopeTarget,
      secret,
    });

    return { webhookUrl, secret, instructions };
  },
});

// --- Public Mutations ---

export const saveVercelWebhookSecret = authenticatedMutation({
  args: { secret: v.string() },
  handler: async (ctx, { userId, secret }) => {
    // Find the user's Vercel webhook registration that is not yet active
    const registrations = await ctx.db
      .query("webhookRegistrations")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "vercel"),
      )
      .collect();

    // Update the most recent registration with the signing secret from Vercel
    const pending = registrations
      .filter((r) => !r.active)
      .sort((a, b) => b.createdAt - a.createdAt);

    if (pending.length === 0) {
      throw new Error("No pending Vercel webhook registration found");
    }

    await ctx.db.patch(pending[0]._id, { secret });
  },
});

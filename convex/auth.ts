import { v } from "convex/values";
import { internalQuery, internalMutation } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { authenticatedMutation } from "./lib/withSession";

// --- Helpers ---

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

// --- Internal mutations called by actions in authActions.ts ---

export const upsertUserAndCreateSession = internalMutation({
  args: {
    githubLogin: v.string(),
    name: v.string(),
    avatarUrl: v.optional(v.string()),
    accessToken: v.string(),
    scopes: v.string(),
  },
  handler: async (ctx, args) => {
    const now = Date.now();

    // Upsert user
    const existingUser = await ctx.db
      .query("users")
      .withIndex("by_githubLogin", (q) => q.eq("githubLogin", args.githubLogin))
      .unique();

    let userId: Id<"users">;
    if (existingUser) {
      userId = existingUser._id;
      await ctx.db.patch(userId, {
        name: args.name,
        avatarUrl: args.avatarUrl,
      });
    } else {
      userId = await ctx.db.insert("users", {
        name: args.name,
        githubLogin: args.githubLogin,
        avatarUrl: args.avatarUrl,
        createdAt: now,
      });
    }

    // Upsert GitHub account
    const existingAccount = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "github"),
      )
      .unique();

    if (existingAccount) {
      await ctx.db.patch(existingAccount._id, {
        accessToken: args.accessToken,
        scopes: args.scopes,
      });
    } else {
      await ctx.db.insert("accounts", {
        userId,
        provider: "github",
        accessToken: args.accessToken,
        scopes: args.scopes,
      });
    }

    // Create session
    const token = generateSessionToken();
    await ctx.db.insert("sessions", {
      userId,
      token,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: now + THIRTY_DAYS_MS,
    });

    return { sessionToken: token, userId };
  },
});

export const storeVercelAccount = internalMutation({
  args: {
    userId: v.id("users"),
    accessToken: v.string(),
    teamId: v.optional(v.string()),
    teamSlug: v.optional(v.string()),
    vercelUsername: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const existingAccount = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", args.userId).eq("provider", "vercel"),
      )
      .unique();

    if (existingAccount) {
      await ctx.db.patch(existingAccount._id, {
        accessToken: args.accessToken,
        teamId: args.teamId,
        teamSlug: args.teamSlug,
        vercelUsername: args.vercelUsername,
      });
    } else {
      await ctx.db.insert("accounts", {
        userId: args.userId,
        provider: "vercel",
        accessToken: args.accessToken,
        teamId: args.teamId,
        teamSlug: args.teamSlug,
        vercelUsername: args.vercelUsername,
      });
    }
  },
});

// --- Public mutations ---

export const saveVisibleProjects = authenticatedMutation({
  args: { visibleDeploymentProjects: v.array(v.string()) },
  handler: async (ctx, { userId, visibleDeploymentProjects }) => {
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { visibleDeploymentProjects });
    } else {
      await ctx.db.insert("userSettings", {
        userId,
        visibleDeploymentProjects,
        notifyOnPreviewDeploy: true,
        notifyOnDeployFail: true,
        notifyOnPRReview: true,
        notifyOnPRMerge: true,
        notifyOnProdDeploy: true,
      });
    }
  },
});

export const saveVercelSettings = authenticatedMutation({
  args: { vercelProjectIds: v.array(v.string()) },
  handler: async (ctx, { userId, vercelProjectIds }) => {
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { vercelProjectIds });
    } else {
      await ctx.db.insert("userSettings", {
        userId,
        vercelProjectIds,
        notifyOnPreviewDeploy: true,
        notifyOnDeployFail: true,
        notifyOnPRReview: true,
        notifyOnPRMerge: true,
        notifyOnProdDeploy: true,
      });
    }
  },
});

export const saveGithubOrg = authenticatedMutation({
  args: { githubOrg: v.optional(v.string()) },
  handler: async (ctx, { userId, githubOrg }) => {
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, { githubOrg });
    } else {
      await ctx.db.insert("userSettings", {
        userId,
        githubOrg,
        notifyOnPreviewDeploy: true,
        notifyOnDeployFail: true,
        notifyOnPRReview: true,
        notifyOnPRMerge: true,
        notifyOnProdDeploy: true,
      });
    }
  },
});

export const saveNotificationSettings = authenticatedMutation({
  args: {
    notifyOnPreviewDeploy: v.boolean(),
    notifyOnDeployFail: v.boolean(),
    notifyOnPRReview: v.boolean(),
    notifyOnPRMerge: v.boolean(),
    notifyOnProdDeploy: v.boolean(),
  },
  handler: async (ctx, { userId, ...settings }) => {
    const existing = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, settings);
    } else {
      await ctx.db.insert("userSettings", { userId, ...settings });
    }
  },
});

export const disconnectVercel = authenticatedMutation({
  args: {},
  handler: async (ctx, { userId }) => {
    const account = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "vercel"),
      )
      .unique();
    if (account) {
      await ctx.db.delete(account._id);
    }
    // Clear vercel project selections
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    if (settings) {
      await ctx.db.patch(settings._id, { vercelProjectIds: [] });
    }
  },
});

// --- Internal queries ---

export const resolveSession = internalQuery({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    const session = await ctx.db
      .query("sessions")
      .withIndex("by_token", (q) => q.eq("token", sessionToken))
      .unique();
    if (!session) {
      throw new Error("Invalid session token");
    }
    if (session.expiresAt < Date.now()) {
      throw new Error("Session expired");
    }
    return session.userId;
  },
});

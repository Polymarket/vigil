import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

// --- Internal Queries ---

export const getVercelAccounts = internalQuery({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.db
      .query("accounts")
      .withIndex("by_provider", (q) => q.eq("provider", "vercel"))
      .collect();

    const results = [];
    for (const account of accounts) {
      const user = await ctx.db.get(account.userId);
      const settings = await ctx.db
        .query("userSettings")
        .withIndex("by_userId", (q) => q.eq("userId", account.userId))
        .unique();
      results.push({
        userId: account.userId,
        accessToken: account.accessToken,
        teamId: account.teamId,
        teamSlug: account.teamSlug,
        vercelProjectIds: settings?.vercelProjectIds ?? [],
        githubLogin: user?.githubLogin,
      });
    }
    return results;
  },
});

export const getVercelAccountForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const account = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "vercel"),
      )
      .unique();
    if (!account) return null;
    const user = await ctx.db.get(userId);
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    return {
      userId,
      accessToken: account.accessToken,
      teamId: account.teamId,
      teamSlug: account.teamSlug,
      vercelProjectIds: settings?.vercelProjectIds ?? [],
      githubLogin: user?.githubLogin,
    };
  },
});

// --- Shared deployment upsert logic ---

type DeploymentState =
  | "BUILDING"
  | "ERROR"
  | "INITIALIZING"
  | "QUEUED"
  | "READY"
  | "CANCELED";

type DeploymentData = {
  vercelId: string;
  url: string;
  teamSlug?: string;
  state: DeploymentState;
  target?: "production" | "preview";
  projectName: string;
  createdAt: number;
  readyAt?: number;
  meta: {
    githubCommitRef?: string;
    githubCommitSha?: string;
    githubCommitMessage?: string;
    githubCommitAuthorLogin?: string;
    githubOrg?: string;
    githubRepo?: string;
  };
};

async function upsertDeploymentData(
  ctx: MutationCtx,
  userId: Id<"users">,
  deployment: DeploymentData,
) {
  const now = Date.now();
  const existing = await ctx.db
    .query("deployments")
    .withIndex("by_vercelId", (q) => q.eq("vercelId", deployment.vercelId))
    .unique();

  if (existing) {
    const oldState = existing.state;
    await ctx.db.patch(existing._id, { ...deployment, lastSyncedAt: now });

    // Shared denormalized fields for deploy notifications
    const deployFields = {
      deploymentUrl: deployment.url,
      prBranch: deployment.meta.githubCommitRef,
      prRepo: deployment.meta.githubOrg && deployment.meta.githubRepo
        ? `${deployment.meta.githubOrg}/${deployment.meta.githubRepo}`
        : undefined,
    };

    // Notify on state changes
    if (deployment.state !== oldState) {
      if (deployment.state === "READY") {
        const isProd = deployment.target === "production";
        await ctx.db.insert("notifications", {
          userId,
          type: isProd ? "PROD_DEPLOYED" : "DEPLOY_READY",
          title: isProd
            ? "Your PR was deployed in production"
            : "A commit was deployed in the preview environment",
          body: deployment.url,
          relatedDeployment: existing._id,
          read: false,
          timestamp: now,
          ...deployFields,
        });
      } else if (deployment.state === "ERROR") {
        await ctx.db.insert("notifications", {
          userId,
          type: "DEPLOY_FAILED",
          title: "A deployment on your branch failed",
          body: deployment.url,
          relatedDeployment: existing._id,
          read: false,
          timestamp: now,
          ...deployFields,
        });
      } else if (
        deployment.state === "BUILDING" &&
        (oldState === "QUEUED" || oldState === "INITIALIZING")
      ) {
        await ctx.db.insert("notifications", {
          userId,
          type: "DEPLOY_STARTED",
          title: "A commit was deployed in the preview environment",
          body: deployment.url,
          relatedDeployment: existing._id,
          read: false,
          timestamp: now,
          ...deployFields,
        });
      }
    }
  } else {
    const deploymentId = await ctx.db.insert("deployments", {
      userId,
      ...deployment,
      lastSyncedAt: now,
    });

    // Notify for new deployments that are already building
    if (
      deployment.state === "BUILDING" ||
      deployment.state === "INITIALIZING" ||
      deployment.state === "QUEUED"
    ) {
      await ctx.db.insert("notifications", {
        userId,
        type: "DEPLOY_STARTED",
        title: "A commit was deployed in the preview environment",
        body: deployment.url,
        relatedDeployment: deploymentId,
        read: false,
        timestamp: now,
        deploymentUrl: deployment.url,
        prBranch: deployment.meta.githubCommitRef,
        prRepo: deployment.meta.githubOrg && deployment.meta.githubRepo
          ? `${deployment.meta.githubOrg}/${deployment.meta.githubRepo}`
          : undefined,
      });
    }
  }
}

// --- Internal Mutations ---

export const upsertDeployment = internalMutation({
  args: {
    userId: v.id("users"),
    deployment: v.object({
      vercelId: v.string(),
      url: v.string(),
      teamSlug: v.optional(v.string()),
      state: v.union(
        v.literal("BUILDING"),
        v.literal("ERROR"),
        v.literal("INITIALIZING"),
        v.literal("QUEUED"),
        v.literal("READY"),
        v.literal("CANCELED"),
      ),
      target: v.optional(
        v.union(v.literal("production"), v.literal("preview")),
      ),
      projectName: v.string(),
      createdAt: v.number(),
      readyAt: v.optional(v.number()),
      meta: v.object({
        githubCommitRef: v.optional(v.string()),
        githubCommitSha: v.optional(v.string()),
        githubCommitMessage: v.optional(v.string()),
        githubCommitAuthorLogin: v.optional(v.string()),
        githubOrg: v.optional(v.string()),
        githubRepo: v.optional(v.string()),
      }),
    }),
  },
  handler: async (ctx, { userId, deployment }) => {
    await upsertDeploymentData(ctx, userId, deployment);
  },
});

export const handleWebhook = internalMutation({
  args: {
    type: v.string(),
    payload: v.any(),
    userId: v.id("users"),
  },
  handler: async (ctx, { type, payload, userId }) => {
    const stateMap: Record<string, DeploymentState> = {
      "deployment.created": "BUILDING",
      "deployment.succeeded": "READY",
      "deployment.error": "ERROR",
      "deployment.canceled": "CANCELED",
      "deployment.ready": "READY",
    };

    const state = stateMap[type];
    if (!state) return;

    const d = payload.payload?.deployment ?? payload.deployment ?? payload;

    const isPromotion = type === "deployment.promoted";
    const target = isPromotion
      ? "production"
      : d.target === "production"
        ? "production"
        : "preview";

    await upsertDeploymentData(ctx, userId, {
      vercelId: d.id ?? d.uid,
      url: d.url ?? "",
      state,
      target: target as "production" | "preview",
      projectName: d.name ?? d.projectId ?? "unknown",
      createdAt: d.createdAt ?? Date.now(),
      readyAt: d.ready ?? undefined,
      meta: {
        githubCommitRef: d.meta?.githubCommitRef ?? undefined,
        githubCommitSha: d.meta?.githubCommitSha ?? undefined,
        githubCommitMessage: d.meta?.githubCommitMessage ?? undefined,
        githubOrg: d.meta?.githubOrg ?? undefined,
        githubRepo: d.meta?.githubRepo ?? undefined,
      },
    });
  },
});

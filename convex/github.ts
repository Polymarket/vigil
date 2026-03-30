import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

// --- Internal Queries ---

export const getGitHubAccounts = internalQuery({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.db
      .query("accounts")
      .withIndex("by_provider", (q) => q.eq("provider", "github"))
      .collect();

    const results = [];
    for (const account of accounts) {
      const user = await ctx.db.get(account.userId);
      if (!user) continue;
      const settings = await ctx.db
        .query("userSettings")
        .withIndex("by_userId", (q) => q.eq("userId", account.userId))
        .unique();
      results.push({
        userId: account.userId,
        accessToken: account.accessToken,
        githubLogin: user.githubLogin,
        githubOrg: settings?.githubOrg,
        lastNotificationsModified: account.lastNotificationsModified,
      });
    }
    return results;
  },
});

export const getGitHubAccountForUser = internalQuery({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const account = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "github"),
      )
      .unique();
    if (!account) return null;
    const user = await ctx.db.get(userId);
    if (!user) return null;
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    return {
      userId,
      accessToken: account.accessToken,
      githubLogin: user.githubLogin,
      githubOrg: settings?.githubOrg,
      lastNotificationsModified: account.lastNotificationsModified,
    };
  },
});

// --- Shared PR upsert logic ---

const prValidator = v.object({
  ghNodeId: v.string(),
  number: v.number(),
  title: v.string(),
  url: v.string(),
  state: v.union(v.literal("OPEN"), v.literal("CLOSED"), v.literal("MERGED")),
  isDraft: v.boolean(),
  createdAt: v.string(),
  updatedAt: v.string(),
  mergedAt: v.optional(v.string()),
  additions: v.number(),
  deletions: v.number(),
  headRefName: v.string(),
  baseRefName: v.string(),
  repo: v.string(),
  authorLogin: v.string(),
  authorAvatarUrl: v.string(),
  mergeable: v.optional(v.string()),
  reviewDecision: v.optional(v.string()),
  reviews: v.array(
    v.object({
      author: v.string(),
      state: v.string(),
      submittedAt: v.string(),
    }),
  ),
  checksState: v.optional(v.string()),
  checks: v.array(
    v.object({
      name: v.string(),
      status: v.string(),
      conclusion: v.optional(v.string()),
    }),
  ),
});

type PRData = {
  ghNodeId: string;
  number: number;
  title: string;
  url: string;
  state: "OPEN" | "CLOSED" | "MERGED";
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  mergedAt?: string;
  additions: number;
  deletions: number;
  headRefName: string;
  baseRefName: string;
  repo: string;
  authorLogin: string;
  authorAvatarUrl: string;
  mergeable?: string;
  reviewDecision?: string;
  reviews: { author: string; state: string; submittedAt: string }[];
  checksState?: string;
  checks: { name: string; status: string; conclusion?: string }[];
};

async function upsertPRData(
  ctx: MutationCtx,
  userId: Id<"users">,
  pr: PRData,
) {
  const now = Date.now();
  const existing = await ctx.db
    .query("pullRequests")
    .withIndex("by_ghNodeId", (q) => q.eq("ghNodeId", pr.ghNodeId))
    .unique();

  if (existing) {
    const oldReviewDecision = existing.reviewDecision;
    const oldState = existing.state;

    await ctx.db.patch(existing._id, { ...pr, lastSyncedAt: now });

    // Shared denormalized fields for PR notifications
    const prFields = {
      prNumber: pr.number,
      prBranch: pr.headRefName,
      prRepo: pr.repo,
    };

    // Notify on review decision changes
    if (pr.reviewDecision !== oldReviewDecision) {
      if (pr.reviewDecision === "APPROVED") {
        await ctx.db.insert("notifications", {
          userId,
          type: "PR_APPROVED",
          title: `PR #${pr.number} approved`,
          body: `${pr.title} in ${pr.repo}`,
          relatedPR: existing._id,
          read: false,
          timestamp: now,
          ...prFields,
        });
      } else if (pr.reviewDecision === "CHANGES_REQUESTED") {
        await ctx.db.insert("notifications", {
          userId,
          type: "PR_CHANGES_REQ",
          title: `Changes requested on PR #${pr.number}`,
          body: `${pr.title} in ${pr.repo}`,
          relatedPR: existing._id,
          read: false,
          timestamp: now,
          ...prFields,
        });
      }
    }

    // Notify on merge
    if (pr.state === "MERGED" && oldState !== "MERGED") {
      await ctx.db.insert("notifications", {
        userId,
        type: "PR_MERGED",
        title: `PR #${pr.number} merged`,
        body: `${pr.title} in ${pr.repo}`,
        relatedPR: existing._id,
        read: false,
        timestamp: now,
        ...prFields,
      });
    }
  } else {
    await ctx.db.insert("pullRequests", { userId, ...pr, lastSyncedAt: now });
  }
}

// --- Internal Mutations ---

export const upsertPR = internalMutation({
  args: {
    userId: v.id("users"),
    pr: prValidator,
  },
  handler: async (ctx, { userId, pr }) => {
    await upsertPRData(ctx, userId, pr);
  },
});

export const handleWebhook = internalMutation({
  args: {
    event: v.string(),
    payload: v.any(),
    userId: v.id("users"),
  },
  handler: async (ctx, { event, payload, userId }) => {
    const now = Date.now();

    if (event === "pull_request") {
      const action = payload.action;
      const validActions = [
        "opened",
        "closed",
        "reopened",
        "synchronize",
        "converted_to_draft",
        "ready_for_review",
      ];
      if (!validActions.includes(action)) return;

      const pr = payload.pull_request;
      const state = pr.merged
        ? "MERGED"
        : pr.state === "open"
          ? "OPEN"
          : "CLOSED";

      await upsertPRData(ctx, userId, {
        ghNodeId: pr.node_id,
        number: pr.number,
        title: pr.title,
        url: pr.html_url,
        state: state as "OPEN" | "CLOSED" | "MERGED",
        isDraft: pr.draft ?? false,
        createdAt: pr.created_at,
        updatedAt: pr.updated_at,
        mergedAt: pr.merged_at ?? undefined,
        additions: pr.additions ?? 0,
        deletions: pr.deletions ?? 0,
        headRefName: pr.head.ref,
        baseRefName: pr.base.ref,
        repo: pr.base.repo.full_name,
        authorLogin: pr.user.login,
        authorAvatarUrl: pr.user.avatar_url,
        reviewDecision: undefined,
        reviews: [],
        checksState: undefined,
        checks: [],
      });
    } else if (event === "pull_request_review") {
      const pr = payload.pull_request;
      const review = payload.review;
      const existing = await ctx.db
        .query("pullRequests")
        .withIndex("by_repo_number", (q) =>
          q.eq("repo", pr.base.repo.full_name).eq("number", pr.number),
        )
        .unique();

      if (existing) {
        const reviews = [
          ...existing.reviews,
          {
            author: review.user.login,
            state: review.state,
            submittedAt: review.submitted_at,
          },
        ];
        await ctx.db.patch(existing._id, { reviews, lastSyncedAt: now });

        const webhookPrFields = {
          prNumber: pr.number,
          prBranch: pr.head.ref,
          prRepo: pr.base.repo.full_name,
          actorName: review.user.login,
          actorAvatarUrl: review.user.avatar_url,
        };

        if (review.state === "approved") {
          await ctx.db.insert("notifications", {
            userId,
            type: "PR_APPROVED",
            title: `${review.user.login} approved your PR`,
            body: `${pr.title} in ${pr.base.repo.full_name}`,
            relatedPR: existing._id,
            read: false,
            timestamp: now,
            ...webhookPrFields,
          });
        } else if (review.state === "changes_requested") {
          await ctx.db.insert("notifications", {
            userId,
            type: "PR_CHANGES_REQ",
            title: `${review.user.login} requested changes`,
            body: `${pr.title} in ${pr.base.repo.full_name}`,
            relatedPR: existing._id,
            read: false,
            timestamp: now,
            ...webhookPrFields,
          });
        }
      }
    } else if (event === "check_run" && payload.action === "completed") {
      for (const prRef of payload.check_run.pull_requests ?? []) {
        const existing = await ctx.db
          .query("pullRequests")
          .withIndex("by_repo_number", (q) =>
            q
              .eq("repo", payload.repository.full_name)
              .eq("number", prRef.number),
          )
          .unique();

        if (existing) {
          const checkName = payload.check_run.name;
          const checks = existing.checks.filter(
            (c: { name: string }) => c.name !== checkName,
          );
          checks.push({
            name: checkName,
            status: payload.check_run.status,
            conclusion: payload.check_run.conclusion ?? undefined,
          });
          await ctx.db.patch(existing._id, { checks, lastSyncedAt: now });
        }
      }
    }
  },
});

export const updateNotificationsModified = internalMutation({
  args: {
    userId: v.id("users"),
    lastModified: v.string(),
  },
  handler: async (ctx, { userId, lastModified }) => {
    const account = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "github"),
      )
      .unique();
    if (account) {
      await ctx.db.patch(account._id, {
        lastNotificationsModified: lastModified,
      });
    }
  },
});

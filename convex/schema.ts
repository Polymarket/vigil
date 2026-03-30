import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    name: v.string(),
    githubLogin: v.string(),
    avatarUrl: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_githubLogin", ["githubLogin"]),

  sessions: defineTable({
    userId: v.id("users"),
    token: v.string(),
    createdAt: v.number(),
    lastUsedAt: v.number(),
    expiresAt: v.number(),
  }).index("by_token", ["token"]),

  accounts: defineTable({
    userId: v.id("users"),
    provider: v.union(v.literal("github"), v.literal("vercel")),
    accessToken: v.string(),
    teamId: v.optional(v.string()),
    teamSlug: v.optional(v.string()),
    vercelUsername: v.optional(v.string()),
    scopes: v.optional(v.string()),
    lastNotificationsModified: v.optional(v.string()),
  })
    .index("by_userId_provider", ["userId", "provider"])
    .index("by_provider", ["provider"]),

  pullRequests: defineTable({
    userId: v.id("users"),
    ghNodeId: v.string(),
    number: v.number(),
    title: v.string(),
    url: v.string(),
    state: v.union(
      v.literal("OPEN"),
      v.literal("CLOSED"),
      v.literal("MERGED"),
    ),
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
    lastSyncedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_state", ["userId", "state"])
    .index("by_ghNodeId", ["ghNodeId"])
    .index("by_repo_number", ["repo", "number"]),

  deployments: defineTable({
    userId: v.id("users"),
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
    lastSyncedAt: v.number(),
  })
    .index("by_userId", ["userId"])
    .index("by_vercelId", ["vercelId"])
    .index("by_userId_target", ["userId", "target"]),

  notifications: defineTable({
    userId: v.id("users"),
    type: v.union(
      v.literal("DEPLOY_READY"),
      v.literal("DEPLOY_FAILED"),
      v.literal("DEPLOY_STARTED"),
      v.literal("PR_APPROVED"),
      v.literal("PR_CHANGES_REQ"),
      v.literal("PR_MERGED"),
      v.literal("PROD_DEPLOYED"),
    ),
    title: v.string(),
    body: v.string(),
    relatedPR: v.optional(v.id("pullRequests")),
    relatedDeployment: v.optional(v.id("deployments")),
    read: v.boolean(),
    timestamp: v.number(),
    // Denormalized display fields (populated at creation time)
    prNumber: v.optional(v.number()),
    prBranch: v.optional(v.string()),
    prRepo: v.optional(v.string()),
    deploymentUrl: v.optional(v.string()),
    actorName: v.optional(v.string()),
    actorAvatarUrl: v.optional(v.string()),
  })
    .index("by_userId_timestamp", ["userId", "timestamp"])
    .index("by_userId_read", ["userId", "read"]),

  pendingMerges: defineTable({
    userId: v.id("users"),
    prNumber: v.number(),
    repo: v.string(),
    mergedAt: v.string(),
    prId: v.id("pullRequests"),
    expiresAt: v.number(),
  }).index("by_userId", ["userId"]),

  webhookRegistrations: defineTable({
    userId: v.id("users"),
    provider: v.union(v.literal("github"), v.literal("vercel")),
    scope: v.union(
      v.literal("org"),
      v.literal("repo"),
      v.literal("team"),
    ),
    scopeTarget: v.string(),
    externalHookId: v.optional(v.number()),
    secret: v.string(),
    active: v.boolean(),
    createdAt: v.number(),
    lastEventAt: v.optional(v.number()),
  })
    .index("by_userId_provider", ["userId", "provider"])
    .index("by_provider_externalHookId", ["provider", "externalHookId"]),

  userSettings: defineTable({
    userId: v.id("users"),
    githubOrg: v.optional(v.string()),
    vercelTeamId: v.optional(v.string()),
    vercelProjectIds: v.optional(v.array(v.string())),
    visibleDeploymentProjects: v.optional(v.array(v.string())),
    notifyOnPreviewDeploy: v.boolean(),
    notifyOnDeployFail: v.boolean(),
    notifyOnPRReview: v.boolean(),
    notifyOnPRMerge: v.boolean(),
    notifyOnProdDeploy: v.boolean(),
  }).index("by_userId", ["userId"]),
});

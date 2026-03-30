"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { Vercel } from "@vercel/sdk";

type DeploymentState =
  | "BUILDING"
  | "ERROR"
  | "INITIALIZING"
  | "QUEUED"
  | "READY"
  | "CANCELED";

const STATE_MAP: Record<string, DeploymentState> = {
  BUILDING: "BUILDING",
  ERROR: "ERROR",
  INITIALIZING: "INITIALIZING",
  QUEUED: "QUEUED",
  READY: "READY",
  CANCELED: "CANCELED",
};

async function fetchAndUpsertDeployments(
  ctx: ActionCtx,
  account: {
    userId: Id<"users">;
    accessToken: string;
    teamId?: string;
    teamSlug?: string;
    vercelProjectIds: string[];
    githubLogin?: string;
  },
) {
  const vercel = new Vercel({ bearerToken: account.accessToken });

  // If user has selected specific projects, poll each one.
  // Otherwise, poll all deployments for the team.
  const projectIds =
    account.vercelProjectIds.length > 0
      ? account.vercelProjectIds
      : [undefined];

  for (const projectId of projectIds) {
    let userDeploymentCount = 0;
    const targetCount = 30;
    const maxPages = 5;
    let until: number | undefined;

    for (let page = 0; page < maxPages && userDeploymentCount < targetCount; page++) {
      const response = await vercel.deployments.getDeployments({
        limit: 100,
        ...(account.teamId ? { teamId: account.teamId } : {}),
        ...(projectId ? { projectId } : {}),
        ...(until ? { until } : {}),
      });
      const deployments = response.deployments ?? [];
      if (deployments.length === 0) break;

      for (const d of deployments) {
        const state: DeploymentState | undefined =
          STATE_MAP[d.state ?? ""] ?? STATE_MAP[d.readyState ?? ""];
        if (!state) continue;

        const meta = d.meta ?? {};
        const commitAuthor = meta["githubCommitAuthorLogin"];

        // Only upsert deployments triggered by this user's GitHub account
        if (account.githubLogin && commitAuthor && commitAuthor !== account.githubLogin) {
          continue;
        }

        userDeploymentCount++;
        await ctx.runMutation(internal.vercel.upsertDeployment, {
          userId: account.userId,
          deployment: {
            vercelId: d.uid,
            url: d.url ?? "",
            teamSlug: account.teamSlug,
            state,
            target: d.target === "production" ? "production" : "preview",
            projectName: d.name ?? "unknown",
            createdAt: d.createdAt ?? d.created ?? Date.now(),
            readyAt: d.ready ?? undefined,
            meta: {
              githubCommitRef: meta["githubCommitRef"] ?? undefined,
              githubCommitSha: meta["githubCommitSha"] ?? undefined,
              githubCommitMessage: meta["githubCommitMessage"] ?? undefined,
              githubCommitAuthorLogin: commitAuthor ?? undefined,
              githubOrg: meta["githubOrg"] ?? undefined,
              githubRepo: meta["githubRepo"] ?? undefined,
            },
          },
        });
      }

      // Use the oldest deployment's createdAt as the cursor for the next page
      const oldest = deployments[deployments.length - 1];
      const oldestTs = oldest.createdAt ?? oldest.created;
      if (!oldestTs) break;
      until = oldestTs;
    }
  }
}

export const pollDeployments = internalAction({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.runQuery(internal.vercel.getVercelAccounts);

    for (const account of accounts) {
      try {
        await fetchAndUpsertDeployments(ctx, {
          userId: account.userId,
          accessToken: account.accessToken,
          teamId: account.teamId ?? undefined,
          teamSlug: account.teamSlug ?? undefined,
          vercelProjectIds: account.vercelProjectIds,
          githubLogin: account.githubLogin ?? undefined,
        });
      } catch (e) {
        console.error(
          `Failed to poll deployments for user ${account.userId}:`,
          e,
        );
      }
    }
  },
});

export const pollDeploymentsForUser = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const account = await ctx.runQuery(
      internal.vercel.getVercelAccountForUser,
      { userId },
    );
    if (!account) {
      // Vercel not connected yet — skip silently
      console.log("No Vercel account found for user, skipping deployment sync");
      return;
    }

    await fetchAndUpsertDeployments(ctx, {
      userId: account.userId,
      accessToken: account.accessToken,
      teamId: account.teamId ?? undefined,
      teamSlug: account.teamSlug ?? undefined,
      vercelProjectIds: account.vercelProjectIds,
      githubLogin: account.githubLogin ?? undefined,
    });
  },
});

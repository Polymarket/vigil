"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { Vercel } from "@vercel/sdk";

async function fetchAndUpsertDeployments(
  ctx: ActionCtx,
  account: {
    userId: string;
    accessToken: string;
    teamId?: string;
    vercelProjectIds: string[];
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
    const params: Record<string, unknown> = { limit: 20 };
    if (account.teamId) params.teamId = account.teamId;
    if (projectId) params.projectId = projectId;

    const response = await vercel.deployments.getDeployments(params as any);
    const deployments = response.deployments ?? [];

    for (const d of deployments) {
      const stateMap: Record<string, string> = {
        BUILDING: "BUILDING",
        ERROR: "ERROR",
        INITIALIZING: "INITIALIZING",
        QUEUED: "QUEUED",
        READY: "READY",
        CANCELED: "CANCELED",
      };
      const state = stateMap[d.state ?? ""] ?? stateMap[d.readyState ?? ""];
      if (!state) continue;

      await ctx.runMutation(internal.vercel.upsertDeployment, {
        userId: account.userId as any,
        deployment: {
          vercelId: d.uid,
          url: d.url ?? "",
          state: state as any,
          target:
            d.target === "production"
              ? "production"
              : d.target === "preview" || d.target === "staging"
                ? "preview"
                : undefined,
          projectName: d.name ?? "unknown",
          createdAt: d.createdAt ?? d.created ?? Date.now(),
          readyAt: d.ready ?? undefined,
          meta: {
            githubCommitRef: (d.meta as any)?.githubCommitRef ?? undefined,
            githubCommitSha: (d.meta as any)?.githubCommitSha ?? undefined,
            githubCommitMessage:
              (d.meta as any)?.githubCommitMessage ?? undefined,
            githubOrg: (d.meta as any)?.githubOrg ?? undefined,
            githubRepo: (d.meta as any)?.githubRepo ?? undefined,
          },
        },
      });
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
          vercelProjectIds: account.vercelProjectIds,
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
    if (!account) throw new Error("No Vercel account found for user");

    await fetchAndUpsertDeployments(ctx, {
      userId: account.userId,
      accessToken: account.accessToken,
      teamId: account.teamId ?? undefined,
      vercelProjectIds: account.vercelProjectIds,
    });
  },
});

import { v } from "convex/values";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";

export const syncNow = action({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    const userId = await ctx.runQuery(internal.auth.resolveSession, {
      sessionToken,
    });

    // Notifications are generated internally by PR/deployment upserts,
    // not mirrored from GitHub's notification API.
    const results = await Promise.allSettled([
      ctx.runAction(internal.githubActions.pollPRsForUser, { userId }),
      ctx.runAction(internal.vercelActions.pollDeploymentsForUser, { userId }),
    ]);

    // Log failures but don't throw — partial sync is better than no sync
    const labels = ["GitHub PRs", "Vercel Deployments"];
    for (let i = 0; i < results.length; i++) {
      if (results[i].status === "rejected") {
        console.warn(
          `Sync ${labels[i]} failed:`,
          (results[i] as PromiseRejectedResult).reason,
        );
      }
    }
  },
});

import { v } from "convex/values";
import { authenticatedQuery } from "./lib/withSession";

export const getMyPRs = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("pullRequests")
      .withIndex("by_userId_state", (q) =>
        q.eq("userId", userId).eq("state", "OPEN"),
      )
      .order("desc")
      .collect();
  },
});

export const getDeployments = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    const githubLogin = user?.githubLogin;
    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();
    const visibleProjects = settings?.visibleDeploymentProjects;

    const all = await ctx.db
      .query("deployments")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(100);

    // Filter to only deployments triggered by this user's GitHub account
    let filtered = githubLogin
      ? all.filter(
          (d) =>
            d.meta.githubCommitAuthorLogin === githubLogin ||
            !d.meta.githubCommitAuthorLogin,
        )
      : all;

    // Apply project visibility filter from settings
    if (visibleProjects && visibleProjects.length > 0) {
      const projectSet = new Set(visibleProjects);
      filtered = filtered.filter((d) => projectSet.has(d.projectName));
    }

    // Sort: in-progress first, then by createdAt desc
    const inProgress = filtered.filter((d) =>
      d.state === "BUILDING" || d.state === "INITIALIZING" || d.state === "QUEUED",
    );
    const rest = filtered.filter((d) =>
      d.state !== "BUILDING" && d.state !== "INITIALIZING" && d.state !== "QUEUED",
    );

    return [...inProgress, ...rest].slice(0, 20);
  },
});

export const getDeploymentProjects = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    const all = await ctx.db
      .query("deployments")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .collect();
    const names = new Set(all.map((d) => d.projectName));
    return [...names].sort();
  },
});

export const getNotifications = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("notifications")
      .withIndex("by_userId_timestamp", (q) => q.eq("userId", userId))
      .order("desc")
      .take(50);
  },
});

export const getUnreadNotifications = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("notifications")
      .withIndex("by_userId_read", (q) =>
        q.eq("userId", userId).eq("read", false),
      )
      .order("desc")
      .collect();
  },
});

export const getClosedPRs = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    const closed = await ctx.db
      .query("pullRequests")
      .withIndex("by_userId_state", (q) =>
        q.eq("userId", userId).eq("state", "CLOSED"),
      )
      .order("desc")
      .take(20);
    const merged = await ctx.db
      .query("pullRequests")
      .withIndex("by_userId_state", (q) =>
        q.eq("userId", userId).eq("state", "MERGED"),
      )
      .order("desc")
      .take(20);
    return [...closed, ...merged]
      .sort((a, b) => {
        const aTime = new Date(a.updatedAt).getTime();
        const bTime = new Date(b.updatedAt).getTime();
        return bTime - aTime;
      })
      .slice(0, 20);
  },
});

export const getMyPRCounts = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    const openPRs = await ctx.db
      .query("pullRequests")
      .withIndex("by_userId_state", (q) =>
        q.eq("userId", userId).eq("state", "OPEN"),
      )
      .collect();
    const open = openPRs.filter((pr) => !pr.isDraft).length;
    const drafts = openPRs.filter((pr) => pr.isDraft).length;
    const closedCount = await ctx.db
      .query("pullRequests")
      .withIndex("by_userId_state", (q) =>
        q.eq("userId", userId).eq("state", "CLOSED"),
      )
      .collect();
    const mergedCount = await ctx.db
      .query("pullRequests")
      .withIndex("by_userId_state", (q) =>
        q.eq("userId", userId).eq("state", "MERGED"),
      )
      .collect();
    return { open, drafts, closed: closedCount.length + mergedCount.length };
  },
});

export const getConnectionStatus = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    const github = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "github"),
      )
      .unique();
    const vercel = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "vercel"),
      )
      .unique();
    return {
      github: !!github,
      vercel: !!vercel,
    };
  },
});

export const getUserProfile = authenticatedQuery({
  args: {},
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    if (!user) throw new Error("User not found");

    const vercelAccount = await ctx.db
      .query("accounts")
      .withIndex("by_userId_provider", (q) =>
        q.eq("userId", userId).eq("provider", "vercel"),
      )
      .unique();

    const settings = await ctx.db
      .query("userSettings")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .unique();

    return {
      name: user.name,
      githubLogin: user.githubLogin,
      avatarUrl: user.avatarUrl,
      vercelConnected: !!vercelAccount,
      vercelUsername: vercelAccount?.vercelUsername ?? null,
      vercelTeamSlug: vercelAccount?.teamSlug ?? null,
      settings: settings
        ? {
            githubOrg: settings.githubOrg,
            vercelProjectIds: settings.vercelProjectIds ?? [],
            visibleDeploymentProjects: settings.visibleDeploymentProjects ?? [],
            notifyOnPreviewDeploy: settings.notifyOnPreviewDeploy,
            notifyOnDeployFail: settings.notifyOnDeployFail,
            notifyOnPRReview: settings.notifyOnPRReview,
            notifyOnPRMerge: settings.notifyOnPRMerge,
            notifyOnProdDeploy: settings.notifyOnProdDeploy,
          }
        : null,
    };
  },
});

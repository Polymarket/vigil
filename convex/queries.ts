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
    return await ctx.db
      .query("deployments")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .order("desc")
      .take(20);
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

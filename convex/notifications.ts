import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { authenticatedMutation } from "./lib/withSession";

export const createNotification = internalMutation({
  args: {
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
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("notifications", {
      userId: args.userId,
      type: args.type,
      title: args.title,
      body: args.body,
      relatedPR: args.relatedPR,
      relatedDeployment: args.relatedDeployment,
      read: false,
      timestamp: Date.now(),
    });
  },
});

export const markRead = authenticatedMutation({
  args: { notificationId: v.id("notifications") },
  handler: async (ctx, { userId, notificationId }) => {
    const notification = await ctx.db.get(notificationId);
    if (!notification || notification.userId !== userId) {
      throw new Error("Notification not found");
    }
    await ctx.db.patch(notificationId, { read: true });
  },
});

export const markAllRead = authenticatedMutation({
  args: {},
  handler: async (ctx, { userId }) => {
    const unread = await ctx.db
      .query("notifications")
      .withIndex("by_userId_read", (q) =>
        q.eq("userId", userId).eq("read", false),
      )
      .collect();
    for (const notification of unread) {
      await ctx.db.patch(notification._id, { read: true });
    }
  },
});

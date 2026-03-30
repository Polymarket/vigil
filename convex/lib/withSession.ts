import {
  query,
  mutation,
  action,
  internalQuery,
} from "../_generated/server";
import type { QueryCtx, MutationCtx, ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { v, type PropertyValidators } from "convex/values";

/**
 * Validates a session token against the sessions table.
 * Used by authenticatedQuery and authenticatedMutation which have db access.
 */
async function validateSessionFromDb(
  ctx: QueryCtx | MutationCtx,
  sessionToken: string,
): Promise<{ userId: Id<"users">; sessionId: Id<"sessions"> }> {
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
  return { userId: session.userId, sessionId: session._id };
}

/**
 * Internal query used by authenticatedAction to resolve a session,
 * since actions cannot access ctx.db directly.
 */
export const resolveSessionForAction = internalQuery({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    const { userId } = await validateSessionFromDb(ctx, sessionToken);
    return userId;
  },
});

/**
 * Wraps a query handler with session authentication.
 * Adds a `sessionToken` arg, validates the session, and injects `userId`.
 * Queries cannot write, so lastUsedAt is not refreshed here.
 */
export function authenticatedQuery<
  ArgsValidator extends PropertyValidators,
  Returns,
>(config: {
  args: ArgsValidator;
  handler: (
    ctx: QueryCtx,
    args: { [K in keyof ArgsValidator]: any } & { userId: Id<"users"> },
  ) => Returns | Promise<Returns>;
}) {
  return query({
    args: { ...config.args, sessionToken: v.string() },
    handler: async (ctx, args) => {
      const { userId } = await validateSessionFromDb(
        ctx,
        args.sessionToken as string,
      );
      return config.handler(ctx, { ...args, userId } as any);
    },
  });
}

/**
 * Wraps a mutation handler with session authentication.
 * Adds a `sessionToken` arg, validates the session, refreshes lastUsedAt,
 * and injects `userId`.
 */
export function authenticatedMutation<
  ArgsValidator extends PropertyValidators,
  Returns,
>(config: {
  args: ArgsValidator;
  handler: (
    ctx: MutationCtx,
    args: { [K in keyof ArgsValidator]: any } & { userId: Id<"users"> },
  ) => Returns | Promise<Returns>;
}) {
  return mutation({
    args: { ...config.args, sessionToken: v.string() },
    handler: async (ctx, args) => {
      const { userId, sessionId } = await validateSessionFromDb(
        ctx,
        args.sessionToken as string,
      );
      await ctx.db.patch(sessionId, { lastUsedAt: Date.now() });
      return config.handler(ctx, { ...args, userId } as any);
    },
  });
}

/**
 * Wraps an action handler with session authentication.
 * Adds a `sessionToken` arg, resolves the session via an internal query,
 * and injects `userId`.
 */
export function authenticatedAction<
  ArgsValidator extends PropertyValidators,
  Returns,
>(config: {
  args: ArgsValidator;
  handler: (
    ctx: ActionCtx,
    args: { [K in keyof ArgsValidator]: any } & { userId: Id<"users"> },
  ) => Returns | Promise<Returns>;
}) {
  return action({
    args: { ...config.args, sessionToken: v.string() },
    handler: async (ctx, args) => {
      const userId: Id<"users"> = await ctx.runQuery(
        internal.lib.withSession.resolveSessionForAction,
        { sessionToken: args.sessionToken as string },
      );
      return config.handler(ctx, { ...args, userId } as any);
    },
  });
}

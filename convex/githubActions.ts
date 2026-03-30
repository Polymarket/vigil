"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { graphql } from "@octokit/graphql";

const PR_QUERY = `
query MyOpenPRs($query: String!, $first: Int!) {
  search(type: ISSUE, query: $query, first: $first) {
    nodes {
      ... on PullRequest {
        id
        number
        title
        url
        state
        isDraft
        createdAt
        updatedAt
        mergedAt
        additions
        deletions
        headRefName
        baseRefName
        repository { nameWithOwner }
        author { login avatarUrl }
        reviewDecision
        reviews(last: 5) {
          nodes { author { login } state submittedAt }
        }
        commits(last: 1) {
          nodes {
            commit {
              statusCheckRollup {
                state
                contexts(first: 10) {
                  nodes {
                    ... on CheckRun { name conclusion status }
                    ... on StatusContext { context state }
                  }
                }
              }
            }
          }
        }
      }
    }
  }
}
`;

interface PRNode {
  id: string;
  number: number;
  title: string;
  url: string;
  state: string;
  isDraft: boolean;
  createdAt: string;
  updatedAt: string;
  mergedAt: string | null;
  additions: number;
  deletions: number;
  headRefName: string;
  baseRefName: string;
  repository: { nameWithOwner: string };
  author: { login: string; avatarUrl: string };
  reviewDecision: string | null;
  reviews: {
    nodes: { author: { login: string }; state: string; submittedAt: string }[];
  };
  commits: {
    nodes: {
      commit: {
        statusCheckRollup: {
          state: string;
          contexts: {
            nodes: (
              | { name: string; conclusion: string | null; status: string }
              | { context: string; state: string }
            )[];
          };
        } | null;
      };
    }[];
  };
}

function mapPRNode(node: PRNode) {
  const rollup =
    node.commits.nodes[0]?.commit?.statusCheckRollup ?? null;
  const checks: { name: string; status: string; conclusion?: string }[] = [];
  if (rollup) {
    for (const ctx of rollup.contexts.nodes) {
      if ("name" in ctx) {
        checks.push({
          name: ctx.name,
          status: ctx.status,
          conclusion: ctx.conclusion ?? undefined,
        });
      } else if ("context" in ctx) {
        checks.push({ name: ctx.context, status: ctx.state });
      }
    }
  }

  return {
    ghNodeId: node.id,
    number: node.number,
    title: node.title,
    url: node.url,
    state: node.state as "OPEN" | "CLOSED" | "MERGED",
    isDraft: node.isDraft,
    createdAt: node.createdAt,
    updatedAt: node.updatedAt,
    mergedAt: node.mergedAt ?? undefined,
    additions: node.additions,
    deletions: node.deletions,
    headRefName: node.headRefName,
    baseRefName: node.baseRefName,
    repo: node.repository.nameWithOwner,
    authorLogin: node.author.login,
    authorAvatarUrl: node.author.avatarUrl,
    reviewDecision: node.reviewDecision ?? undefined,
    reviews: node.reviews.nodes.map((r) => ({
      author: r.author.login,
      state: r.state,
      submittedAt: r.submittedAt,
    })),
    checksState: rollup?.state ?? undefined,
    checks,
  };
}

async function fetchAndUpsertPRs(
  ctx: ActionCtx,
  account: {
    userId: string;
    accessToken: string;
    githubLogin: string;
    githubOrg?: string;
  },
) {
  const org = account.githubOrg;
  const searchQuery = org
    ? `author:${account.githubLogin} is:pr is:open org:${org}`
    : `author:${account.githubLogin} is:pr is:open`;

  const graphqlWithAuth = graphql.defaults({
    headers: { authorization: `token ${account.accessToken}` },
  });

  const result: { search: { nodes: PRNode[] } } = await graphqlWithAuth(
    PR_QUERY,
    { query: searchQuery, first: 50 },
  );

  for (const node of result.search.nodes) {
    await ctx.runMutation(internal.github.upsertPR, {
      userId: account.userId as any,
      pr: mapPRNode(node),
    });
  }
}

export const pollPRs = internalAction({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.runQuery(internal.github.getGitHubAccounts);

    for (const account of accounts) {
      try {
        await fetchAndUpsertPRs(ctx, {
          userId: account.userId,
          accessToken: account.accessToken,
          githubLogin: account.githubLogin,
          githubOrg: account.githubOrg ?? undefined,
        });
      } catch (e) {
        console.error(
          `Failed to poll PRs for ${account.githubLogin}:`,
          e,
        );
      }
    }
  },
});

export const pollPRsForUser = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const account = await ctx.runQuery(
      internal.github.getGitHubAccountForUser,
      { userId },
    );
    if (!account) throw new Error("No GitHub account found for user");

    await fetchAndUpsertPRs(ctx, {
      userId: account.userId,
      accessToken: account.accessToken,
      githubLogin: account.githubLogin,
      githubOrg: account.githubOrg ?? undefined,
    });
  },
});

async function fetchAndProcessNotifications(
  ctx: ActionCtx,
  account: {
    userId: string;
    accessToken: string;
    lastNotificationsModified?: string;
  },
) {
  const headers: Record<string, string> = {
    Authorization: `token ${account.accessToken}`,
    Accept: "application/vnd.github+json",
  };
  if (account.lastNotificationsModified) {
    headers["If-Modified-Since"] = account.lastNotificationsModified;
  }

  const response = await fetch(
    "https://api.github.com/notifications?participating=true",
    { headers },
  );

  // 304 Not Modified — nothing new
  if (response.status === 304) return;

  if (!response.ok) {
    throw new Error(
      `GitHub notifications API failed: ${response.status} ${response.statusText}`,
    );
  }

  // Store the Last-Modified header for next poll
  const lastModified = response.headers.get("Last-Modified");
  if (lastModified) {
    await ctx.runMutation(internal.github.updateNotificationsModified, {
      userId: account.userId as any,
      lastModified,
    });
  }

  const notifications: {
    id: string;
    subject: { title: string; type: string; url: string | null };
    reason: string;
    repository: { full_name: string };
    updated_at: string;
  }[] = await response.json();

  for (const n of notifications) {
    // Map GitHub notification reason to our notification type
    let type: string | null = null;
    if (n.subject.type === "PullRequest") {
      if (n.reason === "review_requested") {
        type = "PR_CHANGES_REQ";
      } else if (n.reason === "approval_requested" || n.reason === "approve") {
        type = "PR_APPROVED";
      } else if (n.reason === "state_change") {
        type = "PR_MERGED";
      }
    }
    if (!type) continue;

    await ctx.runMutation(internal.notifications.createNotification, {
      userId: account.userId as any,
      type: type as any,
      title: n.subject.title,
      body: `${n.repository.full_name} — ${n.reason}`,
    });
  }
}

export const pollNotifications = internalAction({
  args: {},
  handler: async (ctx) => {
    const accounts = await ctx.runQuery(internal.github.getGitHubAccounts);

    for (const account of accounts) {
      try {
        await fetchAndProcessNotifications(ctx, {
          userId: account.userId,
          accessToken: account.accessToken,
          lastNotificationsModified:
            account.lastNotificationsModified ?? undefined,
        });
      } catch (e) {
        console.error(
          `Failed to poll notifications for user ${account.userId}:`,
          e,
        );
      }
    }
  },
});

export const pollNotificationsForUser = internalAction({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    const account = await ctx.runQuery(
      internal.github.getGitHubAccountForUser,
      { userId },
    );
    if (!account) throw new Error("No GitHub account found for user");

    await fetchAndProcessNotifications(ctx, {
      userId: account.userId,
      accessToken: account.accessToken,
      lastNotificationsModified:
        account.lastNotificationsModified ?? undefined,
    });
  },
});

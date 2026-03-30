"use node";

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import type { ActionCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { graphql } from "@octokit/graphql";

const PR_QUERY = `
query MyOpenPRs($searchQuery: String!, $first: Int!) {
  search(type: ISSUE, query: $searchQuery, first: $first) {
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
        mergeable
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
  mergeable: string; // MERGEABLE | CONFLICTING | UNKNOWN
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

type NotificationType =
  | "DEPLOY_READY"
  | "DEPLOY_FAILED"
  | "DEPLOY_STARTED"
  | "PR_APPROVED"
  | "PR_CHANGES_REQ"
  | "PR_MERGED"
  | "PROD_DEPLOYED";

function mapPRNode(node: PRNode) {
  const rollup =
    node.commits.nodes[0]?.commit?.statusCheckRollup ?? null;
  const checks: { name: string; status: string; conclusion?: string }[] = [];
  if (rollup) {
    for (const c of rollup.contexts.nodes) {
      if ("name" in c) {
        checks.push({
          name: c.name,
          status: c.status,
          conclusion: c.conclusion ?? undefined,
        });
      } else if ("context" in c) {
        checks.push({ name: c.context, status: c.state });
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
    mergeable: node.mergeable ?? undefined,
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
    userId: Id<"users">;
    accessToken: string;
    githubLogin: string;
    githubOrg?: string;
  },
) {
  const org = account.githubOrg;
  const graphqlWithAuth = graphql.defaults({
    headers: { authorization: `token ${account.accessToken}` },
  });

  // Fetch open PRs authored by user
  const openAuthorQuery = org
    ? `author:${account.githubLogin} is:pr is:open org:${org}`
    : `author:${account.githubLogin} is:pr is:open`;

  // Fetch open PRs the user is involved in (committed to, reviewed, etc.)
  const openInvolvesQuery = org
    ? `involves:${account.githubLogin} -author:${account.githubLogin} is:pr is:open org:${org}`
    : `involves:${account.githubLogin} -author:${account.githubLogin} is:pr is:open`;

  const [openAuthorResult, openInvolvesResult] = await Promise.all([
    graphqlWithAuth<{ search: { nodes: PRNode[] } }>(PR_QUERY, { searchQuery: openAuthorQuery, first: 50 }),
    graphqlWithAuth<{ search: { nodes: PRNode[] } }>(PR_QUERY, { searchQuery: openInvolvesQuery, first: 30 }),
  ]);

  // Deduplicate by node ID
  const seen = new Set<string>();
  const allOpenNodes = [...openAuthorResult.search.nodes, ...openInvolvesResult.search.nodes];

  for (const node of allOpenNodes) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    await ctx.runMutation(internal.github.upsertPR, {
      userId: account.userId,
      pr: mapPRNode(node),
    });
  }

  // Backfill recently closed/merged PRs (last 30 days)
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];
  const closedAuthorQuery = org
    ? `author:${account.githubLogin} is:pr is:closed org:${org} closed:>=${since}`
    : `author:${account.githubLogin} is:pr is:closed closed:>=${since}`;
  const closedInvolvesQuery = org
    ? `involves:${account.githubLogin} -author:${account.githubLogin} is:pr is:closed org:${org} closed:>=${since}`
    : `involves:${account.githubLogin} -author:${account.githubLogin} is:pr is:closed closed:>=${since}`;

  const [closedAuthorResult, closedInvolvesResult] = await Promise.all([
    graphqlWithAuth<{ search: { nodes: PRNode[] } }>(PR_QUERY, { searchQuery: closedAuthorQuery, first: 20 }),
    graphqlWithAuth<{ search: { nodes: PRNode[] } }>(PR_QUERY, { searchQuery: closedInvolvesQuery, first: 20 }),
  ]);

  const allClosedNodes = [...closedAuthorResult.search.nodes, ...closedInvolvesResult.search.nodes];

  for (const node of allClosedNodes) {
    if (seen.has(node.id)) continue;
    seen.add(node.id);
    await ctx.runMutation(internal.github.upsertPR, {
      userId: account.userId,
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
    if (!account) {
      console.log("No GitHub account found for user, skipping PR sync");
      return;
    }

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
    userId: Id<"users">;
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
      userId: account.userId,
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

  // Map GitHub notification reasons to our notification types
  const reasonToType: Record<string, NotificationType> = {
    review_requested: "PR_CHANGES_REQ",
    approval_requested: "PR_APPROVED",
    approve: "PR_APPROVED",
    state_change: "PR_MERGED",
  };

  for (const n of notifications) {
    if (n.subject.type !== "PullRequest") continue;
    const notifType = reasonToType[n.reason];
    if (!notifType) continue;

    await ctx.runMutation(internal.notifications.createNotification, {
      userId: account.userId,
      type: notifType,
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
    if (!account) {
      console.log(
        "No GitHub account found for user, skipping notification sync",
      );
      return;
    }

    await fetchAndProcessNotifications(ctx, {
      userId: account.userId,
      accessToken: account.accessToken,
      lastNotificationsModified:
        account.lastNotificationsModified ?? undefined,
    });
  },
});

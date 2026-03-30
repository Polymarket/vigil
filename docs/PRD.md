# Vigil — Product Requirements Document (v2)

**A lightweight Electron desktop app that unifies GitHub PRs and Vercel deployments into a single, always-synced dashboard with instant native notifications — powered by a Convex reactive backend.**

---

## 1. Problem

Developer workflow signals — PR reviews, merges, deployment statuses — are scattered across GitHub, Vercel, Slack, and email. Context-switching between these surfaces burns time and causes missed events (failed previews, approved PRs sitting unmerged). Existing tools are either web-only, slow to notify, or too heavy to leave running.

## 2. Core Requirements

| # | Requirement | Success Metric |
|---|-------------|---------------|
| 1 | Fast, synced, up-to-date | Dashboard reflects state within seconds of an event |
| 2 | Persistent auth | Tokens survive app restarts; no re-login on relaunch |
| 3 | Instant notifications | Native OS notification within seconds of: preview deploy/fail, PR review/merge, production deploy post-merge |
| 4 | Lightweight | Idle memory ≤120MB, CPU ≤1% idle, no perceptible battery drain |

---

## 3. Architecture Overview

### 3.1 Why Convex Changes Everything

The v1 spec used smart polling from the Electron main process. The problem: webhooks require a public URL, and a desktop app behind NAT doesn't have one. Convex solves this completely:

| Concern | How Convex Solves It |
|---------|---------------------|
| **Webhook reception** | Convex HTTP actions (via Hono) are publicly reachable endpoints. GitHub and Vercel can POST webhooks directly to `https://<deployment>.convex.site/webhooks/*`. |
| **Real-time sync to client** | Convex reactive queries push data to the Electron renderer the instant a mutation writes it. No polling from the client, no IPC bridge, no manual diffing. |
| **Server-side polling fallback** | Convex cron jobs poll the GitHub/Vercel APIs server-side as a fallback — zero battery/CPU drain on the user's machine. |
| **Persistence** | Convex's database stores PRs, deployments, notifications durably. The Electron app is stateless — it just subscribes. |
| **Auth** | Hono routes in Convex HTTP actions handle OAuth callbacks and token management server-side. |

### 3.2 High-Level Architecture

```
GitHub                        Vercel
  │                              │
  │  webhooks (push, PR,         │  webhooks (deployment.created,
  │  pull_request_review)        │  deployment.succeeded, etc.)
  │                              │
  ▼                              ▼
┌──────────────────────────────────────────────────┐
│              Convex Backend                       │
│                                                   │
│  ┌─────────────────────────────────────────────┐  │
│  │   Hono HTTP Router  (convex/http.ts)        │  │
│  │                                             │  │
│  │  POST /webhooks/github  → verify sig,       │  │
│  │                           runMutation(...)   │  │
│  │  POST /webhooks/vercel  → verify sig,       │  │
│  │                           runMutation(...)   │  │
│  │  POST /auth/github/callback → OAuth flow    │  │
│  │  GET  /auth/github/device   → device flow   │  │
│  └─────────────────────────────────────────────┘  │
│                                                   │
│  ┌───────────────┐  ┌──────────────────────────┐  │
│  │  Cron Jobs    │  │  Tables                  │  │
│  │               │  │                          │  │
│  │  pollGitHub   │  │  users                   │  │
│  │  (every 30s)  │  │  pullRequests            │  │
│  │               │  │  deployments             │  │
│  │  pollVercel   │  │  notifications           │  │
│  │  (every 30s)  │  │  accounts (tokens)       │  │
│  │               │  │  pendingMerges           │  │
│  └───────────────┘  └──────────────────────────┘  │
│                                                   │
│  ┌─────────────────────────────────────────────┐  │
│  │  Reactive Queries                           │  │
│  │  getMyPRs, getDeployments, getNotifications │  │
│  │  → auto-push to all subscribed clients      │  │
│  └─────────────────────────────────────────────┘  │
│                                                   │
└────────────────────────┬─────────────────────────┘
                         │
                    Convex client
                    (WebSocket)
                         │
┌────────────────────────▼─────────────────────────┐
│           Electron App (thin client)              │
│                                                   │
│  Renderer: React + ConvexProvider + useQuery()    │
│  Main:     Listen for query changes → fire        │
│            native OS notifications                │
│                                                   │
│  shadcn/ui + Tailwind + lucide-react              │
└──────────────────────────────────────────────────┘
```

### 3.3 Data Ingestion: Polling-First, Webhooks Optional

The system uses **server-side cron polling as the default** data source,
with webhooks as an optional accelerator that users can enable if they
(or their org admin) have the necessary permissions.

**Cron polling (default, zero setup):** Convex cron jobs run internal
actions that call the GitHub GraphQL API and Vercel REST API on an
interval. The actions compare API responses against existing database
state and only write mutations when there's a delta. Convex reactive
queries instantly push changes to all subscribed Electron clients.
Latency: ≤15 seconds worst-case.

**Webhooks (optional, <1s latency):** If enabled, GitHub and Vercel POST
events to Hono routes in Convex. The HTTP action verifies the signature,
then calls `runMutation` to write the event into the database. When
webhooks are active, the cron pollers still run but at a relaxed interval
(60s) as a consistency check.

**Why polling-first?** Webhook creation requires org/repo admin access on
GitHub and team-level permissions on Vercel. Many developers — especially
IC engineers on a team — don't have these permissions. Polling requires
only read-level API access, works immediately after token setup, and
needs zero coordination with an org admin. The 15-second latency
tradeoff is negligible for a dashboard.

---

## 4. Authentication

### 4.1 GitHub — OAuth Device Flow via Convex Actions

The device flow runs server-side in a Convex action, orchestrated from the Electron client.

**Flow:**

1. Electron calls a Convex action `auth.startGitHubDeviceFlow()`.
2. The action calls `POST https://github.com/login/device/code` with the app's `client_id` (stored as a Convex env var) and requested scopes.
3. Returns `{ userCode, verificationUri, deviceCode, interval }` to the Electron client.
4. Electron shows the code to the user and opens the verification URL in the default browser.
5. Electron calls a Convex action `auth.pollGitHubDeviceFlow({ deviceCode })` on an interval.
6. The action polls `POST https://github.com/login/oauth/access_token` until GitHub returns a token.
7. On success, the action calls `runMutation` to store the encrypted token in the `accounts` table, associated with the user.

**Required scopes:** `repo`, `read:org`, `notifications`. That's it — no webhook or admin scopes needed for the default polling flow.

**Token storage:** The GitHub access token is stored in the Convex `accounts` table. Since Convex is a managed backend with encryption at rest, this is secure. The token never touches the Electron app's local storage.

### 4.2 Vercel — Personal Access Token via Convex Mutation

Vercel doesn't offer a device flow for third-party desktop apps. The user pastes a bearer token.

**Flow:**

1. Electron's onboarding UI prompts the user to create a token at `vercel.com/account/tokens`.
2. User pastes the token.
3. Electron calls a Convex action `auth.validateAndStoreVercelToken({ token })`.
4. The action validates the token by calling `GET /v2/user` via `@vercel/sdk`.
5. On success, stores the token in the `accounts` table and calls `runMutation` to record the user's Vercel `teamId` and username.

### 4.3 Hono Routes for Webhook Auth

Webhooks from GitHub and Vercel are authenticated via signature verification in Hono middleware, not user auth:

```typescript
// convex/http.ts
import { Hono } from "hono";
import {
  HonoWithConvex,
  HttpRouterWithHono,
} from "convex-helpers/server/hono";
import type { ActionCtx } from "./_generated/server";

const app: HonoWithConvex<ActionCtx> = new Hono();

// GitHub webhook — verify HMAC-SHA256 against per-registration secret
app.post("/webhooks/github", async (c) => {
  const signature = c.req.header("X-Hub-Signature-256");
  const body = await c.req.text();

  // Look up all GitHub webhook registrations to find the matching secret.
  // GitHub includes X-GitHub-Hook-ID in the delivery headers, which we
  // can match against our stored externalHookId.
  const hookId = c.req.header("X-GitHub-Hook-ID");
  const registration = await c.env.runQuery(
    internal.setup.getRegistrationByHookId,
    { provider: "github", externalHookId: Number(hookId) }
  );

  if (!registration || !verifyGitHubSignature(body, signature, registration.secret)) {
    return c.json({ error: "Invalid signature" }, 403);
  }

  const event = c.req.header("X-GitHub-Event");
  const payload = JSON.parse(body);

  await c.env.runMutation(internal.github.handleWebhook, {
    event, payload, userId: registration.userId,
  });

  return c.text("OK", 200);
});

// Vercel webhook — verify HMAC-SHA1 against per-registration secret
app.post("/webhooks/vercel", async (c) => {
  const signature = c.req.header("x-vercel-signature");
  const body = await c.req.text();

  // Vercel doesn't include a hook ID in headers, so we iterate registered
  // secrets. With a small number of users, this is fine.
  const registrations = await c.env.runQuery(
    internal.setup.getRegistrationsByProvider,
    { provider: "vercel" }
  );

  const matched = registrations.find((reg) =>
    verifyVercelSignature(body, signature, reg.secret)
  );

  if (!matched) {
    return c.json({ error: "Invalid signature" }, 403);
  }

  const payload = JSON.parse(body);

  await c.env.runMutation(internal.vercel.handleWebhook, {
    type: payload.type, payload, userId: matched.userId,
  });

  return c.text("OK", 200);
});

export default new HttpRouterWithHono(app);
```

---

## 5. Convex Backend: Functions & Data Fetching

### 5.1 Webhook Handlers (Mutations)

When a webhook arrives, Hono validates the signature and calls an internal mutation. Mutations are transactional and guaranteed to succeed.

**GitHub webhook events we subscribe to:**

| Event | Action Filter | What We Do |
|-------|---------------|------------|
| `pull_request` | `opened`, `closed`, `reopened`, `synchronize`, `converted_to_draft`, `ready_for_review` | Upsert PR in `pullRequests` table |
| `pull_request_review` | `submitted` | Update review state on PR, create notification |
| `push` | (on default branch) | Mark pending merges as "main updated" |
| `status` / `check_run` | `completed` | Update CI status on PR |

**Vercel webhook events we subscribe to:**

| Event | What We Do |
|-------|------------|
| `deployment.created` | Insert deployment, set state to BUILDING |
| `deployment.succeeded` | Update state to READY, fire notification |
| `deployment.error` | Update state to ERROR, fire notification |
| `deployment.canceled` | Update state to CANCELED |
| `deployment.ready` | Update state to READY (serving traffic) |
| `deployment.promoted` | Mark as production |

### 5.2 Cron Polling Actions (Fallback)

```typescript
// convex/crons.ts
import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Primary data source — these run at tight intervals by default.
// If webhooks are active for a user, the action internally checks
// and skips the heavy API call, doing only a lightweight consistency
// check at a relaxed pace (see Section 8.4).

crons.interval(
  "poll GitHub PRs",
  { seconds: 15 },
  internal.github.pollPRs
);

crons.interval(
  "poll GitHub notifications",
  { seconds: 15 },
  internal.github.pollNotifications
);

crons.interval(
  "poll Vercel deployments",
  { seconds: 15 },
  internal.vercel.pollDeployments
);

export default crons;
```

Each cron action:
1. Queries all users from the `accounts` table who have the relevant
   provider connected.
2. For each user, reads their stored token.
3. Calls the external API with that user's token.
4. Compares the response against existing DB state for that user.
5. Only writes mutations for deltas (new/changed PRs or deployments).

**GitHub polling uses GraphQL** — a single query fetches all open PRs with nested reviews, check statuses, and branch info. The query is identical to v1 spec:

```graphql
query MyOpenPRs($query: String!, $first: Int!) {
  search(type: ISSUE, query: $query, first: $first) {
    nodes {
      ... on PullRequest {
        id, number, title, url, state, isDraft,
        createdAt, updatedAt, mergedAt,
        additions, deletions,
        headRefName, baseRefName,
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
```

**GitHub notifications** still use REST `GET /notifications?participating=true` with `If-Modified-Since` headers (304s are free against rate limits).

**Vercel polling** uses `@vercel/sdk`:
```typescript
const vercel = new Vercel({ bearerToken: storedToken });
const { deployments } = await vercel.deployments.getDeployments({
  teamId, projectId, limit: 20, target: "preview",
});
```

### 5.3 Reactive Queries (Client-Facing)

These queries auto-push updates to the Electron renderer over the Convex WebSocket:

```typescript
// convex/queries.ts
import { query } from "./_generated/server";
import { v } from "convex/values";

export const getMyPRs = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("pullRequests")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .filter((q) => q.eq(q.field("state"), "OPEN"))
      .order("desc")
      .collect();
  },
});

export const getDeployments = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("deployments")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .order("desc")
      .take(20);
  },
});

export const getNotifications = query({
  args: { userId: v.id("users") },
  handler: async (ctx, { userId }) => {
    return await ctx.db
      .query("notifications")
      .withIndex("by_user_time", (q) => q.eq("userId", userId))
      .order("desc")
      .take(50);
  },
});
```

---

## 6. Convex Schema & Data Models

### 6.1 Schema Definition

```typescript
// convex/schema.ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    name: v.string(),
    githubLogin: v.string(),
    avatarUrl: v.optional(v.string()),
    createdAt: v.number(),
  }).index("by_github", ["githubLogin"]),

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
    teamId: v.optional(v.string()),       // Vercel team ID
    vercelUsername: v.optional(v.string()),
    scopes: v.optional(v.string()),
  }).index("by_user_provider", ["userId", "provider"]),

  pullRequests: defineTable({
    userId: v.id("users"),
    ghNodeId: v.string(),        // GitHub GraphQL node ID
    number: v.number(),
    title: v.string(),
    url: v.string(),
    state: v.union(
      v.literal("OPEN"),
      v.literal("CLOSED"),
      v.literal("MERGED")
    ),
    isDraft: v.boolean(),
    createdAt: v.string(),
    updatedAt: v.string(),
    mergedAt: v.optional(v.string()),
    additions: v.number(),
    deletions: v.number(),
    headRefName: v.string(),
    baseRefName: v.string(),
    repo: v.string(),            // "owner/repo"
    authorLogin: v.string(),
    authorAvatarUrl: v.string(),
    reviewDecision: v.optional(v.string()),
    reviews: v.array(v.object({
      author: v.string(),
      state: v.string(),
      submittedAt: v.string(),
    })),
    checksState: v.optional(v.string()),
    checks: v.array(v.object({
      name: v.string(),
      status: v.string(),
      conclusion: v.optional(v.string()),
    })),
    lastSyncedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_gh_node", ["ghNodeId"])
    .index("by_repo_number", ["repo", "number"]),

  deployments: defineTable({
    userId: v.id("users"),
    vercelId: v.string(),        // "dpl_xxxxx"
    url: v.string(),
    state: v.union(
      v.literal("BUILDING"),
      v.literal("ERROR"),
      v.literal("INITIALIZING"),
      v.literal("QUEUED"),
      v.literal("READY"),
      v.literal("CANCELED")
    ),
    target: v.optional(v.union(
      v.literal("production"),
      v.literal("preview")
    )),
    projectName: v.string(),
    createdAt: v.number(),
    readyAt: v.optional(v.number()),
    meta: v.object({
      githubCommitRef: v.optional(v.string()),
      githubCommitSha: v.optional(v.string()),
      githubCommitMessage: v.optional(v.string()),
      githubOrg: v.optional(v.string()),
      githubRepo: v.optional(v.string()),
    }),
    lastSyncedAt: v.number(),
  })
    .index("by_user", ["userId"])
    .index("by_vercel_id", ["vercelId"])
    .index("by_user_target", ["userId", "target"]),

  notifications: defineTable({
    userId: v.id("users"),
    type: v.union(
      v.literal("DEPLOY_READY"),
      v.literal("DEPLOY_FAILED"),
      v.literal("DEPLOY_STARTED"),
      v.literal("PR_APPROVED"),
      v.literal("PR_CHANGES_REQ"),
      v.literal("PR_MERGED"),
      v.literal("PROD_DEPLOYED")
    ),
    title: v.string(),
    body: v.string(),
    relatedPR: v.optional(v.id("pullRequests")),
    relatedDeployment: v.optional(v.id("deployments")),
    read: v.boolean(),
    timestamp: v.number(),
  })
    .index("by_user_time", ["userId", "timestamp"])
    .index("by_user_read", ["userId", "read"]),

  pendingMerges: defineTable({
    userId: v.id("users"),
    prNumber: v.number(),
    repo: v.string(),
    mergedAt: v.string(),
    prId: v.id("pullRequests"),
    expiresAt: v.number(),       // TTL: 30 min after merge
  }).index("by_user", ["userId"]),

  // webhookRegistrations — see Section 8.5
  // userSettings — see Section 8.5
});
```

### 6.2 Notification Generation

Notifications are created by mutations, triggered by either webhooks or cron diffs:

| Detected Change | Notification |
|----------------|-------------|
| Vercel deployment state → `READY` on a preview branch | "✅ Preview deployed — `feat/pool-of-ducks`" |
| Vercel deployment state → `ERROR` | "❌ Deploy failed — `feat/pool-of-ducks`" |
| New PR review with state `APPROVED` | "✅ Carlos approved your PR — #9051" |
| New PR review with state `CHANGES_REQUESTED` | "🔄 Changes requested on #9051 by Carlos" |
| PR `mergedAt` flips from null → timestamp | "🎉 PR #9051 merged into main" |
| Vercel `production` deploy `READY` after a pending merge | "🚀 Production deployed — includes your PR #9051" |

### 6.3 Production Deploy After Merge (Correlation)

1. When a PR's `mergedAt` flips from null → timestamp (via webhook or cron), insert a record into `pendingMerges`.
2. When a Vercel webhook/cron finds a `production` deployment on `main` with `createdAt > mergedAt` and state `READY`, fire the "🚀 Production deployed" notification and delete the pending merge record.
3. A cron job garbage-collects expired entries (>30 min old) from `pendingMerges`.

---

## 7. Electron App (Thin Client)

### 7.1 How Thin?

The Electron app does almost nothing. It:
1. Renders the UI (React + Convex hooks).
2. Subscribes to Convex reactive queries.
3. Fires native OS notifications when the `notifications` query emits new unread items.
4. Handles the one-time onboarding flow (GitHub device code display, Vercel token paste).

There is no polling, no API calls, no state management, no diffing engine. All of that lives in Convex.

### 7.2 On-Demand Sync Triggers

In addition to cron-driven polling, the user can force an immediate sync
two ways:

1. **Window focus** — bringing the Electron window to the foreground.
2. **Press `R`** — anywhere on the dashboard.

Both trigger the same thing: a Convex action that runs the GitHub and
Vercel pollers immediately, outside the cron schedule. The data flows
back through the same reactive queries — no special rendering path.

**Implementation:**

```tsx
// renderer/hooks/useManualSync.ts
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useEffect, useCallback, useRef } from "react";

export function useManualSync(sessionToken: string) {
  const syncAll = useAction(api.sync.syncNow);
  const lastSync = useRef(0);

  const trigger = useCallback(() => {
    // Debounce: skip if last sync was <5s ago
    if (Date.now() - lastSync.current < 5_000) return;
    lastSync.current = Date.now();
    syncAll({ sessionToken });
  }, [syncAll, sessionToken]);

  // ── Trigger 1: Window focus ──
  useEffect(() => {
    const onFocus = () => trigger();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [trigger]);

  // ── Trigger 2: Press R ──
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input/textarea
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "r" || e.key === "R") {
        trigger();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [trigger]);

  return { trigger };
}
```

```typescript
// convex/sync.ts
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

export const syncNow = action({
  args: { sessionToken: v.string() },
  handler: async (ctx, { sessionToken }) => {
    // Validate session, get userId
    const userId = await ctx.runQuery(
      internal.auth.resolveSession, { sessionToken }
    );

    // Run both pollers in parallel for this user
    await Promise.all([
      ctx.runAction(internal.github.pollPRsForUser, { userId }),
      ctx.runAction(internal.github.pollNotificationsForUser, { userId }),
      ctx.runAction(internal.vercel.pollDeploymentsForUser, { userId }),
    ]);
  },
});
```

**Debounce at 5 seconds** prevents hammering the APIs if the user
alt-tabs rapidly or mashes R. The sync action calls the same internal
actions as the cron jobs — same diffing logic, same idempotent writes.

**UX feedback:** When a manual sync fires, the header shows a subtle
spinning sync icon (e.g., `<RefreshCw />` from lucide-react with a
`animate-spin` class) that disappears when the action resolves. No
toast, no modal — just a visual pulse that confirms something happened.

### 7.3 Notification Bridge (Main Process)

The renderer can't fire native notifications directly. The main process listens for new notifications via the Convex Node.js client:

```typescript
// electron/main.ts (simplified)
import { ConvexClient } from "convex/browser";
import { safeStorage } from "electron";

const client = new ConvexClient(process.env.CONVEX_URL!);
const sessionToken = safeStorage.decryptString(
  readFromDisk("session-token")
);

// Subscribe to unread notifications using session token
client.onUpdate(
  api.queries.getUnreadNotifications,
  { sessionToken },
  (notifications) => {
    for (const n of notifications) {
      if (n.timestamp > lastSeenTimestamp) {
        new Notification({ title: n.title, body: n.body }).show();
        lastSeenTimestamp = n.timestamp;
      }
    }
  }
);
```

This keeps notifications firing even when the window is minimized/hidden.

### 7.3 UI Stack

| Layer | Choice | Rationale |
|-------|--------|-----------|
| Component library | **shadcn/ui** | Copy-paste composable primitives built on Radix. No runtime dep, fully customizable. |
| Styling | **Tailwind CSS v4** | Utility-first, zero-runtime. |
| Data | **Convex React hooks** | `useQuery(api.queries.getMyPRs, { userId })` — reactive out of the box. No TanStack Query needed; Convex's subscription model replaces it entirely. |
| Router | **None** (single-view) | Dashboard is a single screen with sections. |

### 7.4 Component Hierarchy

```
<App>
  <ConvexProvider client={convex}>
    <SessionProvider>           {/* reads sessionToken from safeStorage */}
      <AuthGate>                {/* checks session validity via useQuery */}
        <Dashboard>
          <Header />
          <main>
            <PreviewSection />
              <DeploymentCard />
            <KitchenSection />
              <PRRow />
            <NotificationPanel />
              <NotificationItem />
          </main>
        </Dashboard>
      </AuthGate>
      <OnboardingFlow />        {/* shown when no valid session */}
    </SessionProvider>
  </ConvexProvider>
</App>
```

### 7.5 Example: Reactive PR List

```tsx
import { useQuery } from "convex/react";
import { api } from "../convex/_generated/api";

function KitchenSection({ sessionToken }: { sessionToken: string }) {
  const prs = useQuery(api.queries.getMyPRs, { sessionToken });

  if (prs === undefined) return <Skeleton />;

  return (
    <section>
      <h2>Kitchen <Badge>{prs.length}</Badge></h2>
      {prs.map((pr) => (
        <PRRow key={pr._id} pr={pr} />
      ))}
    </section>
  );
}
```

No `refetchInterval`, no `staleTime`, no `invalidateQueries`. When a webhook or cron writes a new PR state to Convex, this component re-renders automatically.

---

## 8. Webhooks (Optional Acceleration)

Webhooks are not required. The app works fully on cron polling out of
the box. Webhooks are an optional upgrade that drops notification latency
from ~15s to <1s. They're configured from a "Boost" card in the
settings panel.

### 8.1 Why It's Optional

Creating webhooks requires permissions most IC engineers don't have:

| Platform | Required Permission |
|----------|-------------------|
| GitHub (org-level) | Org owner or "Manage organization webhooks" role |
| GitHub (repo-level) | Repo admin access |
| Vercel | Team owner or member with webhook management access |

Rather than fail silently or force a complicated fallback dance, the app
treats webhooks as an opt-in enhancement and generates everything the
user (or their admin) needs to set it up in 60 seconds.

### 8.2 Guided Setup Flow

The settings panel has a "Boost: Enable Webhooks" card. When the user
taps it, the app generates a setup kit:

**Step 1 — App generates the configuration:**

A Convex mutation generates a unique HMAC secret per webhook, stores it
in the `webhookRegistrations` table (with `active: false` until the
first ping is received), and returns the full configuration to the UI.

**Step 2 — App shows a copiable instruction card:**

The UI renders a clean, self-contained instruction block per platform.
Each block has a "Copy Instructions" button that copies a formatted
message the user can paste directly into Slack/email to their org admin.

The copied text looks like this:

```
──────────────────────────────────────
🔔 Vigil — GitHub Webhook Setup
──────────────────────────────────────

Hey! Can you add a webhook to the [polymarket] GitHub org?
It takes ~30 seconds. Here's exactly what to enter:

1. Go to: https://github.com/organizations/polymarket/settings/hooks/new

2. Payload URL:
   https://your-deployment.convex.site/webhooks/github

3. Content type: application/json

4. Secret:
   whsec_a1b2c3d4e5f6...

5. Which events? → Select "Let me select individual events", then check:
   ☑ Pushes
   ☑ Pull requests
   ☑ Pull request reviews
   ☑ Check runs
   ☑ Statuses

6. Make sure "Active" is checked, then click "Add webhook"

That's it! Thanks 🙏
──────────────────────────────────────
```

And for Vercel:

```
──────────────────────────────────────
🔔 Vigil — Vercel Webhook Setup
──────────────────────────────────────

Hey! Can you add a webhook to our Vercel team?
It takes ~30 seconds:

1. Go to: https://vercel.com/teams/polymarket/settings/webhooks

2. Click "Create Webhook"

3. Endpoint URL:
   https://your-deployment.convex.site/webhooks/vercel

4. Select these events:
   ☑ Deployment Created
   ☑ Deployment Succeeded
   ☑ Deployment Error
   ☑ Deployment Canceled
   ☑ Deployment Ready
   ☑ Deployment Promoted

5. Choose projects: [list the specific projects, e.g. "web-app, trading-ui"]

6. Click "Create Webhook"

Note: After creating, Vercel will show a signing secret.
Please send it back to me — I need to paste it into Vigil.

Thanks! 🙏
──────────────────────────────────────
```

**Step 3 — User confirms setup is done:**

After the admin creates the webhook, the user clicks "Verify Connection"
in the app. For GitHub, the app can check automatically — GitHub fires a
`ping` event on webhook creation, and the Hono handler marks the
registration as `active: true` when it receives it. For Vercel, the user
pastes the signing secret that Vercel displays after creation (Vercel
doesn't auto-send a ping), and the app stores it and waits for the first
real event.

The settings card shows a live status indicator:
- ⏳ "Waiting for first event..." (secret stored, no event yet)
- ✅ "Connected — last event 2m ago" (receiving webhooks)
- ⚠️ "No events in 24h — webhook may be inactive" (stale)

### 8.3 Hono Webhook Endpoints

The Hono routes exist from day one regardless of whether webhooks are
enabled — they're just dormant until a webhook is configured. This means
there's no deployment step when a user decides to enable webhooks.

```typescript
// convex/http.ts
import { Hono } from "hono";
import {
  HonoWithConvex,
  HttpRouterWithHono,
} from "convex-helpers/server/hono";
import type { ActionCtx } from "./_generated/server";

const app: HonoWithConvex<ActionCtx> = new Hono();

// GitHub webhook — verify HMAC-SHA256 against per-registration secret
app.post("/webhooks/github", async (c) => {
  const signature = c.req.header("X-Hub-Signature-256");
  const body = await c.req.text();
  const hookId = c.req.header("X-GitHub-Hook-ID");

  const registration = await c.env.runQuery(
    internal.setup.getRegistrationByHookId,
    { provider: "github", externalHookId: Number(hookId) }
  );

  if (!registration) {
    return c.json({ error: "Unknown webhook" }, 404);
  }

  if (!verifyGitHubSignature(body, signature, registration.secret)) {
    return c.json({ error: "Invalid signature" }, 403);
  }

  const event = c.req.header("X-GitHub-Event");
  const payload = JSON.parse(body);

  // Mark registration as active on first ping
  if (event === "ping") {
    await c.env.runMutation(internal.setup.markWebhookActive, {
      id: registration._id,
    });
    return c.text("pong", 200);
  }

  await c.env.runMutation(internal.github.handleWebhook, {
    event, payload, userId: registration.userId,
  });

  // Update lastPingAt for health monitoring
  await c.env.runMutation(internal.setup.touchWebhookPing, {
    id: registration._id,
  });

  return c.text("OK", 200);
});

// Vercel webhook — verify HMAC-SHA1 against per-registration secret
app.post("/webhooks/vercel", async (c) => {
  const signature = c.req.header("x-vercel-signature");
  const body = await c.req.text();

  // Iterate registered Vercel secrets to find the match.
  // With a small user count this is fine.
  const registrations = await c.env.runQuery(
    internal.setup.getRegistrationsByProvider,
    { provider: "vercel" }
  );

  const matched = registrations.find((reg) =>
    verifyVercelSignature(body, signature, reg.secret)
  );

  if (!matched) {
    return c.json({ error: "Invalid signature" }, 403);
  }

  const payload = JSON.parse(body);

  await c.env.runMutation(internal.vercel.handleWebhook, {
    type: payload.type, payload, userId: matched.userId,
  });

  await c.env.runMutation(internal.setup.touchWebhookPing, {
    id: matched._id,
  });

  return c.text("OK", 200);
});

export default new HttpRouterWithHono(app);
```

### 8.4 Adaptive Polling When Webhooks Are Active

When a webhook registration is active (receiving events), the cron
pollers automatically relax their intervals to save API budget:

| Poller | Default (no webhooks) | With active webhook |
|--------|----------------------|-------------------|
| GitHub GraphQL (PRs) | 15s | 60s (consistency check) |
| GitHub REST (notifications) | 15s | 60s |
| Vercel deployments | 15s | 60s |

The pollers check the `webhookRegistrations` table for active
registrations before deciding their interval. If a webhook goes stale
(no events in 24h), the poller automatically tightens back to 15s and
the UI shows a warning.

### 8.5 Data Model

```typescript
// Added to schema.ts
webhookRegistrations: defineTable({
  userId: v.id("users"),
  provider: v.union(v.literal("github"), v.literal("vercel")),
  scope: v.union(
    v.literal("org"),
    v.literal("repo"),
    v.literal("team")
  ),
  scopeTarget: v.string(),      // "polymarket" or team slug
  externalHookId: v.optional(v.number()), // GitHub hook ID (from ping)
  secret: v.string(),            // HMAC secret for signature verification
  active: v.boolean(),           // flips true on first verified event
  createdAt: v.number(),
  lastEventAt: v.optional(v.number()),
})
  .index("by_user_provider", ["userId", "provider"])
  .index("by_provider_hookId", ["provider", "externalHookId"]),

userSettings: defineTable({
  userId: v.id("users"),
  githubOrg: v.optional(v.string()),
  vercelTeamId: v.optional(v.string()),
  vercelProjectIds: v.optional(v.array(v.string())),
  notifyOnPreviewDeploy: v.boolean(),
  notifyOnDeployFail: v.boolean(),
  notifyOnPRReview: v.boolean(),
  notifyOnPRMerge: v.boolean(),
  notifyOnProdDeploy: v.boolean(),
}).index("by_user", ["userId"]),
```

---

## 9. Performance

### 9.1 Electron Is Now Featherweight

| Concern | How It's Solved |
|---------|----------------|
| **CPU** | Zero polling from the Electron process. The only CPU work is rendering React and the Convex WebSocket keep-alive (negligible). |
| **Memory** | Single `BrowserWindow`, no background API clients, no in-memory state stores. Target ≤80MB RSS idle (down from 120MB in v1). |
| **Battery** | No timers, no network requests on an interval. The Convex WebSocket is a single persistent TCP connection — essentially free when idle. |
| **Network** | Convex pushes only deltas over the WebSocket. No redundant REST calls. |
| **Startup** | Convex queries resolve instantly from server-side cache. First paint is fast because there's no "first poll" to wait for. |

### 9.2 Convex-Side Costs

| API | Limit | Our Usage (Default) | Headroom |
|-----|-------|-------------------|----------|
| GitHub GraphQL | 5,000 pts/hr | ~240 req/hr (15s) × ~1pt = ~240/hr | 95% remaining |
| GitHub REST (notifications) | 5,000 req/hr | ~240/hr, most return 304 (free) | 95% remaining |
| Vercel REST | 500 req/60s | ~4/min (15s interval) | 99% remaining |
| Convex | Free tier: 25k function calls/day | Well within limits for single-user | Scales with Pro |

---

## 10. Dependency Manifest

```
# Convex Backend
convex                      # Backend platform
convex-helpers              # Hono integration, custom functions
hono                        # HTTP router for webhooks + auth
@octokit/graphql            # GitHub GraphQL (used in actions)
@octokit/rest               # GitHub REST (used in actions)
@vercel/sdk                 # Vercel API (used in actions)

# Electron Shell
electron                    # Desktop shell
electron-builder            # Package + distribute
electron-updater            # Auto-updates

# Renderer
react / react-dom
convex/react                # Reactive hooks (useQuery, useMutation)
tailwindcss                 # Styling
shadcn/ui components        # UI primitives (copied in)
lucide-react                # Icons
date-fns                    # Relative timestamps

# Build
vite                        # Renderer bundler
typescript
```

Note what's **gone** compared to v1: `@tanstack/react-query` (Convex subscriptions replace it), `electron-store` (Convex DB replaces it), the entire IPC bridge, the state diffing engine, the polling timers, the `powerMonitor` battery logic. The architecture is dramatically simpler.

---

## 11. Future

| Enhancement | Approach |
|-------------|----------|
| **Multi-user / team support** | Convex auth + row-level security on queries. Each user sees only their PRs/deploys. |
| **GitHub App (instead of OAuth App)** | Gives org-level webhook management and higher rate limits. Convex HTTP actions handle the GitHub App webhook endpoint. |
| **Web client** | Since the backend is Convex, a web dashboard is trivial — same `useQuery` hooks, no Electron needed. |
| **Mobile push notifications** | Convex action triggers a push via FCM/APNs when a notification mutation fires. |
| **Graphite integration** | Add a cron action that polls the Graphite CLI API for stack state; store in a `stacks` table. |

---

## 12. Milestones

| Phase | Scope | Est. |
|-------|-------|------|
| **P0 — Convex Backend** | Schema, Hono HTTP router with webhook endpoints, GitHub device flow action, Vercel token storage mutation, signature verification | 1 week |
| **P1 — Cron Pollers** | GitHub GraphQL polling action, Vercel SDK polling action, diffing + upsert mutations, cron schedule | 3 days |
| **P2 — Notification Engine** | Notification creation mutations, pending-merge correlation, GC cron | 2 days |
| **P3 — Electron Shell** | Electron scaffold, ConvexProvider, onboarding flow, native notification bridge in main process | 3 days |
| **P4 — UI** | Dashboard layout, deployment cards, PR rows, notification feed (shadcn + Tailwind) | 1 week |
| **P5 — Polish** | Webhook auto-setup actions, tray icon, launch-at-login, auto-updater | 3 days |

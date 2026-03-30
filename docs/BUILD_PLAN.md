# Vigil — Claude Code Build Plan

## How to use this

1. Drop the **PRD artifact** into your repo as `docs/PRD.md`
2. Drop **this file** as `docs/BUILD_PLAN.md`
3. Work through the phases below one at a time, giving Claude Code
   each phase as a focused prompt. Don't ask it to build everything
   at once.

Claude Code will automatically pick up the Convex skills in
`.claude/skills/` — you don't need to reference them explicitly.
The prompts below remind it to check those skills when doing
Convex-specific work.

---

## Phase 1: Schema + Auth

**Prompt:**

```
Read docs/PRD.md (sections 4 and 6). Check .claude/skills/ for Convex
patterns before writing any Convex code.

Build the Convex backend auth system for Vigil, a developer dashboard.

Create these files:

1. convex/schema.ts — Full schema from PRD section 6.1, including:
   users, sessions, accounts, pullRequests, deployments, notifications,
   pendingMerges, webhookRegistrations, userSettings.
   Include all indexes.

2. convex/lib/withSession.ts — Authenticated wrappers:
   - authenticatedQuery, authenticatedMutation, authenticatedAction
   - Each takes a sessionToken arg, looks up the session by token index,
     validates expiry, refreshes lastUsedAt, injects userId
   - Throws on invalid/expired session

3. convex/auth.ts — These functions:
   a. startDeviceFlow (action): calls POST https://github.com/login/device/code
      with GITHUB_CLIENT_ID env var and scopes "repo read:org notifications".
      Returns userCode, verificationUri, deviceCode, interval.
   b. pollDeviceFlow (action): takes deviceCode, polls
      POST https://github.com/login/oauth/access_token with grant_type
      urn:ietf:params:oauth:grant-type:device_code. On success, calls
      GET /user to get login+name+avatar, upserts user in users table,
      stores GitHub token in accounts table, creates session with 30-day
      expiry, returns sessionToken. On "authorization_pending" returns
      { status: "pending" }. On "slow_down" returns { status: "slow_down" }.
   c. connectVercel (action): takes sessionToken + vercelToken. Validates
      session. Calls GET https://api.vercel.com/v2/user with the token.
      If valid, detects teamId, stores in accounts table. Then calls
      GET /v9/projects?teamId=X to list projects, returns them.
   d. saveVercelSettings (mutation): takes sessionToken + vercelProjectIds
      array, stores in userSettings table.
   e. resolveSession (internal query): takes sessionToken, returns userId.
      Used by other functions internally.

Use @octokit/rest for GitHub API calls. Use @vercel/sdk for Vercel calls.
Use crypto.randomBytes(32).toString('hex') for session tokens.
GitHub OAuth device flow does NOT need a client secret.
```

**Verify:** Run functions from the Convex dashboard. Test `startDeviceFlow`
returns a user code. Walk through the full device flow manually.

---

## Phase 2: Polling Actions

**Prompt:**

```
Read docs/PRD.md (sections 5.1, 5.2, 5.3). Check .claude/skills/ for
Convex action/mutation patterns, especially the action-mutation boundary.

Build the polling system. These are internal actions called by crons
and by the manual sync action.

1. convex/github.ts:
   a. pollPRs (internal action): queries all users with GitHub accounts,
      for each user calls GitHub GraphQL API with the query from PRD
      section 5.2 (search for author:LOGIN is:pr is:open in org:GITHUB_ORG).
      For each PR in the response, upserts into the pullRequests table
      via ctx.runMutation. When a PR's state changes (new review, merged,
      CI status change), calls the notification creation mutation.
      Also export pollPRsForUser (internal action) taking userId, same
      logic but for a single user (used by manual sync).

   b. pollNotifications (internal action): same pattern, calls
      GET /notifications?participating=true with If-Modified-Since header.
      Store the last-modified timestamp in the accounts table.
      Only process if 200 (not 304).
      Also export pollNotificationsForUser for single-user manual sync.

   c. handleWebhook (internal mutation): takes event string + payload +
      userId. Switch on event type to upsert PR data and create
      notifications. Same write logic as the poller, just triggered
      by webhook instead of poll.

2. convex/vercel.ts:
   a. pollDeployments (internal action): queries all users with Vercel
      accounts, for each user calls Vercel GET /v6/deployments with their
      token and teamId, filtered to their selected projectIds from
      userSettings. Upserts into deployments table via ctx.runMutation.
      Fires notifications on state changes.
      Also export pollDeploymentsForUser for single-user manual sync.

   b. handleWebhook (internal mutation): takes type + payload + userId.
      Upserts deployment data and creates notifications.

3. convex/notifications.ts:
   a. createNotification (internal mutation): inserts into notifications
      table with type, title, body, related PR/deployment refs, read:false.
   b. markRead (mutation, authenticated via withSession): marks notification read.
   c. markAllRead (mutation, authenticated): marks all for a user as read.

4. convex/queries.ts — All use authenticatedQuery from lib/withSession:
   a. getMyPRs: open PRs for the user, ordered by updatedAt desc
   b. getDeployments: recent 20 deployments for the user, ordered desc
   c. getNotifications: recent 50 notifications, ordered desc
   d. getUnreadNotifications: unread notifications for the user
   e. getConnectionStatus: returns which providers the user has connected

For the GitHub GraphQL query, use @octokit/graphql. For Vercel, use
@vercel/sdk's Vercel class initialized with the user's bearerToken.
```

**Verify:** Run `pollPRsForUser` from dashboard with your userId. Check
the `pullRequests` table populates. Same for `pollDeploymentsForUser`.

---

## Phase 3: Crons + Sync + HTTP

**Prompt:**

```
Read docs/PRD.md (sections 3.3, 5.2, 7.2, 8.3). Check .claude/skills/
for Convex cron and HTTP action patterns.

Build the cron schedule, manual sync, and Hono HTTP router.

1. convex/crons.ts:
   - Poll GitHub PRs every 15 seconds: internal.github.pollPRs
   - Poll GitHub notifications every 15 seconds: internal.github.pollNotifications
   - Poll Vercel deployments every 15 seconds: internal.vercel.pollDeployments
   Use cronJobs().interval() syntax.

2. convex/sync.ts:
   - syncNow (public action): takes sessionToken, resolves to userId
     via internal.auth.resolveSession, runs all three per-user pollers
     in parallel via Promise.all.

3. convex/http.ts — Hono router using convex-helpers/server/hono:
   - POST /webhooks/github: read X-Hub-Signature-256 and X-GitHub-Hook-ID
     headers. Look up registration by hookId. Verify HMAC-SHA256 signature
     against the registration's stored secret. On "ping" event, mark
     registration active. Otherwise call internal.github.handleWebhook.
     Update lastEventAt.
   - POST /webhooks/vercel: read x-vercel-signature header. Query all
     Vercel registrations, find matching HMAC-SHA1 signature. Call
     internal.vercel.handleWebhook. Update lastEventAt.
   - Both return 200 on success, 403 on bad signature, 404 on unknown hook.

4. convex/setup.ts — Webhook registration management:
   - generateWebhookConfig (action, authenticated): generates a random
     secret, stores a webhookRegistrations row with active:false, returns
     the webhook URL + secret + copy-paste instructions string for the
     relevant platform (see PRD section 8.2 for the exact message format).
   - markWebhookActive (internal mutation): sets active:true.
   - touchWebhookPing (internal mutation): updates lastEventAt.
   - getRegistrationByHookId (internal query): by provider + externalHookId.
   - getRegistrationsByProvider (internal query): list all by provider.
   - saveVercelWebhookSecret (mutation, authenticated): user pastes back
     the signing secret from Vercel after their admin creates the webhook.

For HMAC verification:
- GitHub: crypto.createHmac('sha256', secret).update(body).digest('hex'),
  compare with signature after stripping "sha256=" prefix
- Vercel: crypto.createHmac('sha1', secret).update(body).digest('hex')
```

**Verify:** Crons should appear in Schedules tab and start firing. Test
webhook endpoints with curl. Check the setup action generates the
correct instruction text.

---

## Phase 4: Electron Shell

This is where you leave pure Convex and build the desktop app. At this
point the entire backend works — you've verified it from the dashboard.

**Prompt:**

```
Read docs/PRD.md (sections 7.1 through 7.5).

Build a minimal Electron app that connects to the Convex backend.
This is a thin client — all data logic is in Convex, the Electron
app just renders and fires native notifications.

Use electron-vite or electron-forge with Vite for the build setup.
The renderer uses React.

1. electron/main.ts:
   - Create a single BrowserWindow (1200x800, dark background)
   - On app ready, check safeStorage for a stored session token
   - If found, create a ConvexClient (from "convex/browser"), subscribe
     to api.queries.getUnreadNotifications with the sessionToken, fire
     native Notification() for each new one based on timestamp
   - IPC handlers: store-session, get-session, clear-session (all using
     safeStorage to encrypt the session token at rest)

2. renderer/main.tsx:
   - ConvexProvider wrapping the app
   - SessionProvider context: reads sessionToken from main process via
     IPC on mount, provides it to children via React context

3. renderer/pages/OnboardingFlow.tsx:
   - Step 1: "Sign in with GitHub" button
     - Calls useAction(api.auth.startDeviceFlow)
     - Shows the user code in large monospace text + copy button
     - Opens verification URL in default browser
     - Polls useAction(api.auth.pollDeviceFlow) every {interval} ms
     - On success, stores sessionToken via IPC to main process
   - Step 2: "Connect Vercel"
     - Text input to paste Vercel PAT
     - Link to vercel.com/account/tokens (opens in browser)
     - Calls useAction(api.auth.connectVercel)
     - On success, shows project multi-select checkboxes
     - Calls useMutation(api.auth.saveVercelSettings) with selections
     - "Done" button → navigate to Dashboard

4. renderer/pages/Dashboard.tsx:
   - Uses useManualSync hook (focus + R key triggers api.sync.syncNow)
   - Three sections side by side or stacked:
     - PreviewSection: deployment cards from useQuery(api.queries.getDeployments)
     - KitchenSection: PR list from useQuery(api.queries.getMyPRs)
     - NotificationPanel: feed from useQuery(api.queries.getNotifications)
   - Small spinning RefreshCw icon in header during sync
   - All useQuery calls pass { sessionToken } from SessionProvider context

5. renderer/hooks/useManualSync.ts:
   - Window "focus" event listener → trigger sync
   - "R" keydown listener (skip if target is INPUT/TEXTAREA) → trigger sync
   - 5s debounce via useRef timestamp check
   - Calls useAction(api.sync.syncNow, { sessionToken })
   - Returns { isSyncing } boolean for the header spinner

Use Tailwind CSS for styling. Use shadcn/ui components (install via
npx shadcn@latest init, then add: button, badge, card, input, skeleton,
scroll-area, separator, tooltip). Use lucide-react for icons (RefreshCw,
GitPullRequest, Rocket, Bell, Check, X, ExternalLink).
Dark theme by default.
```

**Verify:** `npm run dev` launches Electron, shows onboarding, completes
GitHub device flow, connects Vercel, renders your live PRs + deploys.

---

## Tips for Claude Code

- **One phase at a time.** Finish and verify each before starting the
  next. Don't dump all four phases at once.
- **Let it read the skills.** The `.claude/skills/` folder has the
  Convex patterns it needs. If it does something wrong (like trying to
  use ctx.db in an action), tell it to re-read the skills.
- **Common Convex mistakes to watch for:**
  - Forgetting `"use node";` at the top of action files that call
    external APIs
  - Trying to use `ctx.db` in an action (must use ctx.runQuery /
    ctx.runMutation)
  - Importing from `convex-helpers` instead of `convex-helpers/server/hono`
  - Making cron handlers public functions instead of internal
  - Using `process.env` in queries/mutations (only works in actions
    with Node runtime)
- **If it gets stuck on Convex specifics**, tell it:
  "Check .claude/skills/ for the correct pattern for [X]"

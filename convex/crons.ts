import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "poll GitHub PRs",
  { seconds: 15 },
  internal.githubActions.pollPRs,
);

// Notifications are generated internally by PR/deployment upserts,
// not mirrored from GitHub's notification API.

crons.interval(
  "poll Vercel deployments",
  { seconds: 15 },
  internal.vercelActions.pollDeployments,
);

export default crons;

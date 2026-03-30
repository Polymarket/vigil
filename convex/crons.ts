import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "poll GitHub PRs",
  { seconds: 15 },
  internal.githubActions.pollPRs,
);

crons.interval(
  "poll GitHub notifications",
  { seconds: 15 },
  internal.githubActions.pollNotifications,
);

crons.interval(
  "poll Vercel deployments",
  { seconds: 15 },
  internal.vercelActions.pollDeployments,
);

export default crons;

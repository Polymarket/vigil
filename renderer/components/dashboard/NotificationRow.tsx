import { CentralIcon } from "@central-icons-react/all";
import { ActionButton } from "./ActionButton";
import { PRReference, type PRStatus } from "./PRReference";
import { relativeTime } from "../../lib/timeFormat";

interface NotificationData {
  _id: string;
  type: string;
  title: string;
  body: string;
  read: boolean;
  timestamp: number;
  prNumber?: number;
  prBranch?: string;
  prRepo?: string;
  deploymentUrl?: string;
  actorName?: string;
  actorAvatarUrl?: string;
}

const isDeployType = (type: string) =>
  type.startsWith("DEPLOY_") || type === "PROD_DEPLOYED";

function getPRStatus(type: string): PRStatus {
  if (type === "PR_MERGED" || type === "PROD_DEPLOYED") return "merged";
  if (type === "DEPLOY_FAILED") return "failing";
  return "open";
}

function buildGraphiteUrl(repo: string, prNumber: number, title: string) {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `https://app.graphite.com/github/pr/${repo}/${prNumber}/${slug}`;
}

function getActionButtons(n: NotificationData) {
  const buttons: { label: string; href?: string }[] = [];
  const graphiteUrl = n.prNumber && n.prRepo
    ? buildGraphiteUrl(n.prRepo, n.prNumber, n.title)
    : undefined;

  switch (n.type) {
    case "DEPLOY_READY":
    case "DEPLOY_STARTED":
      if (n.deploymentUrl) buttons.push({ label: "View deployment", href: `https://${n.deploymentUrl}` });
      if (n.deploymentUrl) buttons.push({ label: "Open Vercel", href: `https://${n.deploymentUrl}` });
      if (graphiteUrl) buttons.push({ label: "Open in Graphite", href: graphiteUrl });
      break;
    case "DEPLOY_FAILED":
      if (n.deploymentUrl) buttons.push({ label: "View logs", href: `https://${n.deploymentUrl}` });
      if (n.deploymentUrl) buttons.push({ label: "Open Vercel", href: `https://${n.deploymentUrl}` });
      break;
    case "PROD_DEPLOYED":
      if (n.deploymentUrl) buttons.push({ label: "View production", href: `https://${n.deploymentUrl}` });
      if (n.deploymentUrl) buttons.push({ label: "Open Vercel", href: `https://${n.deploymentUrl}` });
      break;
    case "PR_APPROVED":
    case "PR_CHANGES_REQ":
      if (graphiteUrl) buttons.push({ label: "Open in Graphite", href: graphiteUrl });
      if (n.deploymentUrl) buttons.push({ label: "View deployment", href: `https://${n.deploymentUrl}` });
      break;
    case "PR_MERGED":
      if (graphiteUrl) buttons.push({ label: "Open in Graphite", href: graphiteUrl });
      if (n.deploymentUrl) buttons.push({ label: "View deployment", href: `https://${n.deploymentUrl}` });
      break;
  }

  return buttons;
}

export function NotificationRow({ notification }: { notification: NotificationData }) {
  const isError = notification.type === "DEPLOY_FAILED";
  const isDeploy = isDeployType(notification.type);
  const actions = getActionButtons(notification);

  return (
    <div
      className={`flex items-start justify-between py-2 pl-4 pr-6 ${
        isError
          ? "bg-gradient-to-r from-[rgba(252,39,31,0.1)] to-transparent"
          : ""
      }`}
    >
      {/* Left: icon + content */}
      <div className="flex gap-[10px]">
        {/* Avatar / Icon */}
        {isDeploy ? (
          <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-black">
            <CentralIcon
              join="round"
              fill="outlined"
              radius="1"
              stroke="1.5"
              name="IconVercel"
              size={14}
              className="text-white"
            />
          </div>
        ) : notification.actorAvatarUrl ? (
          <img
            src={notification.actorAvatarUrl}
            alt={notification.actorName || ""}
            className="size-6 shrink-0 rounded-full object-cover"
          />
        ) : (
          <div className="flex size-6 shrink-0 items-center justify-center rounded-full bg-black">
            <CentralIcon
              join="round"
              fill="outlined"
              radius="1"
              stroke="1.5"
              name="IconGithub"
              size={14}
              className="text-white"
            />
          </div>
        )}

        {/* Content */}
        <div className="flex flex-col gap-2">
          {/* Title + PR reference */}
          <div className="flex flex-col">
            <span
              className={`text-body line-clamp-2 ${isError ? "text-status-red" : "text-white"}`}
            >
              {notification.title}
            </span>
            {(notification.prNumber || notification.prBranch) && (
              <div className="flex items-center gap-[6px]">
                {notification.prNumber && (
                  <PRReference
                    prNumber={notification.prNumber}
                    branch=""
                    status={getPRStatus(notification.type)}
                  />
                )}
                {notification.prBranch && (
                  <span className="text-mono truncate text-text-muted">
                    {notification.prBranch}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Action buttons */}
          {actions.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {actions.map((action) => (
                <ActionButton
                  key={action.label}
                  label={action.label}
                  href={action.href}
                  icon="IconArrowUpRight"
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Timestamp */}
      <span className="text-body shrink-0 text-text-timestamp">
        {relativeTime(notification.timestamp)}
      </span>
    </div>
  );
}

export function EarlierDivider() {
  return (
    <div className="flex items-center gap-[10px] px-4 pb-2 pt-4 opacity-40">
      <div className="h-px flex-1 bg-border-card" />
      <span className="text-body-semibold text-white">Earlier</span>
      <div className="h-px flex-1 bg-border-card" />
    </div>
  );
}

import { CentralIcon } from "@central-icons-react/all";
import { PRReference, type PRStatus } from "./PRReference";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../ui/dropdown-menu";

interface PRData {
  _id: string;
  number: number;
  title: string;
  url: string;
  repo: string;
  state: string;
  headRefName: string;
  isDraft: boolean;
  additions: number;
  deletions: number;
  mergeable?: string;
  reviewDecision?: string;
  checksState?: string;
  authorLogin?: string;
  reviews: { author: string; state: string; submittedAt: string }[];
}

function DiffStats({ additions, deletions }: { additions: number; deletions: number }) {
  return (
    <>
      <span className="text-label text-diff-add">+{additions}</span>
      <span className="text-label text-diff-del">-{deletions}</span>
    </>
  );
}

export function PRCard({ pr }: { pr: PRData }) {
  const prStatus: PRStatus =
    pr.state === "MERGED"
      ? "merged"
      : pr.state === "CLOSED"
        ? "closed"
        : pr.isDraft
          ? "draft"
          : pr.mergeable === "CONFLICTING"
            ? "conflict"
            : pr.checksState === "FAILURE" || pr.reviewDecision === "CHANGES_REQUESTED"
              ? "failing"
              : "open";

  const slug = pr.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const graphiteUrl = `https://app.graphite.com/github/pr/${pr.repo}/${pr.number}/${slug}`;
  const githubUrl = `https://github.com/${pr.repo}/pull/${pr.number}`;

  return (
    <div className="flex items-center justify-between gap-4 overflow-clip rounded-[12px] border-[0.5px] border-border-card bg-surface p-4">
      {/* Left: PR info */}
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-center gap-2">
          <PRReference prNumber={pr.number} branch="" status={prStatus} />
          <DiffStats additions={pr.additions} deletions={pr.deletions} />
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-title line-clamp-2 text-white">{pr.title}</span>
          <span className="text-mono truncate text-text-muted">{pr.headRefName}</span>
        </div>
      </div>

      {/* Right: actions + comment count */}
      <div className="flex shrink-0 flex-col items-end justify-end gap-[6px]">
        <DropdownMenu>
          <div className="relative flex items-center rounded-[6px] border-[0.5px] border-border-btn">
            {/* Background fill */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-[6px] bg-surface-dark"
            />
            {/* Label segment — opens Graphite directly */}
            <span
              onClick={() => window.electronAPI?.openExternal(graphiteUrl)}
              className="text-label relative cursor-pointer whitespace-nowrap rounded-l-[6px] py-[6px] pl-[10px] pr-[8px] text-text-btn transition-colors hover:bg-white/[0.06]"
            >
              Open in Graphite
            </span>
            {/* Divider */}
            <div className="relative self-stretch border-l-[0.5px] border-border-btn" />
            {/* Chevron segment — opens dropdown */}
            <DropdownMenuTrigger asChild>
              <div className="relative flex cursor-pointer items-center rounded-r-[6px] px-1 py-[6px] transition-colors hover:bg-white/[0.06]">
                <CentralIcon
                  join="round"
                  fill="outlined"
                  radius="1"
                  stroke="1.5"
                  name="IconChevronDownSmall"
                  size={16}
                  className="text-text-btn"
                />
              </div>
            </DropdownMenuTrigger>
            {/* Inset shadow */}
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0px_1px_3px_0px_rgba(0,0,0,0.25)] pointer-events-none"
            />
          </div>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => window.electronAPI?.openExternal(graphiteUrl)}
            >
              <CentralIcon
                join="round"
                fill="outlined"
                radius="1"
                stroke="1.5"
                name="IconForkCode"
                size={14}
                className="text-text-btn"
              />
              <span className="text-label whitespace-nowrap">Open in Graphite</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => window.electronAPI?.openExternal(githubUrl)}
            >
              <CentralIcon
                join="round"
                fill="outlined"
                radius="1"
                stroke="1.5"
                name="IconGithub"
                size={14}
                className="text-text-btn"
              />
              <span className="text-label whitespace-nowrap">Open in GitHub</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <div className="flex items-center gap-1 pr-[6px]">
          <CentralIcon
            join="round"
            fill="outlined"
            radius="1"
            stroke="1.5"
            name="IconCursor"
            size={12}
            className="text-text-btn"
          />
          <span className="text-label text-text-btn">{pr.reviews.length}</span>
        </div>
      </div>
    </div>
  );
}

import { CentralIcon, type CentralIconProps } from "@central-icons-react/all";

type PRStatus = "open" | "draft" | "merged" | "closed" | "conflict" | "failing";

const statusStyles: Record<PRStatus, { color: string; icon: CentralIconProps["name"] }> = {
  open: { color: "text-pr-cyan", icon: "IconPullRequest" },
  draft: { color: "text-pr-gray", icon: "IconDraft" },
  merged: { color: "text-pr-purple", icon: "IconMerged" },
  closed: { color: "text-pr-gray", icon: "IconPullRequestClosedSimple" },
  conflict: { color: "text-pr-red", icon: "IconMergeConflict" },
  failing: { color: "text-pr-red", icon: "IconPullRequest" },
};

interface PRReferenceProps {
  prNumber: number;
  branch: string;
  status: PRStatus;
}

export function PRReference({ prNumber, branch, status }: PRReferenceProps) {
  const { color, icon } = statusStyles[status];

  return (
    <div className="flex items-center gap-[6px]">
      <div className="flex items-center justify-center gap-1 overflow-clip">
        <CentralIcon
          join="round"
          fill="outlined"
          radius="1"
          stroke="1.5"
          name={icon}
          size={16}
          className={color}
        />
        <span className={`text-label ${color}`}>#{prNumber}</span>
      </div>
      {branch && <span className="text-mono text-text-muted">{branch}</span>}
    </div>
  );
}

export type { PRStatus };

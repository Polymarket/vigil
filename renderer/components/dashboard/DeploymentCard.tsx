import { useEffect, useState } from "react";
import { CentralIcon } from "@central-icons-react/all";
import { relativeTime, formatDuration } from "../../lib/timeFormat";

interface DeploymentData {
	_id: string;
	vercelId: string;
	url: string;
	teamSlug?: string;
	state: string;
	target?: string;
	projectName: string;
	createdAt: number;
	readyAt?: number;
	meta: {
		githubCommitRef?: string;
		githubCommitSha?: string;
		githubCommitMessage?: string;
		githubOrg?: string;
		githubRepo?: string;
	};
}

function StatusLine({ deployment }: { deployment: DeploymentData }) {
	const [, setTick] = useState(0);

	// Live-update the timer for BUILDING state
	useEffect(() => {
		if (deployment.state !== "BUILDING") return;
		const id = setInterval(() => setTick((t) => t + 1), 1000);
		return () => clearInterval(id);
	}, [deployment.state]);

	switch (deployment.state) {
		case "BUILDING":
		case "INITIALIZING":
		case "QUEUED":
			return (
				<div className="flex items-center gap-1">
					<span className="text-label text-status-amber">Deploying</span>
					<span className="text-mono-sm text-status-amber-dim">
						{formatDuration(deployment.createdAt)}
					</span>
				</div>
			);
		case "READY":
			return (
				<span className="text-label text-status-cyan">
					Succeeded in{" "}
					{formatDuration(deployment.createdAt, deployment.readyAt)}
				</span>
			);
		case "ERROR":
			return <span className="text-label text-status-red">Failed</span>;
		case "CANCELED":
			return <span className="text-label text-text-muted">Canceled</span>;
		default:
			return (
				<span className="text-label text-text-muted">{deployment.state}</span>
			);
	}
}

export function DeploymentCard({ deployment }: { deployment: DeploymentData }) {
	const isBuilding =
		deployment.state === "BUILDING" ||
		deployment.state === "INITIALIZING" ||
		deployment.state === "QUEUED";

	const previewUrl = `https://${deployment.url}`;
	const vercelDashboardUrl = `https://vercel.com/${deployment.teamSlug ?? deployment.meta.githubOrg ?? "_"}/${deployment.projectName}/${deployment.vercelId}`;
	const branchUrl =
		deployment.meta.githubOrg &&
		deployment.meta.githubRepo &&
		deployment.meta.githubCommitRef
			? `https://github.com/${deployment.meta.githubOrg}/${deployment.meta.githubRepo}/tree/${deployment.meta.githubCommitRef}`
			: undefined;

	return (
		<div className="flex w-[calc(25%-9px)] shrink-0 flex-col overflow-clip rounded-[12px] border-[0.5px] border-border-card bg-surface">
			{/* Top: status + commit info — clicks open the preview */}
			<div
				onClick={() => window.electronAPI?.openExternal(previewUrl)}
				className={`flex cursor-pointer flex-col gap-[10px] rounded-t-[12px] overflow-clip p-4 border-[0.5px] border-border-card transition-colors hover:bg-white/[0.02]`}
				style={
					isBuilding
						? {
								backgroundImage:
									"radial-gradient(ellipse at bottom center, rgba(189,151,0,0.05) 0%, transparent 60%)",
							}
						: undefined
				}
			>
				<StatusLine deployment={deployment} />
				<div className="flex flex-col whitespace-nowrap">
					<span className="text-title truncate text-white">
						{deployment.meta.githubCommitMessage || deployment.projectName}
					</span>
					<div className="flex items-center text-text-muted">
						<span className="text-mono truncate">
							{deployment.meta.githubCommitRef || deployment.projectName}
						</span>
						<span className="text-label ml-[18px] list-item list-disc whitespace-nowrap">
							{relativeTime(deployment.createdAt)}
						</span>
					</div>
				</div>
			</div>

			{/* Bottom: action bar */}
			<div className="flex">
				<button
					onClick={() => window.electronAPI?.openExternal(vercelDashboardUrl)}
					className="flex flex-1 cursor-pointer items-center justify-center gap-1 border-b-[0.5px] border-r-[0.5px] border-border-card px-4 py-[10px] transition-colors hover:bg-surface-dark"
				>
					<CentralIcon
						join="round"
						fill="outlined"
						radius="1"
						stroke="1.5"
						name="IconVercel"
						size={14}
						className="text-text-secondary"
					/>
					<span className="text-label whitespace-nowrap text-text-secondary">
						Open deployment
					</span>
				</button>
				<button
					onClick={() =>
						branchUrl && window.electronAPI?.openExternal(branchUrl)
					}
					className="flex flex-1 cursor-pointer items-center justify-center gap-1 border-b-[0.5px] border-r-[0.5px] border-border-card px-4 py-[10px] transition-colors hover:bg-surface-dark"
				>
					<CentralIcon
						join="round"
						fill="outlined"
						radius="1"
						stroke="1.5"
						name="IconGithub"
						size={14}
						className="text-text-secondary"
					/>
					<span className="text-label whitespace-nowrap text-text-secondary">
						View branch
					</span>
				</button>
			</div>
		</div>
	);
}

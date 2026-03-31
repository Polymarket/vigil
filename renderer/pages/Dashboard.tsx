import { useState, useMemo, Component } from "react";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useSession } from "../context/SessionContext";
import { useManualSync } from "../hooks/useManualSync";
import { Skeleton } from "../components/ui/skeleton";
import { ScrollArea } from "../components/ui/scroll-area";
import { TooltipProvider } from "../components/ui/tooltip";

import { SectionTitle } from "../components/dashboard/SectionTitle";
import { DeploymentCard } from "../components/dashboard/DeploymentCard";
import { PRCard } from "../components/dashboard/PRCard";
import {
  NotificationRow,
  EarlierDivider,
} from "../components/dashboard/NotificationRow";
import {
  FilterTabs,
  type KitchenTab,
} from "../components/dashboard/FilterTabs";
import { Footer } from "../components/Footer";
import { SettingsOverlay } from "./SettingsOverlay";
import { useCurrentUser } from "../hooks/useCurrentUser";

export function Dashboard() {
  const { sessionToken } = useSession();
  const [showSettings, setShowSettings] = useState(false);
  const { isSyncing } = useManualSync();

  if (!sessionToken) return null;

  if (showSettings) {
    return <SettingsOverlay onClose={() => setShowSettings(false)} />;
  }

  return (
    <TooltipProvider>
      <div className="flex h-screen flex-col overflow-hidden bg-page">
        {/* Drag region — only this bar is draggable */}
        <div data-drag-region className="h-3 w-full shrink-0" />

        <div className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col overflow-hidden px-12 pt-9 pb-0">
          <ErrorBoundary name="Preview">
            <PreviewSection />
          </ErrorBoundary>
          <div className="h-8" />
          <div className="flex min-h-0 flex-1 gap-3">
            <ErrorBoundary name="Kitchen">
              <KitchenSection />
            </ErrorBoundary>
            <ErrorBoundary name="Notifications">
              <NotificationPanel />
            </ErrorBoundary>
          </div>
        </div>
        <Footer onSettingsClick={() => setShowSettings(true)} isSyncing={isSyncing} />
      </div>
    </TooltipProvider>
  );
}

/* ─── Error Boundary ───────────────────────────────────────── */

import type { ReactNode, ErrorInfo } from "react";

class ErrorBoundary extends Component<
  { children: ReactNode; name: string },
  { error: Error | null }
> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.name}] Render error:`, error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="rounded-[12px] border border-status-red bg-surface p-4">
          <p className="text-label text-status-red">
            Error in {this.props.name}: {this.state.error.message}
          </p>
        </div>
      );
    }
    return this.props.children;
  }
}

/* ─── Preview ──────────────────────────────────────────────── */

function PreviewSection() {
  const { sessionToken } = useSession();
  const profile = useCurrentUser();
  const deployments = useQuery(
    api.queries.getDeployments,
    sessionToken ? { sessionToken } : "skip",
  );

  const vercelUrl = profile?.vercelTeamSlug
    ? `https://vercel.com/${profile.vercelTeamSlug}/~/deployments`
    : profile?.vercelConnected
      ? "https://vercel.com/dashboard"
      : undefined;

  return (
    <section className="flex shrink-0 flex-col gap-3">
      <SectionTitle href={vercelUrl}>Preview</SectionTitle>
      <ScrollArea orientation="horizontal">
        <div className="flex gap-3">
          {deployments === undefined ? (
            Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-[135px] w-[25%] shrink-0 rounded-[12px]" />
            ))
          ) : deployments.length === 0 ? (
            <p className="text-body py-8 text-text-muted">No deployments yet</p>
          ) : (
            deployments.map((d) => (
              <DeploymentCard key={d._id} deployment={d} />
            ))
          )}
        </div>
      </ScrollArea>
    </section>
  );
}

/* ─── Kitchen ──────────────────────────────────────────────── */

function KitchenSection() {
  const { sessionToken } = useSession();
  const profile = useCurrentUser();

  const [activeTab, setActiveTab] = useState<KitchenTab>("open");

  const openPRs = useQuery(
    api.queries.getMyPRs,
    sessionToken ? { sessionToken } : "skip",
  );
  const closedPRs = useQuery(
    api.queries.getClosedPRs,
    sessionToken ? { sessionToken } : "skip",
  );
  const counts = useQuery(
    api.queries.getMyPRCounts,
    sessionToken ? { sessionToken } : "skip",
  );

  const filteredPRs = useMemo(() => {
    if (activeTab === "closed") return closedPRs;
    if (!openPRs) return undefined;
    if (activeTab === "drafts") return openPRs.filter((pr) => pr.isDraft);
    return openPRs.filter((pr) => !pr.isDraft);
  }, [activeTab, openPRs, closedPRs]);

  const githubOrg = profile?.settings?.githubOrg;
  const githubPrsUrl = githubOrg
    ? `https://github.com/pulls?q=is%3Aopen+is%3Apr+org%3A${githubOrg}`
    : "https://github.com/pulls";

  return (
    <section className="flex flex-1 flex-col gap-3 min-w-0 min-h-0">
      <div className="flex shrink-0 items-center gap-3">
        <SectionTitle href={githubPrsUrl}>Kitchen</SectionTitle>
        <FilterTabs
          activeTab={activeTab}
          onTabChange={setActiveTab}
          counts={counts ?? { open: 0, drafts: 0, closed: 0 }}
        />
      </div>
      <ScrollArea className="h-[500px]">
        <div className="flex flex-col gap-3">
          {filteredPRs === undefined ? (
            Array.from({ length: 3 }).map((_, i) => (
              <Skeleton key={i} className="h-[91px] w-full rounded-[12px]" />
            ))
          ) : filteredPRs.length === 0 ? (
            <p className="text-body py-8 text-text-muted">No PRs</p>
          ) : (
            filteredPRs.map((pr) => <PRCard key={pr._id} pr={pr} />)
          )}
        </div>
      </ScrollArea>
    </section>
  );
}

/* ─── Notifications ────────────────────────────────────────── */

function NotificationPanel() {
  const { sessionToken } = useSession();
  const notifications = useQuery(
    api.queries.getNotifications,
    sessionToken ? { sessionToken } : "skip",
  );

  const { recent, earlier } = useMemo(() => {
    if (!notifications) return { recent: [], earlier: [] };
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const cutoff = todayStart.getTime();
    return {
      recent: notifications.filter((n) => n.timestamp >= cutoff),
      earlier: notifications.filter((n) => n.timestamp < cutoff),
    };
  }, [notifications]);

  return (
    <section className="flex flex-1 flex-col gap-3 min-w-0 min-h-0">
      <div className="shrink-0"><SectionTitle>Notifications</SectionTitle></div>
      <div className="overflow-hidden rounded-[12px] border-[0.5px] border-border-card bg-surface-dark py-2 h-[500px]">
        <ScrollArea className="h-full">
          {notifications === undefined ? (
            <div className="flex flex-col gap-2 p-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-[80px] w-full rounded-lg" />
              ))}
            </div>
          ) : notifications.length === 0 ? (
            <p className="text-body py-8 text-center text-text-muted">
              No notifications
            </p>
          ) : (
            <>
              {recent.map((n) => (
                <NotificationRow key={n._id} notification={n} />
              ))}
              {earlier.length > 0 && (
                <>
                  <EarlierDivider />
                  {earlier.map((n) => (
                    <NotificationRow key={n._id} notification={n} />
                  ))}
                </>
              )}
            </>
          )}
        </ScrollArea>
      </div>
    </section>
  );
}

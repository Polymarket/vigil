import { useState, useEffect } from "react";
import { useQuery, useAction, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useSession } from "../context/SessionContext";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { Separator } from "../components/ui/separator";
import { CentralIcon, type CentralIconProps } from "@central-icons-react/all";

export function SettingsOverlay({ onClose }: { onClose: () => void }) {
  const { sessionToken, clearSession } = useSession();

  const profile = useQuery(
    api.queries.getUserProfile,
    sessionToken ? { sessionToken } : "skip",
  );

  // Close on Escape
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  if (!sessionToken) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-page">
      {/* Header */}
      <div className="mx-auto flex w-full max-w-[1200px] items-center justify-between py-12">
        <h1 className="text-heading text-text-title">Settings</h1>
        <button
          onClick={onClose}
          className="flex items-center gap-1 text-text-muted transition-colors hover:text-text-title"
        >
          <CentralIcon
            join="round"
            fill="outlined"
            radius="1"
            stroke="1.5"
            name="IconCrossSmall"
            size={20}
          />
          <span className="text-body">Close</span>
        </button>
      </div>

      {/* Content */}
      <div className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-8 overflow-y-auto pb-12">
        {/* GitHub Section */}
        <SettingsSection title="GitHub" icon="IconGithub">
          {profile ? (
            <div className="flex items-center gap-4">
              {profile.avatarUrl && (
                <img
                  src={profile.avatarUrl}
                  alt={profile.githubLogin}
                  className="size-10 rounded-full"
                />
              )}
              <div className="flex flex-col">
                <span className="text-title text-white">{profile.name}</span>
                <span className="text-mono text-text-muted">
                  @{profile.githubLogin}
                </span>
              </div>
              <span className="text-label ml-auto text-diff-add">
                Connected
              </span>
            </div>
          ) : (
            <div className="h-10 w-48 animate-pulse rounded bg-surface" />
          )}

          {profile && (
            <>
              <Separator className="bg-border-card" />
              <GitHubOrgSetting
                currentOrg={profile.settings?.githubOrg}
                sessionToken={sessionToken}
              />
            </>
          )}
        </SettingsSection>

        {/* Vercel Section */}
        <SettingsSection title="Vercel" icon="IconRocket">
          {profile ? (
            profile.vercelConnected ? (
              <VercelConnected
                username={profile.vercelUsername}
                projectIds={profile.settings?.vercelProjectIds ?? []}
                sessionToken={sessionToken}
              />
            ) : (
              <VercelConnect sessionToken={sessionToken} />
            )
          ) : (
            <div className="h-10 w-48 animate-pulse rounded bg-surface" />
          )}
        </SettingsSection>

        {/* Deployment Project Visibility */}
        {profile?.vercelConnected && (
          <SettingsSection title="Visible Projects" icon="IconEyeOpen">
            <DeploymentProjectChips sessionToken={sessionToken} />
          </SettingsSection>
        )}

        {/* Notification Preferences */}
        {profile?.settings && (
          <SettingsSection title="Notifications" icon="IconBell">
            <NotificationSettings
              settings={profile.settings}
              sessionToken={sessionToken}
            />
          </SettingsSection>
        )}

        {/* Account Section */}
        <SettingsSection title="Account" icon="IconUser">
          <div className="flex items-center justify-between">
            <div className="flex flex-col gap-1">
              <span className="text-body text-white">Sign out</span>
              <span className="text-label text-text-muted">
                Clear your session and return to the sign-in screen.
              </span>
            </div>
            <Button
              variant="destructive"
              onClick={async () => {
                await clearSession();
                onClose();
              }}
              className="shrink-0"
            >
              Sign out
            </Button>
          </div>
        </SettingsSection>
      </div>
    </div>
  );
}

/* ─── Shared layout ─────────────────────────────────────── */

function SettingsSection({
  title,
  icon,
  children,
}: {
  title: string;
  icon: CentralIconProps["name"];
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4 rounded-[12px] border-[0.5px] border-border-card bg-surface p-6">
      <div className="flex items-center gap-2">
        <CentralIcon
          join="round"
          fill="outlined"
          radius="1"
          stroke="1.5"
          name={icon}
          size={20}
          className="text-text-muted"
        />
        <h2 className="text-title text-text-title">{title}</h2>
      </div>
      <Separator className="bg-border-card" />
      {children}
    </section>
  );
}

/* ─── GitHub Org Setting ────────────────────────────────── */

function GitHubOrgSetting({
  currentOrg,
  sessionToken,
}: {
  currentOrg?: string;
  sessionToken: string;
}) {
  const saveOrg = useMutation(api.auth.saveGithubOrg);
  const [org, setOrg] = useState(currentOrg ?? "");
  const [saved, setSaved] = useState(false);

  const handleSave = async () => {
    await saveOrg({
      sessionToken,
      githubOrg: org.trim() || undefined,
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="text-label text-text-timestamp">
        GitHub Organization (filter PRs to this org)
      </label>
      <div className="flex gap-2">
        <Input
          value={org}
          onChange={(e) => setOrg(e.target.value)}
          placeholder="e.g. my-company"
          className="max-w-xs"
          onKeyDown={(e) => e.key === "Enter" && handleSave()}
        />
        <Button variant="secondary" onClick={handleSave}>
          {saved ? "Saved" : "Save"}
        </Button>
      </div>
    </div>
  );
}

/* ─── Vercel Connected ──────────────────────────────────── */

function VercelConnected({
  username,
  projectIds,
  sessionToken,
}: {
  username: string | null;
  projectIds: string[];
  sessionToken: string;
}) {
  const disconnect = useMutation(api.auth.disconnectVercel);
  const connectVercel = useAction(api.authActions.connectVercel);
  const saveSettings = useMutation(api.auth.saveVercelSettings);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [projects, setProjects] = useState<
    Array<{ id?: string; name?: string }>
  >([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    new Set(projectIds),
  );
  const [showProjects, setShowProjects] = useState(false);

  const handleRefreshProjects = async () => {
    // Need user to re-enter token to refresh project list
    setShowProjects(true);
  };

  const toggleProject = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveProjects = async () => {
    await saveSettings({
      sessionToken,
      vercelProjectIds: [...selectedIds],
    });
    setShowProjects(false);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <span className="text-title text-white">
            {username ?? "Connected"}
          </span>
          <span className="text-label text-diff-add">Connected</span>
        </div>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={handleRefreshProjects}>
            Manage projects
          </Button>
          <Button
            variant="destructive"
            onClick={() => disconnect({ sessionToken })}
          >
            Disconnect
          </Button>
        </div>
      </div>

      {projectIds.length > 0 && !showProjects && (
        <div className="flex flex-col gap-1">
          <span className="text-label text-text-timestamp">
            Tracking {projectIds.length} project
            {projectIds.length !== 1 ? "s" : ""}
          </span>
        </div>
      )}

      {showProjects && (
        <ReconnectVercel
          sessionToken={sessionToken}
          currentIds={selectedIds}
          onSave={handleSaveProjects}
          onCancel={() => setShowProjects(false)}
        />
      )}
    </div>
  );
}

/* ─── Vercel Connect (not connected yet) ────────────────── */

function VercelConnect({ sessionToken }: { sessionToken: string }) {
  const connectVercel = useAction(api.authActions.connectVercel);
  const saveSettings = useMutation(api.auth.saveVercelSettings);
  const [token, setToken] = useState("");
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teams, setTeams] = useState<Array<{ id?: string; name?: string; slug?: string }>>([]);
  const [projects, setProjects] = useState<
    Array<{ id?: string; name?: string }>
  >([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const handleConnect = async (teamId?: string, teamSlug?: string) => {
    if (!token.trim()) return;
    setIsConnecting(true);
    setError(null);
    try {
      const result = await connectVercel({
        sessionToken,
        vercelToken: token.trim(),
        teamId,
        teamSlug,
      });
      if (result.needsTeamSelection && result.teams.length > 0) {
        setTeams(result.teams);
      } else {
        setProjects(result.projects);
        const allIds = new Set(
          result.projects
            .map((p) => p.id)
            .filter((id): id is string => !!id),
        );
        setSelectedIds(allIds);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to connect Vercel");
    } finally {
      setIsConnecting(false);
    }
  };

  const toggleProject = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleDone = async () => {
    await saveSettings({
      sessionToken,
      vercelProjectIds: [...selectedIds],
    });
  };

  // Step 1: Enter token
  if (projects.length === 0 && teams.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label className="text-label text-text-timestamp">
            Vercel Personal Access Token
          </label>
          <div className="flex gap-2">
            <Input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Paste your Vercel token..."
              className="max-w-sm"
              onKeyDown={(e) => e.key === "Enter" && handleConnect()}
            />
            <Button
              onClick={() => handleConnect()}
              disabled={isConnecting || !token.trim()}
            >
              {isConnecting ? "Connecting..." : "Connect"}
            </Button>
          </div>
          <button
            onClick={() =>
              window.electronAPI.openExternal(
                "https://vercel.com/account/tokens",
              )
            }
            className="text-label text-status-cyan hover:underline"
          >
            Create a token at vercel.com/account/tokens
          </button>
        </div>
        {error && <p className="text-label text-status-red">{error}</p>}
      </div>
    );
  }

  // Step 2: Select team
  if (teams.length > 0 && projects.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <span className="text-label text-text-timestamp">
          Select a team to connect:
        </span>
        <div className="flex flex-col gap-1">
          {teams.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setTeams([]);
                handleConnect(t.id, t.slug);
              }}
              className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-body text-white hover:bg-surface-dark"
            >
              {t.name ?? t.id}
            </button>
          ))}
        </div>
        {error && <p className="text-label text-status-red">{error}</p>}
      </div>
    );
  }

  // Step 3: Select projects
  return (
    <div className="flex flex-col gap-3">
      <span className="text-label text-text-timestamp">
        Select projects to track:
      </span>
      <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
        {projects.map((p) => (
          <label
            key={p.id}
            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-surface-dark"
          >
            <input
              type="checkbox"
              checked={selectedIds.has(p.id ?? "")}
              onChange={() => p.id && toggleProject(p.id)}
              className="rounded border-border-card"
            />
            <span className="text-body text-white">
              {p.name ?? p.id}
            </span>
          </label>
        ))}
      </div>
      <Button onClick={handleDone} className="self-start">
        Save project selection
      </Button>
    </div>
  );
}

/* ─── Reconnect Vercel (to refresh project list) ────────── */

function ReconnectVercel({
  sessionToken,
  currentIds,
  onSave,
  onCancel,
}: {
  sessionToken: string;
  currentIds: Set<string>;
  onSave: () => void;
  onCancel: () => void;
}) {
  const connectVercel = useAction(api.authActions.connectVercel);
  const saveSettings = useMutation(api.auth.saveVercelSettings);
  const [token, setToken] = useState("");
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [teams, setTeams] = useState<Array<{ id?: string; name?: string; slug?: string }>>([]);
  const [projects, setProjects] = useState<
    Array<{ id?: string; name?: string }>
  >([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(currentIds);

  const handleRefresh = async (teamId?: string, teamSlug?: string) => {
    if (!token.trim()) return;
    setIsConnecting(true);
    setError(null);
    try {
      const result = await connectVercel({
        sessionToken,
        vercelToken: token.trim(),
        teamId,
        teamSlug,
      });
      if (result.needsTeamSelection && result.teams.length > 0) {
        setTeams(result.teams);
      } else {
        setProjects(result.projects);
        const newIds = new Set(currentIds);
        for (const p of result.projects) {
          if (p.id && !newIds.has(p.id)) {
            newIds.add(p.id);
          }
        }
        setSelectedIds(newIds);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to refresh projects");
    } finally {
      setIsConnecting(false);
    }
  };

  const toggleProject = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSave = async () => {
    await saveSettings({
      sessionToken,
      vercelProjectIds: [...selectedIds],
    });
    onSave();
  };

  return (
    <div className="flex flex-col gap-3 rounded-lg border-[0.5px] border-border-card bg-surface-dark p-4">
      {teams.length > 0 && projects.length === 0 ? (
        <>
          <span className="text-label text-text-timestamp">
            Select a team:
          </span>
          <div className="flex flex-col gap-1">
            {teams.map((t) => (
              <button
                key={t.id}
                onClick={() => {
                  setTeams([]);
                  handleRefresh(t.id, t.slug);
                }}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-body text-white hover:bg-page"
              >
                {t.name ?? t.id}
              </button>
            ))}
          </div>
          {error && <p className="text-label text-status-red">{error}</p>}
        </>
      ) : projects.length === 0 ? (
        <>
          <span className="text-label text-text-timestamp">
            Re-enter your Vercel token to refresh the project list
          </span>
          <div className="flex gap-2">
            <Input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Vercel token..."
              className="max-w-sm"
              onKeyDown={(e) => e.key === "Enter" && handleRefresh()}
            />
            <Button
              onClick={() => handleRefresh()}
              disabled={isConnecting || !token.trim()}
              variant="secondary"
            >
              {isConnecting ? "Loading..." : "Load projects"}
            </Button>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
          {error && <p className="text-label text-status-red">{error}</p>}
        </>
      ) : (
        <>
          <span className="text-label text-text-timestamp">
            Select projects to track:
          </span>
          <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
            {projects.map((p) => (
              <label
                key={p.id}
                className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-page"
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(p.id ?? "")}
                  onChange={() => p.id && toggleProject(p.id)}
                  className="rounded border-border-card"
                />
                <span className="text-body text-white">
                  {p.name ?? p.id}
                </span>
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <Button onClick={handleSave}>Save</Button>
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/* ─── Notification Settings ─────────────────────────────── */

function NotificationSettings({
  settings,
  sessionToken,
}: {
  settings: {
    notifyOnPreviewDeploy: boolean;
    notifyOnDeployFail: boolean;
    notifyOnPRReview: boolean;
    notifyOnPRMerge: boolean;
    notifyOnProdDeploy: boolean;
  };
  sessionToken: string;
}) {
  const saveNotifSettings = useMutation(api.auth.saveNotificationSettings);
  const [local, setLocal] = useState(settings);
  const [saved, setSaved] = useState(false);

  const toggle = (key: keyof typeof local) => {
    setLocal((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    await saveNotifSettings({ sessionToken, ...local });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const items: Array<{ key: keyof typeof local; label: string }> = [
    { key: "notifyOnPreviewDeploy", label: "Preview deployments" },
    { key: "notifyOnProdDeploy", label: "Production deployments" },
    { key: "notifyOnDeployFail", label: "Failed deployments" },
    { key: "notifyOnPRReview", label: "PR reviews" },
    { key: "notifyOnPRMerge", label: "PR merges" },
  ];

  return (
    <div className="flex flex-col gap-3">
      {items.map(({ key, label }) => (
        <label
          key={key}
          className="flex cursor-pointer items-center justify-between rounded-md px-2 py-1.5 hover:bg-surface-dark"
        >
          <span className="text-body text-white">{label}</span>
          <input
            type="checkbox"
            checked={local[key]}
            onChange={() => toggle(key)}
            className="rounded border-border-card"
          />
        </label>
      ))}
      <Button variant="secondary" onClick={handleSave} className="self-start">
        {saved ? "Saved" : "Save preferences"}
      </Button>
    </div>
  );
}

/* ─── Deployment Project Chips ──────────────────────────── */

function DeploymentProjectChips({ sessionToken }: { sessionToken: string }) {
  const allProjects = useQuery(
    api.queries.getDeploymentProjects,
    { sessionToken },
  );
  const profile = useQuery(
    api.queries.getUserProfile,
    { sessionToken },
  );
  const saveVisible = useMutation(api.auth.saveVisibleProjects);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [initialized, setInitialized] = useState(false);

  // Sync from profile on load
  useEffect(() => {
    if (profile?.settings?.visibleDeploymentProjects && !initialized) {
      setSelected(new Set(profile.settings.visibleDeploymentProjects));
      setInitialized(true);
    }
  }, [profile, initialized]);

  const toggle = async (name: string) => {
    const next = new Set(selected);
    if (next.has(name)) {
      next.delete(name);
    } else {
      next.add(name);
    }
    setSelected(next);
    await saveVisible({
      sessionToken,
      visibleDeploymentProjects: [...next],
    });
  };

  if (!allProjects) {
    return <div className="h-8 w-48 animate-pulse rounded bg-surface-dark" />;
  }

  if (allProjects.length === 0) {
    return (
      <p className="text-body text-text-muted">
        No deployment projects found yet. Sync to populate.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <span className="text-label text-text-timestamp">
        Select which projects to show in the Preview section.
        {selected.size === 0 && " All projects are shown when none are selected."}
      </span>
      <div className="flex flex-wrap gap-2">
        {allProjects.map((name) => {
          const isActive = selected.has(name);
          return (
            <button
              key={name}
              onClick={() => toggle(name)}
              className={`cursor-pointer rounded-full border-[0.5px] px-3 py-1 text-label transition-colors ${
                isActive
                  ? "border-pr-cyan bg-pr-cyan/10 text-pr-cyan"
                  : "border-border-btn bg-surface-dark text-text-muted hover:text-text-btn"
              }`}
            >
              {name}
            </button>
          );
        })}
      </div>
    </div>
  );
}

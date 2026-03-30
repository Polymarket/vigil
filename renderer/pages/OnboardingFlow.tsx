import { useState, useEffect, useRef } from "react";
import { useAction, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useSession } from "../context/SessionContext";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Badge } from "../components/ui/badge";
import { CentralIcon } from "@central-icons-react/all";

type Step = "github" | "vercel";

interface DeviceFlowState {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  interval: number;
}

export function OnboardingFlow() {
  const [step, setStep] = useState<Step>("github");
  const { setSessionToken } = useSession();

  if (step === "github") {
    return <GitHubStep onSuccess={() => setStep("vercel")} setSessionToken={setSessionToken} />;
  }

  return <VercelStep onDone={() => {}} />;
}

function GitHubStep({
  onSuccess,
  setSessionToken,
}: {
  onSuccess: () => void;
  setSessionToken: (token: string) => Promise<void>;
}) {
  const startFlow = useAction(api.authActions.startDeviceFlow);
  const pollFlow = useAction(api.authActions.pollDeviceFlow);
  const [flowState, setFlowState] = useState<DeviceFlowState | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  // Store callbacks in refs so the polling effect doesn't re-subscribe
  const pollFlowRef = useRef(pollFlow);
  pollFlowRef.current = pollFlow;
  const onSuccessRef = useRef(onSuccess);
  onSuccessRef.current = onSuccess;
  const setSessionTokenRef = useRef(setSessionToken);
  setSessionTokenRef.current = setSessionToken;

  const handleStart = async () => {
    setIsStarting(true);
    setError(null);
    try {
      const result = await startFlow({});
      setFlowState({
        deviceCode: result.deviceCode,
        userCode: result.userCode,
        verificationUri: result.verificationUri,
        interval: result.interval,
      });
      window.electronAPI.openExternal(result.verificationUri);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start auth flow");
    } finally {
      setIsStarting(false);
    }
  };

  // Poll for completion — only re-run when flowState changes
  useEffect(() => {
    if (!flowState) return;

    let cancelled = false;
    let consecutiveErrors = 0;
    let wakeUp: (() => void) | null = null;
    const intervalMs = (flowState.interval || 5) * 1000;

    const sleep = () =>
      new Promise<void>((resolve) => {
        wakeUp = resolve;
        setTimeout(resolve, intervalMs);
      });

    const onFocus = () => wakeUp?.();
    window.addEventListener("focus", onFocus);

    const poll = async () => {
      while (!cancelled) {
        await sleep();
        if (cancelled) break;
        try {
          const result = await pollFlowRef.current({
            deviceCode: flowState.deviceCode,
          });
          if (cancelled) break;
          consecutiveErrors = 0;
          if (result.status === "success") {
            await setSessionTokenRef.current(result.sessionToken);
            onSuccessRef.current();
            return;
          }
        } catch (e) {
          if (cancelled) break;
          consecutiveErrors++;
          console.warn(`Poll attempt failed (${consecutiveErrors}):`, e);
          if (consecutiveErrors >= 5) {
            setError(e instanceof Error ? e.message : "Polling failed");
            return;
          }
        }
      }
    };

    poll();

    return () => {
      cancelled = true;
      window.removeEventListener("focus", onFocus);
    };
  }, [flowState]);

  const copyCode = () => {
    if (flowState) {
      navigator.clipboard.writeText(flowState.userCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="flex h-screen items-center justify-center p-8">
      <Card className="w-full max-w-md border-zinc-800 bg-zinc-950">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-xl">
            <CentralIcon
              join="round"
              fill="outlined"
              radius="1"
              stroke="1.5"
              name="IconGithub"
              size={24}
            />
            Sign in with GitHub
          </CardTitle>
          <CardDescription>
            Connect your GitHub account to track pull requests and notifications.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!flowState ? (
            <div className="space-y-4">
              <Button
                onClick={handleStart}
                disabled={isStarting}
                className="w-full"
              >
                {isStarting ? "Starting..." : "Sign in with GitHub"}
              </Button>
              {error && (
                <p className="text-sm text-red-400">{error}</p>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="space-y-2">
                <p className="text-sm text-zinc-400">
                  Enter this code on GitHub:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 rounded-lg bg-zinc-900 px-4 py-3 text-center font-mono text-2xl tracking-[0.3em] text-zinc-50">
                    {flowState.userCode}
                  </code>
                  <Button
                    variant="outline"
                    size="icon"
                    onClick={copyCode}
                    className="shrink-0"
                  >
                    <CentralIcon
                      join="round"
                      fill="outlined"
                      radius="1"
                      stroke="1.5"
                      name={copied ? "IconCheckmark1" : "IconClipboard"}
                      size={16}
                    />
                  </Button>
                </div>
              </div>

              <div className="flex items-center gap-2 text-sm text-zinc-400">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-zinc-700 border-t-zinc-400" />
                Waiting for authorization...
              </div>

              {error && (
                <p className="text-sm text-red-400">{error}</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function VercelStep({ onDone }: { onDone: () => void }) {
  const { sessionToken } = useSession();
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
    if (!sessionToken || !token.trim()) return;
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
    if (!sessionToken) return;
    await saveSettings({
      sessionToken,
      vercelProjectIds: [...selectedIds],
    });
    onDone();
  };

  return (
    <div className="flex h-screen items-center justify-center p-8">
      <Card className="w-full max-w-md border-zinc-800 bg-zinc-950">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2 text-xl">
              <CentralIcon
                join="round"
                fill="outlined"
                radius="1"
                stroke="1.5"
                name="IconRocket"
                size={24}
              />
              Connect Vercel
            </CardTitle>
            <Badge variant="secondary">Step 2</Badge>
          </div>
          <CardDescription>
            Paste a Vercel personal access token to track deployments.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {teams.length > 0 && projects.length === 0 ? (
            <div className="space-y-4">
              <p className="text-sm text-zinc-400">
                Select a team:
              </p>
              <div className="space-y-1">
                {teams.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => {
                      setTeams([]);
                      handleConnect(t.id, t.slug);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm text-zinc-50 hover:bg-zinc-900"
                  >
                    {t.name ?? t.id}
                  </button>
                ))}
              </div>
              {error && (
                <p className="text-sm text-red-400">{error}</p>
              )}
            </div>
          ) : projects.length === 0 ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Input
                  type="password"
                  placeholder="Paste your Vercel token..."
                  value={token}
                  onChange={(e) => setToken(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleConnect()}
                />
                <button
                  onClick={() =>
                    window.electronAPI.openExternal(
                      "https://vercel.com/account/tokens",
                    )
                  }
                  className="text-xs text-zinc-500 underline hover:text-zinc-300"
                >
                  Create a token at vercel.com/account/tokens
                </button>
              </div>
              <Button
                onClick={() => handleConnect()}
                disabled={isConnecting || !token.trim()}
                className="w-full"
              >
                {isConnecting ? "Connecting..." : "Connect"}
              </Button>
              {error && (
                <p className="text-sm text-red-400">{error}</p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-zinc-400">
                Select projects to track:
              </p>
              <div className="max-h-48 space-y-1 overflow-y-auto">
                {projects.map((p) => (
                  <label
                    key={p.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-zinc-900"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.has(p.id ?? "")}
                      onChange={() => p.id && toggleProject(p.id)}
                      className="rounded border-zinc-700"
                    />
                    <span className="text-sm">{p.name ?? p.id}</span>
                  </label>
                ))}
              </div>
              <Button onClick={handleDone} className="w-full">
                Done
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

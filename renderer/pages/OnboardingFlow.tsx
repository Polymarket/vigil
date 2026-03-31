import { useState, useEffect, useRef, useCallback } from "react";
import { useAction } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useSession } from "../context/SessionContext";
import { CentralIcon } from "@central-icons-react/all";
import heroImg from "../assets/hero.png";

type Step = "landing" | "github" | "vercel" | "syncing";

interface DeviceFlowState {
  deviceCode: string;
  userCode: string;
  verificationUri: string;
  interval: number;
}

export function OnboardingFlow() {
  const { setSessionToken } = useSession();
  const [step, setStep] = useState<Step>("landing");
  const sessionTokenRef = useRef<string | null>(null);
  const [deviceFlow, setDeviceFlow] = useState<DeviceFlowState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const startFlow = useAction(api.authActions.startDeviceFlow);
  const pollFlow = useAction(api.authActions.pollDeviceFlow);
  const connectVercel = useAction(api.authActions.connectVercel);
  const syncNow = useAction(api.sync.syncNow);

  // Refs for stable references in effects
  const pollFlowRef = useRef(pollFlow);
  pollFlowRef.current = pollFlow;
  const setSessionTokenRef = useRef(setSessionToken);
  setSessionTokenRef.current = setSessionToken;

  // ── Landing → Start GitHub device flow ──
  const handleSignUp = useCallback(async () => {
    setError(null);
    try {
      const result = await startFlow({});
      setDeviceFlow({
        deviceCode: result.deviceCode,
        userCode: result.userCode,
        verificationUri: result.verificationUri,
        interval: result.interval,
      });
      // Auto-copy the code
      await navigator.clipboard.writeText(result.userCode);
      setStep("github");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start auth flow");
    }
  }, [startFlow]);

  // ── Step 1: Poll for GitHub auth completion ──
  useEffect(() => {
    if (step !== "github" || !deviceFlow) return;

    let cancelled = false;
    let consecutiveErrors = 0;
    let polling = false;
    const intervalMs = (deviceFlow.interval || 5) * 1000;

    const doPoll = async () => {
      if (cancelled || polling) return;
      polling = true;
      try {
        const result = await pollFlowRef.current({
          deviceCode: deviceFlow.deviceCode,
        });
        if (cancelled) return;
        consecutiveErrors = 0;
        if (result.status === "success") {
          sessionTokenRef.current = result.sessionToken;
          await window.electronAPI.storeSession(result.sessionToken);
          setStep("vercel");
        }
      } catch (e) {
        if (cancelled) return;
        consecutiveErrors++;
        if (consecutiveErrors >= 5) {
          setError(e instanceof Error ? e.message : "Polling failed");
        }
      } finally {
        polling = false;
      }
    };

    // Poll on a regular interval
    const timer = setInterval(doPoll, intervalMs);

    // Also poll immediately when the window regains focus
    const onFocus = () => doPoll();
    window.addEventListener("focus", onFocus);
    const onVisibility = () => {
      if (document.visibilityState === "visible") doPoll();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [step, deviceFlow]);

  // ── Step 2: Vercel token ──
  const [hasOpenedVercel, setHasOpenedVercel] = useState(false);
  const [vercelConnecting, setVercelConnecting] = useState(false);
  const vercelTokenRef = useRef<string | null>(null);
  const [teams, setTeams] = useState<
    Array<{ id?: string; name?: string; slug?: string }>
  >([]);

  const handleOpenVercel = () => {
    window.electronAPI.openExternal("https://vercel.com/account/tokens");
    setHasOpenedVercel(true);
  };

  const handlePasteToken = async () => {
    const token = await navigator.clipboard.readText();
    if (!token.trim() || !sessionTokenRef.current) return;
    vercelTokenRef.current = token.trim();
    setVercelConnecting(true);
    setError(null);
    try {
      const result = await connectVercel({
        sessionToken: sessionTokenRef.current,
        vercelToken: token.trim(),
      });
      if (result.needsTeamSelection && result.teams.length > 0) {
        setTeams(result.teams);
      } else {
        setStep("syncing");
      }
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to connect Vercel",
      );
    } finally {
      setVercelConnecting(false);
    }
  };

  const handleTeamSelect = async (
    teamId?: string,
    teamSlug?: string,
  ) => {
    if (!sessionTokenRef.current || !vercelTokenRef.current) return;
    setVercelConnecting(true);
    setError(null);
    try {
      await connectVercel({
        sessionToken: sessionTokenRef.current,
        vercelToken: vercelTokenRef.current,
        teamId,
        teamSlug,
      });
      setTeams([]);
      setStep("syncing");
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Failed to connect Vercel",
      );
    } finally {
      setVercelConnecting(false);
    }
  };

  // ── Step 3: Syncing ──
  useEffect(() => {
    if (step !== "syncing" || !sessionTokenRef.current) return;
    let cancelled = false;
    const run = async () => {
      try {
        await syncNow({ sessionToken: sessionTokenRef.current! });
      } catch {
        // Partial sync is fine
      }
      if (cancelled) return;
      // Now persist session to context → triggers Dashboard
      await setSessionTokenRef.current(sessionTokenRef.current!);
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [step, syncNow]);

  // ── Render ──
  return (
    <div className="flex h-screen flex-col items-center overflow-hidden bg-page">
      {/* Drag region */}
      <div data-drag-region className="h-3 w-full shrink-0" />

      <div className="flex flex-1 flex-col items-start gap-6 w-[688px] py-12 overflow-hidden">
        {/* Hero image */}
        <div className="relative h-[688px] w-full shrink-0 overflow-hidden">
          <img
            src={heroImg}
            alt=""
            className="absolute inset-0 h-full w-full object-cover -scale-x-100"
          />
          <p
            className="absolute left-3 bottom-0 font-heading text-[68px] font-semibold leading-[48px] tracking-[-3px] text-[#797f86] mix-blend-plus-lighter opacity-45"
          >
            Vigil
          </p>
        </div>

        {/* Bottom content area */}
        {step === "landing" && (
          <LandingContent onSignUp={handleSignUp} error={error} />
        )}
        {step === "github" && deviceFlow && (
          <StepBar currentStep={1}>
            <StepContent label="Step 1">
              <p className="mb-3 text-[12px] font-[450] leading-4 tracking-[-0.24px] text-text-muted">
                <span>The code </span>
                <span className="font-medium text-white">
                  {deviceFlow.userCode}
                </span>
                <span>
                  {" "}
                  has been copied to your clipboard. Use it to authenticate
                  with Github below. Make sure to grant permissions to
                  organizations you&apos;d like to watch with Vigil.
                </span>
              </p>
              <OnboardingButton
                onClick={() =>
                  window.electronAPI.openExternal(
                    deviceFlow.verificationUri,
                  )
                }
                icon
                className="w-fit"
              >
                Open Github
              </OnboardingButton>
              {error && (
                <p className="text-[12px] text-status-red">{error}</p>
              )}
            </StepContent>
          </StepBar>
        )}
        {step === "vercel" && (
          <StepBar currentStep={2}>
            <StepContent label="Step 2">
              <p className="mb-3 text-[12px] font-[450] leading-4 tracking-[-0.24px] text-text-muted">
                A Vercel Personal Access Token is needed to keep an eye on
                your preview deployments. Generate one with the link below
                with access to the organizations you want to track with
                Vigil. Make sure to copy the token.
              </p>
              {teams.length > 0 ? (
                <div className="flex flex-col gap-1">
                  <p className="text-[12px] font-[450] tracking-[-0.24px] text-[#aaacae]">
                    Select a team:
                  </p>
                  <div className="flex gap-1">
                    {teams.map((t) => (
                      <OnboardingButton
                        key={t.id}
                        onClick={() =>
                          handleTeamSelect(t.id, t.slug)
                        }
                      >
                        {t.name ?? t.id ?? "Team"}
                      </OnboardingButton>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="flex w-fit gap-1">
                  <OnboardingButton
                    onClick={handleOpenVercel}
                    icon
                  >
                    Open Vercel
                  </OnboardingButton>
                  <OnboardingButton
                    onClick={handlePasteToken}
                    disabled={vercelConnecting}
                    className={
                      hasOpenedVercel
                        ? "opacity-100 transition-opacity duration-500"
                        : "opacity-40"
                    }
                  >
                    {vercelConnecting ? "Connecting..." : "Paste Token"}
                  </OnboardingButton>
                </div>
              )}
              {error && (
                <p className="text-[12px] text-status-red">{error}</p>
              )}
            </StepContent>
          </StepBar>
        )}
        {step === "syncing" && (
          <StepBar currentStep={3}>
            <StepContent label="Step 3">
              <p className="mb-3 text-[12px] font-[450] leading-[14px] tracking-[-0.24px] text-text-muted">
                Your projects and work is now being synced. This
                shouldn&apos;t take long.
              </p>
              <CentralIcon
                name="IconLoader"
                size={14}
                className="animate-spin text-text-muted"
                join="round"
                fill="outlined"
                radius="1"
                stroke="1.5"
              />
            </StepContent>
          </StepBar>
        )}
      </div>
    </div>
  );
}

/* ─── Landing content ──────────────────────────────────── */

function LandingContent({
  onSignUp,
  error,
}: {
  onSignUp: () => void;
  error: string | null;
}) {
  const [isStarting, setIsStarting] = useState(false);

  const handleClick = async () => {
    setIsStarting(true);
    await onSignUp();
    setIsStarting(false);
  };

  return (
    <div className="flex flex-col gap-3 px-3">
      <div className="flex gap-[21px] text-[14px] font-[450] leading-[18px] tracking-[-0.24px] text-text-muted">
        <p className="w-[280px] shrink-0">
          Vigil is a small tool I built to stay present with my work. It
          gathers your open pull requests, deployments, and notifications
          into one minimal view
        </p>
        <p className="w-[280px] shrink-0">
          Desktop alerts, a menu bar, and SMS when it matters. I built it
          for myself first. I hope it earns a place in your workflow as
          well.
        </p>
      </div>
      <OnboardingButton onClick={handleClick} disabled={isStarting} className="w-fit">
        {isStarting ? "Starting..." : "Sign up"}
      </OnboardingButton>
      {error && (
        <p className="text-[12px] text-status-red">{error}</p>
      )}
    </div>
  );
}

/* ─── Step bar with indicators ─────────────────────────── */

function StepBar({
  currentStep,
  children,
}: {
  currentStep: 1 | 2 | 3;
  children: React.ReactNode;
}) {
  const steps = [1, 2, 3] as const;
  const futureSteps = steps.filter((s) => s > currentStep);

  return (
    <div className="flex h-[88px] w-full shrink-0 items-start">
      {/* Active step content */}
      <div className="flex h-full flex-1 min-w-0 border-l-[0.5px] border-border-card">
        {children}
      </div>
      {/* Future step labels */}
      {futureSteps.map((s) => (
        <div
          key={s}
          className="flex h-full shrink-0 flex-col items-start border-l-[0.5px] border-border-card pl-3 pr-3"
        >
          <p className="text-[12px] font-[450] leading-[14px] tracking-[-0.24px] text-[#aaacae]">
            Step {s}
          </p>
        </div>
      ))}
    </div>
  );
}

/* ─── Step content wrapper ─────────────────────────────── */

function StepContent({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-1 flex-col justify-between min-w-0 pl-3">
      <div className="flex flex-col gap-1">
        <p className="text-[12px] font-[450] leading-[12px] tracking-[-0.24px] text-[#aaacae]">
          {label}
        </p>
        {children}
      </div>
    </div>
  );
}

/* ─── Shared pill button matching Figma design ─────────── */

function OnboardingButton({
  children,
  onClick,
  disabled,
  icon,
  className = "",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  icon?: boolean;
  className?: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`relative flex shrink-0 cursor-pointer items-center justify-center gap-1 overflow-hidden rounded-[6px] border-[0.5px] border-border-btn px-[10px] py-[6px] transition-colors hover:bg-white/[0.03] disabled:pointer-events-none disabled:opacity-50 ${className}`}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[6px] bg-surface-dark"
      />
      <span
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0px_1px_3px_0px_rgba(0,0,0,0.25)]"
      />
      <span className="relative text-[12px] font-medium leading-normal tracking-[-0.33px] text-text-btn whitespace-nowrap">
        {children}
      </span>
      {icon && (
        <CentralIcon
          name="IconArrowUpRight"
          size={12}
          className="relative text-text-btn"
          join="round"
          fill="outlined"
          radius="1"
          stroke="1.5"
        />
      )}
    </button>
  );
}

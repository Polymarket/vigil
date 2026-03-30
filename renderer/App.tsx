import { Component, type ReactNode, type ErrorInfo } from "react";
import { useSession } from "./context/SessionContext";
import { OnboardingFlow } from "./pages/OnboardingFlow";
import { Dashboard } from "./pages/Dashboard";

function isSessionError(error: unknown): boolean {
  if (error instanceof Error) {
    const msg = error.message.toLowerCase();
    return (
      msg.includes("invalid session token") ||
      msg.includes("session expired")
    );
  }
  return false;
}

class SessionErrorBoundary extends Component<
  { children: ReactNode; onSessionError: () => void },
  { hasError: boolean }
> {
  state = { hasError: false };

  static getDerivedStateFromError(error: Error) {
    if (isSessionError(error)) {
      return { hasError: true };
    }
    throw error;
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    if (isSessionError(error)) {
      console.warn("Session invalid, logging out:", error.message);
      this.props.onSessionError();
    } else {
      console.error("Unhandled error:", error, info);
    }
  }

  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function AppContent() {
  const { sessionToken, isLoading } = useSession();

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-700 border-t-zinc-300" />
      </div>
    );
  }

  if (!sessionToken) {
    return <OnboardingFlow />;
  }

  return <Dashboard />;
}

export function App() {
  const { clearSession } = useSession();

  return (
    <SessionErrorBoundary onSessionError={clearSession}>
      <AppContent />
    </SessionErrorBoundary>
  );
}

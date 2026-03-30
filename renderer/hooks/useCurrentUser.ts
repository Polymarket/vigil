import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { useSession } from "../context/SessionContext";

export function useCurrentUser() {
  const { sessionToken } = useSession();
  const profile = useQuery(
    api.queries.getUserProfile,
    sessionToken ? { sessionToken } : "skip",
  );
  return profile ?? null;
}

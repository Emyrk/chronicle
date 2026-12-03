import { useQuery } from "@tanstack/react-query";
import { useSession } from "./queries";
import type { ArmoryLootResponse, AuthorizationResponse, Session } from "./typesGenerated";

export class LootHistoryAccessError extends Error {
  constructor() {
    super("Revered access is required.");
  }
}

type Viewer = Pick<Session, "user_id" | "session_id" | "supporter_tier">;
const viewerScope = (viewer?: Viewer | null) => [viewer?.user_id, viewer?.session_id, viewer?.supporter_tier];

export function lootHistoryPermissionQuery(viewer?: Viewer | null) {
  return {
    queryKey: ["armory-loot-history-permission", ...viewerScope(viewer)],
    enabled: !!viewer,
    retry: false as const,
    gcTime: 0,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const response = await fetch("/api/v1/authcheck", {
        method: "POST", signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ checks: { revered: "chronicle:chronicle#has_revered" } }),
      });
      if (!response.ok) throw new Error("Unable to check Revered access.");
      return response.json() as Promise<AuthorizationResponse>;
    },
  };
}

export function lootHistoryQuery(realm: string | undefined, player: string | undefined, viewer: Viewer | null | undefined, allowed: boolean) {
  return {
    queryKey: ["armory-loot-history", ...viewerScope(viewer), allowed, realm, player],
    enabled: !!viewer && allowed && !!realm && !!player,
    retry: false as const,
    gcTime: 0,
    queryFn: async ({ signal }: { signal: AbortSignal }) => {
      const response = await fetch(`/api/v1/armory/${encodeURIComponent(realm!)}/${encodeURIComponent(player!)}/loot/history`, { signal });
      if (response.status === 401 || response.status === 403) throw new LootHistoryAccessError();
      if (!response.ok) throw new Error("Unable to load loot history.");
      return response.json() as Promise<ArmoryLootResponse>;
    },
  };
}

export function useArmoryLootHistory(realm?: string, player?: string) {
  const session = useSession();
  const permission = useQuery(lootHistoryPermissionQuery(session.data));
  const allowed = !!session.data && permission.data?.revered === true && !permission.isError;
  const history = useQuery(lootHistoryQuery(realm, player, session.data, allowed));
  return { history, allowed, checking: session.isLoading || (!!session.data && permission.isPending), permissionError: permission.error };
}

import { useQuery } from "@tanstack/react-query";
import type { LandingFeaturedResponse, LandingFeaturedRun } from "./typesGenerated";

// useLandingFeatured loads the /start hero's featured run (null when none is set).
// Its own module, not queries.ts: /start's first paint must not wait for the queries chunk.
export function useLandingFeatured() {
  return useQuery({
    queryKey: ["landing-featured"],
    queryFn: async () => {
      const response = await fetch("/api/v1/landing/featured");
      if (!response.ok) throw new Error("Failed to fetch featured run");
      return response.json() as Promise<LandingFeaturedResponse>;
    },
    staleTime: 60 * 1000,
  });
}

// useLandingRun loads one run's hero metadata for the embedded replay (/embed/replay).
export function useLandingRun(instanceId: string | null) {
  return useQuery({
    queryKey: ["landing-run", instanceId],
    enabled: !!instanceId,
    queryFn: async () => {
      const response = await fetch(`/api/v1/landing/run/${encodeURIComponent(instanceId ?? "")}`);
      if (!response.ok) throw new Error("Failed to fetch landing run");
      return response.json() as Promise<LandingFeaturedRun>;
    },
    staleTime: 5 * 60 * 1000,
  });
}

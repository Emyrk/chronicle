import { queryOptions, useQuery } from "@tanstack/react-query"
import type { SpecInferenceTriggersResponse } from "@/api/typesGenerated"

export function specInferenceTriggersOptions(datasetId?: string) {
  return queryOptions({
    queryKey: ["spec-inference-triggers", datasetId],
    enabled: !!datasetId,
    queryFn: async ({ signal }): Promise<SpecInferenceTriggersResponse> => {
      if (!datasetId) throw new Error("No dataset configured")
      const response = await fetch(
        `/api/v1/wowdb/spec-inference-triggers?dataset_id=${encodeURIComponent(datasetId)}`,
        { signal },
      )
      if (!response.ok) throw new Error("Failed to load specialization inference triggers")
      return response.json()
    },
  })
}

export function useSpecInferenceTriggers(datasetId?: string) {
  return useQuery(specInferenceTriggersOptions(datasetId))
}

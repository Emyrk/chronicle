import { QueryClient } from "@tanstack/react-query"
import { afterEach, expect, it, vi } from "vitest"
import { specInferenceTriggersOptions } from "./useSpecInferenceTriggers"

afterEach(() => vi.unstubAllGlobals())

it("scopes its key and request to the selected dataset and preserves the API catalog", async () => {
  const response = { dataset_id: "dataset/current", triggers: [{ class_id: 1, class_name: "Warrior", spec: "Arms", spell_id: 12294, talent_name: "Mortal Strike" }] }
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => response })
  vi.stubGlobal("fetch", fetcher)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  try {
    expect(await client.fetchQuery(specInferenceTriggersOptions("dataset/current"))).toEqual(response)
    expect(fetcher).toHaveBeenCalledWith("/api/v1/wowdb/spec-inference-triggers?dataset_id=dataset%2Fcurrent", { signal: expect.any(AbortSignal) })
    expect(specInferenceTriggersOptions("other").queryKey).not.toEqual(specInferenceTriggersOptions("dataset/current").queryKey)
    expect(specInferenceTriggersOptions().enabled).toBe(false)
  } finally {
    client.clear()
  }
})

it("surfaces HTTP failures rather than claiming an empty catalog", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false }))
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  try {
    await expect(client.fetchQuery(specInferenceTriggersOptions("dataset"))).rejects.toThrow("Failed to load specialization inference triggers")
  } finally {
    client.clear()
  }
})

it("never requests a default dataset when the site has none", async () => {
  const fetcher = vi.fn()
  vi.stubGlobal("fetch", fetcher)
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  try {
    await expect(client.fetchQuery(specInferenceTriggersOptions())).rejects.toThrow("No dataset configured")
    expect(fetcher).not.toHaveBeenCalled()
  } finally {
    client.clear()
  }
})

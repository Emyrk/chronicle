import { expect, it } from "vitest"
import { appendReportSources, parseReportSources, parseReportParameters } from "./reportSources"

const id = "f4fb591c-f3d2-4484-a8ff-c4144a8c9013"
it("accepts UUIDs and instance URLs, deduplicating without source limits", () => {
  expect(parseReportSources(`${id}\nhttps://chronicleclassic.com/instances/${id}?tab=events\n${id}`)).toEqual([id])
  expect(() => parseReportSources("not-an-id")).toThrow(/UUID/)
  expect(() => parseReportSources(`https://example.com/anything/${id}`)).toThrow(/instance/)
})
it("appends selected sources while preserving a compatible processed prefix", () => {
  expect(appendReportSources([id], ["second", id, "third"])).toEqual([id, "second", "third"])
})
it("parses optional parameters without silently accepting invalid JSON", () => {
  expect(parseReportParameters("")).toEqual({})
  expect(parseReportParameters('{"threshold":10}')).toEqual({ threshold: 10 })
  expect(() => parseReportParameters("{no}")).toThrow(/JSON/)
})

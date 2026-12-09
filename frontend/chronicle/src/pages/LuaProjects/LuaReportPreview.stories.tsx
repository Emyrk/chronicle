import { useRef, useState } from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { create, toBinary } from "@bufbuild/protobuf"
import { http, HttpResponse } from "msw"
import { expect, userEvent, waitFor, within } from "storybook/test"
import { DamageSchema } from "@/api/proto/chronicle_pb"
import { LuaReportPreview } from "./LuaReportPreview"
import type { ReportPreviewHandle } from "./reportTools"
import { initialEditorFiles, panelPackageFromWorkingCopy } from "./editorFiles"

const first = "11111111-1111-4111-8111-111111111111"
const second = "22222222-2222-4222-8222-222222222222"
const third = "33333333-3333-4333-8333-333333333333"
const project = { kind: "report" as const, name: "Damage report", slug: "damage-report" }
const files = initialEditorFiles(project)
const starter = panelPackageFromWorkingCopy(project, files)
const invalid = panelPackageFromWorkingCopy(project, { ...files, lua: files.lua.replace('title:SetText("Total damage:', 'title:SetWidth(-1)\n    title:SetText("Total damage:') })

function varint(value: number): number[] {
  const result: number[] = []
  do { const byte = value % 128; value = Math.floor(value / 128); result.push(byte | (value ? 128 : 0)) } while (value)
  return result
}
function framedDamage(amount: number) {
  const encoded = toBinary(DamageSchema, create(DamageSchema, { caster: "0xA", target: "0xB", amount }))
  const messages = [...varint(encoded.length), ...encoded]
  return new Uint8Array([1, 101, 1, 1, ...varint(messages.length), ...messages])
}

const handlers = [
  http.get("/api/v1/raidlogs/instances/:id/events/damage", ({ params }) => new HttpResponse(framedDamage(params.id === first ? 5 : params.id === second ? 7 : 3))),
  http.get("/api/v1/raidlogs/instances/:id", ({ params }) => HttpResponse.json({ id: params.id, name: "Fixture raid", dataset_id: null,
    encounters: [{ id: "e", name: "Fixture boss" }], players: {}, units: {}, names_by_entry: {}, summons_by_owner: {} })),
]
function Harness({ invalidOutput = false, agentTools = false }: { invalidOutput?: boolean; agentTools?: boolean }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  const report = useRef<ReportPreviewHandle>(null)
  const generationId = useRef("")
  const [toolOutput, setToolOutput] = useState("")
  return <QueryClientProvider client={client}>{agentTools && <div>
    <button onClick={() => { generationId.current = report.current!.generate({ expectedRevision: 0, instanceIds: [first], parameters: {} }).generation_id }}>Tool generate</button>
    <button onClick={() => { try { setToolOutput(JSON.stringify(report.current!.read({ generationId: generationId.current, offset: 0, limit: 12000 }))) } catch (error) { setToolOutput(String(error)) } }}>Tool read</button>
    <pre data-testid="tool-output">{toolOutput}</pre>
  </div>}<div className="min-h-screen bg-background text-foreground"><LuaReportPreview panel={invalidOutput ? invalid : starter} projectId="fixture-report" handleRef={report} /></div></QueryClientProvider>
}
const meta = { title: "Pages/LuaProjects/ReportPreview", component: Harness, parameters: { layout: "fullscreen", msw: { handlers } } } satisfies Meta<typeof Harness>
export default meta
type Story = StoryObj<typeof meta>

export const GenerateInteractAndAppend: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    const sources = canvas.getByRole("textbox", { name: "Report source logs" })
    await userEvent.type(sources, `${first}\n${second}`)
    await userEvent.click(canvas.getByRole("button", { name: "Generate", exact: true }))
    await waitFor(() => expect(canvas.getByText("Total damage: 12 across 2 logs")).toBeInTheDocument(), { timeout: 15_000 })
    await userEvent.click(canvas.getByText("Next source log", { exact: true }))
    await waitFor(() => expect(canvas.getByText(`${second}: 7`)).toBeInTheDocument())
    await userEvent.type(sources, `\n${third}`)
    await userEvent.click(canvas.getByRole("button", { name: "Append selected sources" }))
    await waitFor(() => expect(canvas.getByText("Total damage: 15 across 3 logs")).toBeInTheDocument(), { timeout: 15_000 })
    await userEvent.click(canvas.getByRole("button", { name: "Reset", exact: true }))
    await expect(canvas.queryByText("Total damage: 15 across 3 logs")).not.toBeInTheDocument()
  },
}

export const InvalidViewerOutputIsContained: Story = {
  args: { invalidOutput: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.type(canvas.getByRole("textbox", { name: "Report source logs" }), first)
    await userEvent.click(canvas.getByRole("button", { name: "Generate", exact: true }))
    await waitFor(() => expect(canvas.getByRole("alert")).toHaveTextContent("Invalid report viewer output"), { timeout: 15_000 })
    await expect(canvas.getByRole("button", { name: "Generate", exact: true })).toBeInTheDocument()
  },
}


export const ToolGenerationInvalidation: Story = {
  args: { agentTools: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await userEvent.click(canvas.getByRole("button", { name: "Tool generate", exact: true }))
    await waitFor(() => expect(canvas.getByText("Total damage: 5 across 1 logs")).toBeInTheDocument(), { timeout: 10_000 })
    await userEvent.click(canvas.getByRole("button", { name: "Tool read", exact: true }))
    expect(JSON.parse(canvas.getByTestId("tool-output").textContent!)).toMatchObject({ status: "ready", result_total_chars: expect.any(Number) })
    await userEvent.click(canvas.getByRole("button", { name: "Reset", exact: true }))
    await userEvent.click(canvas.getByRole("button", { name: "Tool read", exact: true }))
    expect(canvas.getByTestId("tool-output")).toHaveTextContent("stale_state")
    await userEvent.click(canvas.getByRole("button", { name: "Tool generate", exact: true }))
    await waitFor(() => expect(canvas.getByText("Total damage: 5 across 1 logs")).toBeInTheDocument(), { timeout: 10_000 })
    await userEvent.type(canvas.getByRole("textbox", { name: "Report parameters" }), " ")
    await userEvent.click(canvas.getByRole("button", { name: "Tool read", exact: true }))
    expect(canvas.getByTestId("tool-output")).toHaveTextContent("stale_state")
  },
}

import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { DatasetProvider } from "@/hooks/useDatasetId"
import { raceFilter } from "../raceFilter"
import { ScopeBar } from "./ScopeBar"

function subspecButtons(subSpec?: string) {
  const html = renderToStaticMarkup(
    <ScopeBar
      scope={{ cls: "WARRIOR", spec: "Fury", subSpec }}
      specs={["Arms", "Fury", "Protection"]}
      subSpecs={["Fury Prot"]}
      showBoss={false}
      onChange={() => {}}
    />,
  )
  return html.match(/<div[^>]*aria-label="Fury subspec"[^>]*>(.*?)<\/div>/)?.[1] ?? ""
}

describe("subspec filter", () => {
  it("offers None without selecting it when all subspecs are included", () => {
    const buttons = subspecButtons()
    expect(buttons).toMatch(/aria-pressed="false"[^>]*>None<\/button>/)
    expect(buttons).toMatch(/aria-pressed="false"[^>]*>Fury Prot<\/button>/)
  })

  it("selects None for an explicitly empty subspec", () => {
    const buttons = subspecButtons("")
    expect(buttons).toMatch(/aria-pressed="true"[^>]*>None<\/button>/)
    expect(buttons).toMatch(/aria-pressed="false"[^>]*>Fury Prot<\/button>/)
    expect(buttons).toContain("click again for every Fury")
  })

  it("keeps named subspecs selectable independently", () => {
    const buttons = subspecButtons("Fury Prot")
    expect(buttons).toMatch(/aria-pressed="false"[^>]*>None<\/button>/)
    expect(buttons).toMatch(/aria-pressed="true"[^>]*>Fury Prot<\/button>/)
  })
})

it("uses published portraits when the active dataset lacks race icons", () => {
  const races = raceFilter(new URLSearchParams("race=Goblin&race=Draenei"), ["wow-forever"])
  const html = renderToStaticMarkup(
    <DatasetProvider iconBaseUrl="https://icons.chronicleclassic.com/azerothcore">
      <ScopeBar scope={{ races: races.values }} races={races} specs={[]} showBoss={false} onChange={() => {}} />
    </DatasetProvider>,
  )
  expect(html).toContain("/turtle/race_goblin.webp")
  expect(html).toContain("/azerothcore/achievement_character_draenei_male.webp")
})

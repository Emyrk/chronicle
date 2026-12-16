import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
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

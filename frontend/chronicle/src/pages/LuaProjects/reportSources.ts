const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Explicit sources are UUIDs, or navigation URLs carrying an instance UUID. */
export function parseReportSources(text: string): string[] {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean).map(value => {
    let id = value
    if (!uuid.test(id)) {
      let url: URL
      try { url = new URL(value) } catch { throw new Error(`Expected an instance UUID or instance URL: ${value}`) }
      const match = /^\/instances\/([^/]+)(?:\/|$)/.exec(url.pathname)
      if (!match || !["https:", "http:"].includes(url.protocol)) throw new Error(`Expected an instance URL: ${value}`)
      id = match[1]
    }
    if (!uuid.test(id)) throw new Error(`Expected an instance UUID: ${id}`)
    return id.toLowerCase()
  }))]
}

export function appendReportSources(current: readonly string[], selected: readonly string[]): string[] {
  return [...new Set([...current, ...selected])]
}

export function parseReportParameters(text: string): unknown {
  try { return text.trim() ? JSON.parse(text) : {} } catch { throw new Error("Parameters must contain valid JSON.") }
}

/** Both instance experiences share identifiers, but never redirect into each other. */
export type InstanceRouteView = "workspace" | "report";

export function instancePath(identifier: string, view: InstanceRouteView = "workspace", search = ""): string {
  const path = `/instances/${encodeURIComponent(identifier)}${view === "report" ? "/wcl" : ""}`;
  const query = search.startsWith("?") ? search.slice(1) : search;
  return query ? `${path}?${query}` : path;
}

export function instanceTenantUrl(
  identifier: string,
  tenantSlug: string | null,
  primaryDomain: string | undefined,
  view: InstanceRouteView = "workspace",
  search = "",
): string | null {
  if (!primaryDomain) return null;
  const host = tenantSlug ? `${tenantSlug}.${primaryDomain}` : primaryDomain;
  return `https://${host}${instancePath(identifier, view, search)}`;
}

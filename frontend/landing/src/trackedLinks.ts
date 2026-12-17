export type TenantLinkPosition =
  | "featured_server_logs"
  | "featured_server_upload"
  | "featured_raid_report"
  | "case_study_welf"
  | "server_card"
  | "support_standing";

export function trackedTenantUrl(
  destination: string,
  position: TenantLinkPosition,
): string {
  const url = new URL(destination);
  url.searchParams.set("chr_src", "main");
  url.searchParams.set("chr_pos", position);
  return url.toString();
}

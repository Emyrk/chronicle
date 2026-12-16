import type { ReactNode } from "react"
import { useSiteConfig } from "@/api/queries"
import { CommunityWorkshop } from "./CommunityWorkshop"

/** Runtime flavor is authoritative, including in shared builds and tenant previews. */
export function CommunityWorkshopRoute({ fallback }: { fallback: ReactNode }) {
  const { data: siteConfig, isPending } = useSiteConfig()
  if (isPending) return null
  return siteConfig?.dataset_flavor?.includes("wow-forever") ? <CommunityWorkshop /> : fallback
}

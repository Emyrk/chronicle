import { ChevronRight, ScanSearch } from "lucide-react"
import { Link } from "react-router-dom"
import { iconUrl } from "@/config/iconUrl"
import { useIconBaseUrl } from "@/hooks/useDatasetId"
import { specializationIconUrl } from "@/config/specializationIcon"
import { getClassColorVar } from "@/pages/ArmoryPage/types"
import { useSpecInferenceTriggers } from "./useSpecInferenceTriggers"

function classIconToken(className: string): string {
  return className.toLowerCase().replace(/[^a-z0-9]/g, "")
}

export function SpecInferenceDetails({
  datasetId,
  siteLoading = false,
  siteError = false,
}: {
  datasetId?: string
  siteLoading?: boolean
  siteError?: boolean
}) {
  const catalog = useSpecInferenceTriggers(datasetId)
  const iconBaseUrl = useIconBaseUrl()
  const displayedDatasetId = catalog.data?.dataset_id ?? datasetId

  return (
    <section aria-labelledby="spec-inference-heading" className="mb-8 overflow-hidden rounded-2xl border border-sky-300/20 bg-card">
      <details className="group">
        <summary className="flex cursor-pointer list-none items-center gap-4 bg-sky-400/5 p-4 transition-colors hover:bg-sky-400/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300/70 sm:px-6 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-sky-300">
              <ScanSearch className="h-4 w-4" aria-hidden="true" /> Fallback · secondary to recorded talents
            </span>
            <h2 id="spec-inference-heading" className="text-xl font-bold">Specialization inference</h2>
            <span className="mt-0.5 block text-sm text-muted-foreground">
              Recorded talents always decide a spec first. Inference only fills in when they are missing.
            </span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 group-open:text-sky-200" aria-hidden="true" />
        </summary>

        <div className="space-y-5 border-t border-border/70 p-5 sm:p-6">
          <ol aria-label="How Chronicle determines a specialization" className="grid gap-3 sm:grid-cols-2">
            <li className="flex gap-3 rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-4">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-400/20 text-sm font-bold text-emerald-200">1</span>
              <span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Recorded talents</span>
                  <span className="rounded-full bg-emerald-400/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">Primary</span>
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
                  The player&apos;s actual talent build is the source of truth whenever Chronicle has it.
                </span>
              </span>
            </li>
            <li className="flex gap-3 rounded-xl border border-border bg-muted/20 p-4">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-bold text-muted-foreground">2</span>
              <span>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">Inferred from a talent spell</span>
                  <span className="rounded-full bg-sky-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-sky-300">Fallback</span>
                </span>
                <span className="mt-1 block text-sm leading-relaxed text-muted-foreground">
                  Used only when the recorded build is missing or does not own the talent that was cast.
                </span>
              </span>
            </li>
          </ol>

          <p className="leading-relaxed text-muted-foreground">
            A successful cast of a qualifying talent spell can identify a specialization when the
            recorded build is missing or does not own that talent. Chronicle labels this
            <span className="font-medium text-foreground"> inferred; talent data missing</span>.
            It does not invent talent points or a sub-specialization.
          </p>

          <dl className="grid gap-4 text-sm sm:grid-cols-2">
            <div>
              <dt className="font-semibold">Successful casts only</dt>
              <dd className="mt-1 leading-relaxed text-muted-foreground">Failed casts, damage, healing, and aura events are not inference evidence.</dd>
            </div>
            <div>
              <dt className="font-semibold">Talent ownership wins</dt>
              <dd className="mt-1 leading-relaxed text-muted-foreground">A real build is preserved only when its actual indexed talent allocation owns the triggering talent. A matching specialization label alone is not enough.</dd>
            </div>
            <div>
              <dt className="font-semibold">No stale builds, no guessing</dt>
              <dd className="mt-1 leading-relaxed text-muted-foreground">A missing or non-owning build clears real talent data and uses inference instead. Conflicting specialization evidence becomes Unknown.</dd>
            </div>
            <div>
              <dt className="font-semibold">Evidence has a lifetime</dt>
              <dd className="mt-1 leading-relaxed text-muted-foreground">Fresh talent data or a respec resets inference for the current and future encounters. Earlier encounters are never rewritten.</dd>
            </div>
          </dl>

          <div className="border-t border-border pt-5">
            <h3 className="font-semibold">Qualifying talent spells</h3>
            <p className="mt-1 text-sm text-muted-foreground">This catalog comes from the server for this site&apos;s dataset, not a separate browser-maintained spell list.</p>
            {datasetId && <p className="mt-2 break-all font-mono text-xs text-muted-foreground">Dataset: {displayedDatasetId}</p>}
            {siteLoading ? (
              <p role="status" className="mt-4 text-sm text-muted-foreground">Loading site dataset…</p>
            ) : siteError ? (
              <p role="alert" className="mt-4 text-sm text-destructive">Unable to load this site&apos;s dataset. Reload the page to try again.</p>
            ) : !datasetId ? (
              <p role="status" className="mt-4 text-sm text-muted-foreground">No dataset is configured for this site.</p>
            ) : catalog.isPending ? (
              <p role="status" className="mt-4 text-sm text-muted-foreground">Loading inference triggers…</p>
            ) : catalog.isError ? (
              <div role="alert" className="mt-4 text-sm">
                <p className="text-destructive">Unable to load inference triggers for this dataset.</p>
                <button type="button" onClick={() => void catalog.refetch()} className="mt-2 cursor-pointer text-primary underline underline-offset-4">Try again</button>
              </div>
            ) : !catalog.data?.triggers.length ? (
              <p role="status" className="mt-4 text-sm text-muted-foreground">No qualifying talent spells are available for this dataset.</p>
            ) : (
              <div className="styled-scrollbar mt-4 max-h-96 overflow-auto rounded-lg border border-border">
                <table className="w-full text-left text-sm">
                  <caption className="sr-only">Specialization inference triggers for dataset {displayedDatasetId}</caption>
                  <thead className="sticky top-0 bg-card text-xs uppercase tracking-wide text-muted-foreground">
                    <tr><th scope="col" className="px-4 py-3">Class</th><th scope="col" className="px-4 py-3">Specialization</th><th scope="col" className="px-4 py-3">Talent spell</th></tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {catalog.data.triggers.map((trigger) => (
                      <tr key={`${trigger.class_id}:${trigger.spec}:${trigger.spell_id}`} className="transition-colors hover:bg-muted/30">
                        <td className="whitespace-nowrap px-4 py-3">
                          <span className="inline-flex items-center gap-2 font-semibold" style={{ color: getClassColorVar(trigger.class_name) }}>
                            <img src={`/c/icons/class_${classIconToken(trigger.class_name)}.png`} alt="" className="h-6 w-6 rounded border border-white/10 object-cover" loading="lazy" />
                            {trigger.class_name}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full border py-0.5 pl-0.5 pr-2.5 text-xs font-medium text-foreground"
                            style={{
                              borderColor: `color-mix(in srgb, ${getClassColorVar(trigger.class_name)} 35%, transparent)`,
                              backgroundColor: `color-mix(in srgb, ${getClassColorVar(trigger.class_name)} 12%, transparent)`,
                            }}
                          >
                            <img src={specializationIconUrl(trigger.class_name, trigger.spec)} alt="" className="h-5 w-5 rounded-full object-cover" loading="lazy" />
                            {trigger.spec}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Link to={`/wowdb/spell/${trigger.spell_id}`} title={`View spell ${trigger.spell_id}`} className="inline-flex items-center gap-2 text-primary hover:underline focus-visible:underline">
                            {trigger.icon_texture && <img src={iconUrl(trigger.icon_texture, iconBaseUrl)} alt="" className="h-6 w-6 rounded border border-border" loading="lazy" />}
                            <span>{trigger.talent_name} <span className="font-mono text-xs text-muted-foreground">#{trigger.spell_id}</span></span>
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <p className="rounded-lg border border-border bg-muted/30 p-3 text-sm leading-relaxed text-muted-foreground">
            Dataset reimport is not required: the existing importer already stores the fields used
            by this catalog. Existing logs may need to be reparsed to apply inference; opening this
            page does not change previously processed logs.
          </p>
        </div>
      </details>
    </section>
  )
}

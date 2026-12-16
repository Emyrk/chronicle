import { useState, type FormEvent } from "react"
import { Link, Navigate, useNavigate } from "react-router-dom"
import { ArrowLeft, Plus } from "lucide-react"
import { useAuthorizationCheck, useSession } from "@/api/queries"
import { modulePath, createProject, DESCRIPTION_MAX, getMyAuthor, getProjectQuota, setDescription, urlName } from "./api"
import { useQuery } from "@tanstack/react-query"
import { button, card, errorMessage, kindLabel, primaryButton } from "./moduleUi"

/** /modules/new: a dedicated page to create a module, with its own address and an optional description. */
export function NewModulePage() {
  const { data: session, isLoading: sessionLoading } = useSession()
  const authorQuery = useQuery({ queryKey: ["module-author", session?.user_id], enabled: !!session, queryFn: getMyAuthor })
  const permission = useAuthorizationCheck({ createLuaProject: "chronicle:chronicle#create_lua_project", createReport: "chronicle:chronicle#administer_authz" }, { enabled: !!session })
  const quota = useQuery({ queryKey: ["module-project-quota", session?.user_id], enabled: !!session, queryFn: getProjectQuota })
  const navigate = useNavigate()
  const [kind, setKind] = useState<"panel" | "report">("panel")
  // Derive the submitted kind too, so a stale report selection cannot bypass the rollout.
  const canCreateReport = permission.data?.createReport === true
  const selectedKind = canCreateReport ? kind : "panel"
  const [name, setName] = useState("")
  const slug = urlName(name, 80)
  const [description, setDraftDescription] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  const descriptionLength = [...description.trim()].length

  // Claiming an author name happens on /modules, before a module can be created.
  if (!sessionLoading && (!session || (authorQuery.isSuccess && authorQuery.data === null))) return <Navigate to="/modules" replace />
  const author = authorQuery.data

  async function create(event: FormEvent) {
    event.preventDefault()
    setBusy(true); setError("")
    try {
      // Guides are hidden as a new module kind for now; existing guide modules still work.
      const project = await createProject(selectedKind, name.trim(), slug.trim())
      await quota.refetch()
      if (description.trim()) await setDescription(project.id, description.trim())
      navigate(modulePath(project, "/edit"))
    } catch (e) { setError(errorMessage(e)); setBusy(false) }
  }

  return <main className="container mx-auto max-w-2xl space-y-8 px-4 py-10">
    <Link className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground" to={author ? `/modules/${encodeURIComponent(author)}` : "/modules"}>
      <ArrowLeft className="size-4" /> Back to your modules</Link>
    <header className="border-b pb-7">
      <p className="mb-2 font-mono text-xs uppercase tracking-[0.2em] text-muted-foreground">Module Workshop</p>
      <h1 className="text-3xl font-semibold tracking-tight">New module</h1>
      <p className="mt-2 text-sm text-muted-foreground">Give it a name and an address. You can build it in the Workshop right after.</p>
    </header>
    {permission.data?.createLuaProject !== true ? <div className={`${card} text-sm`}>
      {sessionLoading || !author || permission.isPending ? <p>Checking module creation permission…</p> :
        <p role="alert" className="text-destructive">{permission.isError ? "Could not check module creation permission. Please try again." :
          "You need Revered or Exalted supporter status, or the module_creator role, to create modules."}</p>}
    </div> : quota.isPending ? <div className={`${card} text-sm text-muted-foreground`}>Checking module resource limit…</div> :
      quota.isError ? <div className={`${card} text-sm text-destructive`} role="alert">Could not check your module resource limit. Please try again.</div> :
      quota.data.limit >= 0 && quota.data.owned >= quota.data.limit ? <div className={`${card} space-y-2 text-sm`}>
        <h2 className="font-semibold">Module ownership limit</h2>
        <p>You own {quota.data.owned} of {quota.data.limit} modules.</p>
        <p className="text-xs text-muted-foreground">This limit keeps each account&apos;s use of shared storage and processing resources bounded. Delete a module before creating another.</p>
      </div> : <form onSubmit={create} className={`${card} space-y-4`}>
      <p className="text-xs text-muted-foreground">{quota.data.limit < 0 ? "Unlimited module slots" : `${quota.data.owned} of ${quota.data.limit} module slots used. The limit bounds shared storage and processing usage.`}</p>
      <fieldset className="min-w-0 space-y-4">
        <label className="block text-sm font-medium">Name<input className="mt-1 w-full rounded-md border bg-background px-3 py-2" value={name} maxLength={120} required autoFocus
          onChange={event => setName(event.target.value)} /></label>
        <label className="block text-sm font-medium">Type
          <select className="mt-1 w-full rounded-md border bg-background px-3 py-2 text-sm text-foreground [color-scheme:dark]" value={selectedKind} onChange={event => setKind(event.target.value as "panel" | "report")} aria-label="Type">
            <option className="bg-background text-foreground" value="panel">{kindLabel("panel")}</option>{canCreateReport && <option className="bg-background text-foreground" value="report">{kindLabel("report")}</option>}
          </select>
          {canCreateReport && <span className="mt-1 block text-xs text-muted-foreground">Reports combine multiple logs into one result.</span>}</label>
        <label className="block text-sm font-medium">Address
          <span className="mt-1 flex items-center rounded-md border bg-muted/40 font-mono text-sm text-muted-foreground">
            <span className="shrink-0 pl-3">/modules/{author}/</span>
            <input className="min-w-0 flex-1 bg-transparent py-2 pr-3 text-foreground outline-none" value={slug} readOnly aria-label="Address" tabIndex={-1} />
          </span>
          <span className="mt-1 block text-xs text-muted-foreground">Follows the name. Unique among your modules.</span></label>
        <label className="block text-sm font-medium">Description <span className="font-normal text-muted-foreground">(optional)</span>
          <textarea className="mt-1 w-full resize-y rounded-md border bg-background px-3 py-2 text-sm" rows={3} value={description} maxLength={DESCRIPTION_MAX * 2}
            placeholder="What does this module show? One or two sentences." onChange={event => setDraftDescription(event.target.value)} />
          <span className={`mt-1 block text-right text-xs tabular-nums ${descriptionLength > DESCRIPTION_MAX ? "text-destructive" : "text-muted-foreground"}`}>{descriptionLength}/{DESCRIPTION_MAX}</span></label>
        <div className="flex gap-2">
          <button className={primaryButton} disabled={busy || !slug || descriptionLength > DESCRIPTION_MAX} type="submit"><Plus className="size-4" />{busy ? "Creating…" : "Create module"}</button>
          <Link to={author ? `/modules/${encodeURIComponent(author)}` : "/modules"} className={button}>Cancel</Link>
        </div>
      </fieldset>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </form>}
  </main>
}

import { useEffect, useMemo, useState } from "react"
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom"
import { useQuery } from "@tanstack/react-query"
import ReactMarkdown, { type Components } from "react-markdown"
import remarkGfm from "remark-gfm"
import { ArrowLeft, BookOpen, Code2, Download, FileCode, FileImage, FileJson, FileText, MoreHorizontal, Trash2, Upload, Users } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/DropdownMenu/DropdownMenu"
import { modulePath, authorPath, createRelease, deleteProject, deleteRelease, latestRelease, nextReleaseTag, uploadDraft, type LuaRelease } from "./api"
import { CodeHighlightStyles } from "./ApiCodeBlock"
import { highlightLines } from "./codeHighlight"
import { ModuleIcon } from "./ModuleIcon"
import { ModuleReleases, ReleasesTable, VersionPicker } from "./ModuleReleases"
import { AdRailStack } from "@/components/Ads/AdRailStack"
import { ModulePublishing, PublishedBadge } from "./ModulePublishing"
import { ModuleDescription } from "./ModuleDescription"
import { ModuleFlavorTags } from "./ModuleFlavorTags"
import { ModuleStar } from "./ModuleStar"
import { ModuleAiUsage, ModuleContributors } from "./ModuleTeam"
import { isModuleId, useModulePage } from "./moduleRoute"
import { card, errorMessage, kindLabel, smallButton } from "./moduleUi"
import { defaultRef, formatBytes, isImagePath, MAIN_REF, manifestSummary, packageDownloadURL, packageSha, readPackageFiles, shortSha, type PackageFile, type PackageRef } from "./packageFiles"

type ModuleTab = "releases" | "contributors"

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" })
const prose = "prose prose-sm dark:prose-invert max-w-none prose-a:text-primary prose-pre:bg-muted/60 prose-pre:text-foreground prose-code:font-normal prose-code:before:content-none prose-code:after:content-none [&_:not(pre)>code]:rounded [&_:not(pre)>code]:bg-muted [&_:not(pre)>code]:px-1 [&_:not(pre)>code]:py-0.5"

function fileIcon(path: string) {
  const className = "size-4 shrink-0 text-muted-foreground"
  if (path === "README.md") return <BookOpen className={className} />
  if (path.endsWith(".json")) return <FileJson className={className} />
  if (path.endsWith(".lua")) return <FileCode className={className} />
  return isImagePath(path) ? <FileImage className={className} /> : <FileText className={className} />
}

/** Renders the package README. Raw HTML is not rendered, and images only load from the package itself. */
function Readme({ text, images }: { text: string; images: ReadonlyMap<string, string> }) {
  const components: Components = {
    a: ({ href, children }) => <a href={href} target="_blank" rel="noopener noreferrer nofollow">{children}</a>,
    img: ({ src, alt }) => {
      const url = typeof src === "string" ? images.get(src.replace(/^\.\//, "")) : undefined
      return url ? <img src={url} alt={alt ?? ""} /> : <span className="text-muted-foreground">[{alt || "image"}]</span>
    },
  }
  return <article className={`${prose} p-6`}><ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{text}</ReactMarkdown></article>
}

function FileViewer({ file, images }: { file: PackageFile; images: ReadonlyMap<string, string> }) {
  const text = useMemo(() => isImagePath(file.path) ? "" : new TextDecoder().decode(file.bytes), [file])
  const lines = useMemo(() => highlightLines(text, file.path.split(".").pop() ?? ""), [text, file.path])
  if (file.path === "README.md") return <Readme text={text} images={images} />
  if (isImagePath(file.path)) return <div className="p-6"><img src={images.get(file.path)} alt={file.path} className="max-w-full rounded border border-border" /></div>
  return <div className="styled-scrollbar overflow-x-auto py-3">
    <CodeHighlightStyles />
    <table className="font-mono text-xs leading-5"><tbody>{lines.map((line, index) => <tr key={index}>
      <td className="select-none px-4 text-right align-top text-muted-foreground/60">{index + 1}</td>
      <td className="whitespace-pre pr-4">{line}</td>
    </tr>)}</tbody></table>
  </div>
}

export function LuaProjectPage() {
  const { projectId, author, slug } = useParams<{ projectId?: string; author?: string; slug?: string }>()
  // Legacy ID links may arrive as /modules/<id>/edit after redirects, which now reads as author <id> and slug "edit" (a reserved slug).
  if (isModuleId(author) && slug === "edit") return <Navigate to={`/modules/id/${author}/edit`} replace />
  return <ModulePage projectId={projectId} />
}

function ModulePage({ projectId }: { projectId?: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  const [search, setSearch] = useSearchParams()
  const pageQuery = useModulePage()
  const project = pageQuery.data?.project ?? null
  const can = pageQuery.data?.permissions
  const [error, setError] = useState("")
  const [notice, setNotice] = useState("")
  const [busy, setBusy] = useState(false)
  const [archive, setArchive] = useState<File | null>(null)

  // /modules/id/<id> keeps working, but shows the module's named address once it has one.
  useEffect(() => {
    if (projectId && project?.author) navigate(modulePath(project) + location.search, { replace: true })
  }, [projectId, project, navigate, location.search])

  const requested = search.get("ref") as PackageRef | null
  const ref = project && (requested && packageSha(project, requested) ? requested : defaultRef(project))
  const sha = project && ref ? packageSha(project, ref) : null
  const filesQuery = useQuery({
    queryKey: ["lua-package-files", project?.id, ref, sha], enabled: !!project && !!ref && !!sha,
    staleTime: Infinity, // Hash-addressed packages never change.
    queryFn: async ({ signal }) => {
      const response = await fetch(packageDownloadURL(project!, sha!), { signal, credentials: "same-origin" })
      if (!response.ok) throw new Error(`Package unavailable (${response.status})`)
      return readPackageFiles(new Uint8Array(await response.arrayBuffer()))
    },
  })
  const files = filesQuery.data
  const images = useMemo(() => new Map((files ?? []).filter(file => isImagePath(file.path))
    .map(file => [file.path, URL.createObjectURL(new Blob([new Uint8Array(file.bytes)]))])), [files])
  useEffect(() => () => { for (const url of images.values()) URL.revokeObjectURL(url) }, [images])
  const selected = files?.find(file => file.path === search.get("file")) ?? files?.find(file => file.path === "README.md")
  const about = files ? manifestSummary(files) : null

  // The default build stays out of the URL, so the page keeps following the latest release.
  function show(next: { ref?: PackageRef | null; file?: string | null; tab?: ModuleTab }) {
    setSearch(current => {
      const params = new URLSearchParams(current)
      // Opening a build or a file leaves the releases and contributors views.
      if (next.tab) params.set("tab", next.tab)
      else params.delete("tab")
      if (next.ref !== undefined) {
        if (next.ref && project && next.ref !== defaultRef(project)) params.set("ref", next.ref)
        else params.delete("ref")
        params.delete("file")
      }
      if (next.file) params.set("file", next.file)
      else if (next.file === null) params.delete("file")
      return params
    }, { replace: true })
  }

  async function mutate(action: () => Promise<unknown>, message: string) {
    setBusy(true)
    setError("")
    setNotice("")
    try {
      await action()
      await pageQuery.refetch()
      setNotice(message)
    } catch (e) {
      setError(errorMessage(e))
      // Conflicts must refresh revision before retry, never blindly reuse an old revision.
      if (e instanceof Error && "status" in e && e.status === 409) void pageQuery.refetch()
    } finally { setBusy(false) }
  }

  if (pageQuery.isPending) return <main className="container mx-auto px-4 py-10">Loading module…</main>
  if (!project || !can) return <main className="container mx-auto px-4 py-10"><Link to="/modules">← Modules</Link><p role="alert" className="mt-4">{pageQuery.error ? errorMessage(pageQuery.error) : "Module not found."}</p></main>

  const latest = latestRelease(project)
  const refIcon = ref === MAIN_REF ? project.main?.icon : project.releases.find(release => release.tag === ref)?.icon
  const workshop = modulePath(project, "/edit")
  const canTag = can.release && !!project.main && latest?.sha256 !== project.main.sha256
  // Contributors are only listed to people who can edit.
  const tab = search.get("tab") === "releases" ? "releases" : search.get("tab") === "contributors" && can.edit ? "contributors" : null
  const showReleases = tab === "releases"
  const removeRelease = (release: LuaRelease) => {
    if (window.confirm(release === latest ? `Delete ${release.tag}? Panels fall back to the previous release that still has files.` : `Delete ${release.tag}?`)) void mutate(() => deleteRelease(project.id, release.tag), `Deleted ${release.tag}.`)
  }
  const tagRelease = () => {
    const tag = window.prompt("Tag this release. Everyone running the module gets it:", nextReleaseTag(project.releases))?.trim()
    if (tag) void mutate(async () => { await createRelease(project.id, project.revision, tag); show({ ref: null }) }, `Released ${tag}.`)
  }

  const removeProject = async () => {
    if (!window.confirm(`Delete ${project.name}? This permanently deletes main, every release, contributor access, and stored files. People tracking it will no longer be able to use it.`)) return
    setBusy(true); setError(""); setNotice("")
    try {
      await deleteProject(project.id)
      navigate(project.author ? authorPath(project.author) : "/modules", { replace: true })
    } catch (e) {
      setError(errorMessage(e)); setBusy(false)
    }
  }

  return <div className="mx-auto flex w-full max-w-[2080px] items-start justify-center gap-6 px-4 py-8">
    <div className="hidden self-stretch 2xl:block">
      <AdRailStack primaryPlacement="module-left-rail" secondaryPlacement="module-left-rail-lower" railLayout="paired-wide" />
    </div>
    <main className="w-full min-w-0 max-w-6xl space-y-6">
      <Link className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground" to="/modules"><ArrowLeft className="size-4" /> All modules</Link>
      {/* Identity and actions on one row, then the description: like a repository header. */}
      <header className="space-y-3 border-b pb-5">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex size-11 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/40">
              <ModuleIcon name={refIcon} className="size-6 text-muted-foreground" />
            </span>
            <div className="min-w-0">
              <h1 className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xl font-semibold leading-tight">
                <span className="break-all">{project.name}</span>
                <span className="rounded-full border border-border px-2 py-0.5 text-xs font-normal text-muted-foreground">{kindLabel(project.kind)}</span>
                {can.edit && <PublishedBadge published={!!project.published} />}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {project.author ? <>by <Link to={authorPath(project.author)} className="font-medium text-foreground/80 hover:text-foreground hover:underline">{project.author}</Link></> : "Unnamed author"}
                <span className="mx-1.5">·</span>updated {formatDate(project.updated_at)}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ModuleStar key={project.id} project={project} canUse={can.use} />
            <Link className="inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-accent" to="/modules/api" title="Module API reference and FAQ"><BookOpen className="size-4" /> Docs</Link>
            {(project.kind === "panel" || project.kind === "report") && can.edit && <Link className="inline-flex h-9 items-center gap-2 rounded-md bg-primary-darker px-4 text-sm font-medium text-primary-foreground hover:bg-primary-darker/90" to={workshop}><Code2 className="size-4" /><span><span className="hidden sm:inline">Open in </span>Workshop</span></Link>}
            {can.edit && <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label="More actions" className="inline-flex size-9 items-center justify-center rounded-md border border-border hover:bg-accent"><MoreHorizontal className="size-4" /></button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onSelect={() => show({ tab: tab === "contributors" ? undefined : "contributors" })}><Users /> Contributors</DropdownMenuItem>
                {can.manage && <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" disabled={busy} onSelect={() => void removeProject()}><Trash2 /> Delete module</DropdownMenuItem>
                </>}
              </DropdownMenuContent>
            </DropdownMenu>}
          </div>
        </div>
        <ModuleDescription key={project.id} project={project} canEdit={can.release} onSaved={() => void pageQuery.refetch()} />
      </header>
      {can.manage && !project.author && <p className="rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
        This module has no named address yet. <Link className="text-primary underline underline-offset-2" to="/modules">Claim an author name</Link> to give it an address at /modules/&lt;you&gt;/{project.slug}.</p>}
      {error && <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">{error}{error.includes("revision") && " Reload the project before retrying."}</p>}
      {notice && <p role="status" className="rounded-md border border-emerald-600/30 bg-emerald-600/10 p-3 text-sm">{notice}</p>}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="min-w-0 space-y-4">
          {tab === "contributors" ? <ModuleContributors project={project} canManage={can.manage} onClose={() => show({})} /> :
          showReleases ? <ReleasesTable project={project} latest={latest} viewing={null} canRelease={can.release} busy={busy}
            onView={next => show({ ref: next })} onDelete={removeRelease} onClose={() => show({})} /> :
          !ref || !sha ? <div className={`${card} text-sm text-muted-foreground`}>{can.edit
            ? <>No files yet. {(project.kind === "panel" || project.kind === "report") ? "Open the Module Workshop and save to main, or upload" : "Upload"} a tar archive from Releases.</>
            : "This module has no source files yet."}</div> : <>
            <section aria-label="Files" className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
              <div className="flex flex-wrap items-center gap-3 border-b border-border bg-muted/30 px-4 py-2">
                <VersionPicker project={project} latest={latest} viewing={ref} onView={next => show({ ref: next })} />
                <span className="font-mono text-xs text-muted-foreground" title={sha}>{shortSha(sha)}</span>
                {files && <span className="text-xs text-muted-foreground">{files.length} {files.length === 1 ? "file" : "files"}</span>}
                <a className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground" href={packageDownloadURL(project, sha)} download={`${project.slug}-${shortSha(sha)}.zip`}><Download className="size-3.5" /> Download</a>
              </div>
              {filesQuery.isPending ? <p className="p-4 text-sm text-muted-foreground">Loading files…</p>
                : filesQuery.isError ? <p role="alert" className="p-4 text-sm text-destructive">{filesQuery.error.message}</p>
                : <ul className="divide-y divide-border/60">{files!.map(file => <li key={file.path}>
                  <button type="button" onClick={() => show({ file: file.path })} aria-current={selected?.path === file.path}
                    className={`flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left text-sm hover:bg-muted/60 ${selected?.path === file.path ? "bg-muted" : ""}`}>
                    {fileIcon(file.path)}<span className="min-w-0 flex-1 truncate font-mono text-[13px]">{file.path}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">{formatBytes(file.bytes.byteLength)}</span>
                  </button>
                </li>)}</ul>}
            </section>
            {files && <section aria-label={selected?.path ?? "README"} className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-sm">
              <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-4 py-2 text-sm font-medium">
                {fileIcon(selected?.path ?? "README.md")}<span className="font-mono text-[13px]">{selected?.path ?? "README.md"}</span>
                {selected && selected.path !== "README.md" && files.some(file => file.path === "README.md") &&
                  <button type="button" className="ml-auto cursor-pointer text-xs font-normal text-muted-foreground hover:text-foreground" onClick={() => show({ file: null })}>Show README</button>}
              </div>
              {selected ? <FileViewer file={selected} images={images} />
                : <p className="p-6 text-sm text-muted-foreground">This build has no README.md. {(project.kind === "panel" || project.kind === "report") && can.edit && <>Add one from the README.md tab in the <Link className="text-primary underline underline-offset-2" to={workshop}>Module Workshop</Link>.</>}</p>}
            </section>}
          </>}
        </div>
        <aside className="space-y-4">
          <section className={`${card} space-y-3 text-sm`} aria-label="About">
            <h2 className="font-semibold">About</h2>
            {about ? <dl className="space-y-2 text-xs">
              <div><dt className="text-muted-foreground">Streams</dt><dd className="mt-1 flex flex-wrap gap-1">{about.streams.length ? about.streams.map(stream =>
                <span key={stream} className="rounded bg-muted px-1.5 py-0.5 font-mono">{stream}</span>) : <span className="text-muted-foreground">None</span>}</dd></div>
              <div><dt className="text-muted-foreground">Capabilities</dt><dd className="mt-1 font-mono">{about.capabilities.join(", ") || "None"}</dd></div>
              <div><dt className="text-muted-foreground">Replays</dt><dd className="mt-1">{about.streamScope === "instance" ? "Whole instance" : "Selected encounters"}{about.maxEvents !== undefined && `, up to ${about.maxEvents.toLocaleString()} events`}</dd></div>
              <div><dt className="text-muted-foreground">Replay mode</dt><dd className="mt-1">{about.replay === "incremental" ? "Follows the playhead" : about.replay === "full" ? "Whole fight, marks the playhead" : "Not supported"}</dd></div>
            </dl> : <p className="text-xs text-muted-foreground">{ref ? "Details appear once the files load." : "Details appear once a build exists."}</p>}
            {/* Where it shows up: publishing puts it in the gallery, flavor tags choose which sites. */}
            <ModulePublishing key={`publishing-${project.id}`} project={project} canEdit={can.edit} onSaved={() => void pageQuery.refetch()} />
            <ModuleFlavorTags project={project} canEdit={can.release} onSaved={() => void pageQuery.refetch()} />
            {can.edit && <dl className="space-y-2 text-xs">
              <div><dt className="text-muted-foreground">Address</dt><dd className="mt-1 font-mono">/{project.slug} · revision {project.revision}</dd></div>
            </dl>}
            {/* Cost stays with the people building the module; visitors never see it. */}
            {can.edit && (project.kind === "panel" || project.kind === "report") && <ModuleAiUsage projectId={project.id} />}
            <p className="border-t border-border pt-3 text-xs text-muted-foreground">Created {formatDate(project.created_at)} · <Link className="text-primary underline-offset-2 hover:underline" to="/modules/api">API reference</Link></p>
          </section>
          <ModuleReleases project={project} latest={latest} viewing={sha && !tab ? ref : null} canTag={canTag} canRelease={can.release} busy={busy}
            onView={next => show({ ref: next })} onTag={tagRelease} onDelete={removeRelease} onShowAll={() => show({ tab: "releases" })}>
            {can.edit && <details className="mt-4 border-t border-border pt-3 text-xs">
              <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-muted-foreground hover:text-foreground"><Upload className="size-3.5" /> Upload a tar archive</summary>
              <div className="mt-2 space-y-2">
                <p className="text-muted-foreground">An uncompressed tar with project.json at its root, a Lua entrypoint and an optional README.md. It replaces main.</p>
                <input type="file" accept=".tar,application/x-tar" className="block w-full" onChange={event => setArchive(event.target.files?.[0] ?? null)} />
                <button className={smallButton} type="button" disabled={busy || !archive} onClick={() => { if (archive) void mutate(() => uploadDraft(project.id, project.revision, archive), "Uploaded to main.") }}>Upload draft</button>
              </div>
            </details>}
          </ModuleReleases>
        </aside>
      </div>
    </main>
    <AdRailStack primaryPlacement="module-right-rail" secondaryPlacement="module-right-rail-lower" railLayout="paired-wide" />
  </div>
}

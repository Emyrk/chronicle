import { useEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowUpRight, ChevronLeft, ChevronRight, LockKeyhole, Package, Search, X } from "lucide-react";
import { format } from "date-fns";
import { useArmoryPlayer } from "@/api/queries";
import { LootHistoryAccessError, useArmoryLootHistory } from "@/api/armoryLootHistory";
import { useItemTooltip } from "@/api/gamedata";
import type { ArmoryLootItem, ArmoryPlayer } from "@/api/typesGenerated";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ItemTooltip } from "@/components/ui/ItemTooltip/ItemTooltip";
import { iconUrl } from "@/config/iconUrl";
import { formatClassLabel, formatRaceLabel } from "./characterDisplay";
import { CursorTooltip, type CursorPos } from "./overview/CursorTooltip";
import { getClassColorVar, getQualityBorderClass, getQualityTextClass } from "./types";
import {
  filterLootHistory,
  groupLootByMonth,
  LOOT_QUALITIES,
  LOOT_SORTS,
  paginateLoot,
  sortLootHistory,
  summarizeLootHistory,
  type LootSort,
} from "./lootHistoryModel";

const SELECT_CLASS = "h-9 w-full rounded-md border border-input bg-background/60 px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

function qualityColor(quality: number) {
  const name = LOOT_QUALITIES[quality]?.toLowerCase();
  return name && quality <= 6 ? `var(--color-quality-${name})` : "var(--color-quality-common)";
}

export function LootHistoryPage() {
  const { realmName, playerIdentifier } = useParams<{ realmName: string; playerIdentifier: string }>();
  const { history, allowed, checking, permissionError } = useArmoryLootHistory(realmName, playerIdentifier);
  const player = useArmoryPlayer(realmName, playerIdentifier);
  const armoryHref = `/armory/${encodeURIComponent(realmName ?? "")}/${encodeURIComponent(playerIdentifier ?? "")}`;

  let body: ReactNode;
  if (checking) body = <LootSkeleton label="Checking access…" />;
  else if (permissionError) body = <Notice role="alert">Unable to check access. Please refresh and try again.</Notice>;
  else if (!allowed || history.error instanceof LootHistoryAccessError) body = <LockedLoot />;
  else if (history.isPending) body = <LootSkeleton label="Loading loot history…" />;
  else if (history.isError) body = (
    <Notice role="alert">
      <p>{history.error.message}</p>
      <Button variant="outline" size="sm" className="mt-3" onClick={() => void history.refetch()}>Try again</Button>
    </Notice>
  );
  else body = <LootHistoryItems items={history.data.items} iconBaseUrl={player.data?.icon_base_url} />;

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
      <Link to={armoryHref} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" />Back to armory
      </Link>
      <LootHeader player={player.data} />
      {body}
    </main>
  );
}

function LootHeader({ player }: { player?: ArmoryPlayer }) {
  const classColor = player ? getClassColorVar(player.class) : "var(--color-quality-legendary)";
  return (
    <header
      className="relative overflow-hidden rounded-xl border bg-card px-6 py-6"
      style={{ backgroundImage: `radial-gradient(120% 140% at 0% 0%, color-mix(in oklab, ${classColor} 16%, transparent), transparent 60%)` }}
    >
      <div className="absolute inset-x-0 top-0 h-0.5" style={{ backgroundColor: classColor }} />
      <Package aria-hidden className="pointer-events-none absolute -right-6 -bottom-8 size-40 text-foreground/[0.03]" />
      <p className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-[0.18em] text-amber-400/90">
        <Package className="size-3.5" />Loot history
      </p>
      <h1 className="mt-2 text-3xl font-bold tracking-tight">
        {player?.name ? <><span style={{ color: classColor }}>{player.name}</span><span className="text-foreground/80">'s loot</span></> : "Loot history"}
      </h1>
      {player && (
        <p className="mt-1 text-sm text-muted-foreground">
          {player.guild_name && <>&lt;{player.guild_name}&gt; · </>}
          {player.level > 0 && <>Level {player.level} </>}{formatRaceLabel(player.race)} {formatClassLabel(player.class)}
        </p>
      )}
      <p className="mt-3 max-w-2xl text-sm text-muted-foreground/80">
        Every recorded item across this character's lifetime. Quantities and first received dates reflect uploaded logs.
      </p>
    </header>
  );
}

function Notice({ role, children }: { role?: string; children: ReactNode }) {
  return <div role={role} className="rounded-xl border bg-card p-8 text-center text-sm">{children}</div>;
}

function LootSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-4">
      <p role="status" className="sr-only">{label}</p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => <div key={i} className="h-[74px] animate-pulse rounded-lg border bg-card" />)}
      </div>
      <div className="space-y-2 rounded-xl border bg-card p-4">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 py-1.5">
            <div className="size-10 animate-pulse rounded-md bg-muted" />
            <div className="h-3.5 animate-pulse rounded bg-muted" style={{ width: `${30 + ((i * 17) % 35)}%` }} />
          </div>
        ))}
      </div>
    </div>
  );
}

const TEASER_QUALITIES = [4, 3, 4, 2, 5, 3];

function LockedLoot() {
  return (
    <div className="relative overflow-hidden rounded-xl border bg-card">
      <div aria-hidden className="space-y-1 p-4 opacity-60 blur-[3px] select-none">
        {TEASER_QUALITIES.map((quality, i) => (
          <div key={i} className="flex items-center gap-3 py-2">
            <div className="size-10 rounded-md border-2 bg-muted" style={{ borderColor: qualityColor(quality) }} />
            <div className="h-3.5 rounded" style={{ width: `${28 + ((i * 19) % 30)}%`, backgroundColor: qualityColor(quality), opacity: 0.45 }} />
            <div className="ml-auto h-3 w-20 rounded bg-muted" />
          </div>
        ))}
      </div>
      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-card/40 via-card/85 to-card p-6">
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-full border border-sky-400/30 bg-sky-500/10 shadow-[0_0_24px_-4px] shadow-sky-500/40">
            <LockKeyhole className="size-5 text-sky-300" />
          </div>
          <h2 className="text-lg font-semibold">Unlock lifetime loot history</h2>
          <p className="mt-2 mb-4 text-sm text-muted-foreground">Revered supporters can explore the full recorded loot history of any character.</p>
          <Button asChild><Link to="/supporter">Get Revered</Link></Button>
        </div>
      </div>
    </div>
  );
}

export function LootHistoryItems({ items, iconBaseUrl }: { items: readonly ArmoryLootItem[]; iconBaseUrl?: string }) {
  const [search, setSearch] = useState("");
  const [quality, setQuality] = useState("all");
  const [source, setSource] = useState("all");
  const [sort, setSort] = useState<LootSort>("recent");
  const [page, setPage] = useState(0);
  // Only enter/leave update this; the tooltip tracks the cursor itself so the list doesn't re-render on mousemove.
  const [hover, setHover] = useState<{ itemId: number; pos: CursorPos } | null>(null);
  const listTop = useRef<HTMLElement>(null);

  if (!items.length) {
    return (
      <Notice>
        <Package className="mx-auto mb-3 size-8 text-muted-foreground/50" />
        <p className="text-muted-foreground">No loot has been recorded for this character.</p>
      </Notice>
    );
  }

  const summary = summarizeLootHistory(items);
  const filtered = sortLootHistory(filterLootHistory(items, search, quality, source), sort);
  const paged = paginateLoot(filtered, page);
  const sources = [...new Set(items.map((item) => item.instance_name))].sort();
  const qualityCounts = new Map<number, number>();
  for (const item of items) qualityCounts.set(item.quality, (qualityCounts.get(item.quality) ?? 0) + 1);
  const qualities = [...qualityCounts.keys()].sort((a, b) => b - a);
  const filtering = search !== "" || quality !== "all" || source !== "all";
  const clear = () => { setSearch(""); setQuality("all"); setSource("all"); setPage(0); };
  const grouped = sort === "recent" || sort === "oldest";
  const goToPage = (next: number) => {
    setPage(next);
    listTop.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  const renderRow = (item: ArmoryLootItem) => (
    <LootRow
      key={item.item_id}
      item={item}
      iconBaseUrl={iconBaseUrl}
      onHover={(pos) => setHover(pos ? { itemId: item.item_id, pos } : null)}
    />
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Unique items" value={summary.unique.toLocaleString()} />
        <Stat label="Items received" value={summary.total.toLocaleString()} />
        <Stat label="Epic or better" value={summary.epicPlus.toLocaleString()} color={qualityColor(4)} />
        <Stat label="First loot" value={summary.first ? format(new Date(summary.first), "MMM yyyy") : "—"} hint={`${summary.sources} ${summary.sources === 1 ? "source" : "sources"}`} />
      </div>

      <section ref={listTop} className="scroll-mt-4 rounded-xl border bg-card">
        <div className="space-y-3 border-b p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_200px_160px]">
            <label className="relative">
              <span className="sr-only">Search items</span>
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input className="pl-9" value={search} onChange={(e) => { setSearch(e.target.value); setPage(0); }} placeholder="Search by item name or ID…" />
            </label>
            <label>
              <span className="sr-only">First recorded source</span>
              <select className={SELECT_CLASS} value={source} onChange={(e) => { setSource(e.target.value); setPage(0); }}>
                <option value="all">All sources</option>
                {sources.map((s) => <option key={s} value={s}>{s || "Unknown source"}</option>)}
              </select>
            </label>
            <label>
              <span className="sr-only">Sort by</span>
              <select className={SELECT_CLASS} value={sort} onChange={(e) => { setSort(e.target.value as LootSort); setPage(0); }}>
                {Object.entries(LOOT_SORTS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Quality">
            <QualityChip active={quality === "all"} onClick={() => { setQuality("all"); setPage(0); }} label="All" count={items.length} />
            {qualities.map((q) => (
              <QualityChip
                key={q}
                active={quality === String(q)}
                onClick={() => { setQuality(quality === String(q) ? "all" : String(q)); setPage(0); }}
                label={LOOT_QUALITIES[q] ?? `Quality ${q}`}
                count={qualityCounts.get(q) ?? 0}
                color={qualityColor(q)}
              />
            ))}
          </div>
        </div>

        <div className="flex items-start justify-between gap-3 px-4 py-2 text-xs text-muted-foreground">
          <div className="space-y-0.5">
            <p role="status">
              {filtered.length === items.length ? `${items.length.toLocaleString()} unique items` : `${filtered.length.toLocaleString()} of ${items.length.toLocaleString()} unique items`}
            </p>
            <p>
              <span className="font-mono text-foreground/80">×N</span> is the total received since the first drop. Each log link opens the raid where the item first dropped.
            </p>
          </div>
          {filtering && (
            <button type="button" onClick={clear} className="inline-flex shrink-0 items-center gap-1 hover:text-foreground">
              <X className="size-3" />Clear filters
            </button>
          )}
        </div>

        {!filtered.length ? (
          <div className="border-t py-12 text-center text-sm">
            <p className="text-muted-foreground">No items match your filters.</p>
            <Button variant="ghost" size="sm" className="mt-2" onClick={clear}>Clear filters</Button>
          </div>
        ) : grouped ? (
          groupLootByMonth(paged.items).map((group) => (
            <div key={group.key}>
              <h3 className="sticky top-0 z-10 flex items-baseline justify-between border-y bg-muted/60 px-4 py-1.5 text-xs font-semibold tracking-wide text-muted-foreground backdrop-blur">
                {format(group.date, "MMMM yyyy")}
                <span className="font-normal">{group.items.length} {group.items.length === 1 ? "item" : "items"}</span>
              </h3>
              <ul className="divide-y divide-border/40">{group.items.map(renderRow)}</ul>
            </div>
          ))
        ) : (
          <ul className="divide-y divide-border/40 border-t">{paged.items.map(renderRow)}</ul>
        )}

        {paged.pageCount > 1 && (
          <nav aria-label="Loot pages" className="flex items-center justify-between gap-3 border-t px-4 py-3 text-xs text-muted-foreground">
            <span>
              Showing {(paged.start + 1).toLocaleString()}–{(paged.start + paged.items.length).toLocaleString()} of {filtered.length.toLocaleString()}
            </span>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={paged.page === 0} onClick={() => goToPage(paged.page - 1)}>
                <ChevronLeft className="size-4" />Previous
              </Button>
              <span className="font-mono tabular-nums">{paged.page + 1} / {paged.pageCount}</span>
              <Button variant="outline" size="sm" disabled={paged.page >= paged.pageCount - 1} onClick={() => goToPage(paged.page + 1)}>
                Next<ChevronRight className="size-4" />
              </Button>
            </div>
          </nav>
        )}
      </section>

      {hover && <HoverItemTooltip key={hover.itemId} itemId={hover.itemId} initialPos={hover.pos} />}
    </div>
  );
}

function HoverItemTooltip({ itemId, initialPos }: { itemId: number; initialPos: CursorPos }) {
  const [pos, setPos] = useState(initialPos);
  const tooltip = useItemTooltip(itemId > 0 ? { itemId } : null);
  useEffect(() => {
    const onMove = (e: MouseEvent) => setPos({ x: e.clientX, y: e.clientY });
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
  }, []);
  if (!tooltip.data) return null;
  return <CursorTooltip pos={pos}><ItemTooltip item={tooltip.data} /></CursorTooltip>;
}

function Stat({ label, value, hint, color }: { label: string; value: string; hint?: string; color?: string }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <p className="text-2xs font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-mono text-xl font-semibold tabular-nums" style={color ? { color } : undefined}>{value}</p>
      {hint && <p className="text-2xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function QualityChip({ active, onClick, label, count, color }: { active: boolean; onClick: () => void; label: string; count: number; color?: string }) {
  const style = color ? ({ "--chip": color } as CSSProperties) : undefined;
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      style={style}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors ${
        active
          ? color ? "border-[var(--chip)] bg-[color-mix(in_oklab,var(--chip)_15%,transparent)] text-foreground" : "border-foreground/40 bg-foreground/10 text-foreground"
          : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground"
      }`}
    >
      {color && <span className="size-2 rounded-full bg-[var(--chip)]" />}
      {label}
      <span className="font-mono text-2xs opacity-70">{count}</span>
    </button>
  );
}

function LootRow({ item, iconBaseUrl, onHover }: { item: ArmoryLootItem; iconBaseUrl?: string; onHover: (pos: CursorPos | null) => void }) {
  const color = qualityColor(item.quality);
  const firstDate = format(new Date(item.received_at), "MMM d, yyyy");
  const hoverProps = {
    onMouseEnter: (e: ReactMouseEvent<HTMLElement>) => onHover({ x: e.clientX, y: e.clientY }),
    onMouseLeave: () => onHover(null),
  };
  return (
    <li className="group flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/30">
      <div className="shrink-0 cursor-help" {...hoverProps}>
        <div
          className={`relative size-10 overflow-hidden rounded-md border-2 bg-popover ${getQualityBorderClass(item.quality)}`}
          style={{ boxShadow: item.quality >= 3 ? `0 0 12px -3px ${color}` : undefined }}
        >
          {item.icon ? <img alt="" loading="lazy" src={iconUrl(item.icon, iconBaseUrl)} className="size-full" /> : <Package className="m-auto mt-2 size-5 text-muted-foreground" />}
        </div>
      </div>
      <div className="min-w-0 grow">
        <div className="flex items-center gap-2">
          <span className={`cursor-help truncate font-medium ${getQualityTextClass(item.quality)}`} {...hoverProps}>
            {item.item_name}
          </span>
          {item.quantity > 1 && (
            <span
              className="shrink-0 rounded bg-foreground/10 px-1.5 py-0.5 font-mono text-2xs tabular-nums text-foreground/80"
              title={`Received ${item.quantity.toLocaleString()} times in total since ${firstDate}`}
            >
              ×{item.quantity.toLocaleString()} total
            </span>
          )}
        </div>
        <p className="truncate text-xs text-muted-foreground">
          First drop:{" "}
          <Link
            to={`/instances/${item.instance_slug || item.instance_id}`}
            title="Open the log where this item first dropped"
            className="inline-flex items-center gap-0.5 underline decoration-muted-foreground/30 underline-offset-2 transition-colors hover:text-primary hover:decoration-primary"
          >
            {item.instance_name || "View log"}
            <ArrowUpRight className="size-3 shrink-0" />
          </Link>
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="hidden text-2xs uppercase tracking-wider text-muted-foreground/70 sm:block">First received</p>
        <time dateTime={item.received_at} className="font-mono text-xs text-muted-foreground tabular-nums">{firstDate}</time>
      </div>
    </li>
  );
}

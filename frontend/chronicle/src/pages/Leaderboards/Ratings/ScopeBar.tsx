import type { RaceFilter } from "../raceFilter"
import { Popover } from "radix-ui"
import { Fragment, useState, type ReactNode } from "react"
import { ChevronDown, ChevronRight, RotateCcw, SlidersHorizontal, UserRound } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/DropdownMenu/DropdownMenu"
import { ICON_CDN, iconUrl } from "@/config/iconUrl"
import { getRaceIconUrl } from "@/pages/ArmoryPage/characterDisplay"
import { ClassIcon } from "@/pages/RaidPlanner/ClassIcon"
import { CLASS_CSS_VAR, CLASS_DISPLAY } from "@/pages/Rankings/classDisplay"
import { MOLTEN_CORE_BOSSES, scopeKind, type RatingScope } from "./ratingBoards.fixtures"
import { CLASS_FILTER_ORDER } from "./leaderboardClassOrder"
import { BossPortrait, SpecIcon } from "./RatingParts"

/** Boss, class, and spec pickers: where you are, and the way to go anywhere else. */
export function ScopeBar({
  races,
  raceDisabled,
  scope,
  specs,
  subSpecs = [],
  onChange,
  bosses = MOLTEN_CORE_BOSSES,
  optionalBosses,
  showBoss = true,
  classDisabled,
  extra,
  compact = false,
  compactSummary,
  compactIndicator,
}: {
  races?: RaceFilter
  /** Why the race picker is unavailable (e.g. guild boards, other tabs); dims it when set. */
  raceDisabled?: string
  scope: RatingScope
  specs: string[]
  /** Subspecs of the chosen spec, shown after it when there are any. */
  subSpecs?: string[]
  onChange: (scope: RatingScope) => void
  bosses?: readonly string[]
  /** Bosses a clear can skip; listed last in the boss picker, under an "Optional" heading. */
  optionalBosses?: ReadonlySet<string>
  /** Hide the boss picker when bosses are chosen elsewhere (e.g. the encounter sidebar). */
  showBoss?: boolean
  /** Why the class picker is unavailable (e.g. guild boards); dims it when set. */
  classDisabled?: string
  /** Extra controls (role, characters/guilds) placed at the end of the bar. */
  extra?: ReactNode
  /** Collapse the controls behind one compact trigger on narrow layouts. */
  compact?: boolean
  /** Current choices shown beside the compact trigger. */
  compactSummary?: ReactNode
  /** Compact visual summary, such as selected class icons. */
  compactIndicator?: ReactNode
}) {
  const ALL = "all"
  const racePicker = races && (raceDisabled ? (
    <div title={raceDisabled} aria-disabled className="cursor-not-allowed opacity-30 grayscale">
      <div className="pointer-events-none">
        <RacePicker compact={compact} races={races} value={[]} onChange={() => {}} disabled />
      </div>
    </div>
  ) : (
    <RacePicker compact={compact} races={races} value={scope.races ?? []} onChange={(value) => onChange({ ...scope, races: value.length ? value : undefined })} />
  ))
  const reset = ((scope.races?.length ?? 0) > 0 || scopeKind(scope) !== "raid") && (
    <button
      type="button"
      onClick={() => onChange({})}
      className="cursor-pointer inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs text-muted-foreground transition-colors hover:bg-white/5 hover:text-foreground"
    >
      <RotateCcw className="size-3.5" />
      <span className={compact ? "sr-only" : undefined}>Whole raid</span>
    </button>
  )
  const controls = (
    <>
      {showBoss && (
        <>
          <Picker
            label="Boss"
            value={scope.boss ?? ALL}
            options={[
              { value: ALL, label: "All bosses" },
              ...[...bosses.filter((b) => !optionalBosses?.has(b)), ...bosses.filter((b) => optionalBosses?.has(b))].map((b) => ({
                value: b,
                label: b,
                icon: <BossPortrait boss={b} size="sm" />,
                group: optionalBosses?.has(b) ? "Optional" : undefined,
              })),
            ]}
            onChange={(v) => onChange({ ...scope, boss: v === ALL ? undefined : v })}
          />
          {!compact && <ChevronRight className="size-3.5 text-muted-foreground/50" aria-hidden />}
        </>
      )}
      {compact ? (
        <div className="flex w-full flex-wrap items-center justify-between gap-1 [&>[role=group]>button]:px-1.5">
          {racePicker}
          {extra}
        </div>
      ) : racePicker}
      {classDisabled ? (
        <div title={classDisabled} aria-disabled className="pointer-events-auto cursor-not-allowed opacity-30 grayscale">
          <div className="pointer-events-none flex flex-wrap items-center gap-2">
            <ClassSpecPicker compact={compact} scope={scope} specs={specs} subSpecs={subSpecs} onChange={onChange} />
          </div>
        </div>
      ) : (
        <ClassSpecPicker compact={compact} scope={scope} specs={specs} subSpecs={subSpecs} onChange={onChange} />
      )}
      {!compact && (
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {extra}
          {reset}
        </div>
      )}
    </>
  )

  if (compact) {
    return (
      <div className="relative flex items-center border-t border-white/10 bg-card/90 backdrop-blur-sm" role="group" aria-label="Leaderboard scope">
        <Popover.Root>
          <Popover.Trigger className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 px-3 py-2.5 text-left transition-colors hover:bg-white/[.03]">
            <SlidersHorizontal className="size-4 shrink-0 text-primary" aria-hidden />
            <span className="text-xs font-semibold">Filters</span>
            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{compactSummary}</span>
            {compactIndicator}
            <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" aria-hidden />
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content
              aria-label="Leaderboard filters"
              sideOffset={4}
              collisionPadding={8}
              className="styled-scrollbar z-50 flex max-h-[var(--radix-popover-content-available-height)] w-[calc(100vw-1.5rem)] flex-wrap items-center gap-2 overflow-y-auto overscroll-contain rounded-md border border-white/10 bg-card p-3 shadow-xl"
            >
              {controls}
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
        {reset}
      </div>
    )
  }

  return (
    <div
      className="relative flex flex-wrap items-center gap-2 border-t border-white/5 bg-black/20 px-3 py-2.5 sm:px-5"
      role="group"
      aria-label="Leaderboard scope"
    >
      {controls}
    </div>
  )
}

/**
 * Every class as an icon; picking one reveals its specs alongside. Clicking
 * the chosen class or spec again widens back out.
 */
function ClassSpecPicker({
  compact,
  scope,
  specs,
  subSpecs,
  onChange,
}: {
  compact?: boolean
  scope: RatingScope
  specs: string[]
  subSpecs: string[]
  onChange: (scope: RatingScope) => void
}) {
  const color = scope.cls ? CLASS_CSS_VAR[scope.cls] : undefined
  return (
    <>
      <div role="group" aria-label="Class" className={compact ? "flex w-full flex-wrap items-center justify-between" : "flex flex-wrap items-center gap-1"}>
        {CLASS_FILTER_ORDER.map((c) => {
          const on = scope.cls === c
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              aria-label={CLASS_DISPLAY[c]}
              title={on ? `${CLASS_DISPLAY[c]}: click again for all classes` : CLASS_DISPLAY[c]}
              onClick={() => onChange({ boss: scope.boss, races: scope.races, cls: on ? undefined : c })}
              className={cn(
                "cursor-pointer rounded-md p-0.5 transition-all hover:opacity-100 hover:grayscale-0",
                scope.cls && !on && "opacity-40 grayscale",
              )}
              style={on ? { boxShadow: `0 0 0 2px ${CLASS_CSS_VAR[c]}` } : undefined}
            >
              <ClassIcon cls={c} className="size-7 rounded-sm" />
            </button>
          )
        })}
      </div>
      {scope.cls && specs.length > 0 && (
        <>
          {!compact && <ChevronRight className="size-3.5 text-muted-foreground/50" aria-hidden />}
          <div role="group" aria-label={`${CLASS_DISPLAY[scope.cls]} spec`} className="flex flex-wrap items-center gap-1">
            {specs.map((sp) => {
              const on = scope.spec === sp
              return (
                <button
                  key={sp}
                  type="button"
                  aria-pressed={on}
                  aria-label={sp}
                  title={on ? `${sp}: click again for all specs` : sp}
                  onClick={() => onChange({ boss: scope.boss, races: scope.races, cls: scope.cls, spec: on ? undefined : sp })}
                  className={cn(
                    "flex h-8 cursor-pointer items-center gap-1.5 rounded-md border pr-2.5 pl-1 text-xs transition-colors",
                    compact && "gap-1 px-0.5",
                    on ? "bg-white/5" : "border-transparent text-muted-foreground hover:bg-white/5 hover:text-foreground",
                  )}
                  style={on ? { borderColor: color, color } : undefined}
                >
                  <SpecIcon cls={scope.cls!} spec={sp} className={cn("size-6 rounded-sm", scope.spec && !on && "opacity-50")} />
                  {sp}
                </button>
              )
            })}
          </div>
        </>
      )}
      {scope.cls && scope.spec && subSpecs.length > 0 && (
        <>
          {!compact && <ChevronRight className="size-3.5 text-muted-foreground/50" aria-hidden />}
          <div
            role="group"
            aria-label={`${scope.spec} subspec`}
            title="Subspecs split a spec into ranking cohorts by detected talent build"
            className="flex flex-wrap items-center gap-1"
          >
            {/* An empty subspec is an exact cohort; undefined includes every subspec. */}
            {["", ...subSpecs.filter(Boolean)].map((sub) => {
              const label = sub || "None"
              const on = scope.subSpec === sub
              return (
                <button
                  key={sub}
                  type="button"
                  aria-pressed={on}
                  title={on ? `${scope.spec} (${label}): click again for every ${scope.spec}` : `${scope.spec} (${label})`}
                  onClick={() => onChange({ ...scope, subSpec: on ? undefined : sub })}
                  className={cn(
                    "flex h-8 cursor-pointer items-center rounded-md border px-2.5 text-xs transition-colors",
                    on ? "bg-white/5" : "border-white/10 text-muted-foreground hover:bg-white/5 hover:text-foreground",
                  )}
                  style={on ? { borderColor: color, color } : undefined}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </>
      )}
    </>
  )
}

interface PickerOption {
  value: string
  label: string
  icon?: ReactNode
  color?: string
  /** Options sharing a group are listed under a heading, e.g. "Optional". */
  group?: string
}

function Picker({
  label,
  value,
  options,
  onChange,
  disabled,
  placeholder,
}: {
  label: string
  value: string
  options: PickerOption[]
  onChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
}) {
  const current = options.find((o) => o.value === value) ?? options[0]
  const narrowed = current !== options[0]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`${label}: ${disabled && placeholder ? placeholder : current.label}`}
        className={cn(
          "cursor-pointer flex h-9 min-w-36 items-center gap-2 rounded-md border bg-background/60 pr-2 pl-2.5 text-left text-sm transition-colors outline-none hover:bg-white/5 focus-visible:border-ring disabled:pointer-events-none disabled:opacity-50",
          narrowed && "border-[color:var(--metric)]/60",
        )}
      >
        {current.icon}
        <span className="flex min-w-0 flex-col leading-tight">
          <span className="text-[10px] tracking-wider text-muted-foreground uppercase">{label}</span>
          <span className={cn("truncate", !narrowed && "text-muted-foreground")} style={{ color: narrowed ? current.color : undefined }}>
            {disabled && placeholder ? placeholder : current.label}
          </span>
        </span>
        <ChevronDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="styled-scrollbar min-w-48">
        <DropdownMenuRadioGroup value={value} onValueChange={onChange}>
          {options.map((o, i) => (
            <Fragment key={o.value}>
              {o.group && o.group !== options[i - 1]?.group && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">{o.group}</DropdownMenuLabel>
                </>
              )}
              <DropdownMenuRadioItem value={o.value} className="gap-2">
                {o.icon}
                <span style={{ color: o.color }}>{o.label}</span>
              </DropdownMenuRadioItem>
            </Fragment>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** How many chosen faces the race trigger shows before counting the rest. */
const RACE_FACES_SHOWN = 3

// The compiled server's icon set may not contain race_* portraits.
function RaceFace({ race, className }: { race: string; className: string }) {
  const [failed, setFailed] = useState(false)
  if (failed || race === "Skyborne") return <UserRound aria-hidden className={className} />
  const src = race === "Draenei"
    ? iconUrl("achievement_character_draenei_male", `${ICON_CDN}/azerothcore`)
    : getRaceIconUrl(race, "Male", `${ICON_CDN}/turtle`)
  return <img src={src} alt="" className={cn("rounded-sm bg-black/30", className)} onError={() => setFailed(true)} />
}

/** A face that opens a checklist of race faces; any number can be checked. */
function RacePicker({ compact, races, value, onChange, disabled }: { compact?: boolean; races: RaceFilter; value: string[]; onChange: (value: string[]) => void; disabled?: boolean }) {
  const faceLimit = compact ? 1 : RACE_FACES_SHOWN
  const chosen = races.options.filter((o) => value.includes(o.value))
  const label = chosen.length ? chosen.map((o) => o.label).join(", ") : "All races"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`Race: ${label}`}
        title={`Race: ${label}`}
        className={cn(
          "flex h-9 cursor-pointer items-center gap-1 rounded-md border bg-background/60 pr-1.5 pl-1 text-xs transition-colors outline-none hover:bg-white/5 focus-visible:border-ring",
          chosen.length > 0 && "border-[color:var(--metric)]/60",
        )}
      >
        {chosen.length === 0 && (
          <span className="flex size-7 items-center justify-center rounded-sm bg-white/5 text-muted-foreground">
            <UserRound className="size-4" aria-hidden />
          </span>
        )}
        {chosen.slice(0, faceLimit).map((o) => (
          <RaceFace key={o.value} race={o.value} className="size-7" />
        ))}
        {chosen.length > faceLimit && <span className="px-0.5 text-muted-foreground">+{chosen.length - faceLimit}</span>}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="styled-scrollbar min-w-44">
        <DropdownMenuLabel className="text-[10px] font-medium tracking-wider text-muted-foreground uppercase">Race</DropdownMenuLabel>
        {races.options.map((o) => (
          <DropdownMenuCheckboxItem
            key={o.value}
            checked={value.includes(o.value)}
            // Stay open so several races can be checked in one visit.
            onSelect={(event) => event.preventDefault()}
            onCheckedChange={(checked) =>
              onChange(races.options.map((option) => option.value).filter((race) => (race === o.value ? checked : value.includes(race))))
            }
          >
            <RaceFace race={o.value} className="size-6" />
            {o.label}
          </DropdownMenuCheckboxItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={chosen.length === 0} onSelect={() => onChange([])}>
          All races
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

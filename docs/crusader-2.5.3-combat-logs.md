# Crusader 2.5.3 combat logs

## Format

The **Crusader 2.5.3** format (`crusader_2_5_3_cc`) targets Crusader Storm's
2.5.3 client. It is separate from Blizzard's normal `v9-cleu` format and from
HermesProxy 1.14.2. It shares the latter's transport adapter, not its client
identity or game data selection.

The supplied `WoWCombatLog-120326_201805.txt` reports:

```text
COMBAT_LOG_VERSION,9,ADVANCED_LOG_ENABLED,0,BUILD_VERSION,2.5.3,PROJECT_ID,5
```

Observed differences from the normal v9 adapter:

- Timestamps have month/day but no year or UTC offset.
- Damage, heal, cast-success, and resource events can carry a 16-field advanced
  block, even with advanced logging disabled. The normal v9 adapter expects 18.
- Modern GUIDs (`Player-…`, `Creature-…`, `Pet-…`) need normalization.
- Player names have a trailing `-` without a realm suffix.
- Blank lines occur between records.

The new constructor is `modern.NewCrusader253`. The existing CLEU parser decodes
combat events; the existing 3.3.5a Companion decoder handles optional addon data.
Neither format selection nor the version header supplies the correct spell,
creature, gear, or talent dataset. Those remain tenant/server configuration.

## Cross-client player identity

Crusader's modern `Player-1-000007F5` identifies the same character as the
2.4.3 GUID `0x00000000000007F5`. `NewCrusader253` enables the generic
`stripPlayerRealm` policy. The shared legacy-v9 adapter also enables it when the
resolved server flavor includes `crusader-storm` or `kronos`. Combat events and
embedded Companion payloads share this normalization. World-object IDs and
normal Blizzard modern formats are unchanged. Conflicting modern player IDs
within one log still fail rather than silently aliasing two characters.

Kronos HermesProxy logs have the same cross-client identity issue. Madok on
Kronos V has both `0x0000000100019890` and legacy `0x0000000000019890` armory
records. The proxy parser now drops the modern player realm component for Kronos;
regular 1.12 parsing is unchanged. Hexadecimal compatibility normalization strips
only the known `Player-1` encoding, not arbitrary upper bits of legacy IDs. Other
server flavors retain their existing HermesProxy identities. This correction
does not merge historical Kronos records.

Community 2.5.3-to-2.4.3 converters also retained the hexadecimal player ID
`0x00000001000007F5` in otherwise legacy-shaped logs. The 2.4.3 parser removes
that prefix only when the resolved server flavor includes `crusader-storm`.
The Crusader 2.5.3 adapter accepts that hexadecimal representation too. Typed
GUID normalization runs before attribution and Companion player accumulation,
including fragmented payloads, pet ownership, vehicle controllers, and raid
rosters. Native legacy player IDs, non-player GUIDs, and other servers are intact.

The first adapter version incorrectly retained the server component, creating
`0x00000001000007F5` as a second armory identity. This parser correction prevents
new duplicate identities but does not rewrite existing reports. Historical repair
is separate work: a player-table rename alone cannot repair compressed events.

## Native versus addon data

These findings describe the supplied file, not an exhaustive client protocol
specification. In particular, absence from one log does not prove an event is
unsupported by the client.

| Data | Native evidence | What the addon contributes |
| --- | --- | --- |
| Damage | Spell, melee, ranged, periodic, environmental, reactive shield damage; misses; mitigation and critical/glancing/crushing flags | Not required for basic damage accounting |
| Healing | Direct and periodic heals, overheal, absorbed amount, critical flag | Not required for basic healing accounting |
| Casts | Start, success, failure, spell IDs and names | No custom cast injection needed for these events |
| Auras | Apply/remove and stack changes, spell ID/name and buff/debuff type | Player snapshots do not replace the native aura stream |
| Deaths and dispels | `UNIT_DIED`, `UNIT_DESTROYED`, `PARTY_KILL`, `SPELL_INSTAKILL`, `SPELL_DISPEL` | Not required for those native events |
| Resources | Energize/periodic energize and periodic drain events | These are changes, not a continuous current/max resource timeline |
| Zone | `ZONE_CHANGE` includes map ID, name, and instance flag; `MAP_CHANGE` also occurs | `Z` adds instance type, difficulty, capacity, subzone and other context where available |
| Realm and clock | Build/project header, but no realm name, year or UTC offset | `H` supplies realm, client/build, addon version, session ID, epoch and UTC offset |
| Player identity | GUID, name, affiliation/unit flags | `P;I` supplies explicit class, race, gender and level |
| Equipment | No `COMBATANT_INFO` in this sample | `P;G` supplies equipped item/enchant/gem data |
| Talents | No native talent snapshot in this sample | `P;T` supplies talent data; decoding still requires the correct talent dataset |
| Guild | Not present in the native combat-event prefix | `P;U` supplies guild name |
| Pets | Pet GUIDs and combat interactions support some ownership inference | `P;E` supplies explicit pet name/GUID associated with a player |
| Loot | No native loot event in this file | `L` supplies loot records |
| Session diagnostics | Not in native combat events | `M` supplies Companion statistics |

The sample contains no `SPELL_INTERRUPT`, `SPELL_SUMMON`, `SPELL_ABSORBED`,
`COMBATANT_INFO`, `ENCOUNTER_START`, or `ENCOUNTER_END`. Do not interpret that as
proof that the client cannot emit them. The shared parser has handlers for many
of these, but Crusader-specific fixtures are still needed to establish them.

The advanced blocks in this non-advanced sample contain zero/placeholder state.
They are consumed to preserve event alignment, not exposed as valid health,
resource, position, or owner telemetry. No v22 telemetry capabilities are enabled.
Native damage carries absorbed totals but not explicit shield-caster
attribution. Crusader enables the existing synthetic absorb attribution: active
shield auras and the configured spell dataset identify a likely shield caster.
These records retain the synthetic/estimated marker. Missing aura evidence or
spell effects can still leave absorbed totals unattributed; this is not exact
server-reported attribution.

Crusader also enables Earth Shield and Lifebloom bloom attribution. The sample
reports all 443 Earth Shield heals and all 1,656 Lifebloom blooms as self-sourced
recipient heals. Existing cast/aura evidence is used to recover the healer.
Other modern formats retain their existing configuration. Synthetic zone
detection stays disabled because the client supplies native zone records.

## Addon transport and observed messages

The addon writes framed messages inside the failure-reason field of
`SPELL_CAST_FAILED`, just like the 3.3.5a addon:

```text
[2H:0.3-tbc253-test4,Crusader-Storm TBC,enUS,2.5.3,42328,c176,1796322623,120]
[4PPlayer-1-000041AF;IBerennock,WARLOCK,Gnome,3,70]
```

`[digit…]` starts/completes a message, `~` continues a fragment, and multiple
messages can share one failure reason. GUID normalization also applies inside
these payloads.

The file contains 30 header starts, 15 zone starts, 607 player-message starts,
25 metadata starts, and 182 loot starts. These are wire-message starts, not
unique players. Observed player segments are identity (`I`), gear (`G`), talents
(`T`), guild (`U`), pet (`E`), and honor (`H`). The shared decoder intentionally
ignores honor segments. No glyph, raid-layout, or vehicle message was observed.

Some addon zone snapshots have map ID and capacity zero. That data should not
be treated as a richer authoritative snapshot merely because an addon emitted
it. Native zone evidence remains important; encounter-level validation should
include these incomplete snapshots.

## Unknown shield casters in existing reports

Report `0M2FXvqKePAU1cQr` is an older **2.4.3-cc-addon** Gruul's Lair report,
not the supplied 2.5.3 sample. Its public absorbed stream contains 36 estimated
shield events totaling 33,548 absorbed damage, all with caster
`0x0000000000000000`. The common estimator can identify a shield ability without
knowing its caster; the zero GUID represents that missing attribution.

The Absorbed Damage breakout treats these as Unknown sources while retaining
known abilities and prevented totals. Healing aggregation excludes unknown
casters from healer credits, matching its existing missing-caster handling.
This display fix works on already stored events without reparsing. It does not
recover a missing caster, and must not blindly credit the shield recipient.

## Clock and upload requirements

The parser can read native combat records without an addon. The current upload
pipeline also requires a recognized realm identity. Native records in this
sample do not provide one, so an addon `H` header is needed for uploads unless a
separate realm-identification mechanism is implemented. Do not fabricate a
realm from the numeric `Player-1` GUID prefix.

The worker pre-scans Companion clock information before consuming the file.
This matters because the first addon header can occur after native combat
records. Applying the UTC offset only when that header is reached produces an
artificial timestamp regression. Headerless logs retain existing legacy clock
behavior; they do not have an authoritative year/timezone.

No published Crusader addon artifact or download URL is assumed by this change.
The supplied file identifies a test build, not a verified release.

## Validation scope

A small native fixture covers the actual yearless/16-field layout, amounts,
blocked damage, resources, casts, auras, deaths, and dispels. An addon test covers
header and player identity decoding, payload GUID normalization, and clock
pre-seeding. The full supplied file is useful for local parser diagnostics but
is not checked in.

A local pass over the full supplied file reached EOF with 107,255 damage,
41,983 heal, 56,687 resource-change, 59,908 cast-success, and 182 loot messages.
There were no parser warnings or errors. Nine records remained `UnparsedLine`:
all were native `ENCHANT_APPLIED` / `ENCHANT_REMOVED` records. Temporary weapon
enchant tracking is not implemented by this change. The diagnostic used a stub
spell/gear database, so these counts establish transport/event decoding, not
real dataset enrichment.

A successful event-decoding pass is not proof of correct encounter aggregation,
rankings, spell-dataset selection, or production tenant configuration. Those need
separate end-to-end validation with the intended Crusader dataset.

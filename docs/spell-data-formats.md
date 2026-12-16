# Spell data formats

Read this document before changing spell parsing, storage, conversion, or API behavior. Chronicle supports several spell-data shapes, but they are not interchangeable.

## Format matrix

| Source | Repository evidence | Shape | Chronicle handling |
| --- | --- | --- | --- |
| Vanilla and custom Vanilla 1.12.1 | The Kronos, OctoWoW, Turtle, and VanillaPlus `Spell.dbc` fixtures have 173 fields and 692-byte records. | One monolithic `Spell.dbc` row with three effect slots. | Parsed with the 1.12.1 layout. Conversion creates effects at indexes 0, 1, and 2, including empty slots. |
| TBC 2.4.3 | The checked-in TBC `Spell.dbc` fixture has 216 fields and 864-byte records. | One monolithic `Spell.dbc` row with three effect slots. | Parsed with the 2.4.3 build 8606 layout and covered by the legacy effect-parity test. |
| Stock WotLK 3.3.5a | The Epoch fixture has 234 fields and 936-byte records. | One monolithic `Spell.dbc` row with three effect slots. | Parsed with the stock 3.3.5a layout. |
| AzerothCore and Ascension | Both fixtures have 239 fields and 956-byte records. `spell_layout_extended.go` documents the extra effect dice columns and removed `Difficulty` column. | Chronicle's extended WotLK layout, not stock 3.3.5a. | Parsed with pseudo-build `12341` through `SpellBuildOverride`. |
| WoW Forever | The extractor and converter read split modern DB2 tables such as `Spell`, `SpellName`, `SpellMisc`, `SpellEffect`, and `SpellPower`. | Base spell data plus normalized effects, powers, and difficulty-aware component variants. | Base spell fields are stored in `dbc_spells`; effects, powers, and variants are stored losslessly in normalized tables. |

All legacy `Spell.dbc` imports persist the converted effects, power, and difficulty-zero variant in normalized storage while retaining only non-component base fields in `dbc_spells`. The fixed effect slots and scalar power projection were removed in the next major schema version; existing installations must reimport every spell dataset before upgrading.

The field counts above come from the checked-in DBC headers. The legacy effect-parity test covers Ascension, AzerothCore, TBC 2.4.3, Kronos, OctoWoW, Turtle, and VanillaPlus.

## Effects and indexing

`chrondbc.Spell.Effects` is the canonical in-memory representation.

- `EffectIndex` is explicit. Consumers must not assume a slice position is the effect index.
- Legacy DBC conversion always creates exactly three entries with indexes 0, 1, and 2. Empty legacy slots remain present.
- Modern DB2 effects can be sparse and can use indexes greater than 2. Normalized storage preserves all such rows.
- Legacy JSON arrays expose only indexes 0 through 2 as a compatibility projection. The `dbc_spells` table no longer stores fixed effect slots.
- Use `Spell.EffectByIndex` for a default effect, or `EffectByIndexForDifficulty` when the difficulty is explicit.
- `DefaultEffects` selects difficulty zero. `EffectsForDifficulty` selects the complete exact-difficulty set when present and otherwise falls back to difficulty zero. It does not merge or deduplicate rows by effect index.

JSON exposes `effects` as the canonical representation. For compatibility, `Spell.MarshalJSON` also emits the old three-element parallel arrays such as `effect`, `effect_base_points`, and `implicit_target_a`. Those arrays project difficulty zero and indexes 0 through 2 only. Modern database-backed spells additionally expose the full rows as `modern_effects`.

## Base points

Legacy DBC and modern DB2 use different conventions:

- Legacy `EffectBasePoints` stores the effective value minus one. `SpellEffect.EffectiveBasePoints()` therefore returns `EffectBasePoints + 1` when no modern float is present.
- Modern `EffectBasePointsF` stores the exact float value in normalized effect storage. It takes precedence in `EffectiveBasePoints()`.

Code that needs the actual value should call `EffectiveBasePoints()` instead of interpreting either backing field directly.

## Powers, variants, and component-only IDs

Modern spell data is relational rather than one row per spell:

- `Spell.Powers` is the canonical resource-cost collection. Every modern `SpellPower` row is preserved in `dbc_spell_powers`, ordered by `OrderIndex` and source ID. Legacy spells normalize their scalar cost into one order-zero row.
- `DefaultPower` selects the lowest `(OrderIndex, SourceID)`. Callers with stronger semantics must use `PowerByOrderIndex` or `PowerByType` rather than reading an arbitrary row. The in-memory scalar fields remain compatibility projections of the default power; `dbc_spells` no longer stores them.
- Difficulty-aware components are grouped by `(SpellID, DifficultyID)` in `dbc_spell_variants` and exposed in `Spell.Variants`. This includes misc data and attributes, aura options and restrictions, class options, interrupts, categories, cooldowns, levels, and target restrictions.
- Normalized effects retain both `DifficultyID` and `EffectIndex`.
- A component can reference a spell ID that has no row in the base `Spell` table. These component-only spell IDs remain in normalized storage even though no `dbc_spells` row can be projected for them.

The converter's `DroppedSpellEffects`, `DroppedSpellPowers`, `DroppedSpellAttributes`, and `DroppedOrphanSpellRows` counters describe data omitted from the legacy `dbc_spells` projection. They do not mean the corresponding normalized modern rows were discarded.

### Variant resolution and inheritance

Top-level spell fields represent difficulty zero. `Resolve(difficultyID)` returns a non-mutating resolved view with these rules:

1. If the spell has no nonzero-difficulty effects or variants, it returns the receiver immediately.
2. Effects use the complete exact-difficulty set when present, otherwise the complete difficulty-zero set. Effect rows are never merged or deduplicated by index.
3. An exact `SpellVariant` overrides each component it contains. A missing component inherits the top-level difficulty-zero values. Inheritance is component-level, not field-level: zero values inside a present component are explicit values.
4. If no exact variant exists, top-level fields remain at difficulty zero.
5. The resolved copy retains the full canonical `Powers` and `Variants` collections. Array-valued component data remains available there even where a legacy scalar or fixed-width field can represent only part of it.

`Resolve` never changes spell identity. Fetch and cache keys remain `(datasetID, spellID)`; difficulty is selection context supplied by the caller.

## Compatibility policy

Preserve modern source data losslessly in the normalized tables. The three-slot SQL form has been removed; legacy JSON arrays remain only for external consumers that still require them.

Do not reduce normalized data to fit the legacy model. Update consumers to use `Spell.Effects`, `Spell.Powers`, and `Spell.Variants` incrementally as concrete semantic gaps arise. A consumer fix should define its intended difficulty, power, and effect-index behavior rather than applying a repository-wide lossy rule.

## Client spell ranks

`dbcdata import` includes `spell-ranks` by default, including calls from
`scripts/upload-dbc/legacy.sh`. It reads explicit `SkillLineAbility.dbc`
`SupercededBySpell` or `SupercedesSpell` links using the client build's layout.
It does not infer ranks from names, levels, descriptions, or talent positions.
Missing files, unsupported layouts, malformed records, branches, merges, and
cycles fail the import before uploads begin.

`PUT /game-data/datasets/{datasetID}/spell-ranks` accepts a complete `links`
snapshot under the existing world-data admin permission. A successful upload
replaces that dataset's `world_spell_chain` rows (including stale rows), with
`req_spell = 0`, and publishes the talent cache generation in the same
transaction. A validated empty list explicitly clears the snapshot; an absent
or null list is an error. Client links are authoritative, with no source
precedence or second chain table. The obsolete world-dump importer is unchanged
and must not be used to refresh these snapshots.

Talent-point `spellRanks` and `maxRank` remain unchanged. For example, Octo's
Repentance talent still grants only spell 20066 with one talent point, while
its client spell chain is 20066 → 51557 → 51558.

## Relevant implementation files

- `database/gamedb/chrondbc/convert.go`
- `database/gamedb/chrondbc/spell.go`
- `database/gamedb/chrondbc/modern_spell.go`
- `database/gamedb/chrondbc/effects_parity_test.go`
- `database/gamedb/dbcdb/spell_layout_extended.go`
- `database/spelldb/spell_row.go`
- `internal/wowdata/convert.go`
- `internal/wowdata/convert_test.go`
- `database/migrations/000206_add_modern_spell_storage.up.sql`

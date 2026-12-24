-- name: GetItemTemplateByEntry :one
SELECT * FROM world_item_template WHERE dataset_id = @dataset_id AND entry = @entry;

-- name: GetDisplayInfoByID :one
SELECT * FROM world_display_info WHERE dataset_id = @dataset_id AND id = @id;
-- name: GetDBCItemDisplayInfoByID :one
SELECT * FROM dbc_item_display_info WHERE dataset_id = @dataset_id AND id = @id;

-- name: GetItemRandomPropertiesByID :one
SELECT * FROM dbc_item_random_properties WHERE dataset_id = @dataset_id AND id = @id;

-- name: GetSpellItemEnchantmentByID :one
SELECT * FROM dbc_spell_item_enchantment WHERE dataset_id = @dataset_id AND id = @id;

-- name: GetGemItemIDByEnchantID :one
SELECT src_item_id
FROM dbc_spell_item_enchantment
WHERE dataset_id = @dataset_id
  AND id = @enchant_id
  AND src_item_id != 0;

-- name: SearchSpellItemEnchantments :many
-- Name search for the gear builder's enchant picker. Same names appear at
-- multiple ranks/IDs, so the ID is part of the result identity.
SELECT id, name_lang
FROM dbc_spell_item_enchantment
WHERE dataset_id = @dataset_id
  AND name_lang ILIKE '%' || @search_term::text || '%'
ORDER BY name_lang, id
LIMIT 25;

-- name: SearchSlotEnchantments :many
-- Slot-aware enchant search for the gear builder. Joining through the
-- spells that apply each enchant (effect 53 = enchant item, permanent)
-- keeps only actually-applyable enchants and derives slot validity from
-- the spell's equipped-item restrictions. Armor enchant spells carry an
-- inventory-type mask; weapon enchant spells restrict by weapon subclass
-- instead and usually leave the inventory mask zero.
SELECT DISTINCT e.id, e.name_lang
FROM dbc_spell_item_enchantment e
JOIN dbc_spell_effects se ON se.dataset_id = e.dataset_id
    AND se.difficulty_id = 0
    AND se.effect = 53
    AND e.id = ANY(se.effect_misc_value)
JOIN dbc_spells s ON s.dataset_id = se.dataset_id
    AND s.spell_id = se.spell_id
WHERE e.dataset_id = @dataset_id
  AND (@search_term::text = '' OR e.name_lang ILIKE '%' || @search_term::text || '%')
  AND (
      (s.equipped_item_class = 4 AND (s.equipped_item_inv_types & @inv_mask::int) <> 0)
   OR (@weapon_subclass_mask::int <> 0 AND s.equipped_item_class = 2
       AND (s.equipped_item_subclass = 0 OR (s.equipped_item_subclass & @weapon_subclass_mask) <> 0)
       AND (s.equipped_item_inv_types = 0 OR (s.equipped_item_inv_types & @inv_mask::int) <> 0))
  )
ORDER BY e.name_lang, e.id
LIMIT 50;

-- name: GetItemSetByID :one
SELECT * FROM dbc_item_set WHERE dataset_id = @dataset_id AND id = @id;

-- name: GetItemSetBonuses :many
SELECT * FROM dbc_item_set_bonus WHERE dataset_id = @dataset_id AND set_id = @set_id ORDER BY threshold;
-- name: GetItemSetItems :many
SELECT * FROM dbc_item_set_item WHERE dataset_id = @dataset_id AND set_id = @set_id ORDER BY item_entry;

-- name: GetItemTemplatesBySetID :many
SELECT entry, name, inventory_type FROM world_item_template WHERE dataset_id = @dataset_id AND set_id = @set_id ORDER BY inventory_type;

-- name: GetItemTemplateMetadataBatch :many
-- Looks up items by ID. For items not found by ID (e.g. transmog IDs),
-- falls back to name lookup but only if the name is unique in the table.
-- Pass paired arrays where item_ids[i] corresponds to item_names[i].
WITH by_id AS (
  SELECT wit.entry, wit.name, wit.quality, wit.display_id, wit.item_level, wit.icon
  FROM world_item_template wit
  WHERE wit.dataset_id = @dataset_id AND wit.entry = ANY(@item_ids::int[])
),
by_name AS (
  SELECT wit.entry, wit.name, wit.quality, wit.display_id, wit.item_level, wit.icon
  FROM world_item_template wit
  WHERE wit.dataset_id = @dataset_id
    AND wit.name = ANY(@item_names::text[])
    AND wit.entry != ALL(@item_ids::int[])
    AND (SELECT COUNT(*) FROM world_item_template t2 WHERE t2.dataset_id = @dataset_id AND t2.name = wit.name) = 1
),
combined AS (
  SELECT * FROM by_id UNION ALL SELECT * FROM by_name
)
SELECT
  c.entry,
  c.name,
  c.quality,
  c.item_level,
  COALESCE(NULLIF(c.icon, ''), NULLIF(wdi.icon, ''), dbi.inventory_icon ->> 0, '') :: TEXT as icon
FROM combined c
  LEFT JOIN world_display_info wdi ON wdi.dataset_id = @dataset_id AND wdi.id = c.display_id
  LEFT JOIN dbc_item_display_info dbi ON dbi.dataset_id = @dataset_id AND dbi.id = c.display_id;

-- name: GetItemTemplatesByEntries :many
SELECT * FROM world_item_template WHERE dataset_id = @dataset_id AND entry = ANY(@entries::int[]);

-- name: GetItemTemplatesByNames :many
SELECT * FROM world_item_template WHERE dataset_id = @dataset_id AND name = ANY(@names::text[]);

-- name: DeleteItemTemplatesByEntries :exec
DELETE FROM world_item_template WHERE dataset_id = @dataset_id AND entry = ANY(@entries::int[]);

-- name: GetCreatureTemplatesByEntries :many
SELECT * FROM world_creature_template WHERE dataset_id = @dataset_id AND entry = ANY(@entries::int[]);

-- name: SearchItemTemplates :many
SELECT
  wit.entry, wit.name, wit.quality, wit.inventory_type,
  wit.class, wit.subclass, wit.item_level, wit.required_level,
  wit.delay, wit.dmg_min1, wit.dmg_max1,
  wit.container_slots, wit.required_skill, wit.required_skill_rank,
  wit.armor,
  COALESCE((
    SELECT enchant.id
    FROM dbc_spell_item_enchantment enchant
    WHERE enchant.dataset_id = @dataset_id
      AND enchant.src_item_id = wit.entry
    ORDER BY enchant.id
    LIMIT 1
  ), 0)::int AS gem_enchant_id,
  COALESCE(NULLIF(wit.icon, ''), NULLIF(wdi.icon, ''), dbi.inventory_icon ->> 0, '') :: TEXT as icon
FROM world_item_template wit
  LEFT JOIN world_display_info wdi ON wdi.dataset_id = @dataset_id AND wdi.id = wit.display_id
  LEFT JOIN dbc_item_display_info dbi ON dbi.dataset_id = @dataset_id AND dbi.id = wit.display_id
WHERE wit.dataset_id = @dataset_id
  AND wit.name ILIKE '%' || @search_term::text || '%'
  AND (array_length(@qualities::int[], 1) IS NULL OR wit.quality = ANY(@qualities))
  AND (array_length(@inventory_types::int[], 1) IS NULL OR wit.inventory_type = ANY(@inventory_types))
  AND (array_length(@item_classes::int[], 1) IS NULL OR wit.class = ANY(@item_classes))
  AND (array_length(@item_subclasses::int[], 1) IS NULL OR wit.subclass = ANY(@item_subclasses))
  AND (@equip_class_mask::int = 0 OR (wit.allowable_class & @equip_class_mask) <> 0)
  -- Holdables and shields share slots with weapons, but not their subclass IDs.
  AND (wit.class <> 2 OR array_length(@weapon_subclasses::int[], 1) IS NULL OR wit.subclass = ANY(@weapon_subclasses))
  AND (@max_item_level::int = 0 OR wit.item_level <= @max_item_level)
  -- 0 disables the filter. With a cap selected, exclude level-0 items:
  -- those render as having no level requirement ("-") rather than usable gear.
  AND (
    @max_required_level::int = 0
    OR (wit.required_level > 0 AND wit.required_level <= @max_required_level)
  )
ORDER BY
  CASE WHEN @quality_desc::bool THEN wit.quality END DESC,
  CASE WHEN @item_level_desc::bool THEN wit.item_level END DESC,
  CASE WHEN @item_level_asc::bool THEN wit.item_level END ASC,
  CASE WHEN @required_level_desc::bool THEN wit.required_level END DESC,
  CASE WHEN @required_level_asc::bool THEN wit.required_level END ASC,
  wit.name ASC
LIMIT CASE WHEN @score_candidates::bool THEN NULL ELSE 25 END;

-- name: ListItemEquipEffects :many
SELECT se.spell_id, json_agg(se ORDER BY se.effect_index, se.source_id)::text AS effects_json
FROM dbc_spell_effects se
WHERE se.dataset_id = @dataset_id AND se.spell_id = ANY(@spell_ids::int[])
  AND se.difficulty_id = 0
GROUP BY se.spell_id;

-- name: SearchCreatureTemplates :many
SELECT entry, name, subname, level_min, level_max,
  health_min, health_max, mana_min, mana_max,
  armor, dmg_min, dmg_max, unit_class
FROM world_creature_template
WHERE dataset_id = @dataset_id
  AND name ILIKE '%' || @search_term::text || '%'
  AND (@unit_class::int = -1 OR unit_class = @unit_class)
ORDER BY
  CASE WHEN @level_desc::bool THEN level_max END DESC,
  CASE WHEN @level_asc::bool THEN level_max END ASC,
  CASE WHEN @health_desc::bool THEN health_max END DESC,
  CASE WHEN @health_asc::bool THEN health_max END ASC,
  name ASC
LIMIT 25;

-- name: SearchItemSets :many
SELECT s.id, s.name_lang, s.required_skill, s.required_skill_rank,
  (SELECT COUNT(*) FROM dbc_item_set_item i WHERE i.dataset_id = @dataset_id AND i.set_id = s.id)::int AS piece_count,
  (SELECT COUNT(*) FROM dbc_item_set_bonus b WHERE b.dataset_id = @dataset_id AND b.set_id = s.id)::int AS bonus_count,
  COALESCE((
    SELECT MAX(wit.quality) FROM dbc_item_set_item i
    JOIN world_item_template wit ON wit.dataset_id = @dataset_id AND wit.entry = i.item_entry
    WHERE i.dataset_id = @dataset_id AND i.set_id = s.id
  ), 0)::int AS max_quality,
  COALESCE((
    SELECT MIN(i.item_entry) FROM dbc_item_set_item i WHERE i.dataset_id = @dataset_id AND i.set_id = s.id
  ), 0)::int AS first_item_entry
FROM dbc_item_set s
WHERE s.dataset_id = @dataset_id
  AND s.name_lang ILIKE '%' || @search_term::text || '%'
ORDER BY s.name_lang ASC
LIMIT 25;

-- name: GetItemSetWithPieces :many
-- Returns set pieces with item details for a specific set.
SELECT
  wit.entry, wit.name, wit.quality, wit.inventory_type,
  COALESCE(NULLIF(wit.icon, ''), NULLIF(wdi.icon, ''), dbi.inventory_icon ->> 0, '') :: TEXT as icon
FROM dbc_item_set_item isi
  JOIN world_item_template wit ON wit.dataset_id = @dataset_id AND wit.entry = isi.item_entry
  LEFT JOIN world_display_info wdi ON wdi.dataset_id = @dataset_id AND wdi.id = wit.display_id
  LEFT JOIN dbc_item_display_info dbi ON dbi.dataset_id = @dataset_id AND dbi.id = wit.display_id
WHERE isi.dataset_id = @dataset_id AND isi.set_id = @set_id::int
ORDER BY wit.inventory_type;


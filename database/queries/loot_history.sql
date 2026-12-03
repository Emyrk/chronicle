-- name: GetCharacterLootHistory :many
-- Lifetime public loot, grouped by item after the same run/nth-drop deduplication
-- as recent loot. Keep the earliest acquisition and its instance together.
WITH ranked AS (
  SELECT
    il.instance_id, il.received_ts, il.item_id, il.item_name, il.loot_suffix, il.quantity,
    li.name AS instance_name,
    li.hashed_slug AS instance_slug,
    COALESCE(li.duplicate_group_id, il.instance_id) AS run_key,
    ROW_NUMBER() OVER (
      PARTITION BY il.instance_id, il.item_id
      ORDER BY il.received_ts, il.source_ts, il.loot_suffix, il.quantity
    ) AS drop_idx
  FROM instance_loot il
  JOIN log_instances li ON li.id = il.instance_id
  JOIN wow_log_groups log_group ON log_group.id = li.log_group_id AND NOT log_group.unlisted
  WHERE il.realm_id = @realm_id
    AND il.received_guid = @received_guid
),
deduped AS (
  SELECT DISTINCT ON (run_key, item_id, drop_idx)
    instance_id, received_ts, item_id, item_name, loot_suffix, quantity,
    instance_name, instance_slug
  FROM ranked
  ORDER BY run_key, item_id, drop_idx, received_ts, instance_id
),
items AS (
  SELECT DISTINCT ON (item_id)
    instance_id, received_ts, item_id, item_name, instance_name, instance_slug,
    (SUM(quantity) OVER (PARTITION BY item_id))::INT AS quantity
  FROM deduped
  ORDER BY item_id, received_ts, instance_id
)
SELECT
  d.*,
  COALESCE(wit.quality, 0)::INT as quality,
  COALESCE(NULLIF(wit.icon, ''), NULLIF(wdi.icon, ''), dbi.inventory_icon ->> 0, '')::TEXT as icon
FROM items d
  LEFT JOIN world_item_template wit ON wit.dataset_id = @dataset_id AND wit.entry = d.item_id
  LEFT JOIN world_display_info wdi ON wdi.dataset_id = @dataset_id AND wdi.id = wit.display_id
  LEFT JOIN dbc_item_display_info dbi ON dbi.dataset_id = @dataset_id AND dbi.id = wit.display_id
ORDER BY d.received_ts DESC, d.item_id;

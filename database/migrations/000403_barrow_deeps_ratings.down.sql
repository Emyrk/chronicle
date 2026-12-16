BEGIN;

-- Delete only exact seeded values. Foreign keys deliberately fail the entire
-- rollback if later operator edits would otherwise be removed.

DELETE FROM leaderboard_career_variants WHERE (instance_name, difficulty_name, max_players, required_flavors, include_average, include_renown, weight) IN (VALUES
    ('The Barrow Deeps', '', 0, ARRAY['vanilla', 'wow-forever']::text[], true, true, 1));

DELETE FROM leaderboard_boss_renown WHERE (layer_key, instance_name, encounter_name, points) IN (VALUES
    ('wow-forever', 'The Barrow Deeps', 'Chillhowl', 1),
    ('wow-forever', 'The Barrow Deeps', 'Khalith the Dreadspinner', 1),
    ('wow-forever', 'The Barrow Deeps', 'Amethrax', 1),
    ('wow-forever', 'The Barrow Deeps', 'Ravus and Darlissa', 1),
    ('wow-forever', 'The Barrow Deeps', 'Elder Tangleclaw', 1),
    ('wow-forever', 'The Barrow Deeps', 'Well of Sorrow', 2),
    ('wow-forever', 'The Barrow Deeps', 'Del''lynar Songwood', 2),
    ('wow-forever', 'The Barrow Deeps', 'Sonya Darkhallow', 2));

DELETE FROM leaderboard_member_overrides WHERE (layer_key, instance_name, set_key, encounter_name, enabled, position) IN (VALUES
    ('wow-forever', 'The Barrow Deeps', 'default', 'Chillhowl', true, 1),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Khalith the Dreadspinner', true, 2),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Amethrax', true, 3),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Ravus and Darlissa', true, 4),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Elder Tangleclaw', true, 5),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Well of Sorrow', true, 6),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Del''lynar Songwood', true, 7),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Sonya Darkhallow', true, 8));

DELETE FROM leaderboard_set_overrides WHERE (layer_key, instance_name, set_key, enabled) IN (VALUES
    ('wow-forever', 'The Barrow Deeps', 'default', true));

DELETE FROM leaderboard_boss_overrides WHERE (layer_key, instance_name, encounter_name, enabled) IN (VALUES
    ('wow-forever', 'The Barrow Deeps', 'Chillhowl', true),
    ('wow-forever', 'The Barrow Deeps', 'Khalith the Dreadspinner', true),
    ('wow-forever', 'The Barrow Deeps', 'Amethrax', true),
    ('wow-forever', 'The Barrow Deeps', 'Ravus and Darlissa', true),
    ('wow-forever', 'The Barrow Deeps', 'Elder Tangleclaw', true),
    ('wow-forever', 'The Barrow Deeps', 'Well of Sorrow', true),
    ('wow-forever', 'The Barrow Deeps', 'Del''lynar Songwood', true),
    ('wow-forever', 'The Barrow Deeps', 'Sonya Darkhallow', true));

DELETE FROM leaderboard_instance_overrides WHERE (layer_key, instance_name, enabled) IN (VALUES
    ('wow-forever', 'The Barrow Deeps', true));

DELETE FROM leaderboard_set_members WHERE (instance_name, set_key, encounter_name) IN (VALUES
    ('The Barrow Deeps', 'default', 'Chillhowl'),
    ('The Barrow Deeps', 'default', 'Khalith the Dreadspinner'),
    ('The Barrow Deeps', 'default', 'Amethrax'),
    ('The Barrow Deeps', 'default', 'Ravus and Darlissa'),
    ('The Barrow Deeps', 'default', 'Elder Tangleclaw'),
    ('The Barrow Deeps', 'default', 'Well of Sorrow'),
    ('The Barrow Deeps', 'default', 'Del''lynar Songwood'),
    ('The Barrow Deeps', 'default', 'Sonya Darkhallow'));

DELETE FROM leaderboard_sets WHERE (instance_name, set_key, name) IN (VALUES
    ('The Barrow Deeps', 'default', 'Normal'));

DELETE FROM leaderboard_bosses WHERE (instance_name, encounter_name) IN (VALUES
    ('The Barrow Deeps', 'Chillhowl'),
    ('The Barrow Deeps', 'Khalith the Dreadspinner'),
    ('The Barrow Deeps', 'Amethrax'),
    ('The Barrow Deeps', 'Ravus and Darlissa'),
    ('The Barrow Deeps', 'Elder Tangleclaw'),
    ('The Barrow Deeps', 'Well of Sorrow'),
    ('The Barrow Deeps', 'Del''lynar Songwood'),
    ('The Barrow Deeps', 'Sonya Darkhallow'));

DELETE FROM leaderboard_instances WHERE (instance_name) IN (VALUES
    ('The Barrow Deeps'));

DELETE FROM leaderboard_layers WHERE (key, required_flavors) IN (VALUES
    ('wow-forever', ARRAY['vanilla', 'wow-forever']::text[]));

COMMIT;

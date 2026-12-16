BEGIN;

-- Small, literal configuration only. No historical scans, score rewrites, or backfill.
-- Member positions are stable presentation order, not verified progression.
-- Raw difficulty 243 remains InstanceType; the parser cohort is empty difficulty / zero size.

INSERT INTO leaderboard_layers (key, required_flavors) VALUES
    ('wow-forever', ARRAY['vanilla', 'wow-forever']::text[]);

INSERT INTO leaderboard_instances (instance_name) VALUES
    ('The Barrow Deeps');

INSERT INTO leaderboard_bosses (instance_name, encounter_name) VALUES
    ('The Barrow Deeps', 'Chillhowl'),
    ('The Barrow Deeps', 'Khalith the Dreadspinner'),
    ('The Barrow Deeps', 'Amethrax'),
    ('The Barrow Deeps', 'Ravus and Darlissa'),
    ('The Barrow Deeps', 'Elder Tangleclaw'),
    ('The Barrow Deeps', 'Well of Sorrow'),
    ('The Barrow Deeps', 'Del''lynar Songwood'),
    ('The Barrow Deeps', 'Sonya Darkhallow');

INSERT INTO leaderboard_sets (instance_name, set_key, name) VALUES
    ('The Barrow Deeps', 'default', 'Normal');

INSERT INTO leaderboard_set_members (instance_name, set_key, encounter_name) VALUES
    ('The Barrow Deeps', 'default', 'Chillhowl'),
    ('The Barrow Deeps', 'default', 'Khalith the Dreadspinner'),
    ('The Barrow Deeps', 'default', 'Amethrax'),
    ('The Barrow Deeps', 'default', 'Ravus and Darlissa'),
    ('The Barrow Deeps', 'default', 'Elder Tangleclaw'),
    ('The Barrow Deeps', 'default', 'Well of Sorrow'),
    ('The Barrow Deeps', 'default', 'Del''lynar Songwood'),
    ('The Barrow Deeps', 'default', 'Sonya Darkhallow');

INSERT INTO leaderboard_instance_overrides (layer_key, instance_name, enabled) VALUES
    ('wow-forever', 'The Barrow Deeps', true);

INSERT INTO leaderboard_boss_overrides (layer_key, instance_name, encounter_name, enabled) VALUES
    ('wow-forever', 'The Barrow Deeps', 'Chillhowl', true),
    ('wow-forever', 'The Barrow Deeps', 'Khalith the Dreadspinner', true),
    ('wow-forever', 'The Barrow Deeps', 'Amethrax', true),
    ('wow-forever', 'The Barrow Deeps', 'Ravus and Darlissa', true),
    ('wow-forever', 'The Barrow Deeps', 'Elder Tangleclaw', true),
    ('wow-forever', 'The Barrow Deeps', 'Well of Sorrow', true),
    ('wow-forever', 'The Barrow Deeps', 'Del''lynar Songwood', true),
    ('wow-forever', 'The Barrow Deeps', 'Sonya Darkhallow', true);

INSERT INTO leaderboard_set_overrides (layer_key, instance_name, set_key, enabled) VALUES
    ('wow-forever', 'The Barrow Deeps', 'default', true);

INSERT INTO leaderboard_member_overrides (layer_key, instance_name, set_key, encounter_name, enabled, position) VALUES
    ('wow-forever', 'The Barrow Deeps', 'default', 'Chillhowl', true, 1),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Khalith the Dreadspinner', true, 2),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Amethrax', true, 3),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Ravus and Darlissa', true, 4),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Elder Tangleclaw', true, 5),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Well of Sorrow', true, 6),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Del''lynar Songwood', true, 7),
    ('wow-forever', 'The Barrow Deeps', 'default', 'Sonya Darkhallow', true, 8);

INSERT INTO leaderboard_boss_renown (layer_key, instance_name, encounter_name, points) VALUES
    ('wow-forever', 'The Barrow Deeps', 'Chillhowl', 1),
    ('wow-forever', 'The Barrow Deeps', 'Khalith the Dreadspinner', 1),
    ('wow-forever', 'The Barrow Deeps', 'Amethrax', 1),
    ('wow-forever', 'The Barrow Deeps', 'Ravus and Darlissa', 1),
    ('wow-forever', 'The Barrow Deeps', 'Elder Tangleclaw', 1),
    ('wow-forever', 'The Barrow Deeps', 'Well of Sorrow', 2),
    ('wow-forever', 'The Barrow Deeps', 'Del''lynar Songwood', 2),
    ('wow-forever', 'The Barrow Deeps', 'Sonya Darkhallow', 2);

INSERT INTO leaderboard_career_variants (instance_name, difficulty_name, max_players, required_flavors, include_average, include_renown, weight) VALUES
    ('The Barrow Deeps', '', 0, ARRAY['vanilla', 'wow-forever']::text[], true, true, 1);

COMMIT;

BEGIN;
SET LOCAL lock_timeout = '5s';

-- Configuration only: no historical evidence scans, rewrites, or backfill.
-- The primary-key replacement takes an exclusive lock and rebuilds this config
-- index; lock contention can delay/fail startup. Before deploying, operators can run:
-- SELECT count(*) FROM leaderboard_career_variants;
-- SELECT pg_table_size('leaderboard_career_variants'), pg_indexes_size('leaderboard_career_variants');

-- Delete exact seeded values only. Foreign keys protect edited boss/member policy.
-- Restoring the original primary key also rejects surviving edited/additional
-- flavor policies for the same cohort, rolling back the entire transaction.

DELETE FROM leaderboard_career_variants WHERE (instance_name, difficulty_name, max_players, required_flavors, include_average, include_renown, weight) IN (VALUES
    ('Hyjal Summit', '', 0, ARRAY['vanilla', 'wow-forever']::text[], true, true, 1.5));

DELETE FROM leaderboard_boss_renown WHERE (layer_key, instance_name, encounter_name, points) IN (VALUES
    ('wow-forever', 'Hyjal Summit', 'Bandalar', 1),
    ('wow-forever', 'Hyjal Summit', 'Time-Lost Battalion', 1),
    ('wow-forever', 'Hyjal Summit', 'Old Gloomlurker', 1),
    ('wow-forever', 'Hyjal Summit', 'Kathris the Haunted', 1),
    ('wow-forever', 'Hyjal Summit', 'Elder Minderel', 1),
    ('wow-forever', 'Hyjal Summit', 'Council of Thorns', 1),
    ('wow-forever', 'Hyjal Summit', 'The Wild King', 1),
    ('wow-forever', 'Hyjal Summit', 'Ancient of Decay', 1),
    ('wow-forever', 'Hyjal Summit', 'Sylvestris Dusksong', 1),
    ('wow-forever', 'Hyjal Summit', 'Gharalis the Abyssal', 1),
    ('wow-forever', 'Hyjal Summit', 'Anara Chillwind', 1),
    ('wow-forever', 'Hyjal Summit', 'Tracker Stillwind', 1),
    ('wow-forever', 'Hyjal Summit', 'Nythus the Dreambound', 1));

DELETE FROM leaderboard_member_overrides WHERE (layer_key, instance_name, set_key, encounter_name, enabled, position) IN (VALUES
    ('wow-forever', 'Hyjal Summit', 'default', 'Bandalar', true, 1),
    ('wow-forever', 'Hyjal Summit', 'default', 'Time-Lost Battalion', true, 2),
    ('wow-forever', 'Hyjal Summit', 'default', 'Old Gloomlurker', true, 3),
    ('wow-forever', 'Hyjal Summit', 'default', 'Kathris the Haunted', true, 4),
    ('wow-forever', 'Hyjal Summit', 'default', 'Elder Minderel', true, 5),
    ('wow-forever', 'Hyjal Summit', 'default', 'Council of Thorns', true, 6),
    ('wow-forever', 'Hyjal Summit', 'default', 'The Wild King', true, 7),
    ('wow-forever', 'Hyjal Summit', 'default', 'Ancient of Decay', true, 8),
    ('wow-forever', 'Hyjal Summit', 'default', 'Sylvestris Dusksong', true, 9),
    ('wow-forever', 'Hyjal Summit', 'default', 'Gharalis the Abyssal', true, 10),
    ('wow-forever', 'Hyjal Summit', 'default', 'Anara Chillwind', true, 11),
    ('wow-forever', 'Hyjal Summit', 'default', 'Tracker Stillwind', true, 12),
    ('wow-forever', 'Hyjal Summit', 'default', 'Nythus the Dreambound', true, 13));

DELETE FROM leaderboard_set_overrides WHERE (layer_key, instance_name, set_key, enabled) IN (VALUES
    ('wow-forever', 'Hyjal Summit', 'default', true));

DELETE FROM leaderboard_boss_overrides WHERE (layer_key, instance_name, encounter_name, enabled) IN (VALUES
    ('wow-forever', 'Hyjal Summit', 'Bandalar', true),
    ('wow-forever', 'Hyjal Summit', 'Time-Lost Battalion', true),
    ('wow-forever', 'Hyjal Summit', 'Old Gloomlurker', true),
    ('wow-forever', 'Hyjal Summit', 'Kathris the Haunted', true),
    ('wow-forever', 'Hyjal Summit', 'Elder Minderel', true),
    ('wow-forever', 'Hyjal Summit', 'Council of Thorns', true),
    ('wow-forever', 'Hyjal Summit', 'The Wild King', true),
    ('wow-forever', 'Hyjal Summit', 'Ancient of Decay', true),
    ('wow-forever', 'Hyjal Summit', 'Sylvestris Dusksong', true),
    ('wow-forever', 'Hyjal Summit', 'Gharalis the Abyssal', true),
    ('wow-forever', 'Hyjal Summit', 'Anara Chillwind', true),
    ('wow-forever', 'Hyjal Summit', 'Tracker Stillwind', true),
    ('wow-forever', 'Hyjal Summit', 'Nythus the Dreambound', true));

DELETE FROM leaderboard_instance_overrides WHERE (layer_key, instance_name, enabled) IN (VALUES
    ('wow-forever', 'Hyjal Summit', true));

DELETE FROM leaderboard_set_members WHERE (instance_name, set_key, encounter_name) IN (VALUES
    ('Hyjal Summit', 'default', 'Bandalar'),
    ('Hyjal Summit', 'default', 'Time-Lost Battalion'),
    ('Hyjal Summit', 'default', 'Old Gloomlurker'),
    ('Hyjal Summit', 'default', 'Kathris the Haunted'),
    ('Hyjal Summit', 'default', 'Elder Minderel'),
    ('Hyjal Summit', 'default', 'Council of Thorns'),
    ('Hyjal Summit', 'default', 'The Wild King'),
    ('Hyjal Summit', 'default', 'Ancient of Decay'),
    ('Hyjal Summit', 'default', 'Sylvestris Dusksong'),
    ('Hyjal Summit', 'default', 'Gharalis the Abyssal'),
    ('Hyjal Summit', 'default', 'Anara Chillwind'),
    ('Hyjal Summit', 'default', 'Tracker Stillwind'),
    ('Hyjal Summit', 'default', 'Nythus the Dreambound'));

DELETE FROM leaderboard_bosses WHERE (instance_name, encounter_name) IN (VALUES
    ('Hyjal Summit', 'Bandalar'),
    ('Hyjal Summit', 'Time-Lost Battalion'),
    ('Hyjal Summit', 'Old Gloomlurker'),
    ('Hyjal Summit', 'Kathris the Haunted'),
    ('Hyjal Summit', 'Elder Minderel'),
    ('Hyjal Summit', 'Council of Thorns'),
    ('Hyjal Summit', 'The Wild King'),
    ('Hyjal Summit', 'Ancient of Decay'),
    ('Hyjal Summit', 'Sylvestris Dusksong'),
    ('Hyjal Summit', 'Gharalis the Abyssal'),
    ('Hyjal Summit', 'Anara Chillwind'),
    ('Hyjal Summit', 'Tracker Stillwind'),
    ('Hyjal Summit', 'Nythus the Dreambound'));

ALTER TABLE leaderboard_career_variants DROP CONSTRAINT leaderboard_career_variants_pkey;
ALTER TABLE leaderboard_career_variants ADD PRIMARY KEY (instance_name, difficulty_name, max_players);

COMMIT;

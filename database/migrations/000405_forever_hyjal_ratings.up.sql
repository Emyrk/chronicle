BEGIN;
SET LOCAL lock_timeout = '5s';

-- Configuration only: no historical evidence scans, rewrites, or backfill.
-- The primary-key replacement takes an exclusive lock and rebuilds this config
-- index; lock contention can delay/fail startup. Before deploying, operators can run:
-- SELECT count(*) FROM leaderboard_career_variants;
-- SELECT pg_table_size('leaderboard_career_variants'), pg_indexes_size('leaderboard_career_variants');

ALTER TABLE leaderboard_career_variants DROP CONSTRAINT leaderboard_career_variants_pkey;
ALTER TABLE leaderboard_career_variants ADD PRIMARY KEY (instance_name, difficulty_name, max_players, required_flavors);

-- Reuse the existing TBC instance/default set and the Forever layer. Only new
-- identities and Forever overrides are inserted; TBC policy remains untouched.
-- Positions are presentation order, not verified progression. Time-Lost Battalion
-- has no parser identity yet; Council of Thorns is provisional. No identities,
-- completion rules, difficulty cohorts, or speedrun rules are invented here.

INSERT INTO leaderboard_bosses (instance_name, encounter_name) VALUES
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
    ('Hyjal Summit', 'Nythus the Dreambound');

INSERT INTO leaderboard_set_members (instance_name, set_key, encounter_name) VALUES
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
    ('Hyjal Summit', 'default', 'Nythus the Dreambound');

INSERT INTO leaderboard_instance_overrides (layer_key, instance_name, enabled) VALUES
    ('wow-forever', 'Hyjal Summit', true);

INSERT INTO leaderboard_boss_overrides (layer_key, instance_name, encounter_name, enabled) VALUES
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
    ('wow-forever', 'Hyjal Summit', 'Nythus the Dreambound', true);

INSERT INTO leaderboard_set_overrides (layer_key, instance_name, set_key, enabled) VALUES
    ('wow-forever', 'Hyjal Summit', 'default', true);

INSERT INTO leaderboard_member_overrides (layer_key, instance_name, set_key, encounter_name, enabled, position) VALUES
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
    ('wow-forever', 'Hyjal Summit', 'default', 'Nythus the Dreambound', true, 13);

INSERT INTO leaderboard_boss_renown (layer_key, instance_name, encounter_name, points) VALUES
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
    ('wow-forever', 'Hyjal Summit', 'Nythus the Dreambound', 1);

INSERT INTO leaderboard_career_variants (instance_name, difficulty_name, max_players, required_flavors, include_average, include_renown, weight) VALUES
    ('Hyjal Summit', '', 0, ARRAY['vanilla', 'wow-forever']::text[], true, true, 1.5);

COMMIT;

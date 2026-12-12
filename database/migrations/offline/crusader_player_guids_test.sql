-- Fixtures for crusader_player_guids_test.py; EMPTY disposable full-dump database only.
\set ON_ERROR_STOP on
INSERT INTO users(id,username,email) VALUES ('00000000-0000-0000-0000-000000000001','test','test@example.invalid');
INSERT INTO tenants(id,name) VALUES ('00000000-0000-0000-0000-000000000002','test');
INSERT INTO wow_servers(id,name,tenant_id) VALUES ('f95650f7-d6cf-442c-a920-272f1d74ab6f','Crusader','00000000-0000-0000-0000-000000000002');
INSERT INTO wow_server_realms(id,server_id,name) VALUES ('679d5523-5a22-40e2-b827-61e21ed68e79','f95650f7-d6cf-442c-a920-272f1d74ab6f','Crusader');
INSERT INTO wow_log_groups(id,owner,format) VALUES
('00000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-000000000001','crusader_2_5_3_cc');
INSERT INTO parsed_log_group(id) VALUES ('00000000-0000-0000-0000-000000000003');
INSERT INTO log_instances(id,realm_id,log_group_id,name) VALUES
('00000000-0000-0000-0000-000000000004','679d5523-5a22-40e2-b827-61e21ed68e79','00000000-0000-0000-0000-000000000003','test');
-- Converted 2.5.3-to-2.4.3 uploads share the identity bug and must be reparsed.
INSERT INTO wow_log_groups(id,owner,format)
SELECT '00000000-0000-0000-0000-000000000005',owner,
  '2.4.3-cc-addon'::log_format FROM wow_log_groups LIMIT 1;
INSERT INTO parsed_log_group(id) VALUES ('00000000-0000-0000-0000-000000000005');
INSERT INTO log_instances(id,realm_id,log_group_id,name) VALUES
('00000000-0000-0000-0000-000000000006','679d5523-5a22-40e2-b827-61e21ed68e79','00000000-0000-0000-0000-000000000005','legacy');
INSERT INTO game_players(id,realm_id,name,class,gender,race,created_at,updated_at,name_observed_at)
SELECT id,'679d5523-5a22-40e2-b827-61e21ed68e79','Player','WARRIOR','Male','Human',
'2025-01-01'::timestamptz,'2025-01-02'::timestamptz,'2025-01-02'::timestamptz
FROM unnest(ARRAY['0x00000001000007F5','0x00000000000007F5']) id;
INSERT INTO user_character_links(id,user_id,character_guid,realm_id,is_primary) VALUES
('00000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-000000000001','0x00000001000007F5','679d5523-5a22-40e2-b827-61e21ed68e79',true);
INSERT INTO user_favorite_players(user_id,character_guid,realm_id)
SELECT '00000000-0000-0000-0000-000000000001',id,'679d5523-5a22-40e2-b827-61e21ed68e79'
FROM game_players;

INSERT INTO user_character_cosmetics(user_character_link_id,requested_name_id)
VALUES ('00000000-0000-0000-0000-000000000007','preserved');

#!/usr/bin/env python3
"""psql integration checks. Requires an EMPTY disposable DB loaded from dump.sql.
Example: PGDATABASE=crusader_migration_test PGHOST=localhost PGPORT=55439 python3 this.py
Fixtures remain for inspection; never point this at a shared or production DB.
"""
import gzip
import json
import os
from pathlib import Path
import subprocess

HERE = Path(__file__).resolve().parent
OLD = "0x00000001000007F5"
REALM = "679d5523-5a22-40e2-b827-61e21ed68e79"
TENANT = "00000000-0000-0000-0000-000000000002"
INSTANCE = "00000000-0000-0000-0000-000000000004"


def sql(text, success=True):
    result = subprocess.run(["psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"],
                            input=text, text=True, capture_output=True)
    if success and result.returncode:
        raise AssertionError(result.stderr)
    return result


def cleanup(attest=True, manifest=True):
    return sql(("SET chronicle.crusader_decoded_validation='verified';\n" if attest else "")
               + "CREATE TEMP TABLE crusader_expected_groups(log_group_id uuid PRIMARY KEY);\n"
               + ("INSERT INTO crusader_expected_groups VALUES ('00000000-0000-0000-0000-000000000003'), ('00000000-0000-0000-0000-000000000005');\n" if manifest else "")
               + f"\\i {HERE / 'crusader_player_guids_cleanup.sql'}\n", success=False)


def refuses(fragment, setup="", undo="", **kwargs):
    if setup:
        sql(setup)
    result = cleanup(**kwargs)
    assert result.returncode != 0 and fragment in result.stderr, result.stderr
    assert sql(f"SELECT count(*) FROM game_players WHERE id='{OLD}'").stdout.strip() == "1"
    if undo:
        sql(undo)


def main():
    assert os.environ.get("PGDATABASE", "").endswith("_test"), "Explicit *_test database required"
    assert sql("SELECT count(*) FROM wow_servers").stdout.strip() == "0", "EMPTY full-schema DB required"
    sql(f"\\i {HERE / 'crusader_player_guids_test.sql'}\n")
    sql(f"\\i {HERE / 'crusader_player_guids_preview.sql'}\n")
    inventory = sql(f"\\i {HERE / 'crusader_player_guids_scope.sql'}\nSELECT id FROM crusader_groups ORDER BY id;").stdout.strip().splitlines()
    assert inventory == ["00000000-0000-0000-0000-000000000003", "00000000-0000-0000-0000-000000000005"], inventory
    # Validate real SQL format selection, not only decompression helpers: both
    # groups must appear, and a stale converted stream must block verification.
    for instance in (INSTANCE, "00000000-0000-0000-0000-000000000006"):
        payload = gzip.compress(b"0x00000000000007F5").hex()
        sql(f"INSERT INTO log_instance_events(instance_id,type,events) VALUES ('{instance}','damage',decode('{payload}','hex'))")
    verifier = subprocess.run(["python3", str(HERE / "crusader_player_guids_verify.py")], text=True, capture_output=True)
    assert verifier.returncode == 0, verifier.stderr
    assert {r["instance_id"] for r in json.loads(verifier.stdout)["verified_streams"]} == {INSTANCE, "00000000-0000-0000-0000-000000000006"}
    stale = gzip.compress(OLD.encode()).hex()
    sql(f"UPDATE log_instance_events SET events=decode('{stale}','hex') WHERE instance_id='00000000-0000-0000-0000-000000000006'")
    verifier = subprocess.run(["python3", str(HERE / "crusader_player_guids_verify.py")], text=True, capture_output=True)
    assert verifier.returncode != 0 and "obsolete player GUID" in verifier.stderr, verifier.stderr
    clean = gzip.compress(b"0x00000000000007F5").hex()
    sql(f"UPDATE log_instance_events SET events=decode('{clean}','hex')")
    refuses("log_instance_players", f"INSERT INTO log_instance_players(instance_id,unit_guid,name,level,class,race,realm_id) VALUES ('00000000-0000-0000-0000-000000000006','{OLD}','Converted',70,'WARRIOR','Human','{REALM}')",
            "DELETE FROM log_instance_players")
    refuses("attestation required", attest=False)
    refuses("Saved group manifest", manifest=False)
    refuses("Canonical target missing", "DELETE FROM user_favorite_players WHERE character_guid='0x00000000000007F5'; UPDATE game_players SET id='0x00000000000007F6' WHERE id='0x00000000000007F5'",
            "UPDATE game_players SET id='0x00000000000007F5' WHERE id='0x00000000000007F6'; INSERT INTO user_favorite_players(user_id,character_guid,realm_id) SELECT user_id,'0x00000000000007F5',realm_id FROM user_favorite_players")
    refuses("newer source name", "UPDATE game_players SET name='New', name_observed_at='2030-01-01' WHERE id='"+OLD+"'",
            "UPDATE game_players SET name='Player', name_observed_at='2025-01-02' WHERE id='"+OLD+"'")
    refuses("newer source name", f"UPDATE game_players SET name='LegacyNew', name_observed_at=NULL, updated_at='2030-01-01' WHERE id='{OLD}'",
            f"UPDATE game_players SET name='Player', name_observed_at='2025-01-02', updated_at='2025-01-02' WHERE id='{OLD}'")
    refuses("Account-link collision", f"INSERT INTO user_character_links(user_id,character_guid,realm_id) VALUES ('00000000-0000-0000-0000-000000000001','0x00000000000007F5','{REALM}')",
            "DELETE FROM user_character_links WHERE character_guid='0x00000000000007F5'")
    refuses("game_player_gear_history", f"INSERT INTO game_player_gear_history(player_id,realm_id,instance_id,gear,equipped_at) VALUES ('{OLD}','{REALM}','{INSTANCE}','[]',now())",
            "DELETE FROM game_player_gear_history")
    refuses("log_instance_players", f"INSERT INTO log_instance_players(instance_id,unit_guid,name,level,class,race,realm_id) VALUES ('{INSTANCE}','{OLD}','Player',70,'WARRIOR','Human',NULL)",
            "DELETE FROM log_instance_players")
    refuses("log_instance_players", f"INSERT INTO log_instance_players(instance_id,unit_guid,name,level,class,race,realm_id) VALUES ('{INSTANCE}','{OLD}','Player',70,'WARRIOR','Human','{REALM}')",
            "DELETE FROM log_instance_players")
    refuses("leaderboard_career_subjects", f"INSERT INTO leaderboard_career_subjects(tenant_id,realm_id,subject_kind,subject_id,chosen_metric,inputs,pool_fingerprint) VALUES ('{TENANT}','{REALM}','player','{OLD}','dps','{{}}','test')",
            "DELETE FROM leaderboard_career_subjects")
    refuses("leaderboard_highlights", f"INSERT INTO leaderboard_highlights(tenant_id,instance_name,difficulty_name,max_players,configuration_fingerprint,payload,refresh_started_at) VALUES ('{TENANT}','Test','',10,'test','{{\"player\":\"{OLD}\"}}',now())",
            "DELETE FROM leaderboard_highlights")
    refuses("log_instance_units", f"INSERT INTO log_instance_units(instance_id,unit_guid,name,entry,owner_guid) VALUES ('{INSTANCE}','0xF130000001000001','Pet',1,'{OLD}')",
            "DELETE FROM log_instance_units")
    refuses("log_instances", f"UPDATE log_instances SET vehicle_control_intervals=jsonb_build_object('{OLD}', '[]'::jsonb) WHERE id='{INSTANCE}'",
            "UPDATE log_instances SET vehicle_control_intervals='{}'")
    refuses("Residual numeric loot", f"INSERT INTO instance_loot(instance_id,realm_id,source_guid,source_ts,received_guid,received_ts,item_id,item_name,quantity) VALUES ('{INSTANCE}','{REALM}',4294969333,now(),1,now(),1,'item',1)",
            "DELETE FROM instance_loot")
    sql(f"INSERT INTO proof_requests(id,applicant_id,purpose,evidence_key,tenant_id) VALUES ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000001','character','test','{TENANT}')")
    sql(f"INSERT INTO proof_request_subjects(id,request_id,subject_type,realm_id,character_guid,name) VALUES ('00000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-000000000008','character','{REALM}','{OLD}','Player')")
    refuses("Proof subject collision", f"INSERT INTO proof_request_subjects(request_id,subject_type,realm_id,character_guid,name) VALUES ('00000000-0000-0000-0000-000000000008','character','{REALM}','0x00000000000007F5','Player')",
            "DELETE FROM proof_request_subjects WHERE character_guid='0x00000000000007F5'")
    sql(f"INSERT INTO proof_requests(id,applicant_id,purpose,evidence_key,tenant_id) VALUES ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001','character','test','{TENANT}')")
    refuses("Proof subject collision", f"INSERT INTO proof_request_subjects(request_id,subject_type,realm_id,character_guid,name) VALUES ('00000000-0000-0000-0000-000000000012','character','{REALM}','0x00000000000007F5','Player')",
            "DELETE FROM proof_request_subjects WHERE character_guid='0x00000000000007F5'")
    refuses("Undrained projection queue", f"INSERT INTO leaderboard_dirty_careers(tenant_id) VALUES ('{TENANT}')",
            "DELETE FROM leaderboard_dirty_careers")
    # Global recurring jobs for unrelated tenants do not block scoped retirement.
    sql("INSERT INTO river_job(kind,args,state) VALUES ('leaderboard-d2-dispatch','{}','scheduled')")
    refuses("Scoped parse/rating jobs", f"INSERT INTO river_job(kind,args,state) VALUES ('log-parse','{{\"tenant_id\":\"{TENANT}\"}}','available')",
            "DELETE FROM river_job WHERE kind='log-parse'")
    sql(f"INSERT INTO leaderboard_career_identities(tenant_id,realm_id,subject_kind,subject_id) VALUES ('{TENANT}','{REALM}','player','{OLD}')")
    # Equal newer observations should preserve clocks without inventing values.
    sql(f"UPDATE game_players SET name_observed_at='2030-01-01' WHERE id='{OLD}'")
    # Other servers retain their modern identity, even in the same tenant.
    sql("""
-- A different server may legitimately retain modern server-prefixed identities.
INSERT INTO wow_servers(id,name,tenant_id) VALUES ('00000000-0000-0000-0000-000000000010','Other','00000000-0000-0000-0000-000000000002');
INSERT INTO wow_server_realms(id,server_id,name) VALUES ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000010','Other');
INSERT INTO game_players(id,realm_id,name,class,gender,race) VALUES ('0x00000001000007F5','00000000-0000-0000-0000-000000000011','Other Player','WARRIOR','Male','Human');

    """)
    result = cleanup()
    assert result.returncode == 0, result.stderr
    assert sql(f"SELECT count(*) FROM game_players WHERE id='{OLD}' AND realm_id='{REALM}'").stdout.strip() == "0"
    assert sql(f"SELECT name FROM game_players WHERE id='{OLD}' AND realm_id='00000000-0000-0000-0000-000000000011'").stdout.strip() == "Other Player"
    assert sql("SELECT character_guid FROM user_character_links WHERE id='00000000-0000-0000-0000-000000000007'").stdout.strip() == "0x00000000000007F5"
    assert sql("SELECT character_guid FROM proof_request_subjects WHERE id='00000000-0000-0000-0000-000000000009'").stdout.strip() == "0x00000000000007F5"
    assert sql("SELECT count(*) FROM leaderboard_career_identities").stdout.strip() == "0"
    assert sql("SELECT count(*) FROM user_favorite_players").stdout.strip() == "1"
    assert sql("SELECT extract(year FROM name_observed_at) FROM game_players WHERE id='0x00000000000007F5'").stdout.strip() == "2030"
    assert sql("SELECT requested_name_id FROM user_character_cosmetics WHERE user_character_link_id='00000000-0000-0000-0000-000000000007'").stdout.strip() == "preserved"
    assert cleanup().returncode == 0, "Cleanup must be safely repeatable after success"
    print("Crusader SQL integration checks passed")


if __name__ == "__main__":
    main()

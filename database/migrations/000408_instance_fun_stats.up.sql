CREATE TABLE instance_fun_stats (
    instance_id uuid NOT NULL REFERENCES log_instances(id) ON DELETE CASCADE,
    player_guid text NOT NULL,
    stat_key text NOT NULL,
    value integer NOT NULL CHECK (value > 0),
    PRIMARY KEY (instance_id, player_guid, stat_key)
);

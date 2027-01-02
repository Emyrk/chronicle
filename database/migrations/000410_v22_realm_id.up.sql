ALTER TABLE wow_server_realms
    ADD COLUMN v22_realm_id integer CHECK (v22_realm_id BETWEEN 1 AND 65535),
    ADD UNIQUE (server_id, v22_realm_id);

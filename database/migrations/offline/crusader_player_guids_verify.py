#!/usr/bin/env python3
"""Read-only check of stored Crusader events after reparsing, before GUID cleanup.

Uses psql's normal PG* environment. GUIDs are protobuf strings, so an exact byte
scan of the decompressed framing and messages covers nested/repeated fields too.
This does not deserialize protobufs or rewrite evidence. Matches in arbitrary
text also block cleanup deliberately. Run with writers paused and save the JSON.
"""

import argparse
import base64
import csv
import gzip
import hashlib
import io
import json
import re
import subprocess
import sys

OLD_PLAYER = re.compile(rb"0x00000001[0-9A-Fa-f]{8}")
SQL = """
BEGIN READ ONLY;
SET LOCAL statement_timeout = '5min';
DO $$ BEGIN
  IF NOT (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'BYPASSRLS/superuser read role required; partial RLS visibility is unsafe';
  END IF;
END $$;
COPY (
  SELECT i.id, e.type, encode(e.events, 'base64')
  FROM log_instances i
  JOIN wow_log_groups g ON g.id = i.log_group_id
  JOIN wow_server_realms r ON r.id = i.realm_id
  LEFT JOIN log_instance_events e ON e.instance_id = i.id
  WHERE r.id = '679d5523-5a22-40e2-b827-61e21ed68e79'
    AND r.server_id = 'f95650f7-d6cf-442c-a920-272f1d74ab6f'
    AND g.format IN ('crusader_2_5_3_cc', '2.4.3-cc-addon')
  ORDER BY i.id, e.type
) TO STDOUT WITH (FORMAT csv);
ROLLBACK;
"""


def verify_stream(encoded):
    """Check gzip integrity and absence of old GUID bytes with bounded memory."""
    compressed = base64.b64decode(encoded)
    total = 0
    tail = b""
    with gzip.GzipFile(fileobj=io.BytesIO(compressed)) as stream:
        while chunk := stream.read(1024 * 1024):
            data = tail + chunk
            match = OLD_PLAYER.search(data)
            if match:
                raise ValueError(f"obsolete player GUID {match[0].decode()} remains in events")
            total += len(chunk)
            tail = data[-17:]
    if not total:
        raise ValueError("empty decompressed event stream")
    return {
        "sha256": hashlib.sha256(compressed).hexdigest(),
        "compressed_bytes": len(compressed),
        "decompressed_bytes": total,
    }


def verify_rows(rows):
    results = []
    for instance_id, event_type, encoded in rows:
        if not event_type or not encoded:
            raise ValueError(f"instance {instance_id} has no stored event streams")
        try:
            result = verify_stream(encoded)
        except (ValueError, OSError, EOFError) as exc:
            raise ValueError(f"{instance_id}/{event_type}: {exc}") from exc
        results.append({"instance_id": instance_id, "type": event_type, **result})
    if not results:
        raise ValueError("no scoped Crusader 2.5.3/2.4.3 instances found; refusing vacuous verification")
    return results


def main():
    argparse.ArgumentParser(description=__doc__).parse_args()
    csv.field_size_limit(sys.maxsize)
    # -q suppresses command status lines so stdout contains only COPY CSV.
    # SQL sets READ ONLY explicitly; no credentials are printed or written.
    process = subprocess.Popen(
        ["psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-c", SQL],
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        results = verify_rows(csv.reader(process.stdout))
        if process.wait() != 0:
            raise ValueError("psql export failed")
    except Exception:
        process.terminate()
        process.wait()
        raise
    finally:
        process.stdout.close()
    print(json.dumps({"verified_streams": results}, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, EOFError) as error:
        print(f"Verification failed: {error}", file=sys.stderr)
        sys.exit(1)

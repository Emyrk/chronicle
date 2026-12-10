# Encounter boundaries and inactivity

Encounter windows and character activity are related, but are not the same
thing. `ENCOUNTER_START` supplies a name, start boundary, and encounter ID.
`ENCOUNTER_END` supplies an explicit result. Neither guarantees that the log
contains every marker, and an encounter ID identifies a boss event, not a unique
attempt.

## Existing character deadlines remain authoritative for inactivity

Bosses retain their character-specific inactivity behavior inside an explicit
encounter. The default `characters.Common` deadline is 60 seconds after the last
qualifying activity. `WithTimeout`, reset grace periods, timeout-as-death, and
encounter-specific character implementations still determine their own behavior.
There is no separate encounter timer.

Non-boss characters retain explicit-window timeout suppression. When the last
participating boss expires, surviving adds are closed at the recorded boss
expiry boundary. Ordinary raid preparation does not bump a boss's deadline.

A boss becoming inactive does not immediately end a combined encounter if
another participating boss remains active. An unobserved joining boss marker
also retains the existing overlap protection. A marker without any observed boss
activity has no boss character deadline to expire; this policy does not invent
one.

## START is a weak keep-alive

Before applying a new event, the instance checks whether an existing boss
character deadline needs processing. It resolves overdue activity and finalizes
any expired fight before the event can revive or replace that activity.

A preserved START bumps already-active participating bosses without creating a
new character period or changing the original fight start. This applies to
repeated markers as well as delayed or overlapping starts. It bumps all active
participating bosses, not a boss selected by the marker's name, which may be
localized.

- A repeated START before expiry continues the same fight.
- A START after expiry opens a new window for subsequent combat; it does not
  reactivate the old boss character by itself.
- A START exactly at the normal inactivity deadline can still bump activity.
  Existing normal deadlines expire strictly after the deadline. Reset grace
  periods retain their own inclusive boundary rules.
- The existing five-second opening grace can adopt combat preceding a delayed
  START. Unrelated trash outside that grace still splits from a boss window.

## END, early closure, and ID reuse

A timely END retains its explicit success or failure semantics. Independent END
markers in a multi-boss fight do not reset another boss's ongoing activity.
Supported boss-death handling and its short END/death reordering grace remain
separate from inactivity recovery.

When boss inactivity closes an explicit window, its open marker IDs are retired
into the ignored-END set. A later END for a retired ID is consumed without
changing the completed fight or ending unrelated combat. A new START clears the
ignored entry for its ID so the new attempt's END can be processed normally.

An END from an old attempt arriving after a new START for the same ID is still
ambiguous: ID matching alone cannot identify the attempt. Do not claim that the
ignored-END set resolves this ordering.

## Recorded times and results

An inactivity closure uses the character period's recorded expiry timestamp,
not the next pull's timestamp or the time at which the parser notices expiry.
The character's `LastActive` remains separate from its timeout `End`. Thus the
normal 60-second grace is included in an inferred attempt duration.

Timeout recovery does not synthesize success. Character-specific outcome rules
still apply, including intentional timeout-as-death behavior.

At EOF, instance finalization drains existing character deadlines using timeout
messages. It does not require another START to discover a missing END.

## Regression cases

The boundary tests cover repeated START bumps, exact-deadline and overdue
markers, custom character timeouts, late END records, encounter-ID reuse,
surviving adds, unrelated subsequent combat, and overlapping bosses.

The motivating Forever Onyxia log had a START at 01:46:58.801, last boss damage at
01:52:10.123, no matching END, and a new START at 02:19:25.523. Its final pull
ended at 02:29:35.936. Missing END recovery must not include the recovery gap in
the wipe or attach the final kill to the previous attempt.

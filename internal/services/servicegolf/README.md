# Competitive Ragefire Chasm

Use the authenticated `/api/v1/golf` endpoints for ranked rounds. The eight-hole course and three daily starts are shared across realms. Practice stays in the browser and never calls the round endpoints. The experiment and course editor keep their existing access rules.

## Playing

1. Read `GET /status` for `course`, `reset_at`, `remaining` and today's `attempts`. A start spends one attempt. Midnight UTC expires unfinished rounds and resets the allowance.
2. Call `POST /rounds` when the player commits to ranked play. It returns `id`, `course`, `attempt` and `state`. Repeated requests return the active round. Keep its stroke log locally under the round ID so the player can resume after a refresh.
3. Use `POST /rounds/{id}/abort` to concede. The attempt stays spent. Only completed rounds count toward the leaderboard.
4. Send the complete log once to `POST /rounds/{id}/finish` as JSON, up to 32 KiB. A successful response contains the server's `score`. If the response is lost, check the round state before retrying.

The body has `course` set to `rfc-v1` and `holes` containing eight arrays of shots in layout order. A single shot looks like this.

```json
{"club":"7-iron","power":82,"aim":1.42,"loft":27,"result":"ready","end":[120.1,2.5,-130.8]}
```

Use the simulation's aim in radians normalized to within one turn of zero. Power is an integer from 5 to 100. Loft is 0 for Putter and 5–75 whole degrees for Wedge, 7-iron and Driver. Record the final frame as world x, height and z. Each hole starts at the published tee. A `ready` shot sets the next lie. A `lost` or `lava` shot adds one penalty and leaves the lie unchanged. A hole ends on `sunk` or at ten strokes including penalties. Record the actual simulation result even when the mercy rule applies.

## Watching and moderation

- `GET /leaderboard` returns the top 100 players for the published course across all dates. Each account contributes its lowest valid score. Equal scores share a rank, ordered by round start time and ID. The `mine` flag identifies the viewer's row.
- `GET /results?page=1` returns the signed-in player's completed rounds on this course, newest first by UTC day and attempt. Pages contain up to 25 rounds and a `more` flag. Use the round ID for playback.
- `GET /rounds/{id}` returns the player's username, day, score and replay. Use the versioned course and recorded inputs for playback. Bump the course ID when changing layout or physics.
- `POST /rounds/{id}/report` flags another player's round once per reporter.
- Admins can read `GET /admin/reports`, remove a score with `POST /admin/rounds/{id}/invalidate` and suspend competitive play with `PUT /admin/bans/{userID}`. A ban hides all of that player's scores. `DELETE /admin/bans/{userID}` restores access and any scores that were not invalidated.

The server enforces ownership, limits, legal inputs, cup proximity and scoring. It trusts the browser's reported physics outcomes. Review suspicious replays manually. A plausible fabricated log can pass validation.

Malformed submissions return 400, suspensions return 403 and unavailable rounds return 404. A fourth start returns 429. Practice remains available in each case.

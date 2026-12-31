# Azeroth Golf Club

Use the authenticated `/api/v1/golf` endpoints for ranked rounds. Courses and scores are shared across realms. Each course has its own three daily starts. Practice stays in the browser and never calls the round endpoints. The experiment and course editor keep their existing access rules.

## Courses

| Version | Course | Holes |
| --- | --- | --- |
| `rfc-v1` | Ragefire Chasm | 8 |
| `deadmines-v1` | Deadmines | 9 |

`courses.go` lists the published versions and embeds the same layouts the browser plays. Other layouts in the editor are private experiments and cannot be ranked. To publish a course, add it to `courses.go` and to `publishedCourses` in the frontend's `venue.ts`. Players then need a round on the new course to stay on the total leaderboard. Check that the `golf_rounds` score constraint covers ten strokes per hole. The clubhouse, leaderboards and daily allowance pick up the new course from these lists.

Migration 411 replaces indexes on `golf_rounds`. Read `database/migrations/offline/000411_golf_courses.md` before deploying it.

`POST /rounds`, `GET /leaderboard` and `GET /results` take a `course` query parameter. It defaults to `rfc-v1` for clients that predate course selection. Unknown courses return 400.

## Playing

1. Read `GET /status` for `reset_at` and `courses`, keyed by course version. Each course has `remaining`, today's `attempts` and `best`, the player's lowest valid score or null. A start spends one attempt on that course only. Midnight UTC expires unfinished rounds and resets every course. The top-level `course`, `remaining`, `attempts` and `best` always describe `rfc-v1`, for clients that predate course selection.
2. Call `POST /rounds?course=deadmines-v1` when the player commits to ranked play. It returns `id`, `course`, `attempt` and `state`. A player has one active round per course. Repeated requests for that course return it, and rounds on other courses are unaffected. Keep its stroke log locally under the round ID so the player can resume after a refresh.
3. Use `POST /rounds/{id}/abort` to concede. The attempt stays spent. Only completed rounds count toward the leaderboard.
4. Send the complete log once to `POST /rounds/{id}/finish` as JSON, up to 32 KiB. A successful response contains the server's `score`. If the response is lost, check the round state before retrying.

The body has `course` set to the round's version and `holes` containing one array of shots per hole, in layout order. A single shot looks like this.

```json
{"club":"7-iron","power":82,"aim":1.42,"loft":27,"result":"ready","end":[120.1,2.5,-130.8]}
```

Use the simulation's aim in radians normalized to within one turn of zero. Power is an integer from 5 to 100. Loft is 0 for Putter and 5–75 whole degrees for Wedge, 7-iron and Driver. Record the final frame as world x, height and z. Each hole starts at the published tee. A `ready` shot sets the next lie. A `lost` or `lava` shot adds one penalty and leaves the lie unchanged. A hole ends on `sunk` or at ten strokes including penalties. Record the actual simulation result even when the mercy rule applies.

## Watching and moderation

- `GET /leaderboard` returns the top 100 players for one course across all dates. Each account contributes its lowest valid score. Equal scores share a rank, ordered by round start time and ID. The `mine` flag identifies the viewer's row.
- `GET /leaderboard/total` returns the top 100 players by the sum of their lowest valid score on every published course. Players missing a course are left out. `rank` covers the whole field and equal totals share it. `scores` maps course versions to strokes. Equal totals are ordered by when the last counted round started. Guests can read it.
- `GET /leaderboard/top` returns the top three for the previews in one request. `overall` holds total rows and `courses` maps each version to rows with `rank`, `username`, `score` and `mine`. It carries no round IDs. Guests can read it.
- `GET /results?course=deadmines-v1&page=1` returns the signed-in player's completed rounds on one course, newest first by UTC day and attempt. Pages contain up to 25 rounds and a `more` flag. Use the round ID for playback.
- `GET /rounds/{id}` returns the player's username, day, score and replay. Use the versioned course and recorded inputs for playback. Bump the course ID when changing layout or physics.
- `POST /rounds/{id}/report` flags another player's round once per reporter.
- Admins can read `GET /admin/reports`, remove a score with `POST /admin/rounds/{id}/invalidate` and suspend competitive play with `PUT /admin/bans/{userID}`. A ban hides all of that player's scores. `DELETE /admin/bans/{userID}` restores access and any scores that were not invalidated.

The server enforces ownership, limits, legal inputs, cup proximity and scoring. It trusts the browser's reported physics outcomes. Review suspicious replays manually. A plausible fabricated log can pass validation.

Malformed submissions return 400, suspensions return 403 and unavailable rounds return 404. A fourth start on one course in a day returns 429. Practice remains available in each case.

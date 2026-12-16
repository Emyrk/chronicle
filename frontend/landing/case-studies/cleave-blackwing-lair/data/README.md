# Cleave Blackwing Lair speedrun data

Research data for the case study at `/case-studies/cleave-blackwing-lair/`.
The run is report `RzUOoFAM6NSwffT3` on OctoWoW (N'Zoth), 2026-12-06. The
leaderboard lists the same raid as `0gw9-vyo4LkkPlh1`.

Everything here is written by `scripts/casestudy-speedrun`, from the run's raw
combat log and the public developer API (`/api/external/v1`). Rerun it to refresh:

```sh
go run ./scripts/casestudy-speedrun \
  -log <raw combat log> \
  -slug RzUOoFAM6NSwffT3 \
  -instance "Blackwing Lair" \
  -csv frontend/landing/case-studies/cleave-blackwing-lair/data \
  -json frontend/landing/src/data/cleaveBwl.json \
  -positions frontend/landing/public/case-studies/cleave-bwl-positions.json
```

| File | One row per | Notes |
| --- | --- | --- |
| `encounters.csv` | fight in the run | Seconds from the first pull. |
| `route.csv` | two seconds of the run | The raid's position is the median of its players, in world coordinates. `moving` is faster than 2.5 yards a second. |
| `guild_runs.csv` | Blackwing Lair the guild logged | Minutes split into boss fights, trash and out of combat. `trash_pulls` is trash fights, `trash_mobs` the enemies in them. |
| `leaderboard.csv` | guild on the speedrun leaderboard | Each guild's fastest run, same split. |
| `consumables.csv` | consumable used in the run | Players who used it. |
| `player_consumables.csv` | player | Class, flask and number of different consumables. Players are numbered, not named. |

A boss fight runs from the pull to the kill. Trash is every other fight. Out of
combat is the rest of the time between the first pull and the last kill.
The files hold no player names.

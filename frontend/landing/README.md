# Chronicle Landing Page

A combat log explainer and a searchable `/servers/` directory at `chronicleclassic.com`. Lists all WoW private servers using Chronicle with links, attributes, and live stats.

## Development

```bash
cd frontend/landing
pnpm install
pnpm dev        # http://localhost:5173
```

The Vite dev server proxies discovery requests to the configured Chronicle deployments, so live server data works locally without requiring those deployments to allow `localhost` through CORS.

## Build

```bash
pnpm build      # → dist/
# or from repo root:
make landing
```

## Search rendering

The production build fetches every configured `/api/v1/discovery` source, renders the complete server directory into `dist/servers/index.html`, and hydrates that markup in the browser. Crawlers therefore receive server names, descriptions, and links without needing to execute JavaScript. If discovery is temporarily unavailable during a build, the static `SERVERS` registry remains the fallback.

The build also writes `dist/sitemap.xml`; `public/robots.txt` advertises it to crawlers.

## Adding a server

1. Add an entry to `src/data/servers.ts`
2. Drop the logo into `public/servers/<id>/logo.png`
3. Optionally add a banner at `public/servers/<id>/banner.webp`

## Deployment

Deployed to GitHub Pages via `.github/workflows/deploy-landing.yml` on push to `main`.

### NitroPay ads.txt

The landing site does not load NitroPay or render ad placements. The deployment workflow still reads the `NITROPAY_SITE_ID` GitHub Actions variable, downloads NitroPay's current managed ads.txt file, and publishes it as `https://chronicleclassic.com/ads.txt`. Because GitHub Pages cannot return a server-side redirect for that path, the workflow runs every six hours to keep the published copy current. If the variable is unset, the build does not contain ads.txt.

Official Chronicle instances can use that authorization and enable NitroPay for tenants whose **Enable Ads** toggle is on:

```bash
CHRONICLE_NITROPAY_SITE_ID=12345
CHRONICLE_ADS_TXT_URL=https://chronicleclassic.com/ads.txt
```

Chronicle returns `404 Not Found` for `/ads.txt` when the URL is unset. Self-hosted deployments therefore do not advertise Chronicle's seller account or load NitroPay by default.

### Google Analytics

The landing site always sends page views to Chronicle's GA4 property and includes `chr_src`, `chr_pos`, and `chr_cmp` when present in the URL.

Chronicle application deployments are opt-in instead. Official deployments enable the same property with:

```bash
CHRONICLE_GA_MEASUREMENT_ID=G-G0Q1B9GRC0
```

When the variable is unset, the application does not load Google Analytics. Self-hosted deployments therefore remain untracked by default.

### DNS setup

The apex `chronicleclassic.com` points to GitHub Pages (A records to GitHub's IPs):
```
185.199.108.153
185.199.109.153
185.199.110.153
185.199.111.153
```

Active Chronicle deployment subdomains remain pointed at their hosting providers.

## Live stats

Each server card fetches `GET /api/v1/raidlogs/recent` from its Chronicle deployment to show recent activity. This is best-effort — if the request fails, the card simply omits stats. Results are cached in `sessionStorage` for 5 minutes.

## Guild case studies

Future candidate: The Ashen Banner on Octo (N'Zoth). Check roster continuity before interpreting the guild trend.

Zug Zug snapshot (14 Dec 2026): Capy guild `6e6d906e-b362-41ab-8e60-4579523ce4f9`,
`/api/v1/guilds/{id}/speedruns/history?instance_name=Blackwing%20Lair&since_days=730`.
Use the 19 linked reports in start order. Subtract consecutive `killed_at` times for splits,
using `start_time` for the opening split. Combine the Ebonroc and Ezzel routes through Flamegor.
Sum all roles from `ranking-records` over nine kills per clear. Divide damage and healing
plus absorbs by summed ranking duration, not wall time. Periods are clears 1-6, 7-13, 14-19.
`public/data/zug-zug-*.csv` contains aggregate totals. `src/data/zug-zug-survival.csv`
records live ranked participants at each whole percentage of scored time. Apply `slain`
and `ressurection` transitions from pull through each checkpoint. Blank counts indicate
unverified timing (Nov 26 Firemaw). See [research CSVs](case-studies/zug-zug-blackwing-lair/data) for source rows linked to character names.

The introductory roster snapshots list only public character display names, never GUIDs or
individual metrics. The November 9 breakdown uses the September 25 18:00 UTC group and
subsequent Friday reports through November 6, plus the 18:04 group and Wednesday reports
through November 4 (October 14 unavailable). Group assignments are inferred, not official.

Weekly attendance: six Capy (exclude Onyxia due to pickup groups) guild speedruns/history feeds including incomplete runs,
2026-07-27 through 2026-12-13 by Monday UTC start week. Union public report player GUIDs
per week and raid, then across raids. BWL core uses three of the last four available reports per roster as of Sunday UTC, including
partial runs. `zugZugAttendance.json` groups public character names in chronological order
within early, Friday, Wednesday and regrouped schedules. A character name maps to a single
GUID in this snapshot. Union the Friday and Wednesday cores until Nov 9, then reset the
evening window. Leave incomplete combined counts blank. 203 of 206 rosters available;
missing Sep 10 Lower Tower, Oct 12 MC and Oct 14 BWL. Onyxia excluded.

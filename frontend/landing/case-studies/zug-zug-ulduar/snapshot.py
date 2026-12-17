"""Build the study's display data from the published CSVs with Python 3.11+."""
import csv
import json
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from pathlib import Path

root = Path(__file__).parent


def rows(table):
    with (root / 'data' / f'{table}.csv').open() as f:
        yield from csv.DictReader(f)


runs = {x['report_slug']: dict(start=x['started_utc'], size=x['raid_size'], roster=[])
        for x in rows('runs')}
pulls = {}
for x in rows('modes'):
    if x['outcome'] not in ('clean', 'wipe'):
        continue
    pulls[x['encounter_id']] = dict(slug=x['report_slug'], boss=x['boss'], start=x['started_utc'],
        ms=int(x['duration_ms']), win=x['outcome']=='clean', mode=x['mode'],
        signal=x['variant'] or x['activation'] or x['evidence'], deaths=[], people=[])

for x in rows('deaths'):
    p = pulls.get(x['encounter_id'])
    if p:
        offset = datetime.fromisoformat(x['death_utc']) - datetime.fromisoformat(p['start'])
        ms = round(offset.total_seconds()*1000)
        if 0 <= ms <= p['ms']:
            p['deaths'].append(ms)

for x in rows('algalon'):
    p = pulls[x['encounter_id']]
    p['people'].append(dict(name=x['name'], deaths=list(map(int,x['deaths_ms'].split())),
                            revives=list(map(int,x['revives_ms'].split()))))

for x in rows('algalon_health'):
    pulls[x['encounter_id']]['left'] = float(x['health_left_pct'])

roles = defaultdict(Counter)
credits = defaultdict(list)
for x in rows('player_kills'):
    name = x['player_name']
    roles[x['report_slug'],name][x['player_role']] += 1
    p = pulls.get(x['encounter_id'])
    if p and p['win'] and p['mode']=='hard':
        credits[name].append(p)

for x in rows('roster'):
    name, slug = x['name'], x['report_slug']
    r = runs[slug]
    counts = roles[slug,name]
    top = [k for k in counts if counts[k]==max(counts.values())]
    role = top[0] if len(top)==1 else 'mixed' if top else 'unknown'
    # Never count a kill in the selected report as prior experience.
    prior = Counter(p['boss'] for p in credits[name] if p['slug']!=slug and
                    datetime.fromisoformat(p['start']).timestamp()+p['ms']/1000 < datetime.fromisoformat(r['start']).timestamp())
    r['roster'].append(dict(name=name, job=x['player_class'], role=role, prior=prior))

for p in pulls.values():
    p['deaths'].sort()
    if p['people']:
        assert sorted(t for x in p['people'] for t in x['deaths']) == p['deaths']

# The guild has two raid teams that share almost no characters: Tuggin n Zuggin (NA) and zEUg zEUg (EU). A
# 25-player raid is zEUg zEUg's when it starts on a Sunday (UTC), otherwise Tuggin n Zuggin's. A 10-player raid belongs to whichever of those two
# rosters more of its characters raid with.
def names(r):
    return {x['name'] for x in r['roster']}


big = {'tuggin': set(), 'zeug': set()}
for r in runs.values():
    if r['size'] == '25':
        r['team'] = 'zeug' if datetime.fromisoformat(r['start']).weekday() == 6 else 'tuggin'
        big[r['team']] |= names(r)
for r in runs.values():
    if r['size'] == '10':
        r['team'] = 'tuggin' if len(names(r) & big['tuggin']) >= len(names(r) & big['zeug']) else 'zeug'

# Kills and wipes count every boss in the raid, not only the ten with a hard mode. The three elders are part of
# the Freya fight's setup, so they are left out.
for r in runs.values():
    r['bosses'], r['wipes'] = {}, 0
for x in rows('encounters'):
    r = runs[x['report_slug']]
    if x['boss'].startswith('Elder'):
        continue
    if x['outcome'] == 'clean':
        r['bosses'][x['boss']] = min(x['started_utc'], r['bosses'].get(x['boss'], x['started_utc']))
    elif x['outcome'] == 'wipe':
        r['wipes'] += 1

snapshot = dict(runs=[dict(slug=k, **v) for k,v in runs.items()], pulls=list(pulls.values()))
# The page needs each character's class and role, not the prior-kill counts that experience.csv carries.
page = dict(
    runs=[dict(slug=r['slug'], start=r['start'], size=r['size'], team=r['team'], kills=len(r['bosses']), killed=[dict(boss=b, start=t) for b, t in r['bosses'].items()], wipes=r['wipes'],
               roster=[dict(name=x['name'], job=x['job'], role=x['role']) for x in r['roster']]) for r in snapshot['runs']],
    pulls=snapshot['pulls'])
(root/'snapshot.json').write_text(json.dumps(page, separators=(',',':'))+'\n')


def export(table, records):
    with (root / 'data' / f'{table}.csv').open('w', newline='') as f:
        writer = csv.DictWriter(f, fieldnames=list(records[0]), lineterminator='\n')
        writer.writeheader()
        writer.writerows(records)


# Calendar and experience use the report start, even for overnight raids.

weeks = defaultdict(list)
calendar, attendance, experience = [], [], []
bosses = sorted({p['boss'] for p in pulls.values() if p['mode'] == 'hard'})
for r in sorted(snapshot['runs'], key=lambda r: r['start']):
    start = datetime.fromisoformat(r['start'])
    reset = start.replace(hour=8, minute=0, second=0, microsecond=0)
    reset -= timedelta(days=(start.weekday() - 2) % 7)
    if start < reset:
        reset -= timedelta(days=7)
    week = reset.isoformat()
    weeks[week].append(r)
    base = dict(lockout_utc=week, report_slug=r['slug'], raid_size=r['size'], team=r['team'], started_utc=r['start'])
    group = [p for p in pulls.values() if p['slug'] == r['slug']]
    calendar.append(dict(**base, listed=len(r['roster']), map_kills=sum(p['win'] for p in group),
                         hard_kills=sum(p['win'] and p['mode']=='hard' for p in group)))
    for x in r['roster']:
        attendance.append(dict(**base, name=x['name'], player_class=x['job'], role=x['role']))
        for boss in bosses:
            experience.append(dict(report_slug=r['slug'], name=x['name'], boss=boss,
                                   prior_hard_kills=x['prior'][boss]))

weekly = []
for week, group in weeks.items():
    names = {s: {x['name'] for r in group if r['size']==s for x in r['roster']} for s in ('10','25')}
    counts = Counter(r['size'] for r in group)
    weekly.append(dict(lockout_utc=week, reports_10=counts['10'], reports_25=counts['25'],
                       characters_10=len(names['10']), characters_25=len(names['25']),
                       both_sizes=len(names['10'] & names['25']), unique_characters=len(names['10'] | names['25'])))
export('weekly', weekly)
export('calendar', calendar)
export('attendance', attendance)
export('experience', experience)

attempts, survival, milestones = [], [], []
for size in ('10', '25'):
    for boss in bosses + ['Algalon the Observer']:
        group = [(eid,p) for eid,p in pulls.items() if p['boss']==boss and runs[p['slug']]['size']==size]
        first_normal = first_hard = first_win = None
        hard_wipes = later = later_hard = 0
        previous_end = {}
        for number,(eid,p) in enumerate(group,1):
            slug = p['slug']
            start = datetime.fromisoformat(p['start'])
            gap = round((start-previous_end[slug]).total_seconds()*1000) if slug in previous_end else None
            previous_end[slug] = start + timedelta(milliseconds=p['ms'])
            if first_win and p['win'] and p['mode']!='unknown':
                later += 1
                later_hard += p['mode']=='hard'
            if p['mode']=='hard':
                first_hard = first_hard or p['start']
                if p['win']:
                    first_win = first_win or p['start']
                elif not first_win:
                    hard_wipes += 1
            if p['win'] and p['mode']=='normal':
                first_normal = first_normal or p['start']
            attempts.append(dict(report_slug=slug, encounter_id=eid, raid_size=size, boss=boss,
                attempt=number, started_utc=p['start'], duration_ms=p['ms'], gap_ms=gap,
                outcome='clean' if p['win'] else 'wipe', mode=p['mode'], evidence=p['signal'],
                deaths=len(p['deaths']), first_death_ms=next(iter(p['deaths']),None)))
            if not p['people']:
                continue
            events = [(t,x['name'],k) for x in p['people'] for k in ('deaths','revives') for t in x[k]]
            dead = set()
            for t,name,event in [(0,'','start'), *sorted(events,key=lambda e:e[0]), (p['ms'],'','end')]:
                if event=='deaths':
                    dead.add(name)
                elif event=='revives':
                    dead.discard(name)
                survival.append(dict(report_slug=slug, encounter_id=eid, raid_size=size, attempt=number,
                    offset_ms=t, name=name, event=event, observed=len(p['people']), alive=len(p['people'])-len(dead)))
        if boss in bosses:
            milestones.append(dict(raid_size=size, boss=boss, first_normal_kill_pull=first_normal,
                first_hard_pull=first_hard, first_hard_kill_pull=first_win,
                hard_wipes_before_kill=hard_wipes if first_win else None,
                later_hard_kills=later_hard, later_classified_kills=later))
export('attempts', attempts)
export('survival', survival)
export('milestones', milestones)

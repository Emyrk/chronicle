// Command casestudy-speedrun builds the research dataset for a speedrun case
// study on the landing site.
//
// It reads one raw combat log for the raid's movement, and the public
// developer API for the run's encounters, the guild's other runs and the
// speedrun leaderboard. It writes CSVs for readers and JSON for the page.
//
//	go run ./scripts/casestudy-speedrun \
//	  -log ~/Downloads/combatlog.txt \
//	  -base https://octo.chronicleclassic.com \
//	  -slug vj63DGubeaoL1pMT \
//	  -csv frontend/landing/case-studies/skull-emoji-molten-core/data \
//	  -json frontend/landing/src/data/skullEmojiMc.json \
//	  -positions frontend/landing/public/case-studies/skull-emoji-mc-positions.json
package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"context"
	"encoding/binary"
	"encoding/csv"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"google.golang.org/protobuf/proto"

	"github.com/Emyrk/chronicle/api/chronicleproto"
)

const (
	// stepMs is the spacing of the raid route samples.
	stepMs = 2000
	// playerStepMs is the spacing of the per-player samples the page animates.
	playerStepMs = 4000
	// staleMs is how long a player's last position stays usable.
	staleMs = 15000
	// movingYardsPerSecond separates a raid that is travelling from one that is
	// standing. Running speed is 7 yards a second.
	movingYardsPerSecond = 2.5
	// jumpYards is a step no raid can run, so it is a teleport.
	jumpYards = 120
)

// bounds are the world coordinates covered by the map render the page draws
// on, from the map manifest's Molten Core entry.
type bounds struct{ MinX, MaxX, MinY, MaxY float64 }

// raidMap is a raid's map ID and the world coordinates its render covers.
type raidMap struct {
	id string
	bounds
}

var raidMaps = map[string]raidMap{
	"Molten Core":    {id: "409", bounds: bounds{MinX: 489.8906, MaxX: 1422.3674, MinY: -1401.4603, MaxY: -271.3601}},
	"Blackwing Lair": {id: "469", bounds: bounds{MinX: -7839.8188, MaxX: -7309.542, MinY: -1318.9761, MaxY: -693.7232}},
}

// project turns a world position into a fraction of the render, from its top
// left corner. The render puts world Y across and world X down, both reversed.
func (b bounds) project(x, y float64) (left, top float64) {
	return (b.MaxY - y) / (b.MaxY - b.MinY), (b.MaxX - x) / (b.MaxX - b.MinX)
}

type encounter struct {
	Name     string    `json:"name"`
	Boss     bool      `json:"boss"`
	KillType string    `json:"kill_type"`
	Start    time.Time `json:"start_time"`
	End      time.Time `json:"end_time"`
	// Hostiles are the enemies in the fight. Only their count is used.
	Hostiles []struct{} `json:"hostiles"`
}

type instance struct {
	Slug  string `json:"slug"`
	Guild struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"guild"`
	Encounters []encounter `json:"encounters"`
	Players    map[string]struct {
		Class string `json:"class"`
	} `json:"players"`
}

type speedrunPage struct {
	Entries []struct {
		GuildName   string `json:"guild_name"`
		PlayerCount int    `json:"player_count"`
		Canonical   struct {
			Slug       string    `json:"slug"`
			DurationMs int64     `json:"duration_ms"`
			StartTime  time.Time `json:"start_time"`
		} `json:"canonical"`
	} `json:"entries"`
	Pagination struct {
		HasMore bool `json:"has_more"`
	} `json:"pagination"`
}

// split is where one run's minutes went.
type split struct {
	Slug       string
	Guild      string
	Date       string
	Players    int
	Total      float64
	Boss       float64
	Trash      float64
	Idle       float64
	TrashPulls int
	// TrashMobs is every enemy in a trash fight. A raid that merges packs has fewer pulls for the same mobs.
	TrashMobs int
	// SouthFirst is set when the run kills the first -order boss before the second.
	SouthFirst bool
}

type sample struct {
	t       int64
	x, y, z float64
}

type step struct {
	t    int64
	x, y float64
	// z is the raid's height, which tells the floors of a stacked raid apart.
	z     float64
	state string
	speed float64
}

func main() {
	logPath := flag.String("log", "", "raw combat log of the run; without it positions come from the API and only cover fights")
	order := flag.String("order", "", "two bosses, comma separated: flag runs that kill the first before the second")
	base := flag.String("base", "https://octo.chronicleclassic.com", "tenant base URL")
	slug := flag.String("slug", "", "report slug of the run")
	instanceName := flag.String("instance", "Molten Core", "instance name on the speedrun leaderboard")
	csvDir := flag.String("csv", "", "directory for the research CSVs")
	jsonPath := flag.String("json", "", "file for the page data")
	positionsPath := flag.String("positions", "", "file for the per-player positions the page animates")
	flag.Parse()
	if *slug == "" || *csvDir == "" || *jsonPath == "" || *positionsPath == "" {
		flag.Usage()
		os.Exit(2)
	}
	if err := run(context.Background(), *logPath, *base, *slug, *instanceName, *order, *csvDir, *jsonPath, *positionsPath); err != nil {
		log.Fatal(err)
	}
}

func run(ctx context.Context, logPath, base, slug, instanceName, order, csvDir, jsonPath, positionsPath string) error {
	raid, ok := raidMaps[instanceName]
	if !ok {
		return fmt.Errorf("no map bounds for %q", instanceName)
	}
	first, second, _ := strings.Cut(order, ",")
	api := strings.TrimRight(base, "/") + "/api/external/v1"

	var study instance
	if err := get(ctx, api+"/raidlogs/instances/"+url.PathEscape(slug), &study); err != nil {
		return err
	}
	sort.Slice(study.Encounters, func(i, j int) bool { return study.Encounters[i].Start.Before(study.Encounters[j].Start) })
	if len(study.Encounters) == 0 {
		return fmt.Errorf("report %s has no encounters", slug)
	}
	start := study.Encounters[0].Start.UnixMilli()
	end := start
	for _, e := range study.Encounters {
		end = max(end, e.End.UnixMilli())
	}

	var tracks map[string][]sample
	var classes map[string]string
	var err error
	if logPath != "" {
		tracks, classes, err = readLog(logPath, raid.id)
	} else {
		tracks, classes, err = positions(ctx, api, study, raid.id)
	}
	if err != nil {
		return err
	}
	guids := make([]string, 0, len(tracks))
	for guid := range tracks {
		guids = append(guids, guid)
	}
	// Order players by class so the page data carries no names and no stable identity.
	sort.Slice(guids, func(i, j int) bool {
		if classes[guids[i]] != classes[guids[j]] {
			return classes[guids[i]] < classes[guids[j]]
		}
		return guids[i] < guids[j]
	})

	steps := route(tracks, study.Encounters, start, end)

	consumed, err := consumables(ctx, api, study)
	if err != nil {
		return err
	}

	board, err := leaderboard(ctx, api, instanceName, "", first, second)
	if err != nil {
		return err
	}
	guildRuns, err := leaderboard(ctx, api, instanceName, study.Guild.ID, first, second)
	if err != nil {
		return err
	}
	sort.Slice(guildRuns, func(i, j int) bool { return guildRuns[i].Date < guildRuns[j].Date })

	if err := os.MkdirAll(csvDir, 0o755); err != nil {
		return err
	}
	if err := writeCSVs(csvDir, study, steps, board, guildRuns, consumed, start, order != ""); err != nil {
		return err
	}
	if err := writeJSON(jsonPath, pageData(study, steps, board, guildRuns, consumed, start, end, raid.bounds, logPath != "")); err != nil {
		return err
	}
	return writeJSON(positionsPath, playerFrames(tracks, classes, guids, start, end, raid.bounds))
}

// get reads one JSON document from the public API, waiting when it is rate limited.
func get(ctx context.Context, rawURL string, out any) error {
	for attempt := 0; ; attempt++ {
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
		if err != nil {
			return err
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			return err
		}
		if resp.StatusCode == http.StatusTooManyRequests && attempt < 6 {
			_ = resp.Body.Close()
			wait := 15 * time.Second
			if seconds, err := strconv.Atoi(resp.Header.Get("Retry-After")); err == nil {
				wait = time.Duration(seconds+1) * time.Second
			}
			time.Sleep(wait)
			continue
		}
		defer func() { _ = resp.Body.Close() }()
		if resp.StatusCode != http.StatusOK {
			return fmt.Errorf("GET %s: %s", rawURL, resp.Status)
		}
		return json.NewDecoder(resp.Body).Decode(out)
	}
}

// consumableNames gives one name to the item and to the buff it leaves, which
// the consume stream reports under either. An empty name drops things that
// are not consumables.
var consumableNames = map[string]string{
	"Supreme Power":             "Flask of Supreme Power",
	"Distilled Wisdom":          "Flask of Distilled Wisdom",
	"Chromatic Resistance":      "Flask of Chromatic Resistance",
	"Health II":                 "Elixir of Fortitude",
	"Mana Regeneration":         "Mageblood Potion",
	"Infallible Mind":           "Cerebral Cortex Compound",
	"Shadow Power":              "Elixir of Shadow Power",
	"Strike of the Scorpok":     "Ground Scorpok Assay",
	"Rage of Ages":              "R.O.I.D.S.",
	"Restore Mana":              "Mana potion",
	"Fire Protection":           "Greater Fire Protection Potion",
	"Arcane Protection":         "Greater Arcane Protection Potion",
	"Free Action":               "Free Action Potion",
	"Greater Stoneshield":       "Greater Stoneshield Potion",
	"Tea":                       "Nordanaar Herbal Tea",
	"Sharpen Weapon - Critical": "Elemental Sharpening Stone",
	"Sharpen Blade V":           "Dense Sharpening Stone",
	"Restore Energy":            "Thistle Tea",
	"Invulnerability":           "Limited Invulnerability Potion",
	"Invisibility":              "Invisibility Potion",
	"Lesser Invisibility":       "Lesser Invisibility Potion",
	"Mighty Rage":               "Mighty Rage Potion",
	"Nature Protection":         "Greater Nature Protection Potion",
	"Shadow Protection":         "Greater Shadow Protection Potion",
	"Elixir of the Giants":      "Elixir of Giants",
	"Greater Armor":             "Elixir of Superior Defense",
	"Greater Arcane Power":      "Elixir of Greater Arcane Power",
	"Greater Firepower":         "Elixir of Greater Firepower",
	"Great Rage":                "Great Rage Potion",
	"Well Fed":                  "Food",
	"Drink":                     "Food",
	"Soulstone Resurrection":    "",
	"Major Soulstone":           "",
	"First Aid":                 "",
	"Hourglass Sand":            "", // a Chromaggus mechanic, not preparation
	"Heavy Runecloth Bandage":   "",
	"Purification":              "",
	"Consecrated Weapon":        "",
	"Regeneration":              "",
	"Speed":                     "",
}

type consumeItem struct {
	Name    string `json:"name"`
	Flask   bool   `json:"flask"`
	Players int    `json:"players"`
	// Classes is how many players of each class used it.
	Classes map[string]int `json:"classes"`
}

type consumePlayer struct {
	Class    string `json:"class"`
	Flask    string `json:"flask"`
	Distinct int    `json:"distinct"`
}

// consumeReport is what the raid consumed: how many players used each item,
// and how many different items each player used. It names no player.
type consumeReport struct {
	Items   []consumeItem   `json:"items"`
	Players []consumePlayer `json:"players"`
}

// consumables reads the run's consume event stream. The stream is gzip, then
// one frame per encounter: the encounter ID, its first timestamp, a count,
// a byte length, and that many length-prefixed protobuf messages.
// stream reads one event stream of a report and hands each message to fn with
// its frame's first timestamp. The body is gzip, then one frame per encounter:
// the encounter ID, its first timestamp, a count, a byte length, and that many
// length-prefixed protobuf messages.
func stream(ctx context.Context, api, slug, kind string, fn func(firstMs int64, message []byte) error) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, api+"/raidlogs/instances/"+url.PathEscape(slug)+"/events/"+kind, nil)
	if err != nil {
		return err
	}
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("%s stream: %s", kind, resp.Status)
	}
	zipped, err := gzip.NewReader(resp.Body)
	if err != nil {
		return err
	}
	data, err := io.ReadAll(zipped)
	if err != nil {
		return err
	}
	reader := bytes.NewReader(data)
	for reader.Len() > 0 {
		idLength, err := binary.ReadUvarint(reader)
		if err != nil {
			return err
		}
		if _, err := reader.Seek(int64(idLength), io.SeekCurrent); err != nil {
			return err
		}
		var header [3]uint64 // first timestamp, count, data length
		for i := range header {
			if header[i], err = binary.ReadUvarint(reader); err != nil {
				return err
			}
		}
		for range header[1] {
			size, err := binary.ReadUvarint(reader)
			if err != nil {
				return err
			}
			message := make([]byte, size)
			if _, err := io.ReadFull(reader, message); err != nil {
				return err
			}
			if err := fn(int64(header[0]), message); err != nil {
				return err
			}
		}
	}
	return nil
}

// positions reads player positions from the report's position stream. It only
// covers fights, so the route between them has to be drawn as straight lines.
func positions(ctx context.Context, api string, study instance, mapID string) (map[string][]sample, map[string]string, error) {
	tracks := map[string][]sample{}
	classes := map[string]string{}
	for guid, player := range study.Players {
		classes[guid] = player.Class
	}
	err := stream(ctx, api, study.Slug, "unit_position", func(firstMs int64, message []byte) error {
		var event chronicleproto.UnitPosition
		if err := proto.Unmarshal(message, &event); err != nil {
			return err
		}
		if _, raider := study.Players[event.GetUnit()]; !raider || strconv.Itoa(int(event.GetMapId())) != mapID {
			return nil
		}
		tracks[event.GetUnit()] = append(tracks[event.GetUnit()], sample{t: firstMs + event.GetMeta().GetOffsetMilli(), x: event.GetX(), y: event.GetY(), z: event.GetZ()})
		return nil
	})
	for _, track := range tracks {
		sort.Slice(track, func(i, j int) bool { return track[i].t < track[j].t })
	}
	return tracks, classes, err
}

// consumables reads the run's consume event stream.
func consumables(ctx context.Context, api string, study instance) (consumeReport, error) {
	used := map[string]map[string]bool{} // player -> consumable
	err := stream(ctx, api, study.Slug, "consume", func(_ int64, message []byte) error {
		var event chronicleproto.Consume
		if err := proto.Unmarshal(message, &event); err != nil {
			return err
		}
		name := event.GetItemName()
		if name == "" {
			name = event.GetSpellData().GetName()
		}
		if renamed, ok := consumableNames[name]; ok {
			name = renamed
		}
		// Pets and outsiders show up in the stream too.
		if _, raider := study.Players[event.GetPlayer()]; !raider || name == "" {
			return nil
		}
		if used[event.GetPlayer()] == nil {
			used[event.GetPlayer()] = map[string]bool{}
		}
		used[event.GetPlayer()][name] = true
		return nil
	})
	if err != nil {
		return consumeReport{}, err
	}

	var report consumeReport
	counts := map[string]int{}
	classes := map[string]map[string]int{}
	for guid, player := range study.Players {
		row := consumePlayer{Class: player.Class, Distinct: len(used[guid])}
		for name := range used[guid] {
			counts[name]++
			if classes[name] == nil {
				classes[name] = map[string]int{}
			}
			classes[name][player.Class]++
			if strings.HasPrefix(name, "Flask of") {
				row.Flask = name
			}
		}
		report.Players = append(report.Players, row)
	}
	sort.Slice(report.Players, func(i, j int) bool {
		a, b := report.Players[i], report.Players[j]
		if a.Distinct != b.Distinct {
			return a.Distinct > b.Distinct
		}
		return a.Class < b.Class
	})
	for name, players := range counts {
		report.Items = append(report.Items, consumeItem{Name: name, Flask: strings.HasPrefix(name, "Flask of"), Players: players, Classes: classes[name]})
	}
	sort.Slice(report.Items, func(i, j int) bool {
		a, b := report.Items[i], report.Items[j]
		if a.Players != b.Players {
			return a.Players > b.Players
		}
		return a.Name < b.Name
	})
	return report, nil
}

// readLog returns every player's positions in time order and their class.
// UNIT_STATE lines carry positions through the whole log, between pulls too;
// the API's position stream only covers encounters.
func readLog(path, mapID string) (map[string][]sample, map[string]string, error) {
	file, err := os.Open(path)
	if err != nil {
		return nil, nil, err
	}
	defer func() { _ = file.Close() }()

	tracks := map[string][]sample{}
	classes := map[string]string{}
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 1024*1024), 16*1024*1024)
	for scanner.Scan() {
		parts := strings.Split(scanner.Text(), "|")
		if len(parts) < 5 {
			continue
		}
		switch parts[1] {
		case "COMBATANT_INFO":
			classes[parts[2]] = strings.ToUpper(parts[4])
		case "UNIT_STATE":
			// ts|UNIT_STATE|guid|hp|max hp|power|max power|power type|map|x|y|z
			if len(parts) < 12 || !strings.HasPrefix(parts[2], "0x0000") || parts[8] != mapID {
				continue
			}
			t, errT := strconv.ParseInt(parts[0], 10, 64)
			x, errX := strconv.ParseFloat(parts[9], 64)
			y, errY := strconv.ParseFloat(parts[10], 64)
			if errT != nil || errX != nil || errY != nil {
				continue
			}
			z, _ := strconv.ParseFloat(parts[11], 64)
			tracks[parts[2]] = append(tracks[parts[2]], sample{t: t, x: x, y: y, z: z})
		}
	}
	return tracks, classes, scanner.Err()
}

// at is a player's position at t: between two close samples, or the last one
// while it is fresh.
func at(track []sample, t int64) (x, y float64, ok bool) {
	i := sort.Search(len(track), func(i int) bool { return track[i].t > t }) - 1
	if i < 0 {
		return 0, 0, false
	}
	a := track[i]
	if i+1 < len(track) {
		b := track[i+1]
		if b.t-a.t < staleMs && math.Hypot(b.x-a.x, b.y-a.y) < jumpYards {
			f := float64(t-a.t) / float64(b.t-a.t)
			return a.x + (b.x-a.x)*f, a.y + (b.y-a.y)*f, true
		}
	}
	return a.x, a.y, t-a.t < staleMs
}

// heightAt is the height of the last sample before t.
func heightAt(track []sample, t int64) float64 {
	i := sort.Search(len(track), func(i int) bool { return track[i].t > t }) - 1
	if i < 0 {
		return 0
	}
	return track[i].z
}

func median(values []float64) float64 {
	slices.Sort(values)
	n := len(values)
	if n%2 == 1 {
		return values[n/2]
	}
	return (values[n/2-1] + values[n/2]) / 2
}

// state is what the raid is doing at t: a boss fight wins over trash, and
// anything outside an encounter is out of combat.
func state(encounters []encounter, t int64) string {
	out := "idle"
	for _, e := range encounters {
		if t < e.Start.UnixMilli() || t > e.End.UnixMilli() {
			continue
		}
		if e.Boss {
			return "boss"
		}
		out = "trash"
	}
	return out
}

// route samples the raid as the median position of its players, which ignores
// a scout or a straggler.
func route(tracks map[string][]sample, encounters []encounter, start, end int64) []step {
	var steps []step
	for t := start; t <= end; t += stepMs {
		var xs, ys, zs []float64
		for _, track := range tracks {
			if x, y, ok := at(track, t); ok {
				xs, ys, zs = append(xs, x), append(ys, y), append(zs, heightAt(track, t))
			}
		}
		if len(xs) < 5 {
			// No positions here. Mark the step and fill it in below.
			steps = append(steps, step{t: t, state: "gap"})
			continue
		}
		steps = append(steps, step{t: t, x: median(xs), y: median(ys), z: median(zs), state: state(encounters, t)})
	}
	// Join each gap with a straight line between the positions on either side.
	for i := 0; i < len(steps); i++ {
		if steps[i].state != "gap" {
			continue
		}
		j := i
		for j < len(steps) && steps[j].state == "gap" {
			j++
		}
		before, after := steps[max(0, i-1)], steps[min(len(steps)-1, j)]
		if i == 0 {
			before = after
		}
		if j == len(steps) {
			after = before
		}
		for k := i; k < j; k++ {
			f := float64(k-i+1) / float64(j-i+1)
			steps[k].x, steps[k].y = before.x+(after.x-before.x)*f, before.y+(after.y-before.y)*f
			steps[k].z = before.z
			steps[k].state = state(encounters, steps[k].t)
		}
		i = j
	}
	for i := range steps {
		a, b := steps[max(0, i-1)], steps[min(len(steps)-1, i+1)]
		if seconds := float64(b.t-a.t) / 1000; seconds > 0 {
			steps[i].speed = math.Hypot(b.x-a.x, b.y-a.y) / seconds
		}
	}
	return steps
}

func (s step) moving() bool { return s.speed > movingYardsPerSecond && s.speed < 30 }

func breakdown(inst instance, earlier, later string) split {
	encounters := inst.Encounters
	sort.Slice(encounters, func(i, j int) bool { return encounters[i].Start.Before(encounters[j].Start) })
	out := split{Slug: inst.Slug, Guild: inst.Guild.Name, Players: len(inst.Players)}
	if len(encounters) == 0 {
		return out
	}
	first, last := encounters[0].Start, encounters[0].End
	var boss, covered time.Duration
	spanStart, spanEnd := first, first
	garr, lucifron := -1, -1
	for i, e := range encounters {
		if e.End.After(last) {
			last = e.End
		}
		if e.Boss {
			boss += e.End.Sub(e.Start)
		} else {
			out.TrashPulls++
			out.TrashMobs += len(e.Hostiles)
		}
		if earlier != "" && e.Name == earlier && garr < 0 {
			garr = i
		}
		if later != "" && e.Name == later && lucifron < 0 {
			lucifron = i
		}
		// Encounters can overlap, so count the union of their time.
		if e.Start.After(spanEnd) {
			covered += spanEnd.Sub(spanStart)
			spanStart, spanEnd = e.Start, e.End
		} else if e.End.After(spanEnd) {
			spanEnd = e.End
		}
	}
	covered += spanEnd.Sub(spanStart)
	total := last.Sub(first)
	out.Date = first.UTC().Format(time.DateOnly)
	out.Total = total.Minutes()
	out.Boss = boss.Minutes()
	out.Trash = (covered - boss).Minutes()
	out.Idle = (total - covered).Minutes()
	out.SouthFirst = garr >= 0 && lucifron >= 0 && garr < lucifron
	return out
}

// leaderboard returns the time split of every run on the board, in rank order.
// With a guild it returns every run of that guild instead.
func leaderboard(ctx context.Context, api, instanceName, guildID, first, second string) ([]split, error) {
	var out []split
	for page := 1; ; page++ {
		query := url.Values{"instance_name": {instanceName}, "page_size": {"50"}, "page": {strconv.Itoa(page)}}
		if guildID != "" {
			query.Set("guild_id", guildID)
		}
		var result speedrunPage
		if err := get(ctx, api+"/leaderboards/speedruns?"+query.Encode(), &result); err != nil {
			return nil, err
		}
		for _, entry := range result.Entries {
			var inst instance
			if err := get(ctx, api+"/raidlogs/instances/"+url.PathEscape(entry.Canonical.Slug), &inst); err != nil {
				return nil, err
			}
			row := breakdown(inst, first, second)
			row.Guild = entry.GuildName
			out = append(out, row)
			// Stay gentle on the public API.
			time.Sleep(time.Second)
		}
		if !result.Pagination.HasMore {
			return out, nil
		}
	}
}

func f1(v float64) string { return strconv.FormatFloat(v, 'f', 1, 64) }
func f2(v float64) string { return strconv.FormatFloat(v, 'f', 2, 64) }

func writeCSV(path string, header []string, rows [][]string) error {
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	w := csv.NewWriter(file)
	if err := w.Write(header); err != nil {
		return err
	}
	if err := w.WriteAll(rows); err != nil {
		return err
	}
	return file.Close()
}

func splitRows(runs []split, ranked, ordered bool) [][]string {
	rows := make([][]string, 0, len(runs))
	for i, r := range runs {
		row := []string{r.Date, r.Guild, r.Slug, strconv.Itoa(r.Players), f2(r.Total), f2(r.Boss), f2(r.Trash), f2(r.Idle), strconv.Itoa(r.TrashPulls), strconv.Itoa(r.TrashMobs)}
		if ordered {
			row = append(row, strconv.FormatBool(r.SouthFirst))
		}
		if ranked {
			row = append([]string{strconv.Itoa(i + 1)}, row...)
		}
		rows = append(rows, row)
	}
	return rows
}

func writeCSVs(dir string, study instance, steps []step, board, guildRuns []split, consumed consumeReport, start int64, ordered bool) error {
	splitHeader := []string{"date", "guild", "report", "players", "total_minutes", "boss_minutes", "trash_minutes", "out_of_combat_minutes", "trash_pulls", "trash_mobs"}
	if ordered {
		splitHeader = append(splitHeader, "south_first")
	}
	if err := writeCSV(filepath.Join(dir, "leaderboard.csv"), append([]string{"rank"}, splitHeader...), splitRows(board, true, ordered)); err != nil {
		return err
	}
	if err := writeCSV(filepath.Join(dir, "guild_runs.csv"), splitHeader, splitRows(guildRuns, false, ordered)); err != nil {
		return err
	}
	var rows [][]string
	for _, e := range study.Encounters {
		kind := "trash"
		if e.Boss {
			kind = "boss"
		}
		rows = append(rows, []string{e.Name, kind, e.KillType, f1(float64(e.Start.UnixMilli()-start) / 1000), f1(float64(e.End.UnixMilli()-start) / 1000)})
	}
	if err := writeCSV(filepath.Join(dir, "encounters.csv"), []string{"encounter", "kind", "kill_type", "start_seconds", "end_seconds"}, rows); err != nil {
		return err
	}
	rows = nil
	for _, s := range steps {
		rows = append(rows, []string{strconv.FormatInt((s.t-start)/1000, 10), f1(s.x), f1(s.y), s.state, f1(s.speed), strconv.FormatBool(s.moving())})
	}
	if err := writeCSV(filepath.Join(dir, "route.csv"), []string{"seconds", "world_x", "world_y", "state", "yards_per_second", "moving"}, rows); err != nil {
		return err
	}
	rows = nil
	for _, item := range consumed.Items {
		rows = append(rows, []string{item.Name, strconv.FormatBool(item.Flask), strconv.Itoa(item.Players)})
	}
	if err := writeCSV(filepath.Join(dir, "consumables.csv"), []string{"consumable", "flask", "players"}, rows); err != nil {
		return err
	}
	rows = nil
	for i, player := range consumed.Players {
		rows = append(rows, []string{fmt.Sprintf("P%02d", i+1), player.Class, player.Flask, strconv.Itoa(player.Distinct)})
	}
	return writeCSV(filepath.Join(dir, "player_consumables.csv"), []string{"player", "class", "flask", "distinct_consumables"}, rows)
}

// permille keeps the page data small: positions are thousandths of the map.
func permille(v float64) int { return int(math.Round(v * 1000)) }

func pageData(study instance, steps []step, board, guildRuns []split, consumed consumeReport, start, end int64, world bounds, moves bool) map[string]any {
	var encounters [][]any
	for _, e := range study.Encounters {
		encounters = append(encounters, []any{(e.Start.UnixMilli() - start) / 1000, (e.End.UnixMilli() - start) / 1000, e.Name, e.Boss})
	}
	states := map[string]int{"idle": 0, "trash": 1, "boss": 2}
	var path [][]int
	minutes := map[string]float64{}
	moving := map[string]float64{}
	var yards float64
	var stops [][]int64
	var stop []int64
	for i, s := range steps {
		left, top := world.project(s.x, s.y)
		jump := 0
		if i > 0 && math.Hypot(s.x-steps[i-1].x, s.y-steps[i-1].y) > jumpYards {
			jump = 1
		}
		path = append(path, []int{int((s.t - start) / 1000), permille(left), permille(top), states[s.state], jump, int(math.Round(s.z))})
		minutes[s.state] += stepMs / 60000.0
		if s.moving() {
			moving[s.state] += stepMs / 60000.0
			yards += s.speed * stepMs / 1000
		}
		// A stop is a stretch out of combat where the raid stands still.
		if s.state == "idle" && !s.moving() && jump == 0 {
			if stop == nil {
				stop = []int64{(s.t - start) / 1000, 0}
			}
			stop[1] = (s.t-start)/1000 + stepMs/1000
		} else if stop != nil {
			stops = append(stops, stop)
			stop = nil
		}
	}
	if stop != nil {
		stops = append(stops, stop)
	}
	sort.Slice(stops, func(i, j int) bool { return stops[i][1]-stops[i][0] > stops[j][1]-stops[j][0] })

	rows := func(runs []split) [][]any {
		var out [][]any
		for _, r := range runs {
			out = append(out, []any{r.Date, r.Slug, r.Players, round2(r.Total), round2(r.Boss), round2(r.Trash), round2(r.Idle), r.TrashPulls, r.SouthFirst, r.TrashMobs})
		}
		return out
	}
	return map[string]any{
		"slug": study.Slug,
		// The leaderboard changes, so the page says when it was read.
		"fetched":    time.Now().UTC().Format(time.DateOnly),
		"seconds":    int64(math.Round(float64(end-start) / 1000)),
		"encounters": encounters,
		"path":       path,
		"minutes":    round2Map(minutes),
		"moving":     round2Map(moving),
		"yards":      math.Round(yards),
		"stops":      stops,
		"guildRuns":  rows(guildRuns),
		"board":      rows(board),
		"consumed":   consumed,
		// Without a raw log the route between fights is a straight line, so movement cannot be measured.
		"moves": moves,
	}
}

func round2(v float64) float64 { return math.Round(v*100) / 100 }

func round2Map(in map[string]float64) map[string]float64 {
	out := map[string]float64{}
	for k, v := range in {
		out[k] = round2(v)
	}
	return out
}

// playerFrames is every player's position on the map at each animation step,
// as x, y pairs in thousandths of the map, or -1, -1 when unknown.
func playerFrames(tracks map[string][]sample, classes map[string]string, guids []string, start, end int64, world bounds) map[string]any {
	playerClasses := make([]string, len(guids))
	for i, guid := range guids {
		playerClasses[i] = classes[guid]
	}
	var frames [][]int
	for t := start; t <= end; t += playerStepMs {
		frame := make([]int, 0, len(guids)*2)
		for _, guid := range guids {
			x, y, ok := at(tracks[guid], t)
			if !ok {
				frame = append(frame, -1, -1)
				continue
			}
			left, top := world.project(x, y)
			frame = append(frame, permille(left), permille(top))
		}
		frames = append(frames, frame)
	}
	return map[string]any{"stepSeconds": playerStepMs / 1000, "classes": playerClasses, "frames": frames}
}

func writeJSON(path string, value any) error {
	data, err := json.Marshal(value)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return err
	}
	return os.WriteFile(path, append(data, '\n'), 0o644)
}

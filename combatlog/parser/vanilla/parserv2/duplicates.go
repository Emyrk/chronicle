package parserv2

// duplicateEvents detects systematic double recording, not isolated repeated
// events. Exact copies include the timestamp, source, target, amount and flags.
// Keep only the preceding raw record so memory does not grow with log size.
type duplicateEvents struct {
	previous string
	damage   duplicateCount
	casts    duplicateCount
}

type duplicateCount struct {
	total      int64
	duplicates int64
}

func (d *duplicateEvents) observe(event, line string) {
	var count *duplicateCount
	switch event {
	case "SWING", "SPELL_DMG", "ENV_DMG", "DMG_SHIELD":
		count = &d.damage
	case "SPELL_GO":
		count = &d.casts
	}
	if count != nil {
		count.total++
		if line == d.previous {
			count.duplicates++
		}
	}
	d.previous = line
}

func (c duplicateCount) systematic() bool {
	// Doubled records produce a 50% duplicate rate. Allow some interleaving,
	// but require a substantial sample and evidence in two independent event
	// families. Identical multi-hit effects or repeated metadata alone must
	// never invalidate a log.
	return c.total >= 200 && c.duplicates*5 >= c.total*2
}

// HasDuplicatedEvents reports pervasive exact adjacent copies in both damage
// and completed casts. Evaluate after consuming the entire log. Records are
// intentionally not deduplicated: doing so could remove legitimate events and
// silently manufacture ranking data from a corrupt recording.
func (p *Parser) HasDuplicatedEvents() bool {
	return p.duplicates.damage.systematic() && p.duplicates.casts.systematic()
}

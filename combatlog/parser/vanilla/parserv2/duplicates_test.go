package parserv2

import (
	"context"
	"fmt"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestDuplicateEventsThreshold(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name              string
		total, duplicates int64
		want              bool
	}{
		{"empty", 0, 0, false},
		{"small doubled sample", 198, 99, false},
		{"clean", 200, 0, false},
		{"isolated repeats", 1000, 10, false},
		{"below threshold", 200, 79, false},
		{"at threshold", 200, 80, true},
		{"doubled", 200, 100, true},
		{"tripled", 300, 200, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			require.Equal(t, tc.want, (duplicateCount{total: tc.total, duplicates: tc.duplicates}).systematic())
		})
	}
}

func TestParserHasDuplicatedEvents(t *testing.T) {
	t.Parallel()
	for _, tc := range []struct {
		name                     string
		damageCopies, castCopies int
		want                     bool
	}{
		{"clean", 1, 1, false},
		{"doubled damage only", 2, 1, false},
		{"doubled casts only", 1, 2, false},
		{"doubled log", 2, 2, true},
		{"tripled log", 3, 3, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			var input strings.Builder
			for i := 0; i < 100; i++ {
				// Different timestamps are distinct events, even with identical
				// payloads. Repeated copies must retain the timestamp too.
				ts := int64(1771770885937) + int64(i)
				damage := fmt.Sprintf("%d|SWING|0x000000000001C7AC|0xF130002C3800949C|194|2|1|1|0|0|0\n", ts)
				cast := fmt.Sprintf("%d|SPELL_GO|0|15237|0x000000000001C80A|0x0000000000000000|256|0|1\n", ts)
				input.WriteString(strings.Repeat(damage, tc.damageCopies))
				input.WriteString(strings.Repeat(cast, tc.castCopies))
				// Repeated snapshots must not count as duplicate combat events.
				input.WriteString(fmt.Sprintf("%d|UNKNOWN_METADATA|snapshot\n", ts))
				input.WriteString(fmt.Sprintf("%d|UNKNOWN_METADATA|snapshot\n", ts))
			}
			p, err := New(context.Background(), slog.New(slog.NewTextHandler(io.Discard, nil)), strings.NewReader(input.String()), &stubGameDB{}, nil)
			require.NoError(t, err)
			for {
				_, err := p.Advance(context.Background())
				if err == io.EOF {
					break
				}
				require.NoError(t, err)
			}
			require.Equal(t, tc.want, p.HasDuplicatedEvents())
		})
	}
}

func TestDuplicateEventsRequireAdjacentExactRecords(t *testing.T) {
	t.Parallel()
	var d duplicateEvents
	for i := 0; i < 200; i++ {
		// A repeated damage payload separated by another event is not an
		// exact adjacent copy. Neither are different sources or amounts.
		d.observe("SPELL_DMG", fmt.Sprintf("%d|SPELL_DMG|target|source|1|100", i))
		d.observe("SPELL_GO", fmt.Sprintf("%d|SPELL_GO|cast", i))
		d.observe("SPELL_DMG", fmt.Sprintf("%d|SPELL_DMG|target|source|1|100", i))
		d.observe("SPELL_DMG", fmt.Sprintf("%d|SPELL_DMG|target|other-source|1|100", i))
		d.observe("SPELL_DMG", fmt.Sprintf("%d|SPELL_DMG|target|other-source|1|101", i))
	}
	require.Zero(t, d.damage.duplicates)
	require.Zero(t, d.casts.duplicates)
}

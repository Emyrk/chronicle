package cli

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"fmt"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/database/gamedb/dbcdb"
	"github.com/Emyrk/chronicle/internal/spellrank"
	"github.com/Gophercraft/core/format/dbc"
	"github.com/Gophercraft/core/format/dbc/dbdefs"
)

type spellRankImporter struct{}

func (*spellRankImporter) Key() string              { return "spell-ranks" }
func (*spellRankImporter) Name() string             { return "Client Spell Ranks" }
func (*spellRankImporter) RequiredFiles() []DBCFile { return []DBCFile{FileSkillLineAbility} }
func (*spellRankImporter) Produce(wc *dbcdb.WoWClient, files map[DBCFile][]byte) ([]Artifact, error) {
	data := files[FileSkillLineAbility]
	// Reject truncated/foreign files before the dependency decoder sees them.
	if len(data) < 20 || string(data[:4]) != "WDBC" {
		return nil, fmt.Errorf("missing or unsupported SkillLineAbility.dbc")
	}
	count, size, stringsSize := binary.LittleEndian.Uint32(data[4:8]), binary.LittleEndian.Uint32(data[12:16]), binary.LittleEndian.Uint32(data[16:20])
	if uint64(len(data)) != 20+uint64(count)*uint64(size)+uint64(stringsSize) {
		return nil, fmt.Errorf("malformed SkillLineAbility.dbc size")
	}
	table, err := dbc.NewDB(wc.Build()).Open("SkillLineAbility", bytes.NewReader(data))
	if err != nil {
		return nil, err
	}
	recordSize, fields, err := table.SizeCount(wc.Build())
	if err != nil {
		return nil, err
	}
	if uint32(recordSize) != size || uint32(fields) != table.Header.FieldCount {
		return nil, fmt.Errorf("unsupported SkillLineAbility layout: record size/field count mismatch")
	}
	forward, backward := false, false
	for _, col := range table.Layout.Columns {
		forward = forward || col.Name == "SupercededBySpell"
		backward = backward || col.Name == "SupercedesSpell"
	}
	if !forward && !backward {
		return nil, fmt.Errorf("SkillLineAbility layout has no explicit rank metadata")
	}
	links := []spellrank.Link{}
	err = table.Range(func(row *dbdefs.Ent_SkillLineAbility) bool {
		if forward && row.SupercededBySpell != 0 {
			links = append(links, spellrank.Link{Previous: row.Spell, Next: row.SupercededBySpell})
		}
		if backward && row.SupercedesSpell != 0 {
			links = append(links, spellrank.Link{Previous: row.SupercedesSpell, Next: row.Spell})
		}
		return true
	})
	if err != nil {
		return nil, err
	}
	if _, err = spellrank.Chains(links); err != nil {
		return nil, err
	}
	uploadLinks := make([]chroniclesdk.SpellRankLink, len(links))
	for i, link := range links {
		uploadLinks[i] = chroniclesdk.SpellRankLink(link)
	}
	body, err := json.Marshal(chroniclesdk.UploadSpellRanksRequest{Links: uploadLinks})
	if err != nil {
		return nil, err
	}
	return []Artifact{{Filename: "spell-ranks.json", Data: body, UploadKind: UploadSpellRanks}}, nil
}

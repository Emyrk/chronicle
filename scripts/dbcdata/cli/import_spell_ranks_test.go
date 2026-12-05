package cli

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/database/gamedb/dbcdb"

	"github.com/Gophercraft/core/format/content"
	"github.com/Gophercraft/core/vsn"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type rankTestVolume struct {
	content.Volume
	build vsn.Build
}

func (v rankTestVolume) Build() vsn.Build { return v.build }

// Small 1.12 client fixture: the explicit Octo Repentance edges, not talent
// point ranks. SkillLineAbility has 15 32-bit fields in this layout.
func rankDBC(t *testing.T) []byte {
	t.Helper()
	var b bytes.Buffer
	b.WriteString("WDBC")
	require.NoError(t, binary.Write(&b, binary.LittleEndian, []uint32{3, 15, 60, 1}))
	for i, pair := range [][2]uint32{{20066, 51557}, {51557, 51558}, {51558, 0}} {
		row := make([]uint32, 15)
		row[0] = uint32(i + 1)
		row[1] = 594
		row[2] = pair[0]
		row[8] = pair[1]
		require.NoError(t, binary.Write(&b, binary.LittleEndian, row))
	}
	b.WriteByte(0)
	return b.Bytes()
}

func TestClientSpellRanks(t *testing.T) {
	t.Parallel()
	importer, ok := ImporterByKey("spell-ranks")
	require.True(t, ok)
	wc := &dbcdb.WoWClient{Volume: rankTestVolume{build: vsn.V1_12_1}}
	fixture := rankDBC(t)
	arts, err := importer.Produce(wc, map[DBCFile][]byte{FileSkillLineAbility: fixture})
	require.NoError(t, err)
	require.Len(t, arts, 1)
	var req chroniclesdk.UploadSpellRanksRequest
	require.NoError(t, json.Unmarshal(arts[0].Data, &req))
	require.Equal(t, []chroniclesdk.SpellRankLink{{Previous: 20066, Next: 51557}, {Previous: 51557, Next: 51558}}, req.Links)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		assert.Equal(t, http.MethodPut, r.Method)
		assert.Equal(t, "/api/v1/game-data/datasets/test/spell-ranks", r.URL.Path)
		assert.Equal(t, "Bearer token", r.Header.Get("Authorization"))
		assert.Equal(t, "same-origin", r.Header.Get("Sec-Fetch-Site"))
		var got chroniclesdk.UploadSpellRanksRequest
		assert.NoError(t, json.NewDecoder(r.Body).Decode(&got))
		assert.Equal(t, req, got)
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()
	require.NoError(t, newUploader(server.URL, "token", "test", "upsert").Upload(arts[0]))
	wrongLayout := bytes.Clone(fixture)
	binary.LittleEndian.PutUint32(wrongLayout[8:12], 16)
	_, err = importer.Produce(wc, map[DBCFile][]byte{FileSkillLineAbility: wrongLayout})
	require.ErrorContains(t, err, "unsupported")
	unsupported := &dbcdb.WoWClient{Volume: rankTestVolume{build: vsn.Build(1)}}
	_, err = importer.Produce(unsupported, map[DBCFile][]byte{FileSkillLineAbility: fixture})
	require.Error(t, err)
	_, err = importer.Produce(wc, nil)
	require.Error(t, err)
	_, err = importer.Produce(wc, map[DBCFile][]byte{FileSkillLineAbility: fixture[:len(fixture)-1]})
	require.Error(t, err)
}

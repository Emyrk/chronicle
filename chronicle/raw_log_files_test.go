package chronicle

import (
	"bytes"
	"compress/gzip"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/storage"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/stretchr/testify/require"
	"io"
	"testing"
)

func TestLoadRawLogFileWithParts(t *testing.T) {
	t.Parallel()
	ctx := t.Context()
	st, err := storage.NewLocalStorageAt(t.TempDir())
	require.NoError(t, err)
	fileID := uuid.New()
	file := database.LogFile{ID: fileID, ContentEncoding: pgtype.Text{String: "gzip", Valid: true}}
	parts := []database.LogFilePart{
		{ID: uuid.New(), ObjectKey: "logs/parts/1.gz", ContentEncoding: pgtype.Text{String: "gzip", Valid: true}},
		{ID: uuid.New(), ObjectKey: "logs/parts/2.gz", ContentEncoding: pgtype.Text{String: "gzip", Valid: true}},
	}
	uploadGzip := func(key, value string) {
		var buf bytes.Buffer
		zw := gzip.NewWriter(&buf)
		_, writeErr := io.WriteString(zw, value)
		require.NoError(t, writeErr)
		require.NoError(t, zw.Close())
		_, uploadErr := st.UploadFile(ctx, BucketRaidLogs, key, bytes.NewReader(buf.Bytes()))
		require.NoError(t, uploadErr)
	}
	uploadGzip("logs/"+fileID.String(), "base\n")
	uploadGzip(parts[0].ObjectKey, "one\n")
	uploadGzip(parts[1].ObjectKey, "two\n")

	reader, err := loadRawLogFileWithParts(ctx, st, file, parts, true)
	require.NoError(t, err)
	got, err := io.ReadAll(reader)
	require.NoError(t, err)
	require.Equal(t, "base\none\ntwo\n", string(got))

	const base = "12/6/2026 00:22:04.801-5  COMBAT_LOG_VERSION,22\r\n12/6/2026 01:58:42.805-5  OLD\r\n"
	const same = "12/6/2026 01:58:42.805-5  SAME\r\n"
	const next = "12/6/2026 01:58:51.979-5  NEW\r\n"
	const last = "12/6/2026 01:58:52.000-5  LAST\r\n"
	file.ID = uuid.New()
	parts[0].ObjectKey = "logs/parts/full1.gz"
	parts[1].ObjectKey = "logs/parts/full2.gz"
	uploadGzip("logs/"+file.ID.String(), base)
	uploadGzip(parts[0].ObjectKey, base+same+next)
	uploadGzip(parts[1].ObjectKey, base+same+next+last)
	reader, err = loadRawLogFileWithParts(ctx, st, file, parts, true)
	require.NoError(t, err)
	got, err = io.ReadAll(reader)
	require.NoError(t, err)
	require.Equal(t, base+same+next+last, string(got))

	reader, err = loadRawLogFileWithParts(ctx, st, file, parts, false)
	require.NoError(t, err)
	got, err = io.ReadAll(reader)
	require.NoError(t, err)
	require.Equal(t, base+base+same+next+base+same+next+last, string(got))
}

func TestCopyLogPart(t *testing.T) {
	t.Parallel()
	prefix := bytes.Repeat([]byte("event\n"), 12000)
	for _, tc := range []struct{ part, want string }{
		{"old\nnew\n", "new\n"}, {"old\n", ""}, {"other\n", string(prefix) + "other\n"}, {"", string(prefix)},
	} {
		var dst bytes.Buffer
		dst.Write(prefix)
		dst.WriteString("old\n")
		part := append(bytes.Clone(prefix), tc.part...)
		require.NoError(t, copyLogPart(&dst, bytes.NewReader(part), dst.Bytes()))
		require.Equal(t, string(prefix)+"old\n"+tc.want, dst.String())
	}
}

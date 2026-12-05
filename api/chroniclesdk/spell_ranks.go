package chroniclesdk

type SpellRankLink struct {
	Previous int32 `json:"previous"`
	Next     int32 `json:"next"`
}

// UploadSpellRanksRequest is a complete snapshot of explicit client rank links.
// A non-nil, empty list explicitly replaces the snapshot with no chains.
type UploadSpellRanksRequest struct {
	Links []SpellRankLink `json:"links"`
}

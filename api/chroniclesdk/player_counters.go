package chroniclesdk

import "github.com/google/uuid"

type PlayerCounterEntry struct {
	PlayerGUID string    `json:"player_guid"`
	PlayerName string    `json:"player_name"`
	RealmID    uuid.UUID `json:"realm_id"`
	RealmName  string    `json:"realm_name"`
	Value      int64     `json:"value"`
}

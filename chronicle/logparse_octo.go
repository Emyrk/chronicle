package chronicle

import (
	"context"
	"fmt"

	modern "github.com/Emyrk/chronicle/combatlog/parser/blizzard/modern"
	"github.com/Emyrk/chronicle/database"
	"github.com/google/uuid"
	"github.com/riverqueue/river"
)

type octoRealmStore interface {
	GetTenantByID(context.Context, uuid.UUID) (database.Tenant, error)
	ListWoWServersByTenantID(context.Context, uuid.NullUUID) ([]database.WowServer, error)
	ListWoWServerRealms(context.Context, uuid.UUID) ([]database.WowServerRealm, error)
}

// Use the parse job tenant, which can be restored from prior rankings on reparse.
// Neither the shared Normal-US label nor a flavor override identifies the tenant.
func octoUploadRealm(ctx context.Context, db octoRealmStore, tenantID uuid.UUID, data []byte) (*database.WowServerRealm, error) {
	if tenantID == uuid.Nil {
		return nil, nil
	}
	t, err := db.GetTenantByID(ctx, tenantID)
	if err != nil {
		return nil, err
	}
	if !t.Slug.Valid || t.Slug.String != "octo" {
		return nil, nil
	}
	id, err := modern.SinglePlayerRealmID(data)
	if err != nil {
		return nil, river.JobCancel(err)
	}
	servers, err := db.ListWoWServersByTenantID(ctx, uuid.NullUUID{UUID: tenantID, Valid: true})
	if err != nil {
		return nil, err
	}
	var match *database.WowServerRealm
	for _, s := range servers {
		if !s.TenantID.Valid || s.TenantID.UUID != tenantID {
			continue
		}
		realms, err := db.ListWoWServerRealms(ctx, s.ID)
		if err != nil {
			return nil, err
		}
		for _, r := range realms {
			if r.ServerID != s.ID || !r.V22RealmID.Valid || r.V22RealmID.Int32 != id {
				continue
			}
			if match != nil {
				return nil, river.JobCancel(fmt.Errorf("multiple OctoWoW realms configured for V22 ID %d", id))
			}
			match = &r
		}
	}
	if match == nil {
		return nil, river.JobCancel(fmt.Errorf("no OctoWoW realm configured for V22 ID %d", id))
	}
	return match, nil
}

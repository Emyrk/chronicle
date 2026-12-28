package serviceazerothcore

import (
	"testing"

	"github.com/Emyrk/chronicle/database"
	"github.com/stretchr/testify/assert"
)

func TestNormalizeRealmAliases(t *testing.T) {
	t.Parallel()

	assert.Equal(t,
		[]string{"普通-US", "Normal-CN"},
		normalizeRealmAliases("Normal-US", []string{" 普通-US ", "normal-us", "", "Normal-CN", "normal-cn"}),
	)
	assert.Empty(t, normalizeRealmAliases("Normal-US", nil))
}

func TestV22RealmID(t *testing.T) {
	t.Parallel()
	empty, ok := v22RealmID(nil)
	assert.True(t, ok)
	assert.Nil(t, realmToSDK(database.WowServerRealm{V22RealmID: empty}).V22RealmID)
	for _, id := range []int32{-1, 0, 1, 57, 65535, 65536} {
		value, valid := v22RealmID(&id)
		assert.Equal(t, id >= 1 && id <= 65535, valid)
		if valid {
			assert.Equal(t, &id, realmToSDK(database.WowServerRealm{V22RealmID: value}).V22RealmID)
		}
	}
}

package chroniclesdk

import (
	"time"

	"github.com/google/uuid"
)

// TokenDumpResponse carries the caller's raw session JWT for CLI use.
type TokenDumpResponse struct {
	Token string `json:"token"`
}

type Session struct {
	UserID               uuid.UUID   `json:"user_id"`
	SessionID            uuid.UUID   `json:"session_id"`
	Roles                []string    `json:"roles"`
	MaxStorageBytes      int64       `json:"max_storage_bytes"`
	ConsumedStorageBytes int64       `json:"consumed_storage_bytes"`
	Preferences          Preferences `json:"preferences"`
	// AdsFree indicates that authorization grants the user an ad-free experience.
	AdsFree bool `json:"ads_free"`
	// SupporterTier is the user's highest supporter tier: "free", "honored", "revered", or "exalted".
	SupporterTier string `json:"supporter_tier"`
	// CanDownloadRawLogs indicates that authorization permits downloading original combat log files.
	CanDownloadRawLogs bool `json:"can_download_raw_logs"`
	// Email is the user's email address (if available).
	Email string `json:"email"`
	// EmailVerified indicates whether the user's email has been verified.
	// Only meaningful for password-auth users.
	EmailVerified bool `json:"email_verified"`
	// AuthProvider is the provider used for the current session (e.g. "discord", "password").
	AuthProvider string `json:"auth_provider"`
	// AuthProviders lists every sign-in method linked to this account.
	AuthProviders []string `json:"auth_providers"`
	// CreatedAt is when the user's account was created.
	CreatedAt time.Time `json:"created_at"`
}

type CharacterCosmeticsDisplayMode string

const (
	CharacterCosmeticsEnabled  CharacterCosmeticsDisplayMode = "enabled"
	CharacterCosmeticsLimited  CharacterCosmeticsDisplayMode = "limited"
	CharacterCosmeticsDisabled CharacterCosmeticsDisplayMode = "disabled"
)

func (m CharacterCosmeticsDisplayMode) IsValid() bool {
	switch m {
	case CharacterCosmeticsEnabled, CharacterCosmeticsLimited, CharacterCosmeticsDisabled:
		return true
	default:
		return false
	}
}

type Preferences struct {
	HelpfulHints       bool                          `json:"helpful_hints"`
	CharacterCosmetics CharacterCosmeticsDisplayMode `json:"character_cosmetics"`
	// AutoDeleteRawLogsAtStorageCapacity allows Chronicle to remove the oldest
	// unpinned, successfully parsed raw logs when a new upload needs space.
	AutoDeleteRawLogsAtStorageCapacity bool `json:"auto_delete_raw_logs_at_storage_capacity"`
	// RawLogRetentionHours is how long to keep raw log files in object storage
	// after upload. nil means keep forever.
	RawLogRetentionHours *int32 `json:"raw_log_retention_hours"`
}

// UpdatePreferencesRequest is the request body for updating user preferences.
type UpdatePreferencesRequest struct {
	// AutoDeleteRawLogsAtStorageCapacity controls quota cleanup. nil means no change.
	AutoDeleteRawLogsAtStorageCapacity *bool `json:"auto_delete_raw_logs_at_storage_capacity"`
	// RawLogRetentionHours controls raw log file retention. nil = no change, 0 = keep forever.
	RawLogRetentionHours *int32 `json:"raw_log_retention_hours"`
	// CharacterCosmetics controls how character cosmetics are displayed. nil means no change.
	CharacterCosmetics *CharacterCosmeticsDisplayMode `json:"character_cosmetics"`
}

type User struct {
	ID                                 uuid.UUID `json:"id"`
	Username                           string    `json:"username"`
	Email                              string    `json:"email"`
	DiscordID                          string    `json:"discord_id,omitempty"`
	Roles                              []string  `json:"roles"`
	CreatedAt                          time.Time `json:"created_at"`
	UpdatedAt                          time.Time `json:"updated_at"`
	MaxStorageBytes                    int64     `json:"max_storage_bytes"`
	MaxStorageBytesUpdated             time.Time `json:"max_storage_bytes_updated"`
	ConsumedStorageBytes               int64     `json:"consumed_storage_bytes"`
	AutoDeleteRawLogsAtStorageCapacity bool      `json:"auto_delete_raw_logs_at_storage_capacity"`
	// RawLogRetentionHours is how long to keep raw log files. nil means keep forever.
	RawLogRetentionHours *int32 `json:"raw_log_retention_hours"`
}

// AdminSetUserRetentionRequest is the request body for setting a user's raw log retention.
type AdminSetUserRetentionRequest struct {
	// RawLogRetentionHours is the number of hours to retain raw log files.
	// 0 means keep forever (sets NULL in DB).
	RawLogRetentionHours int32 `json:"raw_log_retention_hours"`
}

type AdminUsersResponse struct {
	Users []User `json:"users"`
}

type AdminLogsResponse struct {
	Logs       []AdminLog `json:"logs"`
	HasMore    bool       `json:"has_more"`
	TotalCount int        `json:"total_count"`
}

type AdminLogPinRequest struct {
	LogID  uuid.UUID `json:"log_id" validate:"required"`
	Pinned *bool     `json:"pinned" validate:"required"`
}

type AdminLog struct {
	Pinned        bool       `json:"pinned,omitempty"`
	ID            uuid.UUID  `json:"id"`
	OwnerID       uuid.UUID  `json:"owner_id"`
	OwnerName     string     `json:"owner_name"`
	Description   string     `json:"description"`
	CreatedAt     string     `json:"created_at"`
	State         string     `json:"state"`
	SizeBytes     int64      `json:"size_bytes"`
	InvalidatedAt *time.Time `json:"invalidated_at,omitempty"`
	InvalidReason string     `json:"invalid_reason,omitempty"`
	InstanceNames []string   `json:"instance_names"`
	// TenantNames are the tenants that own the realms this log was parsed into.
	TenantNames []string `json:"tenant_names"`
	Format      string   `json:"format,omitempty"`
	Flavors     []string `json:"flavors"`
}

type AdminLogTenant struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type AdminBulkLogRequest struct {
	LogIDs []uuid.UUID `json:"log_ids"`
}

type AdminInvalidateLogsRequest struct {
	LogIDs []uuid.UUID `json:"log_ids"`
	Reason string      `json:"reason"`
}

type AdminInvalidateInstanceRequest struct {
	LogGroupID uuid.UUID `json:"log_group_id"`
	InstanceID uuid.UUID `json:"instance_id"`
	Reason     string    `json:"reason"`
}

type AdminInstanceRequest struct {
	LogGroupID uuid.UUID `json:"log_group_id"`
	InstanceID uuid.UUID `json:"instance_id"`
}

type AdminInvalidateEncounterRequest struct {
	LogGroupID  uuid.UUID `json:"log_group_id"`
	InstanceID  uuid.UUID `json:"instance_id"`
	EncounterID uuid.UUID `json:"encounter_id"`
	Reason      string    `json:"reason"`
}

type AdminInvalidateEncounterPlayerPerformanceRequest struct {
	LogGroupID uuid.UUID `json:"log_group_id"`
	InstanceID uuid.UUID `json:"instance_id"`
	RankingID  uuid.UUID `json:"ranking_id"`
	Reason     string    `json:"reason"`
}

type AdminEncounterRequest struct {
	LogGroupID  uuid.UUID `json:"log_group_id"`
	InstanceID  uuid.UUID `json:"instance_id"`
	EncounterID uuid.UUID `json:"encounter_id"`
}

type AdminInvalidateLogsResponse struct {
	Requested   int                   `json:"requested"`
	Invalidated int                   `json:"invalidated"`
	Failed      []AdminBulkLogFailure `json:"failed"`
}

type AdminClearLogInvalidationResponse struct {
	Requested   int                   `json:"requested"`
	MarkedValid int                   `json:"marked_valid"`
	Failed      []AdminBulkLogFailure `json:"failed"`
}

type AdminBulkLogFailure struct {
	LogGroupID uuid.UUID `json:"log_group_id"`
	Detail     string    `json:"detail"`
}

type AdminBulkDeleteResponse struct {
	Requested int                   `json:"requested"`
	Deleted   int                   `json:"deleted"`
	Failed    []AdminBulkLogFailure `json:"failed"`
}

// DataGrant represents a storage grant given to a user from various sources
type DataGrant struct {
	ID           string     `json:"id"`
	Source       string     `json:"source"`
	StorageBytes int64      `json:"storage_bytes"`
	Description  string     `json:"description,omitempty"`
	CreatedAt    time.Time  `json:"created_at"`
	ExpiresAt    *time.Time `json:"expires_at,omitempty"`
}

// UserStorageInfo contains storage usage and grant breakdown for a user
type UserStorageInfo struct {
	MaxStorageBytes      int64       `json:"max_storage_bytes"`
	ConsumedStorageBytes int64       `json:"consumed_storage_bytes"`
	Grants               []DataGrant `json:"grants"`
	// ParsedStorageBytes is the total size, in bytes, of this user's parsed
	// combat-log event streams. It does not count against MaxStorageBytes and
	// is not currently limited.
	ParsedStorageBytes int64 `json:"parsed_storage_bytes"`
	// ParsedInstanceCount is the number of parsed instances contributing to
	// ParsedStorageBytes.
	ParsedInstanceCount int64 `json:"parsed_instance_count"`
}

// UpsertDataGrantRequest is used to create or update a storage grant
type UpsertDataGrantRequest struct {
	Source       string     `json:"source"`
	StorageBytes int64      `json:"storage_bytes"`
	Description  string     `json:"description,omitempty"`
	ExpiresAt    *time.Time `json:"expires_at,omitempty"`
}

// AdminOutdatedInstance is an instance that is not on the latest parser version.
type AdminOutdatedInstance struct {
	ID             uuid.UUID `json:"id"`
	LogGroupID     uuid.UUID `json:"log_group_id"`
	Name           string    `json:"name"`
	Slug           string    `json:"slug"`
	ParserVersion  string    `json:"parser_version"`
	RealmName      string    `json:"realm_name"`
	UploaderName   string    `json:"uploader_name"`
	UploadedAt     time.Time `json:"uploaded_at"`
	ElapsedSeconds *float64  `json:"elapsed_seconds"`
}

// AdminOutdatedInstancesResponse is the response for listing instances with outdated parser versions.
type AdminOutdatedInstancesResponse struct {
	Instances  []AdminOutdatedInstance `json:"instances"`
	MinVersion string                  `json:"min_version"`
}

type AdminBulkSelectedReparseResponse struct {
	Requested int                   `json:"requested"`
	Enqueued  int                   `json:"enqueued"`
	Failed    []AdminBulkLogFailure `json:"failed"`
}

type AdminBulkReparseFailure struct {
	LogGroupID uuid.UUID `json:"log_group_id"`
	Name       string    `json:"name"`
	Detail     string    `json:"detail"`
}

type AdminBulkReparseResponse struct {
	Matched    int                       `json:"matched"`
	Enqueued   int                       `json:"enqueued"`
	MinVersion string                    `json:"min_version"`
	Failed     []AdminBulkReparseFailure `json:"failed"`
}

type SiteConfig struct {
	SignupsEnabled  bool   `json:"signups_enabled"`
	ShortLinkDomain string `json:"short_link_domain,omitempty"`
	// ClientUploadsDisabled indicates that this server uses server-side logging
	// and client-side uploads should be hidden from the UI.
	ClientUploadsDisabled bool `json:"client_uploads_disabled"`
	// BillingEnabled is true when the deployment has fully configured Stripe
	// billing, allowing billing links to be shown in the UI.
	BillingEnabled bool `json:"billing_enabled"`
	// AdsEnabled is true only when the resolved tenant or root site opted into ads
	// and the deployment configured both ads.txt and a NitroPay site ID.
	AdsEnabled bool `json:"ads_enabled"`
	// DisabledAds contains tenant-level opt-outs such as "rail" or
	// "recent-content". Empty means every placement remains eligible.
	DisabledAds []string `json:"disabled_ads"`
	// NitroPaySiteID is the public site identifier used by the shared ad runtime.
	// It is omitted unless AdsEnabled is true.
	NitroPaySiteID string `json:"nitropay_site_id,omitempty"`
	// Tenant is the resolved tenant for the current request (based on subdomain).
	// Nil when accessed from the root domain.
	Tenant *Tenant `json:"tenant"`
	// PrimaryDomain is the root domain for building cross-tenant URLs.
	PrimaryDomain string `json:"primary_domain,omitempty"`
	// AccessURL is the main domain URL used for OAuth redirects.
	// On tenant subdomains the frontend redirects OAuth to this origin.
	AccessURL string `json:"access_url,omitempty"`
	// ChooseURL is the community chooser's origin (e.g.
	// https://choose.chronicleclassic.com). Empty when the chooser is disabled.
	ChooseURL string `json:"choose_url,omitempty"`
	// Branding is the visual identity for the primary domain.
	// On tenant subdomains, use Tenant.Branding instead.
	Branding *Branding `json:"branding"`
	// Discoverable controls whether this deployment appears in /api/v1/discovery.
	Discoverable bool `json:"discoverable"`
	// RootDomainDiscovery shows a community-discovery notice on the root site.
	// The root remains a fully usable Chronicle site.
	RootDomainDiscovery bool `json:"root_domain_discovery"`
	// RootUploadsDisabled prevents client uploads on the root site while leaving
	// community tenants unchanged.
	RootUploadsDisabled bool `json:"root_uploads_disabled"`
	// DefaultFormat is the primary domain's preferred log parse format.
	// Nil means no preference — fall back to the compiled-in server default.
	DefaultFormat *string `json:"default_format"`
	// AvailableFormats restricts which log formats are valid on the primary
	// domain. Empty means all formats are available.
	AvailableFormats []string `json:"available_formats"`
	// DatasetFlavor contains the default_flavor tags from the resolved
	// dataset for this tenant. The frontend uses these to derive per-flavor
	// settings such as the talent calculator's max level.
	DatasetFlavor []string `json:"dataset_flavor"`
	// ExternalVerification advertises the tenant's external character
	// verification provider (never includes the URL or secret).
	ExternalVerification *ExternalVerificationPublic `json:"external_verification,omitempty"`
	// LandingFeaturedInstanceID is the admin-chosen instance replayed on the
	// /start landing hero. Empty when unset (the server may still fall back to
	// its deployment default).
	LandingFeaturedInstanceID string `json:"landing_featured_instance_id,omitempty"`
	// ForeverLandingEnabled makes WoW Forever's "/" serve the replay landing
	// (/start2). Off reverts "/" to the standard home page. Other flavors ignore it.
	ForeverLandingEnabled bool `json:"forever_landing_enabled"`
	// RootTenantRatingsDisabled prevents rating production and display for the legacy root tenant.
	RootTenantRatingsDisabled bool `json:"root_tenant_ratings_disabled"`
}

// UpdateSiteConfigRequest allows partial updates to site configuration.
// Only non-nil fields will be updated.
type UpdateSiteConfigRequest struct {
	SignupsEnabled      *bool     `json:"signups_enabled,omitempty"`
	AdsEnabled          *bool     `json:"ads_enabled,omitempty"`
	DisableClientUpload *bool     `json:"disable_client_upload,omitempty"`
	Branding            *Branding `json:"branding,omitempty"`
	Discoverable        *bool     `json:"discoverable,omitempty"`
	RootDomainDiscovery *bool     `json:"root_domain_discovery,omitempty"`
	RootUploadsDisabled *bool     `json:"root_uploads_disabled,omitempty"`
	DefaultFormat       *string   `json:"default_format,omitempty"`
	AvailableFormats    []string  `json:"available_formats,omitempty"`
	// LandingFeaturedInstanceID sets the landing hero's featured instance.
	// An empty string clears it.
	LandingFeaturedInstanceID *string `json:"landing_featured_instance_id,omitempty"`
	// ForeverLandingEnabled toggles WoW Forever's "/" between the replay landing and the standard home page.
	ForeverLandingEnabled *bool `json:"forever_landing_enabled,omitempty"`
	// RootTenantRatingsDisabled disables rating production and display for the legacy root tenant.
	RootTenantRatingsDisabled *bool `json:"root_tenant_ratings_disabled,omitempty"`
}

// SetUserRolesRequest is the request body for setting a user's Chronicle roles.
type SetUserRolesRequest struct {
	Roles []string `json:"roles"`
}

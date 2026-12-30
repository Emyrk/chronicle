package api

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/Emyrk/chronicle/api/chronauth"
	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/api/custompanelapi"
	"github.com/Emyrk/chronicle/api/gamedataapi"
	"github.com/Emyrk/chronicle/api/gearbuilderapi"
	"github.com/Emyrk/chronicle/api/gearprogressionapi"
	"github.com/Emyrk/chronicle/api/guildapi"
	"github.com/Emyrk/chronicle/api/httpmw"
	"github.com/Emyrk/chronicle/api/linkedapi"
	"github.com/Emyrk/chronicle/api/panellayoutapi"
	"github.com/Emyrk/chronicle/api/retentionapi"
	"github.com/Emyrk/chronicle/api/serviceazerothcore"
	"github.com/Emyrk/chronicle/chronicle"
	"github.com/Emyrk/chronicle/chronicle/riverqueue"
	"github.com/Emyrk/chronicle/chroniclebot"
	"github.com/Emyrk/chronicle/chroniclemail"
	"github.com/Emyrk/chronicle/database"
	"github.com/Emyrk/chronicle/database/authz"
	"github.com/Emyrk/chronicle/database/authz/policy"
	"github.com/Emyrk/chronicle/database/pubsub"
	"github.com/Emyrk/chronicle/database/storage"
	"github.com/Emyrk/chronicle/frontend"
	"github.com/Emyrk/chronicle/internal/billing"
	"github.com/Emyrk/chronicle/internal/itempricing"
	"github.com/Emyrk/chronicle/internal/pageload"
	"github.com/Emyrk/chronicle/internal/services/serviceapplication"
	"github.com/Emyrk/chronicle/internal/services/serviceblog"
	"github.com/Emyrk/chronicle/internal/services/servicecache"
	"github.com/Emyrk/chronicle/internal/services/servicechoose"
	"github.com/Emyrk/chronicle/internal/services/servicedataset"
	"github.com/Emyrk/chronicle/internal/services/serviceinstancesearch"
	"github.com/Emyrk/chronicle/internal/services/servicelivesession"
	"github.com/Emyrk/chronicle/internal/services/serviceproof"
	"github.com/Emyrk/chronicle/internal/services/servicetenant"
	"github.com/Emyrk/chronicle/internal/services/servicewhatsnew"
	"github.com/Emyrk/chronicle/internal/tenantcache"
	"github.com/authzed/gochugaru/rel"
	"github.com/aws/smithy-go"
	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/prometheus/client_golang/prometheus"
)

// OAuthHandler serves the OAuth endpoints and authenticates OAuth bearer tokens.
type OAuthHandler interface {
	http.Handler
	AuthenticationMiddleware(http.Handler) http.Handler
}

// SidekickService provides Sidekick routes and upload activity tracking.
type SidekickService interface {
	AccountRoutes() http.Handler
	StatusRoutes() http.Handler
	AdminRoutes() http.Handler
	// IsSidekickRequest reports whether OAuth linked the request to a Sidekick installation.
	IsSidekickRequest(context.Context) bool
	// RecordUpload records a successful new-log upload and reports whether it came from a Sidekick.
	RecordUpload(context.Context) bool
	// RecordAppend records a successful append upload and reports whether it came from a Sidekick.
	RecordAppend(context.Context) bool
}

type InferenceService interface {
	ClientToolRoutes() http.Handler
	Routes() http.Handler
	AccountRoutes() http.Handler
}

const openRouterCallbackPath = "/api/v1/inference/openrouter/callback"

func browserOnlyMiddleware(accessURL *url.URL) func(http.Handler) http.Handler {
	return httpmw.BrowserOnly(accessURL, discordInstallCallbackPath, openRouterCallbackPath)
}

type Options struct {
	// SharedContentSlug selects the canonical tenant for shared content; empty keeps the request host.
	SharedContentSlug string
	// Blog overrides the constructed interaction service, primarily for tests.
	Blog                  *serviceblog.Service
	Logger                *slog.Logger
	Storage               storage.ObjectStorage
	Zed                   *authz.Authz
	Pool                  *pgxpool.Pool
	PS                    pubsub.Pubsub
	Chronicle             *chronicle.Chronicle
	RiverQueue            *riverqueue.Queues
	Bot                   *chroniclebot.Bot
	SaffronURL            *url.URL
	OCRURL                *url.URL
	WoWDB                 http.Handler
	Assets                http.Handler
	InternalGameData      http.Handler
	ExternalAPI           http.Handler
	OAuth                 OAuthHandler
	Sidekick              SidekickService
	Rankings              http.Handler
	Inference             InferenceService
	Mailer                *chroniclemail.Mailer
	ItemPricing           *itempricing.Service
	CustomPanelHTTPClient *http.Client

	Billing *billing.Service

	Registry  *prometheus.Registry
	AccessURL *url.URL
	// AdsTxtURL is the canonical ads.txt URL. When set, /ads.txt redirects to it.
	// When empty, /ads.txt returns 404 so self-hosted deployments do not publish
	// another operator's advertising authorization.
	AdsTxtURL *url.URL
	// NitroPaySiteID is the public NitroPay site identifier. It is exposed only
	// for requests whose tenant and deployment are eligible for ads.
	NitroPaySiteID string
	// GA4ID is the GA4 measurement ID (G-...). When
	// empty, the application does not load Google Analytics.
	GA4ID string
	// ShortLinkDomain is the domain used for short share links (e.g. "chrn.link").
	// If empty, short links use same-origin paths instead.
	ShortLinkDomain string
	// OG resolves route-specific Open Graph metadata. When nil, OGRoutes uses a
	// static-only service so pages retain their pre-generated metadata.
	OG OGService
	// SEO renders crawlable summaries for indexable instance and character
	// pages. When nil, those pages are served without a summary.
	SEO SEOSummaryService
	// LandingFeaturedID is the deployment default for the /start hero's
	// featured instance, used when the site setting is empty.
	LandingFeaturedID uuid.UUID
	// ClientUploadsDisabled disables client-side log uploads (for servers using server-side logging).
	ClientUploadsDisabled bool
	// BillingEnabled exposes billing navigation when Stripe billing is fully configured.
	BillingEnabled bool
	// ExternalVerification enables the external character verification
	// provider (e.g. zug-zug). Configured via environment variables; nil
	// when disabled.
	ExternalVerification     *chroniclesdk.ExternalVerification
	DevOAuth                 bool
	Discord                  chronauth.DiscordOAuth
	SecretPEM                []byte // Used for JWTs
	LiveSignalingInternalURL *url.URL
	LiveSignalingPublicURL   *url.URL
	LiveSignalingSecret      string

	// Tenant is the multi-tenant service for subdomain → tenant resolution.
	// If nil, tenant middleware is a no-op.
	Tenant *servicetenant.Service

	// Choose serves the community chooser subdomain. If nil or disabled, the
	// chooser is not served.
	Choose *servicechoose.Service

	// Application is the server application service for onboarding new servers.
	// If nil, application routes are not registered.
	Application *serviceapplication.Service

	// Dataset is the dataset CRUD service for managing game-data payloads.
	Dataset *servicedataset.Service

	// InstanceSearch shares admission, rate buckets and metrics with in-process callers.
	// When nil, New creates one for the HTTP adapter.
	InstanceSearch *serviceinstancesearch.Service

	// CacheSvc is the centralized cache service for admin introspection.
	CacheSvc *servicecache.Service

	// WhatsNew tracks whether authenticated users have opened the current What's New revision.
	WhatsNew *servicewhatsnew.Service
}

type API struct {
	blog               *serviceblog.Service
	AppContext         context.Context
	Opts               *Options
	Auth               *chronauth.Service
	Chronicle          *chronicle.Chronicle
	Queues             *riverqueue.Queues
	Zed                *authz.Authz
	CustomPanels       *custompanelapi.Handler
	liveSessions       *servicelivesession.Service
	liveSessionRemote  *liveSessionRemote
	luaArtifactBacklog prometheus.Gauge
	uiUsageMetrics     *uiUsageMetrics
	instanceSearch     *serviceinstancesearch.Service
	// censusCache holds each tenant's default census (Census).
	censusCache    tenantcache.Cache[[]database.CensusPlayerCountsRow]
	discoveryStats discoveryStatsCache
	landing        landingFeaturedCache
	landingRuns    landingRunCache
	// sitemapCache holds each tenant's guild, character and raid sitemap URLs.
	sitemapCache tenantcache.Cache[*sitemapDynamic]
	// sitemapRendered holds the rendered sitemap XML per tenant and canonical host.
	sitemapRendered sitemapRenderCache
	// sitemapBlogFS overrides the frontend build the sitemap reads blog posts from (tests).
	sitemapBlogFS fs.FS
	// landingMeshMaps overrides datasetMeshMaps (tests).
	landingMeshMaps func(ctx context.Context, realmID uuid.UUID) (map[int32]bool, error)
}

func New(ctx context.Context, opts Options) (*API, error) {
	if err := serviceproof.EnsureBucket(ctx, opts.Storage); err != nil {
		return nil, err
	}
	if opts.Storage != nil {
		if _, err := opts.Storage.CreateBucket(ctx, luaProjectBucket, storage.BucketOptions{Public: false, AllowedMimeTypes: []string{"application/zip"}}); err != nil {
			var apiErr smithy.APIError
			if err.Error() != "The resource already exists" && (!errors.As(err, &apiErr) || apiErr.ErrorCode() != "BucketAlreadyOwnedByYou") {
				return nil, fmt.Errorf("create Lua project bucket: %w", err)
			}
		}
	}
	if opts.Registry == nil {
		opts.Registry = prometheus.NewRegistry()
	}
	var tenantChecker func(host string) *chronauth.TenantInfo
	if opts.Tenant != nil {
		tenantChecker = func(host string) *chronauth.TenantInfo {
			slug := opts.Tenant.ExtractSlug(host)
			if slug == "" {
				return nil
			}
			t, ok := opts.Tenant.GetTenantBySlug(slug)
			if !ok {
				return nil
			}
			return &chronauth.TenantInfo{
				Slug: t.Slug.String,
				Name: t.Name,
			}
		}
	}

	service, err := chronauth.New(ctx, opts.Logger, chronauth.Options{
		AccessURL:         opts.AccessURL,
		DevServer:         opts.DevOAuth,
		Discord:           opts.Discord,
		Bot:               opts.Bot,
		Zed:               opts.Zed,
		Mailer:            opts.Mailer,
		WhatsNewCurrentID: servicewhatsnew.CurrentID(),
		TenantChecker:     tenantChecker,
		Sessions: chronauth.SessionOptions{
			SecretPEM: opts.SecretPEM,
			Registry:  opts.Registry,
		},
	})
	if err != nil {
		return nil, err
	}

	luaArtifactBacklog := prometheus.NewGauge(prometheus.GaugeOpts{
		Namespace: "chronicle",
		Subsystem: "lua_projects",
		Name:      "artifact_gc_backlog",
		Help:      "Number of eligible, unreferenced Lua ZIPs awaiting object-storage deletion.",
	})
	if err := opts.Registry.Register(luaArtifactBacklog); err != nil {
		return nil, fmt.Errorf("register Lua artifact GC metric: %w", err)
	}
	resolveLiveUsername := func(ctx context.Context, userID uuid.UUID) (string, error) {
		user, err := opts.Zed.GetUserByID(ctx, userID)
		if err != nil {
			return "", err
		}
		return user.Username, nil
	}
	liveRemote, err := newLiveSessionRemote(opts.LiveSignalingInternalURL, opts.LiveSignalingPublicURL, opts.LiveSignalingSecret, resolveLiveUsername)
	if err != nil {
		return nil, fmt.Errorf("configure live signaling: %w", err)
	}
	if opts.InstanceSearch == nil {
		opts.InstanceSearch = serviceinstancesearch.New(opts.Logger, database.New(opts.Pool), opts.Registry, newInstanceSearchUserLimitResolver(opts.Zed))
	}
	api := &API{
		blog:               opts.Blog,
		luaArtifactBacklog: luaArtifactBacklog,
		uiUsageMetrics:     newUIUsageMetrics(opts.Registry),
		instanceSearch:     opts.InstanceSearch,
		Opts:               &opts,
		AppContext:         ctx,
		Auth:               service,
		Chronicle:          opts.Chronicle,
		Queues:             opts.RiverQueue,
		Zed:                opts.Zed,
		CustomPanels:       custompanelapi.New(custompanelapi.Options{HTTPClient: opts.CustomPanelHTTPClient}),
		liveSessionRemote:  liveRemote,
	}
	if api.blog == nil {
		api.blog = api.newBlogService()
	}
	if liveRemote == nil {
		api.liveSessions = servicelivesession.New(servicelivesession.Options{
			AccessURL:       opts.AccessURL,
			ResolveUsername: resolveLiveUsername,
		})
	}
	gcCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	api.drainLuaArtifactGarbage(gcCtx)
	cancel()
	// Upload intents become eligible after their I/O grace period; a one-off
	// startup sweep would miss intents that age while the service stays up.
	go func() {
		ticker := time.NewTicker(time.Minute)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				gcCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
				api.drainLuaArtifactGarbage(gcCtx)
				cancel()
			}
		}
	}()
	return api, nil
}

func (api *API) Routes() chi.Router {
	r := chi.NewRouter()
	var liveConnectSources []string
	if api.liveSessionRemote != nil {
		public := api.liveSessionRemote.publicURL
		scheme := "ws"
		if public.Scheme == "https" {
			scheme = "wss"
		}
		liveConnectSources = []string{scheme + "://" + public.Host}
	}
	r.Use(
		httpmw.Recover(api.Opts.Logger),
		httpmw.Log500(api.Opts.Logger),
		RouteCors(api.Opts.Tenant),
		httpmw.SecurityHeaders(),
		httpmw.ContentSecurityPolicy(api.adsEnabledForRequest, liveConnectSources...),
		httpmw.NoWWW(),
		httpmw.PrometheusMW(api.Opts.Registry, api.metricTenant),
		middleware.Compress(5,
			"text/html", "text/css", "application/javascript", "text/javascript",
			"application/json", "text/javascript",
		),
		api.shortLinkRedirectMiddleware,
		api.tenantMiddleware,
	)

	r.Get("/ads.txt", adsTxtHandler(api.Opts.AdsTxtURL))
	r.Get("/robots.txt", api.robotsTXT)
	r.Get("/sitemap.xml", api.sitemapXML)

	if api.Opts.ExternalAPI != nil {
		r.Mount(ExternalAPIPath, api.Opts.ExternalAPI)
	}
	if api.Opts.OAuth != nil {
		r.Mount("/oauth", api.Opts.OAuth)
	}

	// UI usage is anonymous, browser-only, and records process-local counters.
	r.Route("/api/v1", func(r chi.Router) {
		r.With(browserOnlyMiddleware(api.Opts.AccessURL)).Post("/ui-usage", api.RecordUIUsage)

		r.Group(func(r chi.Router) {
			// Not browser-only
			r.Get("/discovery", api.Discovery)
			r.Get("/parser-version", api.ParserVersion)
			r.Get("/notices/public", api.ListPublicTelemetryNotices)
		})

		if api.Opts.Billing != nil {
			r.Post("/billing/webhook", api.Opts.Billing.Webhook)
		}

		r.Group(func(r chi.Router) {
			r.Use(browserOnlyMiddleware(api.Opts.AccessURL))
			if api.Opts.OAuth != nil {
				r.Use(api.Opts.OAuth.AuthenticationMiddleware)
			}
			r.Use(api.Auth.AuthenticationMiddleware)

			r.Get("/discord-integration/callback", api.CompleteGuildDiscordInstall)
			if api.liveSessionRemote != nil {
				r.Post("/live-sessions/{code}/join", api.liveSessionRemote.Join)
			} else {
				r.Post("/live-sessions/{code}/join", api.liveSessions.Join)
				r.Get("/live-sessions/{code}/ws", api.liveSessions.WebSocket)
			}

			r.Group(func(r chi.Router) {
				r.Use(api.Auth.Authenticated(true))
				r.Get("/whoami", api.WhoAmI)
				r.Get("/blog/interactions", api.ListBlogInteractionSummaries)
				r.Get("/blog/{slug}/interactions", api.GetBlogInteractions)
				// Public by unguessable ID: the purge finishes by deleting the
				// account that started it.
				r.Get("/account-purges/{purgeID}", api.GetAccountPurgeStatus)
			})

			r.Group(func(r chi.Router) {
				r.Use(
					api.Auth.Authenticated(false),
				)
				r.Route("/golf", api.golfRoutes)
				r.Put("/blog/{slug}/vote", api.PutBlogVote)
				r.Put("/blog/{slug}/feedback", api.PutBlogFeedback)
				r.Delete("/blog/{slug}/feedback", api.DeleteBlogFeedback)
				r.Group(func(r chi.Router) {
					r.Get("/admin/blog/feedback", api.AdminBlogFeedback)
					r.Get("/admin/blog/{slug}/votes", api.AdminBlogVotes)
					r.Post("/admin/blog/feedback/{id}/{action}", api.AdminModerateBlogFeedback)
					r.Post("/admin/blog/users/{user_id}/{action}", api.AdminBanBlogFeedback)
				})
				r.Get("/whoami/dump", api.DumpToken)
				r.Post("/authcheck", api.checkAuthorization)
				if api.liveSessionRemote != nil {
					r.With(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanCreate_live_session_User)).Post("/live-sessions", api.liveSessionRemote.Create)
				} else {
					r.With(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanCreate_live_session_User)).Post("/live-sessions", api.liveSessions.Create)
				}
				r.Get("/me/storage", api.GetMyStorage)
				if api.Opts.Sidekick != nil {
					r.Mount("/me/sidekicks", api.Opts.Sidekick.AccountRoutes())
					r.Mount("/sidekick", api.Opts.Sidekick.StatusRoutes())
				}
				if api.Opts.Billing != nil {
					r.Get("/me/billing", api.Opts.Billing.Summary)
					r.Post("/me/billing/checkout", api.Opts.Billing.CreateCheckout)
					r.Post("/me/billing/portal", api.Opts.Billing.CreatePortal)
					r.Post("/me/billing/change", api.Opts.Billing.CreateChangePortal)
					r.Post("/me/billing/cancel", api.Opts.Billing.CreateCancelPortal)
				}
				if api.Opts.Inference != nil {
					r.Mount("/me/inference", api.Opts.Inference.AccountRoutes())
				}
				r.With(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanCreate_lua_project_User)).Post("/me/lua-projects", api.CreateLuaProject)
				r.Get("/me/lua-projects", api.ListMyLuaProjects)
				r.Get("/me/lua-projects/quota", api.GetMyLuaProjectQuota)
				r.Get("/me/lua-projects/starred", api.ListStarredLuaProjects)
				r.Put("/me/lua-projects/{projectID}/star", api.StarLuaProject)
				r.Delete("/me/lua-projects/{projectID}/star", api.UnstarLuaProject)
				// Legacy aliases keep existing clients working after Addons became Modules.
				r.Get("/me/addon-author", api.GetMyModuleAuthor)
				r.Put("/me/addon-author", api.ClaimModuleAuthor)
				r.Get("/me/addon-author/suggestion", api.SuggestModuleAuthor)
				r.Get("/me/module-author", api.GetMyModuleAuthor)
				r.Put("/me/module-author", api.ClaimModuleAuthor)
				r.Get("/me/module-author/suggestion", api.SuggestModuleAuthor)
				r.Get("/me/lua-projects/{projectID}/contributors", api.ListLuaProjectContributors)
				r.Put("/me/lua-projects/{projectID}/contributors/{author}", api.PutLuaProjectContributor)
				r.Delete("/me/lua-projects/{projectID}/contributors/{author}", api.DeleteLuaProjectContributor)
				r.Get("/me/lua-projects/{projectID}", api.GetMyLuaProject)
				r.Patch("/me/lua-projects/{projectID}", api.UpdateLuaProject)
				r.Delete("/me/lua-projects/{projectID}", api.DeleteLuaProject)
				r.Get("/me/lua-projects/{projectID}/draft/{hash}/package", api.DownloadMyLuaProjectDraft)
				r.Put("/me/lua-projects/{projectID}/draft", api.PutLuaProjectDraft)
				r.Post("/me/lua-projects/{projectID}/releases", api.CreateLuaProjectRelease)
				r.Delete("/me/lua-projects/{projectID}/releases/{tag}", api.DeleteLuaProjectRelease)
				r.Get("/me/custom-panels", api.GetMyCustomPanelSettings)
				r.Put("/me/custom-panels", api.UpdateMyCustomPanelSettings)
				r.Patch("/me/preferences", api.UpdateMyPreferences)
				r.Get("/me/notifications", api.GetMyNotificationSettings)
				r.Put("/me/notifications", api.UpdateMyNotificationSetting)
				r.Get("/me/account-purge", api.GetAccountPurgeInventory)
				r.Post("/me/account-purge", api.StartAccountPurge)
				r.Get("/me/whats-new", api.GetMyWhatsNewStatus)
				r.Put("/me/whats-new/read", api.MarkMyWhatsNewRead)

				r.Get("/me/favorites", api.ListMyFavorites)
				r.Put("/me/favorites/guilds/{guildID}", api.AddMyFavoriteGuild)
				r.Delete("/me/favorites/guilds/{guildID}", api.DeleteMyFavoriteGuild)
				r.Put("/me/favorites/players/{realmID}/{characterGUID}", api.AddMyFavoritePlayer)
				r.Delete("/me/favorites/players/{realmID}/{characterGUID}", api.DeleteMyFavoritePlayer)

				r.Get("/me/talent-builds", api.ListMyTalentBuilds)
				r.Post("/me/talent-builds", api.CreateMyTalentBuild)
				r.Patch("/me/talent-builds/{buildID}", api.UpdateMyTalentBuild)
				r.Delete("/me/talent-builds/{buildID}", api.DeleteMyTalentBuild)

				r.Get("/me/raid-comps", api.ListMyRaidCompositions)
				r.Post("/me/raid-comps", api.CreateMyRaidComposition)
				r.Patch("/raid-comps/{compID}", api.UpdateRaidComposition)
				r.Delete("/raid-comps/{compID}", api.DeleteRaidComposition)
				r.Put("/raid-comps/{compID}/sharing", api.UpdateRaidCompositionSharing)
				r.Post("/share", api.CreateShare)
			})
			if api.Opts.Inference != nil {
				mountInferenceRoutes(r, api.Opts.Inference,
					api.Auth.Authenticated(false),
					httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanUse_inference_chat_User),
				)
			}
			r.Group(api.publicLuaProjectRoutes)
			r.Mount("/custom-panels", api.CustomPanels.Routes())
			r.Mount("/panel-layout", panellayoutapi.New(api.Opts.Zed, api.Auth).Routes())
			r.Mount("/gear-builder", gearbuilderapi.New(api.Opts.Zed, api.Auth, api.Opts.CacheSvc).Routes())
			r.Mount("/gear-progressions", gearprogressionapi.New(api.Opts.Zed, api.Auth).Routes())
			// Account↔character link management.
			r.Mount("/linked", linkedapi.New(api.Opts.Zed, api.Auth, api.Opts.ExternalVerification, api.Opts.Storage, api.Opts.RiverQueue, api.Opts.Bot, api.Opts.AccessURL).Routes())
			gameDataHandler := gamedataapi.New(api.Opts.Zed, api.Auth, api.Opts.Pool, api.Opts.CacheSvc)
			r.Mount("/game-data", gameDataHandler.Routes())
			r.Mount("/azerothcore", serviceazerothcore.New(api.Opts.Logger, api.Opts.Zed, api.Auth, api.Chronicle).Routes())
			if api.Opts.Application != nil {
				r.Group(func(r chi.Router) {
					r.Use(api.Auth.Authenticated(true))
					r.Mount("/server-application", api.Opts.Application.Routes(api.Zed))
				})
			} else {
				r.Handle("/server-application", http.NotFoundHandler())
				r.Handle("/server-application/*", http.NotFoundHandler())
			}
			r.Get("/share/{code}", api.GetShare)
			r.Get("/site-config", api.AdminGetSiteConfig)
			r.Get("/landing/featured", api.LandingFeatured)
			r.Get("/landing/run/{instance_id}", api.LandingRun)
			r.Get("/discovery", api.Discovery)
			// Public read-only dataset list for the talent-tree dataset selector.
			r.Get("/datasets", api.Opts.Dataset.List)
			r.Get("/flavors", api.ListFlavors)

			// Admin routes - require admin or technical_admin role
			r.Route("/admin", func(r chi.Router) {
				r.Use(api.Auth.Authenticated(false))
				r.With(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User)).Get("/leaderboard-queues", api.AdminLeaderboardQueues)
				r.With(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User)).Post("/leaderboard-highlights/refresh", api.AdminRefreshLeaderboardHighlights)
				r.Route("/event-repairs", func(r chi.Router) {
					r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User))
					r.Get("/", api.AdminListEventRepairs)
					r.Post("/", api.AdminCreateEventRepair)
					r.Get("/{operationID}", api.AdminGetEventRepair)
					r.Post("/{operationID}/apply", api.AdminApplyEventRepair)
					r.Post("/{operationID}/retry", api.AdminRetryEventRepair)
					r.Post("/{operationID}/cancel", api.AdminCancelEventRepair)
				})
				r.Route("/leaderboard-operations", func(r chi.Router) {
					r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User))
					r.Get("/", api.AdminListLeaderboardOperations)
					r.Post("/", api.AdminCreateLeaderboardOperation)
					r.Get("/{operationID}", api.AdminLeaderboardOperation)
					r.Post("/{operationID}/{action:pause|resume}", api.AdminLeaderboardOperation)
				})
				r.With(
					httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
				).Get("/notices", api.AdminListTelemetryNotices)
				r.With(
					httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
				).Get("/cosmetics", api.AdminListCosmetics)
				r.With(
					httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
				).Put("/cosmetics/{cosmeticID}", api.AdminSetCosmeticTier)
				if api.Opts.Billing != nil {
					r.With(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
					).Get("/billing/activity", api.Opts.Billing.AdminActivity)
					r.With(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
					).Post("/billing/resync", api.AdminResyncBilling)
				}
				r.Route("/users", func(r chi.Router) {
					r.Use(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
					)

					r.Get("/", api.AdminListUsers)
					r.Post("/{userID}/resync", api.AdminResyncUserRoles)
					r.Put("/{userID}/roles", api.AdminSetUserRoles)
					r.Put("/{userID}/retention", api.AdminSetUserRetention)
					r.Get("/{userID}/grants", api.GetUserGrants)
					if api.Opts.Sidekick != nil {
						r.Mount("/{userID}/sidekicks", api.Opts.Sidekick.AdminRoutes())
					}
					r.Put("/{userID}/grants", api.UpsertUserGrant)
					r.Delete("/{userID}/grants/{source}", api.DeleteUserGrant)
				})

				r.Route("/logs", func(r chi.Router) {
					r.Use(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_logs_User),
					)
					r.Get("/", api.AdminListLogs)
					r.Get("/tenants", api.AdminListLogTenants)
					r.Post("/delete", api.AdminBulkDeleteLogs)
					r.Post("/reparse", api.AdminBulkReparseLogs)
					r.With(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanInvalidate_logs_User),
					).Post("/clear-invalidation", api.AdminClearLogInvalidation)
					r.With(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanInvalidate_logs_User),
					).Post("/invalidate", api.AdminInvalidateLogs)
				})

				r.Route("/instances", func(r chi.Router) {
					r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanInvalidate_logs_User))
					r.Post("/invalidate", api.AdminInvalidateInstance)
					r.Post("/clear-invalidation", api.AdminClearInstanceInvalidation)
				})

				r.Route("/encounters", func(r chi.Router) {
					r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanInvalidate_logs_User))
					r.Post("/invalidate", api.AdminInvalidateEncounter)
					r.Post("/clear-invalidation", api.AdminClearEncounterInvalidation)
				})

				r.Route("/performances", func(r chi.Router) {
					r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanInvalidate_logs_User))
					r.Post("/invalidate", api.AdminInvalidateEncounterPlayerPerformance)
				})

				r.Route("/parses", func(r chi.Router) {
					r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User))
					r.Get("/rankings/status", api.AdminRankingsRefreshStatus)
					r.Post("/rankings/refresh", api.AdminRefreshRankings)
					r.Post("/time-scores/backfill", api.AdminBackfillTimeParseScores)
				})

				// Tenant management — routes owned by servicetenant
				r.Route("/tenants", func(r chi.Router) {
					r.Use(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_tenants_User),
					)
					r.Mount("/", api.Opts.Tenant.Routes())
				})
				r.Put("/servers/{serverID}/tenant", api.Opts.Tenant.SetServerTenant)
				r.Put("/servers/{serverID}/dataset", api.Opts.Tenant.SetServerDataset)

				// Dataset management — routes owned by servicedataset
				r.Route("/datasets", func(r chi.Router) {
					r.Use(
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_tenants_User),
					)
					r.Mount("/", api.Opts.Dataset.Routes())
				})

				r.Group(func(r chi.Router) {
					r.Use(
						// TODO: Determine right authz
						httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
					)
					r.Get("/custom-panels", api.AdminListActiveCustomPanels)
					r.Get("/instance-names", api.AdminListInstanceNames)
					r.Get("/outdated-instances", api.AdminListOutdatedInstances)
					r.Post("/outdated-instances/reparse", api.AdminBulkReparseOutdatedInstances)
					r.Get("/site-config", api.AdminGetSiteConfig)
					r.Put("/site-config", api.AdminUpdateSiteConfig)
					r.Get("/cache-stats", api.AdminGetCacheStats)
					r.Post("/cache-stats/purge", api.AdminPurgeCache)
					r.Post("/cache-stats/purge/{name}", api.AdminPurgeCache)

					r.Mount("/retention", retentionapi.New(api.Zed, api.Queues).Routes())
				})
			})

			// Regression testing routes (under admin auth)
			r.Route("/regression", func(r chi.Router) {
				r.Use(
					api.Auth.Authenticated(false),
					httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_regressions_User),
				)
				r.Get("/fixtures", api.RegressionListFixtures)
				r.Post("/fixtures", api.RegressionCreateFixture)
				r.Put("/fixtures/{fixtureID}", api.RegressionUpdateFixtureNote)
				r.Delete("/fixtures/{fixtureID}", api.RegressionDeleteFixture)
				r.Post("/fixtures/{fixtureID}/snapshot", api.RegressionTakeSnapshot)
				r.Post("/snapshot-all", api.RegressionSnapshotAll)
				r.Get("/fixtures/{fixtureID}/snapshots", api.RegressionListSnapshots)
				r.Get("/snapshots/{snapshotID}", api.RegressionGetSnapshot)
				r.Delete("/snapshots/{snapshotID}", api.RegressionDeleteSnapshot)
				r.Get("/jobs", api.RegressionJobStatus)
				r.Post("/requeue-version", api.RegressionRequeueVersion)
			})

			r.Get("/healthz", healthz)
			if api.Opts.WoWDB != nil {
				r.Mount("/wowdb", api.Opts.WoWDB)
			}
			if api.Opts.Assets != nil {
				r.Mount("/assets", api.Opts.Assets)
			}
			// Guild routes
			r.Route("/guilds", func(r chi.Router) {
				r.Get("/config", api.GuildPageOptions)
				r.Get("/", api.ListGuilds)
				r.Route("/{guildID}", func(r chi.Router) {
					r.Use(
						httpmw.GuildIDMiddleware(api.Zed),
						api.Auth.Authenticated(true),
					)
					r.Get("/", api.GetGuild)
					r.With(api.trackGuildPageView).Get("/page", api.GetGuildPage)
					r.Get("/settings", api.GetGuildSettings)
					r.Get("/speedruns/clears", api.GuildRaidClears)
					r.Get("/speedruns/history", api.GuildSpeedrunHistory)
					r.Get("/characters", api.GuildCharacterRoster)
					r.Get("/best-runs", api.GuildBestRuns)
					r.Get("/career", api.GetGuildCareer)
					r.Get("/encounters", api.GuildEncounterKills)
					r.Get("/parses/top", api.GuildTopParses)
					r.Get("/parses/runs", api.GuildRunParses)

					// Authenticated routes (non-admin)
					r.Group(func(r chi.Router) {
						r.Use(api.Auth.Authenticated(false))
						r.Post("/join-requests", api.CreateJoinRequest)
						r.Get("/join-requests/me", api.MyJoinRequest)
					})

					// Protected guild page editing routes
					r.Group(func(r chi.Router) {
						r.Use(
							api.Auth.Authenticated(false),
							// TODO: Make different perms for managing members vs editing page content
							guildapi.Can(api.Zed, func(on *policy.ObjGuild) func(sub *policy.ObjUser) rel.Relationship {
								return on.CanAdmin_guild_User
							}),
						)
						r.Route("/members", func(r chi.Router) {
							// Guild member management (admin only)
							r.Post("/", api.AdminAddGuildMember)
							r.Put("/{userID}/role", api.AdminUpdateGuildMemberRole)
							r.Delete("/{userID}", api.AdminRemoveGuildMember)
						})
						r.Get("/settings/discord-integration/install", api.BeginGuildDiscordInstall)
						r.Delete("/settings/discord-integration/installation", api.DeleteGuildDiscordInstallation)
						r.Put("/settings/discord-integration/raid-log-announcements", api.UpdateGuildDiscordRaidLogAnnouncements)
						r.Get("/settings/discord-integration/announcement-attempts", api.ListGuildDiscordAnnouncementAttempts)
						r.Get("/settings/discord-integration", api.GetGuildDiscordIntegration)
						r.With(
							httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_guilds_User),
						).Put("/settings/discord-integration", api.UpdateGuildDiscordIntegration)
						r.Put("/settings", api.UpdateGuildSettings)
						r.Get("/join-requests", api.ListJoinRequests)
						r.Post("/join-requests/{requestID}/accept", api.AcceptJoinRequest)
						r.Delete("/join-requests/{requestID}", api.DenyJoinRequest)

						r.Get("/analytics", api.GuildResourceAnalytics)
						r.Put("/page", api.UpsertGuildPage)
						r.Post("/page/tabs", api.CreateGuildPageTab)
						r.Put("/page/tabs/reorder", api.ReorderGuildPageTabs)
						r.Put("/page/tabs/{tabID}", api.UpdateGuildPageTab)
						r.Delete("/page/tabs/{tabID}", api.DeleteGuildPageTab)
					})

					// Guild roster route (viewable by members, leaders, and admins)
					r.Group(func(r chi.Router) {
						r.Use(
							api.Auth.Authenticated(false),
							guildapi.Can(api.Zed, func(on *policy.ObjGuild) func(sub *policy.ObjUser) rel.Relationship {
								return on.CanView_chronicle_roster_User
							}),
						)
						r.Get("/roster", api.GuildRoster)
					})
				})
			})

			// Public guild page route
			r.Get("/g/{guildID}", api.GetPublicGuildPage)
			// Public raid composition route (share links; SpiceDB gates view)
			r.Get("/raid-comps/{compID}", api.GetRaidComposition)
			// Public armory routes
			r.Get("/search/suggestions", newSearchSuggestionsHandler(api.Opts.Zed))
			r.Get("/armory/search", api.SearchArmoryPlayers)
			r.Get("/armory/{realm}/{player}", api.GetArmoryPlayer)
			r.Get("/armory/{realm}/{player}/gear-history", api.GetArmoryPlayerGearHistory)
			r.Get("/armory/{realm}/{player}/loot", api.GetArmoryPlayerLoot)
			r.Get("/armory/{realm}/{player}/loot/history", api.GetArmoryPlayerLootHistory)
			r.Get("/armory/{realm}/{player}/career", api.GetArmoryPlayerCareer)

			// Public item pricing routes
			r.Get("/item-pricing/realms", api.ItemPricingRealms)
			r.Post("/item-pricing/prices", api.CurrentItemPrices)

			// Public realm listing
			r.Get("/realms", api.ListPublicRealms)

			// Public census data
			r.Get("/census", api.Census)

			// Public site-wide statistics
			r.Get("/stats", api.SiteStats)

			r.Group(func(r chi.Router) {
				r.Route("/raidlogs", func(r chi.Router) {
					r.Get("/supported", api.SupportedInstances)
					r.Get("/recent", api.RecentInstances)
					r.Get("/top", api.TopRaids)
					r.Get("/range", api.InstancesByTimeRange)
					r.Post("/search", api.InstanceSearch)
					r.Get("/search/limit", api.InstanceSearchLimit)
					r.Get("/search/fields", api.InstanceSearchFields)
					r.Post("/search/explain", api.InstanceSearchExplain)
					// Keep search tenant-scoped, outside the admin routes' RLS bypass.
					r.Method(http.MethodPost, "/search/reparse", api.instanceSearchReparseRoute())
					r.Route("/logs", func(r chi.Router) {
						r.Get("/by-file-hash/{file-hash}", api.WoWLogGroupByFile)
						r.Route("/{logID}", func(r chi.Router) {
							r.Use(httpmw.LogIDMiddleware)
							r.Get("/", api.WoWLogGroup)
							r.Group(func(r chi.Router) {
								r.Use(api.Auth.Authenticated(false))
								r.Post("/append", api.WoWLogAppend)
								r.Post("/reparse", api.WoWLogReparse)
								r.Get("/profile/download", api.WoWLogParseProfileDownload)
								r.Put("/raw-files-pinned", api.UpdateWoWLogRawFilesPinned)
								r.Delete("/delete-files", api.DeleteWoWLogFiles)
								r.Delete("/instances/{instance_id}", api.WoWLogDeleteInstance)
								r.Put("/unlisted", api.MarkLogUnlisted)
								r.Get("/download", api.WoWLogGroupDownload)
								r.Get("/files/{fileID}/download", api.WoWLogFileDownload)
								r.Get("/artifacts/{artifactID}/download", api.WoWLogArtifactDownload)
								r.Delete("/", api.WoWLogDeleteGroup)
							})
						})
						r.Group(func(r chi.Router) {
							r.Use(api.Auth.Authenticated(false))
							r.Group(func(r chi.Router) {
								r.Use(httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanUpload_log_User))
								r.Post("/upload", api.WoWLogUpload)
								r.Post("/upload-v2", api.WoWLogUploadV2)
							})
							r.Get("/", api.WoWLogGroups)
						})
					})

					r.Group(func(r chi.Router) {
						r.Route("/instances", func(r chi.Router) {
							r.Route("/{instance_id}", func(r chi.Router) {
								r.Use(httpmw.InstanceIDMiddleware(api.Opts.Zed))
								r.Get("/cosmetics", api.InstanceCosmetics)
								r.Get("/events/{type}", api.InstanceEvents)
								r.With(api.trackGuildInstanceView).Get("/", api.Instance)
								r.Get("/youtube", api.GetInstanceYoutube)
								r.Get("/loot", api.GetInstanceLoot)
								r.Get("/raid-group", api.InstanceRaidGroup)
								r.Post("/item-prices", api.InstanceItemPrices)
								r.Get("/overview", api.InstanceOverviewMetrics)
								r.Get("/ranking-records", api.InstanceRankingRecords)
								r.Get("/speedrun", api.InstanceSpeedrun)
								r.Get("/speedrun/cohort", api.InstanceSpeedrunCohort)
								r.Get("/duplicates", api.ListDuplicateInstances)
								r.Get("/dungeon-set", api.DungeonInstanceSet)

								r.Group(func(r chi.Router) {
									r.Use(api.Auth.Authenticated(false))
									r.Post("/youtube", api.PostInstanceYoutube)
								})

								r.Group(func(r chi.Router) {
									r.Use(
										api.Auth.Authenticated(false),
										httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_logs_User),
									)
									r.Delete("/duplicate-group", api.UngroupInstance)
								})
							})
						})
					})
				})
			})

			r.With(api.Auth.Authenticated(true)).Get("/critter-board", api.CritterBoard)
			r.With(api.Auth.Authenticated(true)).Get("/leaderboard-configuration", api.LeaderboardConfiguration)
			r.With(api.Auth.Authenticated(true)).Get("/leaderboards-v2", api.LeaderboardV2)
			r.With(api.Auth.Authenticated(true)).Get("/leaderboards-v2/highlights", api.LeaderboardHighlights)
			r.With(api.Auth.Authenticated(true)).Get("/leaderboards-v2/maintenance", api.LeaderboardMaintenance)
			r.With(api.Auth.Authenticated(true)).Get("/leaderboards-v2/player-history", api.LeaderboardV2PlayerHistory)
			r.With(api.Auth.Authenticated(true)).Get("/leaderboards-v2/career", api.LeaderboardCareer)

			if api.Opts.Rankings != nil {
				r.Mount("/rankings", api.Opts.Rankings)

				// Backward-compat: old /leaderboard/speedrun/* → /rankings/speedrun/*
				r.Route("/leaderboard", func(r chi.Router) {
					r.Get("/speedrun", api.redirectToRankings("/rankings/speedrun"))
					r.Get("/speedrun/instances", api.redirectToRankings("/rankings/speedrun/instances"))
					r.Get("/speedrun/realms", api.redirectToRankings("/rankings/speedrun/realms"))
					r.Get("/speedrun/rules", api.redirectToRankings("/rankings/speedrun/rules"))
				})
			}

			if api.Opts.InternalGameData != nil {
				r.Group(func(r chi.Router) {
					r.Use(api.Auth.Authenticated(true))
					r.Mount("/internal/gamedata", api.Opts.InternalGameData)
				})
			}

			r.NotFound(http.NotFound)
		})
	})

	// Auth routes
	r.Mount("/auth", api.Auth.Handler())

	// River UI
	r.Group(func(r chi.Router) {
		r.Use(
			api.Auth.AuthenticationMiddleware,
			api.Auth.Authenticated(false),
			httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_queues_User),
		)
		r.Mount("/river", api.Queues.UI)
	})

	r.Group(func(r chi.Router) {
		r.Use(
			api.Auth.AuthenticationMiddleware,
			api.Auth.Authenticated(false),
			httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdminister_authz_User),
		)

		if api.Opts.SaffronURL != nil {
			proxy := httputil.NewSingleHostReverseProxy(api.Opts.SaffronURL)
			// Don't strip prefix - Next.js is configured with basePath: "/saffron"
			r.Mount("/saffron", proxy)
		} else {
			r.Mount("/saffron", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				_, _ = w.Write([]byte("Saffron URL not configured"))
			}))
		}
	})

	// OCR proxy - for YouTube sync OCR processing
	r.Group(func(r chi.Router) {
		r.Use(
			api.Auth.AuthenticationMiddleware,
			api.Auth.Authenticated(false),
		)

		if api.Opts.OCRURL != nil {
			proxy := httputil.NewSingleHostReverseProxy(api.Opts.OCRURL)
			r.Mount("/ocr", http.StripPrefix("/ocr", proxy))
		} else {
			r.Mount("/ocr", http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusServiceUnavailable)
				_, _ = w.Write([]byte("OCR URL not configured"))
			}))
		}
	})

	// One page lookup cache per HTML request, shared by the indexing check,
	// the page summary and the Open Graph metadata.
	pages := frontend.Handler(frontend.FS(), api.OGRoutes(), api.brandingResolver, api.blogFlavorResolver)
	servePage := func(w http.ResponseWriter, r *http.Request) {
		pages.ServeHTTP(w, r.WithContext(pageload.WithCache(r.Context())))
	}
	api.mountGolfExperiment(r, servePage)
	r.NotFound(servePage)

	return r
}

func (api *API) mountGolfExperiment(r chi.Router, servePage http.HandlerFunc) {
	// Local Vite serves the experiment directly. Deployed pages require the
	// same global permission as the admin console, including editor links.
	golf := r.With(
		middleware.NoCache,
		api.Auth.AuthenticationMiddleware,
		api.Auth.Authenticated(false),
		httpmw.Can(api.Zed, policy.New().GlobalChronicle().CanAdmin_users_User),
	)
	golf.Get("/golf-experiment", servePage)
	golf.Get("/golf-experiment/", servePage)
}

var hexColorRe = regexp.MustCompile(`^#[0-9a-fA-F]{6}$`)

// themeKnob maps a branding theme key to the CSS variables it controls.
type themeKnob struct {
	// direct are CSS variable names set to the hex value as-is.
	direct []string
	// derived are CSS variable names set via color-mix from the hex value.
	derived []struct {
		name string
		mix  string // e.g. "color-mix(in oklch, %s 60%%, black)"
	}
}

// themeKnobs defines every configurable color knob and the CSS variables it
// drives. Keep in sync with the frontend ThemeEditor KNOBS array.
//
//nolint:gochecknoglobals // package-level lookup table
var themeKnobs = map[string]themeKnob{
	"primary": {
		direct: []string{"--primary", "--tertiary"},
		derived: []struct {
			name string
			mix  string
		}{
			{"--primary-darker", "color-mix(in oklch, %s 60%%, black)"},
			{"--sidebar-primary", "color-mix(in oklch, %s 60%%, black)"},
			{"--ring", "color-mix(in oklch, %s 75%%, black)"},
			{"--sidebar-ring", "color-mix(in oklch, %s 75%%, black)"},
		},
	},
	"accent": {
		direct: []string{"--secondary", "--accent", "--sidebar-accent"},
	},
	"background": {
		direct: []string{"--background"},
	},
	"card": {
		direct: []string{"--card", "--muted", "--sidebar", "--popover"},
	},
	"border": {
		direct: []string{"--border", "--input", "--sidebar-border"},
	},
	"foreground": {
		direct: []string{
			"--foreground", "--card-foreground", "--popover-foreground",
			"--secondary-foreground", "--accent-foreground",
			"--sidebar-foreground", "--sidebar-accent-foreground",
		},
	},
	"muted_text": {
		direct: []string{"--muted-foreground"},
	},
	"link": {
		direct: []string{"--link"},
	},
	"destructive": {
		direct: []string{"--destructive"},
	},
}

// buildThemeCSS produces CSS variable overrides from branding theme colors.
// Only validated hex values are emitted; invalid values are silently skipped.
func buildThemeCSS(branding *chroniclesdk.Branding) string {
	if branding == nil || len(branding.Theme) == 0 {
		return ""
	}

	var b strings.Builder
	for key, hex := range branding.Theme {
		if !hexColorRe.MatchString(hex) {
			continue
		}
		knob, ok := themeKnobs[key]
		if !ok {
			continue
		}
		for _, v := range knob.direct {
			fmt.Fprintf(&b, "%s: %s; ", v, hex)
		}
		for _, d := range knob.derived {
			fmt.Fprintf(&b, "%s: "+d.mix+"; ", d.name, hex)
		}
	}
	return b.String()
}

// redirectToRankings returns a handler that redirects to a /rankings/* path,
// preserving the original query string. Used for backward compat with old
// /leaderboard/speedrun/* URLs.
func (api *API) redirectToRankings(target string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		u := target
		if r.URL.RawQuery != "" {
			u += "?" + r.URL.RawQuery
		}
		http.Redirect(w, r, u, http.StatusTemporaryRedirect)
	}
}

func (api *API) Close() error {
	return nil
}

// Local MCP tools require sign-in, but do not use Chronicle's model inference.
func mountInferenceRoutes(r chi.Router, inference InferenceService, authenticate, canInfer func(http.Handler) http.Handler) {
	r.Route("/inference", func(r chi.Router) {
		r.Use(authenticate)
		r.Mount("/client-tools", inference.ClientToolRoutes())
		r.With(canInfer).Mount("/", inference.Routes())
	})
}

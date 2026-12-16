package chroniclebot

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strings"
	"sync"
	"testing"
	"testing/synctest"
	"time"

	"github.com/bwmarrin/discordgo"
	"github.com/stretchr/testify/require"
)

type fakeGateway struct {
	mu         sync.Mutex
	openCalls  int
	closeCalls int
	openErr    error
	openFunc   func() error
	closeErr   error
}

func (g *fakeGateway) Open() error {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.openCalls++
	if g.openFunc != nil {
		return g.openFunc()
	}
	return g.openErr
}

func (g *fakeGateway) Close() error {
	g.mu.Lock()
	defer g.mu.Unlock()
	g.closeCalls++
	return g.closeErr
}

func (g *fakeGateway) calls() (int, int) {
	g.mu.Lock()
	defer g.mu.Unlock()
	return g.openCalls, g.closeCalls
}

func testBot(t *testing.T) (*Bot, *fakeGateway) {
	t.Helper()
	session, err := discordgo.New("Bot test-token")
	require.NoError(t, err)
	gateway := &fakeGateway{}
	httpDiagnostics := newDiscordHTTPDiagnostics(session.Client.Transport, "test-token")
	bot := &Bot{
		session:         session,
		gateway:         gateway,
		httpDiagnostics: httpDiagnostics,
		logger:          slog.New(slog.NewTextHandler(io.Discard, nil)),
		commandHandlers: make(map[string]func(*discordgo.Session, *discordgo.InteractionCreate)),
	}
	bot.installHandlers()
	return bot, gateway
}

func TestNewDoesNotStartGateway(t *testing.T) {
	t.Parallel()

	bot, err := New(t.Context(), slog.New(slog.NewTextHandler(io.Discard, nil)), Config{Token: "test-token"})
	require.NoError(t, err)
	require.True(t, bot.Available())
	require.False(t, bot.GatewayRunning())
	require.NotNil(t, bot.Session())
	require.False(t, bot.Session().DataReady)
	require.NoError(t, bot.Close())
}

func TestGatewayLifecycleIsIdempotentAndRestartable(t *testing.T) {
	t.Parallel()

	bot, gateway := testBot(t)
	ctx := context.Background()

	require.NoError(t, bot.StartGateway(ctx))
	require.NoError(t, bot.StartGateway(ctx))
	require.True(t, bot.GatewayRunning())
	openCalls, closeCalls := gateway.calls()
	require.Equal(t, 1, openCalls)
	require.Zero(t, closeCalls)

	require.NoError(t, bot.StopGateway())
	require.NoError(t, bot.StopGateway())
	require.False(t, bot.GatewayRunning())
	openCalls, closeCalls = gateway.calls()
	require.Equal(t, 1, openCalls)
	require.Equal(t, 1, closeCalls)

	require.NoError(t, bot.StartGateway(ctx))
	require.NoError(t, bot.StopGateway())
	openCalls, closeCalls = gateway.calls()
	require.Equal(t, 2, openCalls)
	require.Equal(t, 2, closeCalls)
}

func TestStartGatewayPropagatesHTTPRetryDelay(t *testing.T) {
	t.Parallel()

	bot, gateway := testBot(t)
	gateway.openFunc = func() error {
		bot.httpDiagnostics.mu.Lock()
		bot.httpDiagnostics.retryAfter = 17 * time.Second
		bot.httpDiagnostics.mu.Unlock()
		return errors.New("rate limited")
	}

	err := bot.StartGateway(t.Context())
	require.Error(t, err)
	var delayed interface{ RetryDelay() time.Duration }
	require.ErrorAs(t, err, &delayed)
	require.Equal(t, 17*time.Second, delayed.RetryDelay())
	require.False(t, bot.GatewayRunning())
}

func TestStopGatewayFailureKeepsGatewayRunning(t *testing.T) {
	t.Parallel()

	bot, gateway := testBot(t)
	require.NoError(t, bot.StartGateway(t.Context()))

	gateway.closeErr = errors.New("close failed")
	require.Error(t, bot.StopGateway())
	require.True(t, bot.GatewayRunning())

	gateway.closeErr = nil
	require.NoError(t, bot.StopGateway())
	require.False(t, bot.GatewayRunning())
}

func TestInstallHandlersIsIdempotent(t *testing.T) {
	t.Parallel()

	bot, _ := testBot(t)
	initialHandlers := len(bot.handlers)
	require.NotZero(t, initialHandlers)

	bot.installHandlers()
	bot.installHandlers()
	require.Len(t, bot.handlers, initialHandlers)
}

func TestDisabledBotGatewayLifecycleIsNoop(t *testing.T) {
	t.Parallel()

	bot := &Bot{disabled: true, logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	require.NoError(t, bot.StartGateway(context.Background()))
	require.NoError(t, bot.StopGateway())
	require.NoError(t, bot.Close())
	require.False(t, bot.GatewayRunning())
}

func TestDirectMessageAutoReply(t *testing.T) {
	t.Parallel()
	synctest.Test(t, func(t *testing.T) {
		var channel string
		bot, _ := testBot(t)
		var replies []string
		bot.session.Client.Transport = roundTripFunc(func(r *http.Request) (*http.Response, error) {
			defer func() { require.NoError(t, r.Body.Close()) }()
			require.Equal(t, http.MethodPost, r.Method)
			require.True(t, strings.HasSuffix(r.URL.Path, "/channels/"+channel+"/messages"))
			var msg discordgo.Message
			require.NoError(t, json.NewDecoder(r.Body).Decode(&msg))
			replies = append(replies, msg.Content)
			return &http.Response{StatusCode: 200, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(`{}`))}, nil
		})
		user := &discordgo.User{ID: "42"}
		for _, msg := range []*discordgo.Message{
			{GuildID: "456", Author: user},
			{Author: &discordgo.User{Bot: true}},
			{Author: user, Type: discordgo.MessageTypeChannelPinnedMessage},
		} {
			msg.ChannelID = "123"
			bot.onMessageCreate(bot.session, &discordgo.MessageCreate{Message: msg})
		}
		require.Empty(t, replies)
		send := func(id string, kind discordgo.MessageType) {
			channel = id
			bot.onMessageCreate(bot.session, &discordgo.MessageCreate{Message: &discordgo.Message{ChannelID: id, Author: user, Type: kind}})
		}
		send("123", discordgo.MessageTypeDefault)
		require.Len(t, replies, 1)
		time.Sleep(29 * time.Minute)
		send("123", discordgo.MessageTypeReply)
		require.Len(t, replies, 1)
		send("789", discordgo.MessageTypeDefault)
		require.Len(t, replies, 2)
		time.Sleep(time.Minute)
		synctest.Wait()
		send("123", discordgo.MessageTypeReply)
		require.Len(t, replies, 3)
		for _, reply := range replies {
			require.Contains(t, reply, "DMs are not read")
			require.Contains(t, reply, "https://discord.gg/gz97ABFVAj")
		}
	})
}

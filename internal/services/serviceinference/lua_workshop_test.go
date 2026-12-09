package serviceinference

import (
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/Emyrk/chronicle/api/chroniclesdk"
	"github.com/Emyrk/chronicle/database"
	"github.com/jackc/pgx/v5/pgtype"
)

func TestLuaWorkshopIsDurableAndUsesScopedTools(t *testing.T) {
	t.Parallel()
	a := assistants[addonWorkshopPanelAssistantID]
	require.True(t, a.Durable)
	require.Equal(t, "lua_project", a.ContextType)
	require.Equal(t, []ToolDefinition{luaReferenceReadTool}, a.Tools)
	require.Equal(t, webResearchTools, a.ServerTools)

	capability, err := advertisedClient(&chroniclesdk.InferenceClient{SessionID: "session-1", Capabilities: []chroniclesdk.InferenceClientCapability{
		{ID: "instance-page", Version: 2, ScopeType: "instance", ScopeID: "instance-1"},
		{ID: "lua-editor", Version: 1, ScopeType: "lua_project", ScopeID: "project-1"},
	}}, clientCapabilities[a.ClientCapability], "project-1")
	require.NoError(t, err)
	require.Equal(t, "lua-editor", capability.ID)

	names := []string{}
	for _, tool := range withClientTools(a, capability).Tools {
		require.True(t, json.Valid(tool.Parameters), tool.Name)
		names = append(names, tool.Name)
	}
	require.Equal(t, []string{"read_skill", "read_lua_files", "edit_lua_file", "save_lua_files", "run_preview", "generate_report", "read_report_output", "control_preview_replay", "run_startup_check"}, names)
	_, ok := clientToolByName("lua-editor", "update_instance_ui")
	require.False(t, ok, "instance tools must not resolve under the Lua capability")

	_, err = advertisedClient(&chroniclesdk.InferenceClient{SessionID: "session-1", Capabilities: []chroniclesdk.InferenceClientCapability{
		{ID: "lua-editor", Version: 1, ScopeType: "lua_project", ScopeID: "other"},
	}}, luaEditorCapability, "project-1")
	require.ErrorContains(t, err, "must match")
}

func TestLuaEditorToolArguments(t *testing.T) {
	t.Parallel()
	edit, ok := clientToolByName("lua-editor", "edit_lua_file")
	require.True(t, ok)
	var schema struct {
		Properties struct {
			File struct {
				Pattern string `json:"pattern"`
			} `json:"file"`
		} `json:"properties"`
	}
	require.NoError(t, json.Unmarshal(edit.Parameters, &schema))
	require.Equal(t, luaEditorFilePattern.String(), schema.Properties.File.Pattern, "the advertised schema and the server check must agree")
	for _, args := range []string{
		`{"file":"main.lua","expected_revision":3,"edits":[{"old_text":"return {}","new_text":"return { ok = true }"}]}`,
		`{"file":"project.json","expected_revision":0,"content":"{}"}`,
		`{"file":"README.md","expected_revision":2,"content":"# Panel"}`,
		`{"file":"ui/bars.lua","expected_revision":2,"content":"return {}"}`,
		`{"file":"lib/util.v2.lua","expected_revision":2,"content":"return {}"}`,
	} {
		_, err := validateClientToolArguments("edit_lua_file", args)
		require.NoError(t, err, args)
	}
	for _, args := range []string{
		`{"file":"main.lua","edits":[{"old_text":"a","new_text":"b"}]}`,
		`{"file":"notes.txt","expected_revision":1,"content":"x"}`,
		`{"file":"../main.lua","expected_revision":1,"content":"x"}`,
		`{"file":"ui/../main.lua","expected_revision":1,"content":"x"}`,
		`{"file":"/main.lua","expected_revision":1,"content":"x"}`,
		`{"file":"ui\\main.lua","expected_revision":1,"content":"x"}`,
		`{"file":"docs/README.md","expected_revision":1,"content":"x"}`,
		`{"file":".lua","expected_revision":1,"content":"x"}`,
		`{"file":"main.lua","expected_revision":1}`,
		`{"file":"main.lua","expected_revision":1,"content":"x","edits":[{"old_text":"a","new_text":"b"}]}`,
		`{"file":"main.lua","expected_revision":1,"edits":[{"old_text":"","new_text":"b"}]}`,
	} {
		_, err := validateClientToolArguments("edit_lua_file", args)
		require.Error(t, err, args)
	}
	for _, args := range []string{`{}`, `{"encounter_ids":["e1","e2"]}`, `{"replay_ms":0}`, `{"encounter_ids":["e1"],"replay_ms":61500}`} {
		_, err := validateClientToolArguments("run_preview", args)
		require.NoError(t, err, args)
	}
	for _, args := range []string{`{"encounter_ids":[]}`, `{"encounter_ids":["e1","e1"]}`, `{"encounter_ids":[""]}`, `{"encounter_ids":"e1"}`, `{"instance_id":"x"}`, `{"replay_ms":-1}`, `{"replay_ms":"1"}`} {
		_, err := validateClientToolArguments("run_preview", args)
		require.Error(t, err, args)
	}
	for _, args := range []string{`{}`, `{"enabled":true}`, `{"enabled":true,"position_ms":30000,"playing":true,"speed":2}`, `{"speed":0.5}`} {
		_, err := validateClientToolArguments("control_preview_replay", args)
		require.NoError(t, err, args)
	}
	for _, args := range []string{`{"position_ms":-1}`, `{"speed":3}`, `{"enabled":"yes"}`, `{"seek":1}`} {
		_, err := validateClientToolArguments("control_preview_replay", args)
		require.Error(t, err, args)
	}
	_, err := validateClientToolArguments("read_lua_files", `{"file":"main.lua"}`)
	require.Error(t, err)
}

func TestLuaEditorContinuationIsBoundToProjectScope(t *testing.T) {
	t.Parallel()
	pending := database.InferenceClientToolRequest{Status: "pending", ClientSessionID: "s", CapabilityID: "lua-editor", CapabilityVersion: 1,
		ScopeType: pgtype.Text{String: "lua_project", Valid: true}, ScopeID: pgtype.Text{String: "project-1", Valid: true}, Effect: "view_mutation"}
	request := chroniclesdk.InferenceClientToolResultRequest{ClientSessionID: "s", CapabilityID: "lua-editor", CapabilityVersion: 1, ScopeType: "lua_project", ScopeID: "project-1", Status: "success"}
	require.NoError(t, validateClientToolContinuation(pending, request, "project-1"))
	require.ErrorIs(t, validateClientToolContinuation(pending, request, "project-2"), errClientToolMismatch)
}

func TestLuaWorkshopPromptIncludesCollapsedAPIReference(t *testing.T) {
	t.Parallel()
	system := assistants[addonWorkshopPanelAssistantID].System
	for _, want := range []string{"# Module API reference", "## Events", "read_skill", "## Limits", "lua-module-api-units"} {
		require.Contains(t, system, want)
	}
}

func TestReportToolArguments(t *testing.T) {
	t.Parallel()
	const id = "12345678-abcd-4000-8000-123456789abc"
	for _, tc := range []struct {
		name           string
		valid, invalid []string
	}{
		{"generate_report", []string{
			`{"expected_revision":0}`, `{"expected_revision":4,"parameters":{}}`,
			`{"expected_revision":0,"parameters": { "x" : "` + strings.Repeat("x", 15992) + `" }}`,
			`{"expected_revision":1,"instance_ids":["` + id + `"],"parameters":{"nested":{"values":[1,true,null,"é"]}}}`,
			`{"expected_revision":0,"parameters":{"x":"` + strings.Repeat("é", 7996) + `"}}`,
		}, []string{
			`{}`, `null`, `{"expected_revision":null}`, `{"expected_revision":-1}`, `{"expected_revision":1.5}`, `{"expected_revision":"0"}`,
			`{"expected_revision":0,"extra":true}`, `{"expected_revision":0,"instance_ids":null}`, `{"expected_revision":0,"instance_ids":[]}`,
			`{"expected_revision":0,"instance_ids":["bad"]}`, `{"expected_revision":0,"instance_ids":[null]}`,
			`{"expected_revision":0,"instance_ids":["` + id + `","` + strings.ToUpper(id) + `"]}`,
			`{"expected_revision":0,"parameters":null}`, `{"expected_revision":0,"parameters":[]}`, `{"expected_revision":0,"parameters":"x"}`,
			`{"expected_revision":0,"parameters":{"x":1e999}}`, `{"expected_revision":0,"parameters":{"x":NaN}}`,
			`{"expected_revision":0,"parameters":{"x":"` + strings.Repeat("é", 7997) + `"}}`,
			`{"expected_revision":0} {}`,
		}},
		{"read_report_output", []string{
			`{"generation_id":"g"}`, `{"generation_id":"g","offset":0,"limit":1}`, `{"generation_id":"g","offset":100000000,"limit":12000}`,
			`{"generation_id":"` + strings.Repeat("g", 200) + `"}`,
		}, []string{
			`{}`, `null`, `{"generation_id":""}`, `{"generation_id":" "}`, `{"generation_id":null}`, `{"generation_id":1}`,
			`{"generation_id":"` + strings.Repeat("g", 201) + `"}`,
			`{"generation_id":"g","offset":-1}`, `{"generation_id":"g","offset":100000001}`, `{"generation_id":"g","offset":1.1}`,
			`{"generation_id":"g","offset":null}`, `{"generation_id":"g","limit":null}`, `{"generation_id":"g","limit":0}`,
			`{"generation_id":"g","limit":12001}`, `{"generation_id":"g","limit":1.1}`, `{"generation_id":"g","extra":0}`,
		}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()
			for _, args := range tc.valid {
				_, err := validateClientToolArguments(tc.name, args)
				require.NoError(t, err, args)
			}
			for _, args := range tc.invalid {
				_, err := validateClientToolArguments(tc.name, args)
				require.Error(t, err, args)
			}
		})
	}
	for _, count := range []int{100, 101} {
		ids := make([]string, count)
		for i := range ids {
			ids[i] = fmt.Sprintf("00000000-0000-4000-8000-%012d", i)
		}
		raw, err := json.Marshal(map[string]any{"expected_revision": 0, "instance_ids": ids})
		require.NoError(t, err)
		_, err = validateClientToolArguments("generate_report", string(raw))
		if count == 100 {
			require.NoError(t, err)
		} else {
			require.Error(t, err)
		}
	}
}

func TestReportToolCatalogAndGuidance(t *testing.T) {
	t.Parallel()
	for _, name := range []string{"generate_report", "read_report_output"} {
		tool, ok := clientToolByName(luaEditorCapabilityID, name)
		require.True(t, ok, name)
		require.Equal(t, "never", tool.Confirmation)
		effect := "read"
		if name == "generate_report" {
			effect = "view_mutation"
		}
		require.Equal(t, effect, tool.Effect)
		var schema map[string]any
		require.NoError(t, json.Unmarshal(tool.Parameters, &schema))
		require.Equal(t, false, schema["additionalProperties"])
		required := "generation_id"
		if name == "generate_report" {
			required = "expected_revision"
		}
		require.Equal(t, []any{required}, schema["required"])
		properties := schema["properties"].(map[string]any)
		if name == "generate_report" {
			ids := properties["instance_ids"].(map[string]any)
			require.Equal(t, float64(1), ids["minItems"])
			require.Equal(t, float64(100), ids["maxItems"])
			require.Equal(t, true, ids["uniqueItems"])
			require.Equal(t, "object", properties["parameters"].(map[string]any)["type"])
		} else {
			require.Equal(t, float64(100000000), properties["offset"].(map[string]any)["maximum"])
			require.Equal(t, float64(12000), properties["limit"].(map[string]any)["maximum"])
		}
		require.Contains(t, assistants[addonWorkshopPanelAssistantID].System, name)
	}
}

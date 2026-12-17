import { afterEach, describe, expect, it, vi } from "vitest";
import { configuration } from "./v2RatingAdapter.testdata";
import { resolvedHubMetadata } from "./resolvedHubAdapter";
import {
  combinedRaw,
  createV2Pager,
  v2PeakRun,
  v2RatingParams,
  v2PlayerEntry,
  type V2RatingContext,
} from "./v2RatingAdapter";
const cohorts = [
  {
    player_class: "MAGE",
    player_spec: "Frost",
    player_sub_spec: "",
    metric: "dps",
  },
];
const context: V2RatingContext = {
  configuration,
  cohorts,
  instance: "Raid",
  difficulty: "",
  size: 0,
  subject: "player",
  performance: "dps",
  selected: [],
};
afterEach(() => vi.unstubAllGlobals());
describe("existing Hub adapter", () => {
  it("adapts Vanilla metadata without inventing variants and preserves named empty sets", () => {
    const data = resolvedHubMetadata(
      configuration,
      { instanceName: "Raid", performance: "dps" },
      [],
      cohorts,
    );
    expect(data.instances).toHaveLength(1);
    expect(data.selected_cohort).toEqual({
      difficulty_name: "",
      max_players: 0,
    });
    expect(data.ranking_encounter_sets).toContainEqual({
      id: "empty",
      label: "Empty",
      encounters: [],
    });
    expect(() =>
      resolvedHubMetadata(
        { ...configuration, conflict: "Conflict" },
        { performance: "dps" },
        [],
        [],
      ),
    ).toThrow("Conflict");
    expect(() =>
      resolvedHubMetadata(
        { ...configuration, tenant_id: null },
        { performance: "dps" },
        [],
        [],
      ),
    ).toThrow("specific server");
  });
  it("marks configured instances without published tenant rankings", () => {
    const data = resolvedHubMetadata(
      {
        ...configuration,
        rows: [
          ...configuration.rows,
          { ...configuration.rows[0], instance_name: "Upper Karazhan" },
        ],
      },
      { performance: "dps" },
      [],
      [],
      [
        {
          instance_name: "Raid",
          difficulty_name: "Normal",
          max_players: 40,
          category: "raid",
          total_kills: 12,
          top_players: [],
        },
      ],
    );

    expect(data.instances).toEqual([
      expect.objectContaining({ instance_name: "Raid", total_kills: 12 }),
      expect.objectContaining({
        instance_name: "Upper Karazhan",
        total_kills: 0,
      }),
    ]);
  });
  it("defaults to all cohorts and narrows only explicit class/spec filters", () => {
    const all = v2RatingParams(context, {}, "mastery");
    expect(Object.fromEntries(all)).toMatchObject({
      max_players: "0",
      difficulty: "",
      set: "default",
      metric: "dps",
    });
    expect(all.has("class")).toBe(false);
    expect(all.has("spec")).toBe(false);
    const exact = v2RatingParams(
      context,
      { cls: "MAGE", spec: "Frost", subSpec: "" },
      "peak",
    );
    expect(Object.fromEntries(exact)).toMatchObject({
      class: "MAGE",
      spec: "Frost",
      sub_spec: "",
      metric: "dps",
    });
    expect(
      v2RatingParams(
        { ...context, selected: ["B", "A", "A"] },
        {},
        "peak",
      ).getAll("bosses"),
    ).toEqual(["A", "B"]);
  });
  it("keeps unknown specs hidden by default and opts in explicitly", () => {
    expect(v2RatingParams(context, {}, "peak").has("show_unknown")).toBe(false);
    expect(
      v2RatingParams({ ...context, showUnknowns: true }, {}, "peak").get(
        "show_unknown",
      ),
    ).toBe("true");
    expect(
      v2RatingParams({ ...context, showUnknowns: true }, {}, "renown").get(
        "show_unknown",
      ),
    ).toBe("true");
  });
  it("Renown follows boss selections and ignores class filters while retaining variant and realm", () => {
    const p = v2RatingParams(
      {
        ...context,
        difficulty: "Heroic",
        size: 25,
        realmIDs: ["realm"],
        selected: ["A"],
      },
      { boss: "A", cls: "MAGE", spec: "Frost" },
      "renown",
    );
    expect(Object.fromEntries(p)).toEqual({
      instance: "Raid",
      difficulty: "Heroic",
      max_players: "25",
      subject: "player",
      kind: "renown",
      score: "renown",
      realm: "realm",
      boss: "A",
      companion_metric: "dps",
      companion_class: "MAGE",
      companion_spec: "Frost",
    });
    expect(
      v2RatingParams({ ...context, subject: "guild" }, {}, "mastery").has(
        "class",
      ),
    ).toBe(false);
  });
  it("uses the same default and arbitrary selection for player and guild Renown", () => {
    for (const subject of ["player", "guild"] as const) {
      expect(
        v2RatingParams({ ...context, subject }, {}, "renown").get("set"),
      ).toBe("default");
      const group = v2RatingParams(
        { ...context, subject, selected: ["B", "A", "A"] },
        {},
        "renown",
      );
      expect(group.getAll("bosses")).toEqual(["A", "B"]);
      expect(group.has("metric")).toBe(false);
      expect(group.toString()).not.toBe(
        v2RatingParams(
          { ...context, subject, selected: ["A"] },
          {},
          "renown",
        ).toString(),
      );
    }
  });
  it("maps independent Renown companions including zero and preserves absent data", async () => {
    const fetch = vi.fn().mockResolvedValue({ok:true,json:async()=>({entries:[{realm_id:"r",subject_id:"p",name:"Mage",renown:44,peak:0,mastery:0,bosses:[],peak_companion:{score:0,player_class:"MAGE",player_spec:"Frost",player_sub_spec:""},mastery_companion:{score:70,player_class:"MAGE",player_spec:"Fire",player_sub_spec:""}},{realm_id:"r",subject_id:"q",name:"Healer",renown:33,bosses:[],peak_companion:null,mastery_companion:null}],next_cursor:""})});
    vi.stubGlobal("fetch",fetch);
    const page=await createV2Pager(context)({scope:{},metric:"renown",query:"",page:0});
    expect(page.rows[0].scores?.peak?.score).toBe(0);
    expect(page.rows[0].scores?.peak?.cohortLabel).toContain("Frost");
    expect(page.rows[0].scores?.mastery?.cohortLabel).toContain("Fire");
    expect(page.rows[1].scores?.peak).toBeUndefined();
    expect(fetch.mock.calls[0][0]).toContain("companion_metric=dps");
  });
  it("uses API cursors in existing page controls, scopes search and preserves zeros without global ranks", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          entries: [
            {
              realm_id: "r",
              subject_id: "p",
              name: "Player",
              peak: 0,
              mastery: 0,
              renown: 0,
            },
          ],
          next_cursor: "opaque",
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ entries: [], next_cursor: "" }),
      });
    vi.stubGlobal("fetch", fetch);
    const pager = createV2Pager(context);
    const first = await pager({
      scope: {},
      metric: "mastery",
      query: "",
      page: 0,
    });
    expect(first.rows[0].entry.score).toBe(0);
    expect(first.total).toBeUndefined();
    expect(first.rows[0].rank).toBe(0);
    expect(first.hasNextPage).toBe(true);
    await pager({ scope: {}, metric: "mastery", query: "", page: 1 });
    expect(fetch.mock.calls[1][0]).toContain("cursor=opaque");
    await expect(
      pager({ scope: {}, metric: "mastery", query: "other", page: 1 }),
    ).rejects.toThrow("first page");
  });
});

it("preserves returned cohort identity for two specs of the same player", () => {
  const common = {
    realm_id: "realm",
    realm_name: "Readable realm",
    subject_id: "same",
    name: "Mage",
    score: 98,
    peak_companion: null,
    mastery_companion: null,
    peak: 98,
    mastery: 98,
    form: 97,
    floor: 96,
    bosses: [{ encounter_name: "A", peak: 98, form: 0, floor: 0, raw_peak: 980, raw_form: null, raw_floor: null, duration_ms: null, observation_count: 5 }],
    renown: 0,
    sample_count: 10,
    computed_at: "2026-01-01",
    player_class: "MAGE",
    player_spec: "Frost",
    player_sub_spec: "",
    subject_class: "MAGE",
    guild_name: "Arcane Circle",
    guild_id: "guild-1",
    logo_url: "",
  };
  const frost = v2PlayerEntry(common, new URLSearchParams(), "peak");
  expect(frost.guildId).toBe("guild-1");
  expect(v2PlayerEntry({ ...common, guild_id: undefined }, new URLSearchParams(), "peak").guildId).toBeUndefined();
  const arcane = v2PlayerEntry(
    { ...common, player_spec: "Arcane" },
    new URLSearchParams(),
    "peak",
  );
  expect(frost.realmLabel).toBe("Readable realm");
  expect(frost.realm).toBe("realm");
  expect(frost.detail).toBe("realm");
  const otherRealm = v2PlayerEntry({...common,realm_id:"other",realm_name:"Readable realm"},new URLSearchParams(),"peak");
  expect(otherRealm.id).not.toBe(frost.id);
  expect(v2PlayerEntry({...common,realm_name:""},new URLSearchParams(),"peak").realmLabel).toBe("Unknown realm");
  expect(frost.raw).toBe(980);
  expect(frost.durationMs).toBeUndefined();
  expect(frost.publishedMastery).toEqual({ peak: 98, form: 97, floor: 96 });
  expect(frost.bossCounts).toEqual([{ encounter_name: "A", count: 5 }]);
  expect(frost.cls).toBe("MAGE");
  expect(frost.spec).toBe("Frost");
  expect(frost.guild).toBe("Arcane Circle");
  // A one-boss row's peak kill is dated for the Date column; without a date, or across bosses, there is none.
  expect(v2PeakRun(common)).toBeUndefined();
  const dated = { ...common, bosses: [{ ...common.bosses[0], duration_ms: 57000, killed_at: "2026-09-07T20:00:00Z" }] };
  expect(v2PeakRun(dated)).toEqual({ ms: 57000, date: "Sep 7, 2026", log: undefined });
  expect(v2PeakRun({ ...dated, bosses: [{ ...dated.bosses[0], peak_log: "abc123" }] })?.log).toBe("abc123");
  expect(v2PeakRun({ ...dated, bosses: [...dated.bosses, dated.bosses[0]] })).toBeUndefined();
  expect(frost.logo).toBeUndefined();
  expect(v2PlayerEntry({ ...common, logo_url: "/logo.png" }, new URLSearchParams(), "peak").logo).toBe("/logo.png");
  expect(v2PlayerEntry({ ...common, guild_name: "" }, new URLSearchParams(), "peak").guild).toBeUndefined();
  // Renown rows have no cohort class: the character's class colors the row, but identity stays classless.
  const renown = v2PlayerEntry({ ...common, player_class: "", player_spec: "", subject_class: "WARLOCK" }, new URLSearchParams(), "renown");
  expect(renown.cls).toBe("WARLOCK");
  expect(renown.id).not.toContain("WARLOCK");
  expect(frost.id).not.toBe(arcane.id);
  expect(frost.guid).toBe(arcane.guid);
});


describe("encounter variant request boundaries", () => {
  const hodir: V2RatingContext = { ...context, instance: "Ulduar", selected: ["Hodir"], difficulty: "heroic", size: 25 };
  it.each(["peak", "mastery"] as const)("scopes %s to exactly one variant without changing difficulty or size", metric => {
    for (const encounterVariant of ["normal", "hard"] as const) {
      const params = v2RatingParams({ ...hodir, encounterVariant }, {}, metric);
      expect(params.get("encounter_variant")).toBe(encounterVariant);
      expect(params.get("boss")).toBe("Hodir");
      expect(params.get("difficulty")).toBe("heroic");
      expect(params.get("max_players")).toBe("25");
    }
  });
  it("omits Combined, including the default board", () => {
    expect(v2RatingParams(hodir, {}, "peak").has("encounter_variant")).toBe(false);
    expect(v2RatingParams(context, {}, "peak").has("encounter_variant")).toBe(false);
  });
  it("retains legacy single-boss validation and accepts Renown", () => {
    const hard = { ...hodir, encounterVariant: "hard" as const };
    expect(v2RatingParams(hard, {}, "renown").get("encounter_variant")).toBe("hard");
    expect(() => v2RatingParams(hard, { boss: "Ignis the Furnace Master" }, "peak")).toThrow("single supported boss");
    expect(() => v2RatingParams({ ...hard, selected: ["Hodir", "Freya"] }, {}, "mastery")).toThrow("single supported boss");
  });
});

it.each(["peak", "mastery", "renown"] as const)("supports mixed boss variants for %s", metric => {
  const mixed: V2RatingContext = { ...context, instance: "Ulduar", selected: ["Hodir", "Freya"], encounterVariants: { Hodir: "hard" } };
  const params = v2RatingParams(mixed, {}, metric);
  expect(params.getAll("bosses")).toEqual(["Freya", "Hodir"]);
  expect(params.get("encounter_variants")).toBe('{"Hodir":"hard"}');
  expect(params.has("encounter_variant")).toBe(false);
  expect(v2RatingParams(mixed, { boss: "Freya" }, metric).has("encounter_variants")).toBe(false);
  expect(v2RatingParams({ ...mixed, encounterVariants: {} }, {}, metric).has("encounter_variants")).toBe(false);
});

describe("combinedRaw", () => {
  const boss = (peak: number, raw_peak: number | null, duration_ms: number | null) => ({ encounter_name: "B", peak, form: 0, floor: 0, raw_peak, raw_form: null, raw_floor: null, duration_ms, observation_count: 1 });
  it("weights each peak kill by its duration", () => {
    // 1000/s for 60s + 2000/s for 120s = 300,000 over 180s.
    expect(combinedRaw([boss(50, 1000, 60_000), boss(90, 2000, 120_000)])).toBeCloseTo(5000 / 3);
  });
  it("keeps a single boss's raw", () => {
    expect(combinedRaw([boss(90, 1234, null)])).toBe(1234);
  });
  it("is unset when any boss is missed or lacks raw or duration", () => {
    expect(combinedRaw([boss(90, 2000, 120_000), boss(0, null, null)])).toBeUndefined();
    expect(combinedRaw([boss(90, 2000, 120_000), boss(80, null, 60_000)])).toBeUndefined();
    expect(combinedRaw([boss(90, 2000, 120_000), boss(80, 1500, null)])).toBeUndefined();
    expect(combinedRaw([])).toBeUndefined();
  });
});


it.each(["peak", "mastery", "renown"] as const)("preserves Sartharion's four exact cohorts for %s", metric => {
  for (const variant of ["drakes_0", "drakes_1", "drakes_2", "drakes_3"] as const) {
    const selected: V2RatingContext = { ...context, instance: "Obsidian Sanctum", selected: ["Sartharion"], difficulty: "10 Player", size: 10, encounterVariants: { Sartharion: variant } };
    const params = v2RatingParams(selected, {}, metric);
    expect(params.get("encounter_variants")).toBe(JSON.stringify({ Sartharion: variant }));
    expect(params.get("difficulty")).toBe("10 Player");
    expect(params.get("max_players")).toBe("10");
    expect(params.has("encounter_variant")).toBe(false);
    expect(v2RatingParams({ ...selected, encounterVariants: {} }, {}, metric).has("encounter_variants")).toBe(false);
  }
});

it("filters player raids and bosses by exact races, including renown, never guilds", () => {
  for (const metric of ["peak", "mastery", "renown"] as const) {
    for (const boss of [undefined, "A"]) {
      const scope = { boss, races: ["NightElf", "Troll"] };
      expect(v2RatingParams(context, scope, metric).getAll("race")).toEqual(["NightElf", "Troll"]);
      expect(v2RatingParams({ ...context, subject: "guild" }, scope, metric).has("race")).toBe(false);
    }
  }
});

import type { Meta, StoryObj } from "@storybook/react-vite";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router-dom";
import { TopRaids } from "./TopRaids";
import type { RecentInstance } from "@/api/typesGenerated";

const RAIDS = [
  { name: "Naxxramas", bosses: 15, players: 40 },
  { name: "Blackwing Lair", bosses: 8, players: 40 },
  { name: "Molten Core", bosses: 10, players: 40 },
  { name: "Temple of Ahn'Qiraj", bosses: 9, players: 40 },
  { name: "Zul'Gurub", bosses: 10, players: 20 },
  { name: "Onyxia's Lair", bosses: 1, players: 40 },
];
const GUILDS = ["Level One Lunatics", "Salty Dogs", "Dreamstate", "Petri Dish", "Onslaught", undefined];
const STORY_NOW = Date.parse("2026-12-16T20:00:00Z");

const CLASSES = ["WARRIOR", "ROGUE", "MAGE", "WARLOCK", "HUNTER", "SHAMAN", "PRIEST", "DRUID"];

/** A plausible roster of `players`, varied per run so the bars differ. */
function classCounts(players: number, seed: number): Record<string, number> {
  const counts: Record<string, number> = {};
  for (let p = 0; p < players; p++) {
    const cls = CLASSES[(p * (seed + 3) + ((p * p) % 5)) % CLASSES.length];
    counts[cls] = (counts[cls] ?? 0) + 1;
  }
  return counts;
}

function topRaids(count: number, names: string[]): RecentInstance[] {
  const pool = names.length > 0 ? RAIDS.filter((raid) => names.includes(raid.name)) : RAIDS;
  if (pool.length === 0) return [];
  return Array.from({ length: count }, (_, i) => {
    const raid = pool[(i * 5) % pool.length];
    const start = new Date(STORY_NOW - (6 + i * 11) * 3_600_000).toISOString();
    return {
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      slug: `top-${i}`,
      name: raid.name,
      realm_id: "851d2fd3-f9c5-4623-b714-924b59d916aa",
      realm_name: "Nordanaar",
      uploader_id: "00000000-0000-4000-8000-00000000aaaa",
      uploader_name: "Emyrk",
      uploaded_at: start,
      first_encounter_time: start,
      player_count: raid.players - (i % 3),
      boss_count: raid.bosses,
      boss_kills: raid.bosses,
      duration_ms: (35 + i * 7) * 60_000,
      guild_name: GUILDS[i % GUILDS.length],
      has_youtube_video: i % 5 === 1,
      has_positions: i % 3 === 0,
      recorder_name: "Emyrk",
      difficulty_name: "",
      max_players: raid.players,
      dynamic_difficulty: 0,
      kill_time_parse: Math.max(100 - Math.round(i * 4.3), 1),
      class_counts: classCounts(raid.players - (i % 3), i),
    };
  });
}

const supported = http.get("/api/v1/raidlogs/supported", () =>
  HttpResponse.json([
    ...RAIDS.map((raid) => ({ name: raid.name, category: "raid", boss_count: raid.bosses })),
    { name: "Stratholme", category: "dungeon", boss_count: 5 },
  ]),
);

const meta: Meta<typeof TopRaids> = {
  title: "pages/TopRaids",
  component: TopRaids,
  decorators: [
    (Story, context) => (
      <MemoryRouter initialEntries={context.parameters.initialEntries ?? ["/top"]}>
        <div className="min-h-screen bg-background">
          <Story />
        </div>
      </MemoryRouter>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    msw: {
      handlers: [
        supported,
        http.get("/api/v1/raidlogs/top", ({ request }) => {
          const url = new URL(request.url);
          const count = url.searchParams.get("days") === "30" ? 24 : 14;
          const guild = (url.searchParams.get("guild") ?? "").toLowerCase();
          const instances = topRaids(count, url.searchParams.getAll("instance_name")).filter(
            (raid) => !guild || raid.guild_name?.toLowerCase().includes(guild),
          );
          const sign = url.searchParams.get("dir") === "asc" ? 1 : -1;
          const sort = url.searchParams.get("sort");
          instances.sort((a, b) =>
            sort === "date"
              ? sign * a.first_encounter_time.localeCompare(b.first_encounter_time)
              : sort === "duration"
                ? sign * ((a.duration_ms ?? 0) - (b.duration_ms ?? 0))
                : sign * ((a.kill_time_parse ?? 0) - (b.kill_time_parse ?? 0)),
          );
          return HttpResponse.json({ instances, has_more: false });
        }),
      ],
    },
  },
};

export default meta;
type Story = StoryObj<typeof meta>;

/** The week's full clears, best kill-time parse first. */
export const Default: Story = {};

/** Narrowed to one raid through the URL. */
export const OneRaid: Story = {
  parameters: { initialEntries: ["/top?inst=Molten%20Core"] },
};

/** The quick filters: one guild's clears, oldest first. */
export const GuildOldestFirst: Story = {
  parameters: { initialEntries: ["/top?days=30&sort=date-asc&guild=salty"] },
};

/** A quiet week: nothing has a kill-time parse yet. */
export const Empty: Story = {
  parameters: {
    msw: {
      handlers: [supported, http.get("/api/v1/raidlogs/top", () => HttpResponse.json({ instances: [], has_more: false }))],
    },
  },
};

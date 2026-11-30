import type { CSSProperties } from "react"
import type { Meta, StoryObj } from "@storybook/react-vite"
import { RatingFullList } from "./RatingFullList"
import type { RatingLiveData } from "./ratingLiveData"
import { MOLTEN_CORE_BOSSES } from "./ratingBoards.fixtures"
import { METRIC_THEMES } from "./ratingThemes"

// Per-boss scores for a full Molten Core clear; 0 is a boss with no kill in the period.
// Kills carry the raw DPS behind the score (against a 1,400 DPS benchmark), the kill time, and the date;
// the first boss links to its log.
function bosses(scores: number[]) {
  return MOLTEN_CORE_BOSSES.map((encounter_name, i) => {
    const score = scores[i] ?? 0
    if (score <= 0) return { encounter_name, score }
    return { encounter_name, score, raw: (score / 100) * 1400, ms: 75_000 + i * 11_000, date: `Nov ${i + 3}, 2026`, log: i === 0 ? "story-log" : undefined }
  })
}
const mean = (scores: number[]) => scores.reduce((a, b) => a + b, 0) / MOLTEN_CORE_BOSSES.length
const FIRE = [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100]
const FURY = [0, 100, 92.4, 100, 81.7, 100, 74.2, 100, 0, 96.3, 100, 88.8]
const ROGUE = [64.2, 71.9, 0, 58.3, 77.4, 69.1, 0, 0, 52.6, 80.2, 73.5, 61.7]

// Published-page shape, with missed bosses to make the average inspectable.
const live: RatingLiveData = {
  pageKey: "peak-breakdown-story",
  board: () => ({ status: "loading" }),
  loadPage: async () => ({
    rows: [
      {
        rank: 1,
        entry: { id: "1:mage", name: "Firemage", cls: "MAGE", spec: "Fire", subSpec: "", score: mean(FIRE), detail: "Octo" },
        peakComponents: bosses(FIRE),
      },
      {
        rank: 2,
        entry: { id: "1:warrior", name: "Furywar", cls: "WARRIOR", spec: "Fury", subSpec: "", score: mean(FURY), detail: "Octo" },
        peakComponents: bosses(FURY),
      },
      {
        rank: 3,
        entry: { id: "1:rogue", name: "Stabbs", cls: "ROGUE", spec: "Combat", subSpec: "", score: mean(ROGUE), detail: "Octo" },
        peakComponents: bosses(ROGUE),
      },
    ],
    total: 3,
    page: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  }),
}

const meta = {
  title: "Pages/Leaderboards/Peak Breakdown",
  component: RatingFullList,
  parameters: { layout: "fullscreen" },
  // RatingLeaderboard sets the metric accent for the table it hosts.
  decorators: [(Story) => <div style={{ "--metric": METRIC_THEMES.peak.accent } as CSSProperties}><Story /></div>],
  args: {
    scope: {},
    title: "Molten Core",
    period: "180d",
    view: "peak",
    encounterCount: MOLTEN_CORE_BOSSES.length,
    query: "",
    onQuery: () => {},
    live,
  },
} satisfies Meta<typeof RatingFullList>

export default meta
type Story = StoryObj<typeof meta>

export const MultiBossPeak: Story = {}

// Per-boss Mastery parts with the raw DPS behind each; Stabbs has bosses short of three kills.
function masteryBosses(scores: number[], short = false) {
  return MOLTEN_CORE_BOSSES.map((encounter_name, i) => {
    const peak = scores[i] ?? 0
    if (peak <= 0) return { encounter_name, peak: 0, form: 0, floor: 0, count: 0 }
    const count = short && i % 3 === 0 ? 2 : 6
    const form = count >= 3 ? peak * 0.9 : 0
    const floor = count >= 3 ? peak * 0.75 : 0
    const raw = (v: number) => (v > 0 ? (v / 100) * 1400 : undefined)
    return { encounter_name, peak, form, floor, count, rawPeak: raw(peak), rawForm: raw(form), rawFloor: raw(floor) }
  })
}
const masteryOf = (bosses: ReturnType<typeof masteryBosses>) => bosses.reduce((sum, b) => sum + 0.3 * b.peak + 0.5 * b.form + 0.2 * b.floor, 0) / bosses.length

const masteryLive: RatingLiveData = {
  pageKey: "mastery-breakdown-story",
  board: () => ({ status: "loading" }),
  loadPage: async () => ({
    rows: [
      ["1:warrior", "Furywar", "WARRIOR", "Fury", masteryBosses(FURY)],
      ["1:rogue", "Stabbs", "ROGUE", "Combat", masteryBosses(ROGUE, true)],
    ].map(([id, name, cls, spec, bosses], i) => {
      const b = bosses as ReturnType<typeof masteryBosses>
      const avg = (k: "peak" | "form" | "floor") => b.reduce((sum, x) => sum + x[k], 0) / b.length
      return {
        rank: i + 1,
        entry: { id: id as string, name: name as string, cls: cls as string, spec: spec as string, subSpec: "", score: masteryOf(b), detail: "Octo", raw: 1250, publishedMastery: { peak: avg("peak"), form: avg("form"), floor: avg("floor") }, bossCounts: b.map((x) => ({ encounter_name: x.encounter_name, count: x.count })) },
        masteryComponents: b,
      }
    }),
    total: 2,
    page: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  }),
}

export const MultiBossMastery: Story = {
  decorators: [(Story) => <div style={{ "--metric": METRIC_THEMES.mastery.accent } as CSSProperties}><Story /></div>],
  args: { view: "mastery", live: masteryLive },
}

// One boss: the raw DPS sits under each of Peak, Form, and Floor.
export const SingleBossMastery: Story = {
  decorators: [(Story) => <div style={{ "--metric": METRIC_THEMES.mastery.accent } as CSSProperties}><Story /></div>],
  args: {
    view: "mastery",
    scope: { boss: "Ragnaros" },
    title: "Ragnaros",
    encounterCount: 1,
    live: {
      pageKey: "mastery-single-story",
      board: () => ({ status: "loading" }),
      loadPage: async () => ({
        rows: [{
          rank: 1,
          entry: { id: "1:warrior", name: "Furywar", cls: "WARRIOR", spec: "Fury", subSpec: "", score: 84.6, detail: "Octo", raw: 1243, publishedMastery: { peak: 88.8, form: 85.1, floor: 77.6, rawForm: 1191, rawFloor: 1086 }, bossCounts: [{ encounter_name: "Ragnaros", count: 7 }] },
        }],
        total: 1,
        page: 0,
        hasPreviousPage: false,
        hasNextPage: false,
      }),
    },
  },
}

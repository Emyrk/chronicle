/**
 * The Death Log lesson roster.
 */

import type { Lesson } from "../../../PanelExplainer/types";
import type { DeathLogCapabilities } from "./capabilities";

type L = Lesson<DeathLogCapabilities>;

// ── Essentials ──

const readLog: L = {
  id: "read-log",
  title: "Read the death log",
  group: "essentials",
  description: (caps) =>
    caps.hasDeaths
      ? "Every death in order — timestamps, killers, and encounter links."
      : "Every death in order — nobody died in this selection (nice).",
  deriveState: (caps) => (caps.hasDeaths ? "available" : "limited"),
  instruction:
    "Each row is one death: flip 'Encounter offset' for fight-relative times, hover 'Killed By' for the killing blow's ability, amount, school, and crits, and click an encounter to select that pull.",
  bullets: [
    "Flip 'Encounter offset' to see fight time instead of wall-clock time",
    "Hover 'Killed By' for the killing blow — ability, amount, school, crits",
    "Encounter links select that pull across the whole page",
  ],
  video: {
    load: () => import("./videos/ReadDeathLog.video"),
    durationInFrames: 410,
    fps: 30,
    width: 1280,
    height: 720,
  },
};

const deathRecap: L = {
  id: "death-recap",
  title: "Expand a death recap",
  group: "essentials",
  description: (caps) =>
    caps.hasRecaps
      ? "Click a death for its last ten seconds — every hit, heal, and absorb."
      : "Click a death for its last ten seconds of incoming events.",
  deriveState: (caps) => (caps.hasRecaps ? "available" : "limited"),
  instruction:
    "Click any death row to expand its recap: the last ten seconds of incoming events, newest first, with the killing blow at the top and the heals that almost saved them.",
  bullets: [
    "Click a death row to expand its recap inline",
    "The last ten seconds of incoming events, newest first",
    "Heals and absorbs show what the healers managed",
  ],
  video: {
    load: () => import("./videos/DeathRecapExpand.video"),
    durationInFrames: 470,
    fps: 30,
    width: 1280,
    height: 720,
  },
};

const floatingRecap: L = {
  id: "floating-recap",
  title: "The death recap",
  group: "essentials",
  description: () =>
    "A full recap with a health chart, a spell timeline and a filterable event log.",
  deriveState: (caps) => (caps.hasRecaps ? "available" : "limited"),
  instruction:
    "The Recap button opens a floating, draggable recap. Click or drag the health chart or the spell timeline to move the playhead, or press Play to replay the death; the event log highlights the event at the playhead.",
  bullets: [
    "The Recap button opens a floating recap you can drag; open several to compare",
    "Health chart, spell timeline and event log share one playhead",
    "Play replays the death at 0.5\u00d7 to 4\u00d7 speed",
    "Filter the log by event type; hide spells from the timeline only",
  ],
  video: {
    load: () => import("./videos/FloatingRecap.video"),
    durationInFrames: 620,
    fps: 30,
    width: 1280,
    height: 720,
  },
};

// ── Advanced ──

const healthBar: L = {
  id: "health-bar",
  title: "Anatomy of the health bar",
  group: "advanced",
  description: () =>
    "A labeled tour of the relative health bar \u2014 pills, stripes, and markers.",
  deriveState: () => "available",
  instruction:
    "Classic logs never record absolute HP, so the bar tracks NET change from a relative zero: the white marker is the current position, the bright pill is the latest event, stripes are absorbed damage or overheal, and the endcaps mark the lowest and highest points seen.",
  bullets: [
    "Logs never record absolute HP \u2014 the bar tracks net change from zero",
    "White marker: current position; red fill left of zero: deficit",
    "The bright pill is the latest event; stripes are absorbs and overheal",
    "Endcaps mark the lowest and highest points seen",
  ],
  video: {
    load: () => import("./videos/HealthBarAnatomy.video"),
    durationInFrames: 530,
    fps: 30,
    width: 1280,
    height: 720,
  },
};

export const DEATH_LOG_LESSONS: L[] = [
  // Essentials
  readLog,
  deathRecap,
  floatingRecap,
  // Advanced
  healthBar,
];

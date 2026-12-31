import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { Clubhouse } from "./Clubhouse";
import { CoursePage } from "./CoursePage";
import { Leaderboards } from "./Leaderboards";
import type { Lobby } from "./lobby";
import type { CourseStatus, Leaders, Status, Total } from "./rounds";
import { publishedCourses, type Course } from "./venue";

const [ragefire, deadmines] = publishedCourses;
const open: CourseStatus = { remaining: 3, attempts: [], best: null };
const active: CourseStatus = {
  ...open,
  remaining: 2,
  attempts: [{ id: "a", attempt: 1, state: "active", course: "deadmines-v1" }],
};
const spent: CourseStatus = {
  ...open,
  remaining: 0,
  attempts: [1, 2, 3].map((attempt) => ({
    id: String(attempt),
    attempt,
    state: "aborted",
    course: "rfc-v1",
  })),
};
function day(rfc: CourseStatus, mines: CourseStatus): Status {
  return {
    reset_at: "2027-01-01T00:00:00Z",
    courses: { "rfc-v1": rfc, "deadmines-v1": mines },
  };
}

function render(
  page: "clubhouse" | "boards" | Course,
  state: Partial<Lobby>,
  { leaders, totals }: { leaders?: Leaders; totals?: Total[] } = {},
) {
  const none = () => {};
  const lobby: Lobby = {
    guest: false,
    busy: false,
    message: "",
    play: none,
    practice: none,
    watch: none,
    reset: none,
    ...state,
  };
  const client = new QueryClient();
  client.setQueryData(["golf", "scores", "total"], totals ?? []);
  client.setQueryData(
    ["golf", "scores", "top"],
    leaders ?? { overall: [], courses: {} },
  );
  return renderToStaticMarkup(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        {page === "clubhouse" ? (
          <Clubhouse lobby={lobby} />
        ) : page === "boards" ? (
          <Leaderboards lobby={lobby} />
        ) : (
          <CoursePage course={page} lobby={lobby} />
        )}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
/** The text of each row in the list with this label. */
function podium(html: string, label: string) {
  const list = html.split(`aria-label="${label}"`)[1].split("</ol>")[0];
  return list
    .split("<li")
    .slice(1)
    .map((row) => row.replace(/<[^>]*>/g, " ").replace(/^[^>]*>/, ""))
    .map((row) => row.replace(/\s+/g, " ").trim());
}
/** The label and disabled state of the button that contains this text. */
function button(html: string, text: string) {
  const found = [...html.matchAll(/<button([^>]*)>(.*?)<\/button>/g)].find(
    (match) => match[2].includes(text),
  );
  return found && { disabled: found[1].includes(' disabled=""') };
}

describe("clubhouse", () => {
  it("lists every published course and no experiments", () => {
    const html = render("clubhouse", {
      status: day({ ...open, best: 30 }, active),
    });
    for (const { slug } of publishedCourses) {
      expect(html).toContain(`href="/golf/courses/${slug}"`);
      expect(html).toContain(`href="/golf/leaderboards/${slug}"`);
    }
    expect(html).toContain('href="/golf/leaderboards"');
    expect(html).not.toContain("Molten Core");
    expect(html).toContain("Your best 30");
    expect(html).toContain("3 of 3 rounds left today");
    expect(html).toContain("2 of 3 rounds left today");
    expect(button(html, "Resume round 1")).toEqual({ disabled: false });
  });

  it("previews each board with its server ranks", () => {
    const row = { score: 25, mine: false };
    const html = render(
      "clubhouse",
      { guest: true },
      {
        leaders: {
          overall: [{ ...row, rank: 1, username: "Total", score: 60 }],
          courses: {
            "rfc-v1": [
              { ...row, rank: 1, username: "Eagle" },
              { ...row, rank: 1, username: "Birdie", mine: true },
              { ...row, rank: 3, username: "Bogey", score: 27 },
            ],
          },
        },
      },
    );
    const rfc = podium(html, "Top players on Ragefire Chasm");
    expect(rfc.map((text) => text.split(" ").slice(0, 2))).toEqual([
      ["1", "Eagle"],
      ["1", "Birdie"],
      ["3", "Bogey"],
    ]);
    expect(rfc[1]).toContain("You");
    expect(podium(html, "Top players on Deadmines")).toEqual([
      "1 Open",
      "2 Open",
      "3 Open",
    ]);
    expect(podium(html, "Overall top players")[0]).toContain("Total 60");
    expect(html).toContain("Sign in to play ranked");
  });
});

describe("overall leaderboard", () => {
  it("shows server ranks, course scores and what is left to play", () => {
    const row = {
      score: 71,
      scores: { "rfc-v1": 30, "deadmines-v1": 41 },
      mine: false,
    };
    const html = render(
      "boards",
      { status: day({ ...open, best: 30 }, open) },
      {
        totals: [
          { ...row, rank: 1, username: "Eagle" },
          { ...row, rank: 1, username: "Birdie" },
          { ...row, rank: 3, username: "Bogey" },
        ],
      },
    );
    expect(html).toContain("Ragefire Chasm 30 · Deadmines 41");
    expect(html).toContain("Still to play: Deadmines.");
    const ranks = [...html.matchAll(/font-wow text-base[^>]*>(\d)</g)];
    expect(ranks.map((match) => match[1])).toEqual(["1", "1", "3"]);
  });
});

describe("ranked play button", () => {
  it("resumes only the course with the unfinished round", () => {
    const status = day({ ...open, best: 30 }, active);
    expect(button(render(deadmines, { status }), "Resume round 1")).toEqual({
      disabled: false,
    });
    const other = render(ragefire, { status });
    expect(button(other, "Play ranked")).toEqual({ disabled: false });
    expect(button(other, "Resume")).toBeUndefined();
    expect(button(other, "Abort round")).toBeUndefined();
  });
  it("closes one spent course and leaves practice and others open", () => {
    const status = day({ ...spent, best: 30 }, open);
    const html = render(ragefire, { status });
    expect(button(html, "All rounds played")).toEqual({ disabled: true });
    expect(button(html, "Practice")).toEqual({ disabled: false });
    expect(button(render(deadmines, { status }), "Play ranked")).toEqual({
      disabled: false,
    });
  });
  it("stays closed on a course the server does not know", () => {
    const status = { ...day(open, open), courses: {} };
    expect(button(render(deadmines, { status }), "Play ranked")).toEqual({
      disabled: true,
    });
  });
});

it("requires a completed Ragefire round before playing Deadmines", () => {
  for (const state of [{ guest: true }, { status: day(spent, open) }]) {
    const page = render(deadmines, state);
    expect(page).toContain("Finish a ranked round on Ragefire Chasm");
    expect(button(page, "Practice")).toEqual({ disabled: true });
    expect(button(page, "Play ranked")?.disabled).not.toBe(false);
    expect(render("clubhouse", state)).toContain("Locked");
    expect(button(render(ragefire, state), "Practice")).toEqual({
      disabled: false,
    });
  }
  const unlocked = render(deadmines, {
    status: day({ ...open, best: 80 }, open),
  });
  expect(button(unlocked, "Practice")).toEqual({ disabled: false });
  expect(button(unlocked, "Play ranked")).toEqual({ disabled: false });
});

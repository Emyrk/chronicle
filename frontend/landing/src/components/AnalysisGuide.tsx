const reportQuestions = [
  {
    number: "01",
    title: "Where did our damage go?",
    body: "Start with one boss attempt, then break damage down by player, ability, and target. A high total can include damage to enemies that did not matter to the kill. Checking the target breakdown helps you distinguish boss pressure from add damage before changing assignments or rotations.",
  },
  {
    number: "02",
    title: "Why did a player die?",
    body: "A death is the end of a sequence, not the whole explanation. Review the damage and healing leading up to it, then look at casts and buffs for context. A lethal hit after several seconds without healing suggests a different question than a single burst of damage.",
  },
  {
    number: "03",
    title: "What changed between pulls?",
    body: "Review attempts separately rather than relying only on a full-raid total. Choose the same boss and a comparable time range, then examine ability use, healing, and deaths. This helps you see whether a new assignment improved the pull or simply shifted work to another player.",
  },
];

const firstReportSteps = [
  {
    title: "Choose your server",
    body: "Use the directory above to open your community's Chronicle deployment. Reports and rankings live on those server-specific sites, not in one combined pool. You can start by browsing a public report without recording a raid yourself.",
  },
  {
    title: "Upload a combat log",
    body: "To analyze your own run, record combat logging in your game client and follow your server's upload instructions. Chronicle parses the recorded events into encounters and player activity. Check the server's logging requirements first, since client versions and logging formats differ.",
  },
  {
    title: "Pick one question",
    body: "Open an encounter and start with damage, healing, or deaths. Narrow the view to a player, ability, or time range, then arrange panels around the question you are investigating. Share the report link with your team so they can review the same context.",
  },
];

export function AnalysisGuide() {
  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6 lg:px-8">
      <section id="read-a-report" aria-labelledby="report-guide-heading" className="scroll-mt-8 border-t border-border py-12 sm:py-16">
        <div className="grid gap-6 lg:grid-cols-[1fr_1.5fr] lg:gap-16">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">From numbers to decisions</p>
            <h2 id="report-guide-heading" className="mt-3 font-wow text-3xl font-bold sm:text-4xl">What can a combat log tell you?</h2>
          </div>
          <div className="space-y-4 leading-7 text-muted-foreground">
            <p>
              A combat log records events from a fight: damage dealt, healing received, spells cast,
              auras applied, and players killed. Chronicle turns those events into reports you can
              filter and explore, so a raid review can go beyond who finished at the top of a meter.
            </p>
            <p>
              The useful part is connecting an outcome to what happened before it. For a raid leader,
              that might mean revisiting a healing assignment. For a player, it might mean finding
              a missed ability or understanding a death. Start with a specific question, then use
              the report to test your explanation.
            </p>
          </div>
        </div>
        <div className="mt-10 grid gap-8 md:grid-cols-3">
          {reportQuestions.map(({ number, title, body }) => (
            <article key={number} className="border-t-2 border-primary/40 pt-5">
              <span className="font-wow text-sm text-primary" aria-hidden="true">{number}</span>
              <h3 className="mt-3 text-lg font-semibold">{title}</h3>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">{body}</p>
            </article>
          ))}
        </div>
      </section>

      <section aria-labelledby="metrics-heading" className="rounded-xl border border-border bg-card p-6 sm:p-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Reading the numbers</p>
        <h2 id="metrics-heading" className="mt-3 font-wow text-2xl font-bold sm:text-3xl">A bigger number is not always a better pull.</h2>
        <dl className="mt-8 grid gap-8 md:grid-cols-2">
          <div>
            <dt className="font-semibold">Damage and DPS</dt>
            <dd className="mt-2 text-sm leading-7 text-muted-foreground">
              Damage is the total dealt within the selected scope. DPS expresses damage as a rate
              over time. Before comparing players, check the encounter, targets, and time range.
              Different assignments and fight lengths can change the result even when both players
              are doing their jobs well.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Healing and overhealing</dt>
            <dd className="mt-2 text-sm leading-7 text-muted-foreground">
              Effective healing restores missing health; overhealing is the portion beyond what
              the target needed. Read these alongside deaths and incoming damage. A healer assigned
              to a tank has a different workload from one covering the raid, and lower healing
              can also mean the group avoided more damage.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Buffs, debuffs, and casts</dt>
            <dd className="mt-2 text-sm leading-7 text-muted-foreground">
              Aura and cast views add context that totals miss. Use them to investigate whether
              an important effect was present or an ability was used during the relevant window.
              Select the mechanic's time range rather than assuming a whole-fight average describes
              the moment that mattered.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Rankings and parses</dt>
            <dd className="mt-2 text-sm leading-7 text-muted-foreground">
              Rankings put a result in the context of other eligible recorded performances. They
              are a starting point for comparison, not a complete assessment of a player. Check
              the leaderboard's rules and comparison group, and account for gear, strategy, and
              assignments before drawing conclusions.
            </dd>
          </div>
        </dl>
        <p className="mt-8 border-t border-border pt-6 text-sm leading-7 text-muted-foreground">
          <strong className="text-foreground">Know the limits of the recording.</strong>{" "}
          A report can only describe events captured in the uploaded log. Missing events or incomplete
          logging can leave gaps. Server mechanics and supported features also vary, so an absent
          event is a reason to investigate, not proof that something never happened.
        </p>
      </section>

      <section id="getting-started" aria-labelledby="getting-started-heading" className="scroll-mt-8 py-12 sm:py-16">
        <h2 id="getting-started-heading" className="font-wow text-3xl font-bold">Your first Chronicle report</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3">
          {firstReportSteps.map(({ title, body }, index) => (
            <li key={title}>
              <h3 className="text-lg font-semibold"><span className="mr-2 text-primary">{index + 1}.</span>{title}</h3>
              <p className="mt-3 text-sm leading-7 text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
        <a href="#supported-servers" className="mt-8 inline-block text-sm font-semibold text-primary underline underline-offset-4 hover:text-foreground">
          Find your server and explore its reports
        </a>
      </section>

      <nav aria-label="About and contact" className="flex flex-wrap gap-6 border-t border-border pt-8 text-sm font-semibold text-primary">
        <a href="/about/" className="underline underline-offset-4 hover:text-foreground">About Chronicle</a>
        <a href="/contact/" className="underline underline-offset-4 hover:text-foreground">Contact and help</a>
      </nav>
    </div>
  );
}

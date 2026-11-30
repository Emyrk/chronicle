const points = [
  {
    title: "One Chronicle per server",
    body: "Each server changes talents, items and even bosses, so a ranking that mixes them is meaningless. Each community gets its own Chronicle with its own leaderboards, parsed with that server's rules.",
  },
  {
    title: "More than your best parse",
    body: "A single great kill says little about how someone plays week to week. Chronicle's career ratings (Mastery, Peak and Renown) look across all of a character's logged kills, not just the best one.",
  },
  {
    title: "Built in the open",
    body: "Chronicle is source available on GitHub. Players report bugs and suggest features there, and server teams can run their own copy under the self-hosting terms.",
  },
];

/** A short, Chronicle-specific introduction below the server directory. */
export function HomeAbout() {
  return (
    <section aria-labelledby="home-about-heading" className="mx-auto w-full max-w-6xl px-4 pb-20 sm:px-6 lg:px-8">
      <div className="border-t border-border pt-12">
        <h2 id="home-about-heading" className="font-wow text-2xl font-bold sm:text-3xl">What makes Chronicle different</h2>
        <div className="mt-8 grid gap-8 md:grid-cols-3">
          {points.map(({ title, body }) => (
            <div key={title}>
              <h3 className="font-semibold text-foreground">{title}</h3>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">{body}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-sm text-muted-foreground">
          <a href="/about/" className="text-primary underline underline-offset-4 hover:text-foreground">More about Chronicle</a>
          {" · "}
          <a href="/warcraft-logs/" className="text-primary underline underline-offset-4 hover:text-foreground">How it compares to Warcraft Logs</a>
        </p>
      </div>
    </section>
  );
}

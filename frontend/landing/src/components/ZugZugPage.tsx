import { GuildIntroduction } from "./GuildIntroduction";

const contents = [
  ["overview", "Overview"],
  ["teams", "Teams"],
  ["performance", "Performance"],
  ["core", "Core attendance"],
  ["attendance", "Roster"],
  ["friends", "Other guilds"],
  ["loot", "Loot"],
  ["conclusion", "Conclusion"],
];

export function ZugZugPage() {
  return (
    <article
      id="raid-analysis"
      aria-labelledby="overview-title"
      className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-6 lg:px-8"
    >
      <nav aria-label="Breadcrumb" className="py-6 text-sm">
        <a href="/" className="underline">
          Chronicle
        </a>{" "}
        /{" "}
        <a href="/case-studies/" className="underline">
          Guild case studies
        </a>
      </nav>
      <div className="grid items-start gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8">
        <nav aria-label="Table of contents" className="lg:sticky lg:top-8">
          <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">In this study</p>
          <ol className="grid grid-cols-2 text-sm sm:grid-cols-3 lg:block">
            {contents.map(([id, title], index) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="flex gap-2 border-l border-border px-2 py-2 hover:border-[#e2b25a] hover:text-[#e2b25a] lg:py-3"
                >
                  <span aria-hidden="true" className="text-muted-foreground">
                    0{index + 1}
                  </span>
                  {title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        <div className="min-w-0">
          <GuildIntroduction />
          <p className="mt-8 text-sm leading-6 text-stone-300">
            The data behind this study is public.{" "}
            <a className="text-[#94c9e3] underline underline-offset-4" href="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/zug-zug-blackwing-lair/data">
              Browse the CSVs on GitHub
            </a>
          </p>
          <a className="mt-4 inline-block underline underline-offset-4" href="/#supported-servers">
            Find your server and review your own raids
          </a>
        </div>
      </div>
    </article>
  );
}

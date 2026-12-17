import { StudyBreadcrumb } from "./StudyBreadcrumb";
import { StudyContents } from "./StudyContents";
import { openOutsideLinksInNewTab } from "../studyLinks";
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
      onClickCapture={openOutsideLinksInNewTab}
      className="mx-auto max-w-[1440px] px-4 pb-16 sm:px-6 lg:px-8"
    >
      <StudyBreadcrumb href="/case-studies/zug-zug-blackwing-lair/" />
      <div className="grid items-start gap-6 lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-8">
        <StudyContents contents={contents} />
        <div className="min-w-0">
          <GuildIntroduction />
          <p className="mt-8 text-sm leading-6 text-stone-300">
            The data behind this study is public.{" "}
            <a className="text-[#94c9e3] underline underline-offset-4" href="https://github.com/Emyrk/chronicle/tree/main/frontend/landing/case-studies/zug-zug-blackwing-lair/data">
              Browse the CSVs on GitHub
            </a>
          </p>
          <a className="mt-4 inline-block underline underline-offset-4" href="/servers/">
            Find your server and review your own raids
          </a>
        </div>
      </div>
    </article>
  );
}

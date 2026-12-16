import { StudySection } from "./StudySection";

// Each finding points back at the section that shows it.
const findings = [
  {
    href: "#teams",
    title: "The growth was managed",
    text: "At its peak the guild ran three Blackwing Lair teams a week, and for six straight weeks all three cleared all nine bosses. Their best clears were 1:06:30, 59:55 and 1:16:13.",
  },
  {
    href: "#performance",
    title: "The time was between the bosses",
    text: "Every team got faster by cutting idle time, by 45 to 88 minutes a night. Boss kills barely changed.",
  },
  {
    href: "#core",
    title: "The tanks held each team together",
    text: "From the split through November, every team had its main tank at every run, even as damage dealers rotated.",
  },
  {
    href: "#attendance",
    title: "A wide roster, and steady friends",
    text: "It took 64 to 91 characters to keep each team full, and raiders from 24 other guilds filled 195 raid spots.",
  },
  {
    href: "#loot",
    title: "More teams, more loot",
    text: "Splitting the evening team took its epic gear from about 31 pieces a week to about 56. The guild took home 1,258 in all.",
  },
];

/** What the study found, one line per section. */
export function BwlConclusion() {
  return (
    <StudySection
      id="conclusion"
      title="Conclusion"
      insight="Adapting was the skill"
      takeaway="Zug Zug reshaped its teams as its roster changed: it split when the guild grew and merged when it shrank, and it kept clearing throughout."
    >
      <div className="flex items-center gap-4 rounded-lg border border-[#e2b25a]/40 bg-[#e2b25a]/5 p-4 sm:gap-5">
        <img src="/case-studies/zug-zug-logo.webp" alt="Zug Zug guild logo" width={80} height={80} loading="lazy" className="size-16 shrink-0 sm:size-20" />
        <div>
          <p className="font-wow text-xl leading-tight text-[#e2b25a] sm:text-2xl">Zug Zug is a healthy, well-managed guild.</p>
          <p className="mt-1 text-sm leading-6 text-foreground">
            Over 20 weeks it went from two Blackwing Lair teams to three and back to two, and cleared the raid 44 times along the way.
          </p>
        </div>
      </div>
      <ol className="mt-5 space-y-4">
        {findings.map(({ href, title, text }, i) => (
          <li key={href} className="flex gap-4">
            <span aria-hidden="true" className="font-wow text-2xl leading-7 text-[#e2b25a]">
              {i + 1}
            </span>
            <p className="text-sm leading-6 text-foreground">
              <a href={href} className="font-semibold text-[#e2b25a] hover:underline">
                {title}.
              </a>{" "}
              {text}
            </p>
          </li>
        ))}
      </ol>
      <p className="mt-5 text-sm leading-6 text-foreground">
        The slower December is the next raid tier arriving, not the guild falling apart: Temple of Ahn’Qiraj took the main raid nights from December 2.
      </p>
    </StudySection>
  );
}

import { ArrowLeft, Check, Code, Coins, Heart, Server, ShieldCheck, Swords, User, Users } from "lucide-react";
import { GitHubIcon } from "./BrandIcons";
import { DiscordIcon } from "./DiscordIcon";
import { SHOT_SIZES } from "../data/guideShots";

const link = "font-semibold text-[#94c9e3] underline-offset-4 hover:underline";

const facts = [
  { icon: Heart, title: "Free to use", body: "Useful features will not be placed behind a subscription." },
  { icon: Server, title: "One per server", body: "Every community gets its own Chronicle, with its own rules and leaderboards." },
  { icon: Code, title: "Source available", body: "The code is on GitHub to read, study and improve." },
  { icon: Coins, title: "Community funded", body: "Paid for by supporters and a limited number of ads." },
];

const does = [
  "Reads the combat log your game client already writes.",
  "Splits the night into boss pulls and trash.",
  "Turns every pull into panels, line charts and a 3D replay.",
  "Ranks kills on leaderboards and speed run boards.",
];

const audiences = [
  {
    icon: User,
    title: "Players",
    points: ["See where your damage or healing went.", "Check your casts, consumes and cooldowns.", "Follow your career ratings across every kill."],
  },
  {
    icon: Users,
    title: "Raid leaders",
    points: ["Find out what happened before each death.", "Compare one pull against another.", "Share a link to the exact view you are talking about."],
  },
  {
    icon: ShieldCheck,
    title: "Server teams",
    points: ["Give your community its own logs and rankings.", "Parsed with your server’s rules, not someone else’s.", "Run it yourself under the self-hosting terms."],
    link: { href: "/self-hosting/", label: "Self-hosting requirements" },
  },
];

export function AboutPage() {
  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-16 lg:px-8">
      <a href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Chronicle home
      </a>

      <header className="mt-10 max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#e2b25a]">The project</p>
        <h1 className="mt-3 font-wow text-4xl font-bold sm:text-5xl">About Chronicle</h1>
        <p className="mt-5 text-xl leading-8 text-stone-300">
          Combat logs tell you what happened. Chronicle shows you why.
        </p>
        <p className="mt-3 leading-7 text-muted-foreground">
          Chronicle is a combat log analysis tool for Classic World of Warcraft communities. Upload a raid and it becomes a report you can filter, replay and share.
        </p>
      </header>

      <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {facts.map(({ icon: Icon, title, body }) => (
          <li key={title} className="rounded-lg border border-border bg-card p-5">
            <Icon aria-hidden="true" className="h-6 w-6 text-[#e2b25a]" />
            <p className="mt-3 font-semibold text-foreground">{title}</p>
            <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
          </li>
        ))}
      </ul>

      <section aria-labelledby="does-heading" className="mt-16 grid items-center gap-8 lg:grid-cols-[1fr_1.3fr]">
        <div>
          <h2 id="does-heading" className="font-wow text-2xl font-bold sm:text-3xl">What it does</h2>
          <ul className="mt-5 space-y-3">
            {does.map((line) => (
              <li key={line} className="flex gap-3 leading-7 text-stone-300">
                <Check aria-hidden="true" className="mt-1.5 h-4 w-4 shrink-0 text-[#e2b25a]" />
                {line}
              </li>
            ))}
          </ul>
          <p className="mt-5 leading-7 text-muted-foreground">
            A meter is a starting point, not the whole story. Chronicle is built for the questions that come after it: which targets took the damage, what happened before a death, whether a cooldown was used at the right moment.
          </p>
          <p className="mt-4"><a href="/" className={link}>What is a combat log? →</a></p>
        </div>
        <figure>
          <div className="aspect-[1102/800] overflow-hidden rounded-lg border border-border [mask-image:linear-gradient(to_bottom,black_80%,transparent)]">
            <img src="/guide-shots/summary-layout.webp" {...SHOT_SIZES["summary-layout"]} alt="A Chronicle report: a line chart, a map of the raid, and Damage Done and Healing Done panels." loading="lazy" className="block h-auto w-full" />
          </div>
          <figcaption className="mt-2 text-sm text-muted-foreground">A real report: a line chart, the raid’s map, damage and healing.</figcaption>
        </figure>
      </section>

      <section aria-labelledby="who-heading" className="mt-16">
        <h2 id="who-heading" className="font-wow text-2xl font-bold sm:text-3xl">Who it’s for</h2>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {audiences.map(({ icon: Icon, title, points, link: more }) => (
            <div key={title} className="rounded-lg border border-border bg-card p-5">
              <div className="flex items-center gap-3">
                <Icon aria-hidden="true" className="h-5 w-5 text-[#e2b25a]" />
                <h3 className="font-semibold text-foreground">{title}</h3>
              </div>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-sm leading-6 text-muted-foreground marker:text-[#e2b25a]">
                {points.map((point) => <li key={point}>{point}</li>)}
              </ul>
              {more && <p className="mt-3 text-sm"><a href={more.href} className={link}>{more.label} →</a></p>}
            </div>
          ))}
        </div>
      </section>

      <section aria-labelledby="servers-heading" className="mt-16 rounded-lg border border-border bg-card p-6 sm:p-8">
        <div className="flex items-center gap-3">
          <Swords aria-hidden="true" className="h-5 w-5 text-[#e2b25a]" />
          <h2 id="servers-heading" className="font-wow text-2xl font-bold">This site is the front door</h2>
        </div>
        <p className="mt-3 max-w-3xl leading-7 text-muted-foreground">
          Uploads, reports and rankings live on each server’s own Chronicle. Servers change talents, items and even bosses, so mixing their logs into one ranking would be meaningless. Logging requirements differ too, so follow the instructions on your server’s Chronicle before you record a run.
        </p>
        <a href="/servers/" className="mt-5 inline-flex h-11 items-center rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90">Find your server</a>
      </section>

      <section aria-labelledby="funding-heading" className="mt-16 grid gap-8 md:grid-cols-2">
        <div>
          <h2 id="funding-heading" className="font-wow text-2xl font-bold sm:text-3xl">How it stays running</h2>
          <p className="mt-4 leading-7 text-muted-foreground">
            Hosting and development are paid for by voluntary support from the community and by advertising on eligible Chronicles. Advertisers never receive raid logs, character performance or account content.
          </p>
          <p className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
            <a href="/support/" className={link}>Support Chronicle →</a>
            <a href="/ads/" className={link}>Why Chronicle runs ads →</a>
          </p>
        </div>
        <div>
          <h2 className="font-wow text-2xl font-bold sm:text-3xl">Built in the open</h2>
          <p className="mt-4 leading-7 text-muted-foreground">
            The source is on GitHub. Read how the parser works, report a bug, suggest a feature or send a fix.
          </p>
          <p className="mt-4 flex flex-wrap gap-3">
            <a href="https://github.com/Emyrk/chronicle" className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-foreground/40">
              <GitHubIcon className="h-5 w-5" />
              View on GitHub
            </a>
            <a href="https://discord.gg/gz97ABFVAj" className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:border-foreground/40">
              <DiscordIcon className="h-5 w-5" />
              Join the Discord
            </a>
          </p>
        </div>
      </section>

      <section aria-labelledby="questions-heading" className="mt-16 border-t border-border pt-8">
        <h2 id="questions-heading" className="font-semibold text-foreground">Questions or feedback?</h2>
        <p className="mt-2 text-sm leading-7 text-muted-foreground">
          The <a href="/contact/" className={link}>contact page</a> covers help with reports, bug reports and bringing Chronicle to your community. The <a href="/privacy/" className={link}>privacy policy</a> explains what is collected and how it is used.
        </p>
      </section>
    </div>
  );
}

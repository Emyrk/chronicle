import { useSiteConfig } from "@/api/queries"
import { ArrowRight, ArrowUpRight, Flag, Hammer, MessageCircle, PawPrint } from "lucide-react"

const DISCORD_URL = "https://discord.gg/gz97ABFVAj"

export function CommunityWorkshop() {
  const { data } = useSiteConfig()
  const showPets = data?.dataset_flavor?.includes("wow-forever")

  return (
    <div className="mx-auto w-full max-w-6xl px-5 py-12 sm:px-8 sm:py-20">
      <header className="mb-12 sm:mb-16">
        <p className="mb-5 flex items-center gap-2 font-mono text-xs uppercase tracking-[0.22em] text-primary">
          <Hammer className="size-4" aria-hidden="true" /> Made by players
        </p>
        <h1 className="font-serif text-4xl leading-tight tracking-tight text-foreground sm:text-5xl lg:text-6xl">
          Community Workshop
        </h1>
        <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
          Useful projects made by the Chronicle community.
        </p>
      </header>

      <section aria-labelledby="featured-project">
        <div className="mb-4 flex items-center justify-between border-b border-border pb-3 font-mono text-xs uppercase tracking-[0.18em] text-muted-foreground">
          <h2 id="featured-project">In the spotlight</h2>
          <span aria-hidden="true">{showPets ? "2 projects" : "1 project"}</span>
        </div>
        {showPets && (
          <article className="mb-6 overflow-hidden rounded-xl border border-border bg-card shadow-sm">
            <div className="grid md:grid-cols-[0.85fr_1.15fr]">
              <div aria-hidden="true" className="relative flex min-h-64 items-center justify-center overflow-hidden border-b border-border bg-[#20291e] p-10 text-[#d7bc7c] md:min-h-96 md:border-r md:border-b-0">
                <div className="absolute inset-5 rounded-t-full border border-current/15" />
                <div className="absolute inset-9 rounded-t-full border border-current/10" />
                <div className="relative flex flex-col items-center gap-7">
                  <span className="font-mono text-[10px] uppercase tracking-[0.3em]">A hunter’s companion</span>
                  <div className="flex size-32 items-center justify-center rounded-full border border-current/30 bg-black/10 sm:size-40">
                    <PawPrint className="size-16 sm:size-20" strokeWidth={1} />
                  </div>
                  <span className="font-serif text-2xl tracking-wide">Pet Stable</span>
                </div>
              </div>
              <div className="flex flex-col items-start p-7 sm:p-10 lg:p-12">
                <span className="rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-primary">Community project</span>
                <h3 className="mt-6 font-serif text-3xl text-foreground sm:text-4xl">Pet Stable</h3>
                <p className="mt-3 text-sm text-muted-foreground">Made by <span className="font-medium text-foreground">JollyGrin</span></p>
                <p className="mt-6 max-w-md text-base leading-relaxed text-muted-foreground">
                  Explore Forever’s hunter pets in 3D. Compare looks, abilities, diets, and more.
                </p>
                <a
                  href="https://pets.chronicle.toys/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-describedby="pet-stable-external"
                  className="mt-8 inline-flex items-center gap-3 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
                >
                  Explore Pet Stable <ArrowUpRight className="size-4" aria-hidden="true" />
                  <span className="sr-only">(opens in a new tab)</span>
                </a>
                <p id="pet-stable-external" className="mt-5 max-w-sm text-xs leading-relaxed text-muted-foreground">
                  Opens an external community site.
                </p>
              </div>
            </div>
          </article>
        )}
        <article className="grid overflow-hidden rounded-xl border border-border bg-card shadow-sm md:grid-cols-[0.85fr_1.15fr]">
          <div aria-hidden="true" className="relative flex min-h-64 items-center justify-center overflow-hidden border-b border-border bg-[#312019] p-10 text-[#efba78] md:min-h-96 md:border-r md:border-b-0">
            <div className="absolute inset-5 rounded-t-full border border-current/15" />
            <div className="absolute inset-9 rounded-t-full border border-current/10" />
            <div className="relative flex flex-col items-center gap-7">
              <span className="font-mono text-[10px] uppercase tracking-[0.3em]">Dungeon golf</span>
              <div className="flex size-32 items-center justify-center rounded-full border border-current/30 bg-black/10 sm:size-40">
                <Flag className="size-16 sm:size-20" strokeWidth={1} />
              </div>
              <span className="font-serif text-2xl tracking-wide">Azeroth Golf Club</span>
            </div>
          </div>
          <div className="flex flex-col items-start justify-center p-7 sm:p-10 lg:p-12">
            <span className="rounded-full border border-primary/25 bg-primary/10 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-primary">Community project</span>
            <h3 className="mt-6 font-serif text-3xl text-foreground sm:text-4xl">Azeroth Golf Club</h3>
            <p className="mt-6 max-w-md text-base leading-relaxed text-muted-foreground">
              Play golf through Azeroth’s dungeons. Explore the courses, practice as much as you like, or play up to three ranked rounds a day on each course.
            </p>
            <a
              href="/golf"
              className="mt-8 inline-flex items-center gap-3 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary/90 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            >
              Play golf <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>
        </article>
      </section>
      <section aria-labelledby="submit-project" className="mt-8 flex flex-col items-start gap-5 rounded-xl border border-dashed border-border p-7 sm:flex-row sm:items-center sm:justify-between sm:p-8">
        <div className="flex items-start gap-3">
          <Hammer className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <h2 id="submit-project" className="font-serif text-xl text-foreground">The workshop is just getting started</h2>
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
              Built something for the community? Share it in our Discord and we'll get it added.
            </p>
          </div>
        </div>
        <a
          href={DISCORD_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-2 rounded-md border border-border px-4 py-2.5 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
        >
          <MessageCircle className="size-4" aria-hidden="true" /> Submit yours on Discord
          <span className="sr-only">(opens in a new tab)</span>
        </a>
      </section>
    </div>
  )
}

import { caseStudies } from "../data/caseStudies";

/** The home page's case study section: the hand-picked featured ones, and a link to the rest. */
export function HomeCaseStudies() {
  return (
    <section className="mt-12 border-t border-border pt-12">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="font-wow text-2xl font-bold sm:text-3xl">Case studies</h2>
        <a href="/case-studies/" className="text-sm font-semibold text-[#94c9e3] underline-offset-4 hover:underline">
          All case studies →
        </a>
      </div>
      <p className="mt-3 max-w-2xl leading-7 text-muted-foreground">Real guilds, followed through their combat logs.</p>
      <ul className="mt-6 grid gap-4 md:grid-cols-3">
        {caseStudies.filter((study) => study.featured).map((study) => (
          <li key={study.href}>
            <a href={study.href} className="group flex h-full flex-col rounded-lg border border-border bg-card p-5 hover:border-[#e2b25a]/70">
              <span className="flex items-center gap-3">
                <img src={study.logo} alt="" width={48} height={48} loading="lazy" className="size-12 shrink-0 rounded-lg object-cover" />
                <span className="text-sm text-[#e2b25a]">{study.eyebrow}</span>
              </span>
              <span className="mt-4 block font-wow text-xl leading-tight text-foreground group-hover:underline">{study.title}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

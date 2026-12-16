import { StudyBreadcrumb } from "./StudyBreadcrumb";
import { caseStudies } from "../data/caseStudies";

/** The list of every case study. */
export function CaseStudiesPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
      <div className="-ml-1.5">
        <StudyBreadcrumb />
      </div>
      <header className="mb-10 mt-5">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">From the logs</p>
        <h1 className="mt-3 font-wow text-4xl font-bold sm:text-5xl">Case studies</h1>
        <p className="mt-5 text-lg leading-8 text-muted-foreground">
          Follow the players and guilds behind the raid reports.
        </p>
      </header>
      <ul className="space-y-5">
        {caseStudies.map((study) => (
          <li key={study.href}>
            <a href={study.href} className="group flex items-start gap-5 rounded-lg border border-border bg-card p-5 hover:border-[#e2b25a]/70 sm:p-6">
              <img src={study.logo} alt={study.alt} width={80} height={80} className="size-14 shrink-0 sm:size-20" />
              <span className="min-w-0">
                <span className="block text-sm text-[#e2b25a]">{study.eyebrow}</span>
                <span className="my-2 block font-wow text-2xl leading-tight group-hover:underline">{study.title}</span>
                <span className="block leading-7 text-muted-foreground">{study.summary}</span>
                <span className="mt-3 inline-block font-semibold text-[#94c9e3] underline underline-offset-4">Read the case study →</span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

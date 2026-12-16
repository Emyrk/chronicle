import { ChevronRight } from "lucide-react";
import { caseStudies } from "../data/caseStudies";

/**
 * Where a case study page sits: Chronicle, the list of studies, then the study itself with its
 * guild logo and raid. Leave `href` out on the list page.
 */
export function StudyBreadcrumb({ href }: { href?: string }) {
  const study = caseStudies.find((entry) => entry.href === href);
  // The eyebrow reads "server · raid · length".
  const raid = study?.eyebrow.split(" · ")[1];
  const link = "rounded px-1.5 py-1 text-muted-foreground hover:bg-white/5 hover:text-foreground";
  const chevron = <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground/60" />;
  return (
    <nav aria-label="Breadcrumb" className="py-5 text-sm">
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-1">
        <li>
          <a href="/" className={`inline-flex items-center gap-2 ${link}`}>
            <img src="/chronicle-logo.png" alt="" width={20} height={20} className="size-5 object-contain" />
            Chronicle
          </a>
        </li>
        <li className="flex items-center gap-1">
          {chevron}
          {study ? (
            <a href="/case-studies/" className={link}>
              Case studies
            </a>
          ) : (
            <span aria-current="page" className="px-1.5 py-1 font-semibold text-foreground">
              Case studies
            </span>
          )}
        </li>
        {study && (
          <li className="flex min-w-0 items-center gap-1">
            {chevron}
            <span aria-current="page" className="inline-flex min-w-0 items-center gap-2 px-1.5 py-1 font-semibold text-foreground">
              <img src={study.logo} alt="" width={20} height={20} className="size-5 shrink-0 rounded object-cover" />
              <span className="truncate">
                {study.guild}
                {raid && <span className="font-normal text-muted-foreground"> · {raid}</span>}
              </span>
            </span>
          </li>
        )}
      </ol>
    </nav>
  );
}

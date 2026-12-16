import type { ReactNode } from "react";

interface StudySectionProps {
  id: string;
  title?: string;
  insight: string;
  takeaway: string;
  children: ReactNode;
}

/** Keep each finding next to its evidence, including when source details expand. */
export function StudySection({ id, title, insight, takeaway, children }: StudySectionProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="grid scroll-mt-5 items-start gap-5 border-t border-white/15 py-8 first:border-[#e2b25a]/60 xl:grid-cols-[minmax(0,1fr)_16rem] xl:gap-10"
    >
      <div className="min-w-0">
        {title && (
          <h2 id={`${id}-title`} className="mb-4 font-wow text-2xl sm:text-3xl">
            {title}
          </h2>
        )}
        {children}
      </div>
      <aside className="border-l-2 border-[#e2b25a]/60 bg-[#e2b25a]/5 px-5 py-4">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">Takeaway</p>
        <p className="mt-2 font-wow text-xl leading-tight">{insight}</p>
        <p className="mt-2 text-sm leading-6 text-stone-300">{takeaway}</p>
      </aside>
    </section>
  );
}

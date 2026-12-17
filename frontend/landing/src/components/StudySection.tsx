import { Info } from "lucide-react";
import type { ReactNode } from "react";

interface StudySectionProps {
  id: string;
  title?: string;
  /** Leave both out for a section with no side box. */
  insight?: string;
  takeaway?: string;
  /** The side box is a finding by default. "info" marks it as a definition or note instead. */
  kind?: "takeaway" | "info";
  children: ReactNode;
}

/** Keep each finding next to its evidence, including when source details expand. */
export function StudySection({
  id,
  title,
  insight,
  takeaway,
  kind = "takeaway",
  children,
}: StudySectionProps) {
  const info = kind === "info";
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      // Alternate sections sit on a lighter band, so it is obvious where one ends and the next begins.
      className={`grid scroll-mt-5 items-start gap-5 rounded-lg px-4 py-8 even:bg-white/[0.045] sm:px-6 ${insight ? "xl:grid-cols-[minmax(0,1fr)_16rem] xl:gap-10" : ""}`}
    >
      <div className="min-w-0">
        {title && (
          <h2 id={`${id}-title`} className="mb-4 font-wow text-2xl sm:text-3xl">
            {title}
          </h2>
        )}
        {children}
      </div>
      {insight && (
        <aside
          className={`border-l-2 px-5 py-4 ${info ? "border-[#4a9eff]/60 bg-[#4a9eff]/10" : "border-[#e2b25a]/60 bg-[#e2b25a]/5"}`}
        >
          <p
            className={`flex items-center gap-1.5 text-xs font-semibold uppercase tracking-widest ${info ? "text-[#4a9eff]" : "text-[#e2b25a]"}`}
          >
            {info && <Info aria-hidden="true" className="size-3.5" />}
            {info ? "Info" : "Takeaway"}
          </p>
          <p className="mt-2 font-wow text-xl leading-tight">{insight}</p>
          <p className="mt-2 text-sm leading-6 text-stone-300">{takeaway}</p>
        </aside>
      )}
    </section>
  );
}

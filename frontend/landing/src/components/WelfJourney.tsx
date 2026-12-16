import { useEffect, useState } from "react";

// Weeks from the first Molten Core night, September 20. Each milestone links to its part of the page.
const milestones = [
  { id: "baseline", week: 0, date: "Sep 20", title: "Baseline" },
  { id: "first-rank", week: 3, date: "Oct 11", title: "Rank 1" },
  { id: "peak", week: 6, date: "Nov 1", title: "Rank 1 again" },
  { id: "sword", week: 12, date: "Dec 13", title: "New sword" },
];
const WEEKS = 12;

export function WelfJourney() {
  const [current, setCurrent] = useState(milestones[0].id);

  useEffect(() => {
    const targets = milestones.map(({ id }) => document.getElementById(id));
    function followStory() {
      const line = Math.max(128, window.innerHeight * 0.32);
      let active = milestones[0].id;
      for (const target of targets) {
        if (target && target.getBoundingClientRect().top <= line) active = target.id;
      }
      setCurrent(active);
    }
    followStory();
    window.addEventListener("scroll", followStory, { passive: true });
    window.addEventListener("resize", followStory);
    return () => {
      window.removeEventListener("scroll", followStory);
      window.removeEventListener("resize", followStory);
    };
  }, []);

  const reached = milestones.find((milestone) => milestone.id === current)?.week ?? 0;

  return (
    <nav aria-label="Welf’s journey" className="sticky top-0 z-10 border-b border-border bg-background px-1 py-3 shadow-lg sm:px-6 [&~section]:scroll-mt-28">
      <div className="mb-1 flex justify-between text-xs">
        <span className="font-semibold uppercase tracking-widest text-[#e2b25a]">Welf’s journey</span>
        <span className="text-muted-foreground">12 weeks · 2026</span>
      </div>
      <div className="relative mx-2 h-16">
        <div aria-hidden="true" className="absolute inset-x-0 top-3 h-px bg-stone-500">
          {Array.from({ length: WEEKS + 1 }, (_, week) => (
            <span key={week} className="absolute -top-1 h-2 w-px bg-stone-500" style={{ left: `${(week / WEEKS) * 100}%` }} />
          ))}
          {/* The part of the story already read. */}
          <span className="absolute -top-px left-0 h-0.5 bg-[#ffc46b] transition-[width] duration-300" style={{ width: `${(reached / WEEKS) * 100}%` }} />
        </div>
        {milestones.map(({ id, week, date, title }) => {
          const active = current === id;
          const align = week === 0 ? "text-left" : week === WEEKS ? "-translate-x-full text-right" : "-translate-x-1/2 text-center";
          return (
            <a
              key={id}
              href={`#${id}`}
              aria-current={active ? "step" : undefined}
              className={`absolute top-0 whitespace-nowrap pt-6 text-[11px] leading-4 hover:underline sm:text-sm ${align} ${active ? "font-bold text-[#ffc46b]" : "text-stone-300"}`}
              style={{ left: `${(week / WEEKS) * 100}%` }}
            >
              <span
                aria-hidden="true"
                className={`absolute top-3 size-2.5 -translate-y-1/2 rotate-45 ${week === 0 ? "left-0 -translate-x-1/2" : week === WEEKS ? "right-0 translate-x-1/2" : "left-1/2 -translate-x-1/2"} ${
                  week <= reached ? "bg-[#ffc46b]" : "bg-[#99b7c4]"
                } ${active ? "ring-2 ring-[#ffc46b]/30" : ""}`}
              />
              <span className="block">{date}</span>
              {title}
            </a>
          );
        })}
      </div>
    </nav>
  );
}

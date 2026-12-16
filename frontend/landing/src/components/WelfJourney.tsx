import { useEffect, useState } from "react";

// Weeks from the first gear snapshot on September 20. Both October kills share one chapter.
const milestones = [
  { id: "overview", week: 0, date: "Sep 20", title: "Old sword" },
  { id: "golemagg", week: 4, date: "Oct 18 + 25", title: "Two Sundays" },
  { id: "first-place", week: 6, date: "Nov 1", title: "Rank 1" },
  { id: "sunday", week: 12, date: "Dec 13", title: "New sword" },
];

export function WelfJourney() {
  const [current, setCurrent] = useState("overview");

  useEffect(() => {
    const targets = milestones.map(({ id }) => document.getElementById(id));
    function followStory() {
      const line = Math.max(128, window.innerHeight * 0.32);
      let active = "overview";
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

  return (
    <nav aria-label="Welf’s journey" className="sticky top-0 z-10 border-b border-border bg-background px-1 py-3 shadow-lg sm:px-6 [&~section]:scroll-mt-28">
      <div className="mb-1 flex justify-between text-xs">
        <span className="font-semibold uppercase tracking-widest text-[#e2b25a]">Welf’s journey</span>
        <span className="text-muted-foreground">12 weeks · 2026</span>
      </div>
      <div className="relative mx-2 h-16">
        <div aria-hidden="true" className="absolute inset-x-0 top-3 h-px bg-stone-500">
          {Array.from({ length: 13 }, (_, week) => (
            <span key={week} className="absolute -top-1 h-2 w-px bg-stone-500" style={{ left: `${week / 12 * 100}%` }} />
          ))}
          <span className={`absolute -top-0.5 h-1 ${current === "golemagg" ? "bg-[#ffc46b]" : "bg-[#99b7c4]"}`} style={{ left: "33.333%", width: "8.333%" }} />
        </div>
        {milestones.map(({ id, week, date, title }) => {
          const active = current === id;
          const align = week === 0 ? "text-left" : week === 12 ? "-translate-x-full text-right" : id === "golemagg" ? "-translate-x-1/2 text-center" : "translate-x-3 text-left sm:translate-x-0";
          return (
            <a key={id} href={`#${id}`} aria-current={active ? "step" : undefined}
              className={`absolute top-0 whitespace-nowrap pt-6 text-[11px] leading-4 hover:underline sm:text-sm ${align} ${active ? "font-bold text-[#ffc46b]" : "text-stone-300"}`}
              style={{ left: `${(id === "golemagg" ? 4.5 : week) / 12 * 100}%` }}>
              <span className="block">{date}</span>
              {title}
            </a>
          );
        })}
        {[0, 4, 5, 6, 12].map((week) => {
          const milestone = milestones.find(m => m.week === (week === 5 ? 4 : week));
          return <span key={week} aria-hidden="true" className={`pointer-events-none absolute top-3 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 ${current === milestone?.id ? "bg-[#ffc46b] ring-2 ring-[#ffc46b]/30" : "bg-[#99b7c4]"}`} style={{ left: `${week / 12 * 100}%` }} />;
        })}
      </div>
    </nav>
  );
}

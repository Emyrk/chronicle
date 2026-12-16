import { useEffect, useState } from "react";

// A section is the one being read once its top has passed this far down the screen, in pixels.
const READING_LINE = 160;

/** A study's table of contents. The section on screen is highlighted as the page scrolls. */
export function StudyContents({ contents }: { contents: string[][] }) {
  const [active, setActive] = useState(contents[0]?.[0]);

  useEffect(() => {
    const update = () => {
      // The last section whose top is above the reading line. At the foot of the page that is the last one.
      const atFoot = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
      let current = contents[0]?.[0];
      for (const [id] of contents) {
        const top = document.getElementById(id)?.getBoundingClientRect().top;
        if (top !== undefined && (top <= READING_LINE || atFoot)) current = id;
      }
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, [contents]);

  return (
    <nav aria-label="Table of contents" className="lg:sticky lg:top-8">
      <p className="mb-3 text-xs font-semibold uppercase tracking-widest text-[#e2b25a]">In this study</p>
      <ol className="grid grid-cols-2 text-sm sm:grid-cols-3 lg:block">
        {contents.map(([id, title], index) => (
          <li key={id}>
            <a
              href={`#${id}`}
              aria-current={id === active ? "location" : undefined}
              className={`flex gap-2 border-l-2 px-2 py-2 transition-colors hover:border-[#e2b25a] hover:text-[#e2b25a] lg:py-3 ${
                id === active ? "border-[#e2b25a] bg-[#e2b25a]/10 font-semibold text-[#e2b25a]" : "border-border"
              }`}
            >
              <span aria-hidden="true" className={id === active ? undefined : "text-muted-foreground"}>
                0{index + 1}
              </span>
              {title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

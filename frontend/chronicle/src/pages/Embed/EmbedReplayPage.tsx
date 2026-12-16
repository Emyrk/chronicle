import { useCallback, useEffect, useMemo, useState } from "react";
import { Play } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { useLandingRun } from "@/api/landingFeatured";
import { BossRail } from "@/pages/Landing/BossRail";
import { HeroReplayLayer, type HeroEntry } from "@/pages/Landing/HeroReplayLayer";
import { heroWindow, type HeroReplay } from "@/pages/Landing/heroReplay";
import { HeroScrubber } from "@/pages/Landing/LandingHero";

/**
 * /embed/replay?instance=<id>[&encounter=<id>][&autoplay=1]: the Forever hero's live 3D
 * replay without its headline or call to action, for chronicleclassic.com to
 * frame behind its own hero text. It plays each boss kill of the run in turn,
 * starting from `encounter` when given; the boss rail jumps to a pull. Only Chronicle's landing site may frame /embed/ pages, and they never
 * load ads (see httpmw.IsEmbedPath).
 */
export function EmbedReplayPage() {
  const [params] = useSearchParams();
  const { data: run } = useLandingRun(params.get("instance"));
  const [replay, setReplay] = useState<HeroReplay | null>(null);
  const [index, setIndex] = useState(0);
  // ?autoplay=1: the framing page wants the 3D playing on phones too. Reduced motion and data
  // saver still wait for a tap.
  const [requested, setRequested] = useState(() =>
    params.get("autoplay") === "1"
    && !window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData);
  const [meterSlot, setMeterSlot] = useState<HTMLDivElement | null>(null);

  // The site reserves a page scrollbar (and its gutter) on <html>; a framed replay never scrolls.
  useEffect(() => {
    const root = document.documentElement;
    const { overflow, scrollbarGutter } = root.style;
    root.style.overflow = "hidden";
    root.style.scrollbarGutter = "auto";
    return () => {
      root.style.overflow = overflow;
      root.style.scrollbarGutter = scrollbarGutter;
    };
  }, []);

  const startAt = params.get("encounter");
  // Plays from ?encounter= (when it is one of the kills), then on through the run.
  const heroes = useMemo(() => {
    const kills = (run?.bosses ?? []).filter((boss) => boss.kill);
    const start = Math.max(0, kills.findIndex((boss) => boss.id === startAt));
    return [...kills.slice(start), ...kills.slice(0, start)].map((boss) => heroWindow(run!, boss.id));
  }, [run, startAt]);
  const entries = useMemo(
    (): HeroEntry[] => heroes.map((hero) => ({ instanceId: hero.run.instance_id, pull: hero.window })),
    [heroes],
  );
  const current = heroes.length > 0 ? index % heroes.length : -1;
  const hero = current >= 0 ? heroes[current] : null;

  const advance = useCallback(() => setIndex((value) => value + 1), []);
  const requestLive = useCallback(() => setRequested(true), []);
  const pickBoss = useCallback((encounterId: string) => {
    const picked = heroes.findIndex((entry) => entry.window?.encounterId === encounterId);
    if (picked >= 0) setIndex(picked);
    setRequested(true);
  }, [heroes]);

  return (
    <section className="fixed inset-0 overflow-hidden bg-background text-foreground">
      {entries.length > 0 && (
        <div className="absolute inset-0">
          <HeroReplayLayer
            entries={entries}
            index={index}
            requested={requested}
            onAdvance={advance}
            onReplay={setReplay}
            meterSlot={meterSlot}
          />
        </div>
      )}
      {/* Darkens the left for the framing page's headline, and the bottom for the scrubber. */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-background/25 via-background/35 to-background/95 lg:hidden" />
      <div className="pointer-events-none absolute inset-0 hidden bg-gradient-to-r from-background/95 via-background/80 via-38% to-background/10 lg:block" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 hidden h-[150px] bg-gradient-to-b from-background/0 to-background/95 lg:block" />

      {hero && !replay && (
        // Phones, data saver and reduced motion wait for a tap before loading the 3D scene.
        <button
          type="button"
          onClick={requestLive}
          className="absolute left-1/2 top-[38%] inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-full border border-primary/60 bg-background/80 px-5 py-3 text-sm font-semibold text-foreground hover:border-primary hover:bg-primary/20"
        >
          <Play aria-hidden="true" className="h-4 w-4" />
          Play the 3D replay
        </button>
      )}
      <div className="relative mx-auto flex h-full max-w-[1180px] flex-col justify-end gap-3 px-4 pb-[18px] lg:px-8">
        {hero && (
          <HeroScrubber run={hero.run} currentMs={replay?.currentMs ?? 0} playback={replay} onRequestLive={requestLive} trackInteractions={false} />
        )}
        <BossRail bosses={run?.bosses} selectedId={hero?.window?.encounterId ?? null} onPick={pickBoss} label={false} ticker overlay />
      </div>
      {/* From 900 px up the live replay draws the 3D map's meter window here. */}
      <div ref={setMeterSlot} className="pointer-events-none absolute inset-0 mx-auto hidden max-w-[1180px] min-[900px]:block" />
    </section>
  );
}

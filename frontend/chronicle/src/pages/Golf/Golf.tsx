import { ReplayShare } from "./ReplayShare";
import { AbortRound } from "./AbortRound";
import { useEffect, useRef, useState } from "react";
import {
  Volume2,
  VolumeX,
  ArrowLeft,
  Menu,
  X,
  RotateCcw,
  Map,
  Pencil,
  Binoculars,
  Flag,
  Crosshair,
  View,
  CircleHelp,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { game, type Score } from "./game";
import { GolfSound } from "./sound";
import { Swing } from "./Swing";
import { CarryDial } from "./CarryDial";
import { bag, carryChart } from "./rangefinder";
import { Editor } from "./Editor";
import type { Venue } from "./venue";
import { clubs, strokeLimit } from "./course";
import { CourseMap, type CourseArt } from "./CourseMap";
import { CourseIcon } from "./CourseIcon";
import "./golf.css";
import courseFile from "./molten-core-course.json?raw";
import { parseLayout } from "./layout";
import { progress, request, storageKey, type Session } from "./rounds";

export function Golf({
  onSeek,
  course,
  practiceMode = false,
  playerSound,
  session,
  leave,
  openBoard = leave,
}: {
  onSeek?: (hole: number, stroke?: number) => void;
  course: Venue;
  practiceMode?: boolean;
  playerSound?: GolfSound;
  session?: Session;
  leave?: () => void;
  /** Where a finished round's Leaderboard button goes. */
  openBoard?: () => void;
}) {
  const { name: venue, id: courseId, holes: defaults } = course;
  const [initialCourse] = useState(() =>
    course.key === "mc" && practiceMode ? parseLayout(courseFile) : defaults,
  );
  const ranked = session?.mode === "ranked" ? session : undefined;
  const watch = session?.mode === "watch" ? session : undefined;
  const casual = session?.mode === "practice";
  const [initial] = useState(() => (ranked ? progress(ranked.log) : []));
  const [save, setSave] = useState("");
  const [retry, setRetry] = useState(0);
  const [cursor, setCursor] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [currentShot, setCurrentShot] = useState(0);
  const [diverged, setDiverged] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const finished = initial.length === defaults.length;

  const angleLabel = useRef<HTMLSpanElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const api = useRef<ReturnType<typeof game> | null>(null);

  const [holes, setHoles] = useState(initialCourse);
  const [editor, setEditor] = useState(
    !session && new URLSearchParams(location.search).has("edit"),
  );
  const coursePar = holes.reduce((sum, h) => sum + h.par, 0);
  const [rules, setRules] = useState(false);
  const [fullCourse, setFullCourse] = useState<typeof defaults | null>(
    initialCourse,
  );
  const [practice, setPractice] = useState(casual || practiceMode);
  const [round, setRound] = useState(0);
  const [scores, setScores] = useState<number[]>(
    finished ? initial.slice(0, -1) : initial,
  );
  const [locked, setLocked] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [best, setBest] = useState(() => {
    try {
      return (
        Number(localStorage.getItem("golf.best." + courseId + ".v3")) || null
      );
    } catch {
      return null;
    }
  });
  const hole = holes[scores.length];
  const last = scores.length === holes.length - 1;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [art, setArt] = useState<CourseArt>();
  const [sound] = useState(() => playerSound ?? new GolfSound());
  useEffect(() => {
    if (!playerSound) return () => sound.dispose();
  }, [playerSound, sound]);
  const [muted, setMuted] = useState(sound.muted);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [raid, setRaid] = useState(false);
  const [map, setMap] = useState(false);
  const [
    {
      phase,
      strokes,
      distance,
      reading,
      custom,
      remaining,
      club,
      loft,
      tilting,
      walking,
      windAngle,
      recap,
    },
    report,
  ] = useState<Score>({
    phase: "ready",
    strokes: 0,
    distance: 0,
    windAngle: 0,
    loft: 0,
    tilting: false,
    walking: false,
    recap: "",
    club: "Putter",
  });
  useEffect(() => {
    document.title = course.name + " • Azeroth Golf Club";
    const instance = game(
      canvas.current!,
      label.current!,
      angleLabel.current!,
      report,
      sound,
      course,
    );
    api.current = instance;
    instance
      .load()
      .then((art) => {
        if (api.current !== instance) return;
        if (initialCourse !== course.holes) instance.startHole(0, initialCourse);
        if (ranked) {
          const i = Math.min(initial.length, course.holes.length - 1);
          instance.startHole(i, course.holes, ranked.log.holes[i]);
          if (finished)
            report((prev) => ({
              ...prev,
              strokes: initial[i],
              phase:
                ranked.log.holes[i].at(-1)?.result === "sunk"
                  ? "sunk"
                  : "limit",
            }));
        }
        setArt(art);
        setLoading(false);
      })
      .catch((err) => {
        if (api.current !== instance) return;
        setError(
          err instanceof Error ? err.message : "Could not load " + course.name + ".",
        );
      });
    return () => {
      api.current = null;
      instance.dispose();
    };
  }, [ranked, initial, finished, sound, course, initialCourse]);
  useEffect(() => {
    api.current?.pause(editor || raid || sharing);
  }, [editor, raid, sharing]);
  const adjusted =
    loft === clubs[club].loft
      ? bag
      : bag.map((item) =>
          item.name === club ? carryChart(club).byAngle[loft] : item,
        );
  const complete = phase === "sunk" || phase === "limit";
  const card = complete ? [...scores, strokes] : scores;
  const total = card.reduce((a, b) => a + b, 0);
  const par = holes.slice(0, card.length).reduce((sum, h) => sum + h.par, 0);
  useEffect(() => {
    if (!session && !practice && complete && last && (!best || total < best)) {
      try {
        localStorage.setItem("golf.best." + courseId + ".v3", String(total));
      } catch {
        /* Storage may be unavailable. */
      }
    }
  }, [practice, complete, last, total, best, session, courseId]);
  function start(next: number[], retry = false, layout = holes) {
    if (!session && !practice && complete && last)
      setBest(Math.min(best ?? Infinity, total));

    setHoles(layout);
    setEditor(false);
    if (casual || practiceMode || retry || layout !== defaults)
      setPractice(true);
    else if (!next.length) setPractice(false);
    setRound((n) => n + 1);
    if (watch) setFeedback("");
    setCursor(0);
    setDiverged(false);
    setScores(next);
    api.current?.startHole(next.length, layout);

    setFeedback("");
    setLocked(false);
    setMap(false);
    setRaid(false);
  }
  function resetCourse() {
    if (fullCourse) start([], false, fullCourse);
  }
  const options = fullCourse ?? holes;
  const selected = options.indexOf(hole);
  const picker = !loading && practice && options.length > 1 && (
    <select
      className="practice-picker"
      aria-label="Practice hole"
      value={selected}
      disabled={locked || (!complete && phase !== "ready")}
      onChange={(e) => {
        start([], true, [options[Number(e.target.value)]]);
        e.target.blur();
      }}
    >
      {options.map((item, i) => (
        <option key={i} value={i}>
          {i + 1} · {item.name}
        </option>
      ))}
    </select>
  );
  function toggleWalk() {
    setMap(false);
    api.current?.toggleWalk();
  }
  const ready = !loading && phase === "ready";
  const abortRound = ranked && leave && !(last && complete) && (
    <AbortRound round={ranked.round} onAborted={leave}>
      <button
        className="restart retry"
        disabled={locked || (!ready && !complete)}
        onClick={(event) => event.stopPropagation()}
      >
        <X size={16} aria-hidden="true" />
        Abort round
      </button>
    </AbortRound>
  );
  useEffect(() => {
    if (!ranked || !last || !complete || loading) return;
    let live = true;
    const key = storageKey(ranked.round.id);
    const path = "rounds/" + ranked.round.id;
    request<{ score: number }>(path + "/finish", true, ranked.log)
      .catch(() => request<{ score: number }>(path))
      .then(({ score }) => {
        if (live) setSave("Ranked · " + score + " strokes recorded");
        try {
          localStorage.removeItem(key);
        } catch {
          /*Storage disabled*/
        }
      })
      .catch(() => {
        if (live)
          setSave(
            "Could not post score. Check your connection or the daily reset.",
          );
      });
    return () => {
      live = false;
    };
  }, [ranked, last, complete, loading, retry]);
  useEffect(() => {
    if (!watch || loading) return;
    const { log, hole, stroke } = watch;
    api.current?.startHole(hole, defaults, log.holes[hole].slice(0, stroke));
    setScores(progress(log).slice(0, hole));
    setCurrentShot(stroke);
    setCursor(stroke);
    setDiverged(false);
    setFeedback("");
  }, [watch, loading, defaults]);
  useEffect(() => {
    if (!watch || !ready || diverged || sharing) return;
    const timer = setTimeout(() => {
      const shot = watch.log.holes[scores.length]?.[cursor];
      if (!shot) {
        setDiverged(true);
        return;
      }
      setCurrentShot(cursor);
      setFeedback(shot.club + " · " + shot.power + "% · " + shot.loft + "°");
      const actual = api.current?.shoot(shot.power, shot);
      if (
        !actual ||
        actual.result !== shot.result ||
        actual.end.some((v, i) => Math.abs(v - shot.end[i]) > 0.05)
      )
        setDiverged(true);
      setCursor((c) => c + 1);
    }, 850);
    return () => clearTimeout(timer);
  }, [watch, ready, diverged, cursor, scores.length, sharing]);

  useEffect(() => {
    if (watch) return;
    function key(e: KeyboardEvent) {
      // Leave Chronicle navigation, search and chat shortcuts alone.
      if (
        e.target instanceof Element &&
        e.target !== document.body &&
        !e.target.closest(".golf")
      )
        return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (!editor && !rules && !raid && ready && !locked) {
        if (e.code === "KeyG" && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (!e.repeat) toggleWalk();
          return;
        }
        if (walking) {
          if (e.key === "Escape") toggleWalk();
          else api.current?.walkKey(e.code);
          return;
        }
      }
      if (e.key === "Escape") {
        setEditor(false);
        setRules(false);
        setRaid(false);
      }
      if (
        !editor &&
        !rules &&
        !raid &&
        ready &&
        !locked &&
        (e.key === "ArrowLeft" || e.key === "ArrowRight")
      ) {
        e.preventDefault();
        api.current?.nudge(e.key === "ArrowLeft" ? -1 : 1);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [editor, rules, raid, ready, locked, walking, watch]);
  const soundToggle = (
    <button
      title={muted ? "Unmute sound" : "Mute sound"}
      aria-label="Sound effects"
      aria-pressed={!muted}
      className="sound-toggle"
      onClick={() => setMuted(sound.toggle())}
    >
      {muted ? <VolumeX /> : <Volume2 />}
    </button>
  );
  return (
    <div className={session ? "golf golf-player" : "golf"}>
      <canvas
        onPointerDown={() => setToolsOpen(false)}
        style={{ pointerEvents: rules || watch ? "none" : "auto" }}
        ref={canvas}
        aria-label="Drag sideways to aim, up to raise the shot and down to lower it"
      />
      <header>
        <div className="course-name">
          <CourseIcon course={course} size={32} />
          <div>
            <small>
              {watch
                ? "REPLAY · " + watch.username
                : ranked
                  ? "RANKED · " + ranked.round.attempt
                  : practice
                    ? "PRACTICE"
                    : venue.toUpperCase()}{" "}
              · {selected + 1} / {options.length}
            </small>
            {picker && !walking && !editor && !raid && !rules && !complete ? (
              picker
            ) : (
              <h1>{hole.name}</h1>
            )}
          </div>
        </div>
        <div className="score">
          <div>
            <small>PIN</small>
            {distance.toFixed(1)}m
          </div>
          <div>
            <small>PAR</small>
            {hole.par}
          </div>
          <div>
            <small>STROKES</small>
            {strokes}
          </div>
        </div>
      </header>
      <span className="launch-label" ref={angleLabel} hidden>
        <svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true">
          <path d="M2 20H21" stroke="white" opacity=".7" />
          <path
            d="M2 20H21"
            stroke="currentColor"
            strokeWidth="2"
            transform={`rotate(${-loft} 2 20)`}
          />
        </svg>
        {loft}°
      </span>
      <span className="pin-label" ref={label} hidden />
      {rules && (
        <section
          className="rules styled-scrollbar"
          role="dialog"
          aria-label="Round rules"
        >
          <small>
            {venue.toUpperCase()} · {holes.length} HOLES · PAR {coursePar}
          </small>
          <h1>How to play</h1>
          <p>
            <b>Explore.</b> Pinch or scroll to zoom in and out. Press G to walk
            with WASD, drag to look around and press G again to return to the
            ball.
          </p>
          <p>
            <b>Aim.</b> Drag left or right, or use the arrows for fine
            adjustments. Tap terrain to measure from the ball. The cyan ring
            marks your measurement only. Open the map icon to scout all the
            holes on the course map.
          </p>
          <p>
            <b>Pick a club.</b> After each shot a club is selected for the
            remaining distance. Drag up in ball view to raise the launch angle,
            or down to lower it. Raise it to clear obstacles or hit a soft chip.
            The angle resets after each shot or club change. Distances are full
            swings on level ground in calm air. Carry ends at first contact. The
            putter rolls. The wedge lands softly. The iron and driver run
            farther after landing.
          </p>
          <p>
            <b>Read the wind.</b> The arrow shows where the wind blows relative
            to your aim. It stays the same each round. Aim into it on lofted
            shots. Putts follow the slope. Aim for a soft finish. Fast putts can
            skip across the cup or kick off the rim.
          </p>
          <p>
            <b>Swing.</b> Click, tap or press Space to start. Repeat to hit. The
            meter rises and falls continuously, two seconds each way. Hit on
            either pass. Shots have a minimum of 5% power. Half power travels
            roughly a quarter of the full distance.
          </p>
          <p>
            <b>Score.</b> Lowest score wins. Lava and out of bounds cost the
            shot plus one penalty. Replay from your last spot. The mercy rule
            caps each hole at {strokeLimit} strokes, including penalties.
            {ranked
              ? "You can save and leave, then resume here before midnight UTC."
              : "Retrying a hole makes the round practice only."}
          </p>
          <button onClick={() => setRules(false)}>Back to golf</button>
        </section>
      )}
      {ready && tilting && !locked && !walking && !map && !raid && !rules && (
        <CarryDial club={club} loft={loft} />
      )}
      {!watch &&
        ready &&
        !tilting &&
        !walking &&
        reading &&
        !raid &&
        !rules && (
          <div className="finder">
            <small>
              {custom ? (
                "MARKED SPOT"
              ) : (
                <>
                  <span className="wide-only">RANGEFINDER · </span>PIN
                </>
              )}
            </small>
            <div>
              <strong>{reading.distance.toFixed(1)} m</strong> ·{" "}
              {Math.abs(reading.elevation) < 0.05
                ? "Level"
                : (reading.elevation > 0 ? "↑ " : "↓ ") +
                  Math.abs(reading.elevation).toFixed(1) +
                  " m"}
            </div>
            {!reading.lava && reading.crossing > 0 && (
              <div>Clear lava · {reading.crossing.toFixed(1)} m</div>
            )}
            {remaining !== undefined && !reading.lava && (
              <div>Then {remaining.toFixed(1)} m to pin</div>
            )}
            <div className="pick">
              {reading.lava
                ? "Lava · No landing"
                : reading.pick
                  ? "Try " + reading.pick
                  : "Lay up"}
            </div>
            <div className="wind">
              {hole.wind.length() ? (
                <>
                  <ArrowUp
                    size={16}
                    style={{ transform: "rotate(" + windAngle + "rad)" }}
                  />{" "}
                  {hole.wind.length().toFixed(1)} m/s
                </>
              ) : (
                "Calm"
              )}
            </div>
            {club !== "Putter" && (
              <div className="loft">
                <span>
                  Launch angle <strong>{loft}°</strong>
                </span>
                <small>{map ? "Tilt in ball view" : "Drag up / down"}</small>
                <div>
                  Flat carry ·{" "}
                  {adjusted
                    .find((item) => item.name === club)!
                    .carry.toFixed(1)}{" "}
                  m
                </div>
              </div>
            )}
            {custom && (
              <button disabled={locked} onClick={() => api.current?.range()}>
                Back to pin
              </button>
            )}
          </div>
        )}
      {loading && (
        <section role="status">
          {error || "Loading " + venue + "…"}
          {error && (
            <button onClick={() => window.location.reload()}>Retry</button>
          )}
        </section>
      )}
      {!session && art && (
        <Editor
          course={course}
          initialCourse={initialCourse}
          art={art}
          open={editor}
          close={() => setEditor(false)}
          play={(layout, course = layout) => {
            setFullCourse(course);
            start([], false, layout);
          }}
        />
      )}
      {art && (
        <CourseMap
          venue={venue}
          holes={options}
          edit={
            session
              ? undefined
              : () => {
                  setRaid(false);
                  setEditor(true);
                }
          }
          key={selected}
          art={art}
          current={selected}
          open={raid}
          close={() => setRaid(false)}
        />
      )}
      {session && !rules && !raid && !walking && (
        <div className="golf-exit">
          <button
            disabled={!!ranked && last && complete && !save}
            onClick={leave}
          >
            <ArrowLeft size={18} />
            <span>
              {watch
                ? "Exit replay"
                : ranked && !(last && complete)
                  ? "Save & leave"
                  : "Clubhouse"}
            </span>
          </button>
          {watch && !loading && (
            <select
              aria-label="Replay hole"
              className="practice-picker"
              value={scores.length}
              onChange={(e) => onSeek?.(Number(e.target.value))}
            >
              {holes.map((h, i) => (
                <option key={i} value={i}>
                  Replay hole {i + 1} · Par {h.par}
                </option>
              ))}
            </select>
          )}
          {watch && !loading && (
            <button onClick={() => setSharing(true)}>
              Share · Shot {currentShot + 1}
            </button>
          )}
          {storageError && (
            <span>Storage unavailable. Leaving loses progress.</span>
          )}
          {diverged && (
            <span role="alert">
              Replay differs from the recorded shot. Playback stopped.
            </span>
          )}
        </div>
      )}
      {watch && sharing && (
        <ReplayShare
          id={watch.id}
          hole={scores.length}
          shots={watch.log.holes[scores.length]}
          current={currentShot}
          close={() => setSharing(false)}
          play={(shot) => {
            setSharing(false);
            onSeek?.(scores.length, shot);
          }}
        />
      )}
      {watch && <aside>{soundToggle}</aside>}
      {!watch && !walking && !complete && !rules && !raid && !editor && (
        <aside>
          {session && (
            <button
              className="course-tools"
              aria-label="Course tools"
              aria-expanded={toolsOpen}
              onClick={() => setToolsOpen(!toolsOpen)}
            >
              {toolsOpen ? <X /> : <Menu />}
            </button>
          )}
          <div className="tool-list" onClick={() => setToolsOpen(false)}>
            {soundToggle}
            {!session && art && (
              <button
                disabled={!ready || locked}
                title="Course editor"
                onClick={() => setEditor(true)}
              >
                <Pencil />
              </button>
            )}
            {art && (
              <button
                disabled={!ready || locked}
                title="Course map"
                onClick={() => setRaid(true)}
              >
                <Map />
              </button>
            )}
            <button
              disabled={locked || loading}
              title={map ? "Ball view" : "Course view"}
              onClick={() => {
                setRaid(false);
                setMap(api.current!.toggle());
              }}
            >
              {map ? <View /> : <Binoculars />}
            </button>
            <button
              title="Reset aim"
              disabled={!ready || locked}
              onClick={() => api.current?.aim()}
            >
              <Crosshair />
            </button>
            {practice && (
              <button
                className="restart"
                title="Reset hole"
                onClick={() => start(scores, true)}
              >
                <RotateCcw size={16} />
                Reset hole
              </button>
            )}
            {!ranked && (
              <button
                className="restart"
                title="Restart round"
                disabled={loading || !fullCourse}
                onClick={resetCourse}
              >
                <RotateCcw size={16} />
                Reset course
              </button>
            )}
            <button
              disabled={!ready || locked}
              title="Round rules"
              onClick={() => setRules(true)}
            >
              <CircleHelp />
            </button>
            {abortRound}
          </div>
        </aside>
      )}
      {walking ? (
        <footer>
          <button className="return-ball" onClick={toggleWalk}>
            WASD · Shift to run · Drag to look · G to return
          </button>
        </footer>
      ) : loading || rules || raid || editor ? null : complete ? (
        <section role="status" className="styled-scrollbar">
          <Flag />
          {picker}
          <small>
            {last
              ? "ROUND COMPLETE"
              : phase === "limit"
                ? "MERCY RULE"
                : "HOLE COMPLETE"}
          </small>
          <h1>
            {last
              ? total + " strokes"
              : phase === "limit"
                ? strokes + " strokes"
                : strokes === 1
                  ? "Ace!"
                  : strokes === hole.par
                    ? "Par!"
                    : strokes === hole.par - 2
                      ? "Eagle!"
                      : strokes < hole.par
                        ? "Birdie!"
                        : "Holed out!"}
          </h1>
          {last && phase === "limit" && (
            <p>Mercy rule · {strokeLimit} strokes on this hole</p>
          )}
          <p>{feedback}</p>
          <p>{recap}</p>
          <table aria-label="Scorecard">
            <tbody>
              <tr>
                <th>Hole</th>
                {holes.map((h, i) => (
                  <th key={i} title={h.name}>
                    {options.indexOf(h) + 1}
                  </th>
                ))}
              </tr>
              <tr>
                <td>Par</td>
                {holes.map((h, i) => (
                  <td key={i}>{h.par}</td>
                ))}
              </tr>
              <tr>
                <td>Shots</td>
                {holes.map((_, i) => (
                  <td
                    key={i}
                    aria-current={i === scores.length ? "step" : undefined}
                  >
                    {card[i] ?? "·"}
                  </td>
                ))}
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={6}>
                  {total === par
                    ? "Even par"
                    : Math.abs(total - par) +
                      (total < par ? " under" : " over")}
                </td>
                <td colSpan={2}>Par {par}</td>
                <td colSpan={2}>{total}</td>
              </tr>
            </tfoot>
          </table>
          {last && !watch && !ranked && (
            <small>
              {practice
                ? "PRACTICE · UNRANKED"
                : best === null || total < best
                  ? "NEW PERSONAL BEST"
                  : "BEST · " + best + " STROKES"}
            </small>
          )}
          {ranked && last && (
            <>
              <p role="status">{save || "Posting score…"}</p>
              {save.startsWith("Could") && (
                <button
                  onClick={() => {
                    setSave("");
                    setRetry((n) => n + 1);
                  }}
                >
                  Retry submission
                </button>
              )}
            </>
          )}
          {watch && (
            <button onClick={() => setSharing(true)}>Share replay</button>
          )}
          {last && session ? (
            <button disabled={!!ranked && !save} onClick={openBoard}>
              Leaderboard
            </button>
          ) : (
            <button
              disabled={diverged}
              onClick={() =>
                watch ? onSeek?.(scores.length + 1) : start(last ? [] : card)
              }
            >
              {last ? "Play again" : "Next hole"}
            </button>
          )}
          {abortRound}
          {!ranked &&
            !watch &&
            (!last || fullCourse !== holes) &&
            fullCourse && (
              <button className="retry" onClick={resetCourse}>
                Reset course
              </button>
            )}
          {fullCourse !== defaults && (
            <button onClick={() => setEditor(true)}>Back to editor</button>
          )}
          {!ranked && !watch && (
            <button className="retry" onClick={() => start(scores, true)}>
              Retry hole · Practice
            </button>
          )}
        </section>
      ) : phase === "lost" || phase === "lava" ? (
        <div className="penalty" role="status">
          <strong>{phase === "lava" ? "Lava!" : "Out of bounds"}</strong>
          <small>+1 penalty</small>
          Returning to your last spot
        </div>
      ) : (
        <footer onPointerDown={() => setToolsOpen(false)}>
          {!ready || watch ? (
            <p aria-live="polite">{feedback}</p>
          ) : (
            <>
              <div className="bag" role="group" aria-label="Choose club">
                {adjusted.map(({ name, carry, distance: total }) => (
                  <button
                    key={name}
                    aria-label={name}
                    title={
                      name +
                      " · " +
                      carry.toFixed(1) +
                      " m carry · " +
                      total.toFixed(1) +
                      " m total on flat ground"
                    }
                    aria-pressed={club === name}
                    disabled={locked}
                    onClick={() => {
                      api.current?.setClub(name);
                    }}
                  >
                    {name}
                    <span>
                      {(carry || total).toFixed(1)} m
                      <i className="wide-only">{carry ? " carry" : " roll"}</i>
                    </span>
                  </button>
                ))}
              </div>
              {!locked && (
                <div className="fine-aim">
                  <button
                    aria-label="Aim left"
                    onClick={() => api.current?.nudge(-1)}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <button
                    aria-label="Aim right"
                    onClick={() => api.current?.nudge(1)}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>
              )}
              <Swing
                recap={recap ? feedback + " · " + recap : ""}
                key={round + ":" + club}
                onLock={(value) => {
                  if (value) sound.unlock();
                  api.current?.lock(value);
                  setLocked(value);
                }}
                onShot={(power) => {
                  setFeedback(club + " · " + power + "% power");
                  setLocked(false);
                  sound.unlock();
                  const shot = api.current?.shoot(power);
                  if (shot && ranked) {
                    const shots = (ranked.log.holes[scores.length] ??= []);
                    shots.push(shot);
                    try {
                      localStorage.setItem(
                        storageKey(ranked.round.id),
                        JSON.stringify(ranked.log),
                      );
                    } catch {
                      setStorageError(true);
                    }
                  }
                }}
              />
            </>
          )}
        </footer>
      )}
    </div>
  );
}

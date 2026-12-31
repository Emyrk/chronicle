import { Play } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { prerequisite, type Lobby } from "./lobby";
import type { Course } from "./venue";

/** Starts or resumes this course's ranked round. Guests can only sign in. */
export function PlayButton({
  lobby: { status, guest, busy, play },
  course,
}: {
  lobby: Lobby;
  course?: Course;
}) {
  const { pathname } = useLocation();
  if (guest)
    return (
      <Button size="lg" className="w-full sm:flex-1" asChild>
        <a href={"/login?from=" + pathname}>Sign in to play ranked</a>
      </Button>
    );
  if (!course) return null;
  const today = status?.courses[course.version];
  const active = today?.attempts.find((a) => a.state === "active");
  return (
    <Button
      size="lg"
      className="w-full sm:flex-1"
      disabled={
        busy ||
        !!prerequisite(course, status) ||
        !today ||
        (!active && !today.remaining)
      }
      onClick={() => play(course)}
    >
      <Play size={18} />
      {active
        ? "Resume round " + active.attempt
        : today?.remaining === 0
          ? "All rounds played"
          : "Play ranked"}
    </Button>
  );
}

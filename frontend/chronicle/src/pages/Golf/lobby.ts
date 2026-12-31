import type { Entry, Status } from "./rounds";
import type { Course } from "./venue";

/** What the clubhouse and course pages need from the round in play. */
export type Lobby = {
  status?: Status;
  guest: boolean;
  busy: boolean;
  message: string;
  /** Resume this course's active round, or start one. */
  play: (course: Course) => void;
  practice: (course: Course) => void;
  watch: (entry: Entry) => void;
  reset: () => void;
};

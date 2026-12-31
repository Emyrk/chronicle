import { Flame, Pickaxe, type LucideProps } from "lucide-react";
import type { Venue } from "./venue";

export function CourseIcon({
  course,
  ...props
}: { course: Venue } & LucideProps) {
  const Icon = course.key === "deadmines" ? Pickaxe : Flame;
  return <Icon aria-hidden="true" {...props} />;
}

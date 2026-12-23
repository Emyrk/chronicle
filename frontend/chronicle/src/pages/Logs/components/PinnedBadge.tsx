import { Pin } from "lucide-react";

export function PinnedBadge() {
  return (
    <span
      className="inline-flex w-fit items-center gap-1 whitespace-nowrap rounded-full bg-primary/15 px-2 py-0.5 text-xs font-medium text-primary"
      title="An administrator must unpin this upload before it can be deleted."
    >
      <Pin className="size-3" />
      Pinned by admin
    </span>
  );
}

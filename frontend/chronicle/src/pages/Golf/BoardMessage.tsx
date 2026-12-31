import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";

/** What a leaderboard shows in place of its table. */
export function BoardMessage({
  error,
  retry,
  title,
  children,
}: {
  error?: string;
  retry: () => void;
  title: string;
  children?: string;
}) {
  if (error)
    return (
      <p role="alert" className="border-t px-6 py-4 text-sm">
        {error}{" "}
        <Button variant="link" size="sm" onClick={retry}>
          Refresh
        </Button>
      </p>
    );
  return (
    <div className="golf-empty border-t px-6 py-10 text-center">
      <Flag
        size={32}
        strokeWidth={1.5}
        className="mx-auto text-amber-400"
        aria-hidden="true"
      />
      <p className="mt-3 font-wow text-xl">{title}</p>
      {children && (
        <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
          {children}
        </p>
      )}
    </div>
  );
}

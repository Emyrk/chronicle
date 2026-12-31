import { useRef, useState, type ReactElement } from "react";
import { AlertDialog } from "radix-ui";
import { Button } from "@/components/ui/button";
import { request, storageKey, type Attempt } from "./rounds";

export function AbortRound({
  round,
  onAborted,
  children,
}: {
  round: Attempt;
  onAborted: () => void;
  children: ReactElement;
}) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);

  async function abort() {
    if (sending.current) return;
    sending.current = true;
    setPending(true);
    setFailed(false);
    try {
      await request("rounds/" + round.id + "/abort", true);
    } catch {
      sending.current = false;
      setPending(false);
      setFailed(true);
      return;
    }
    try {
      localStorage.removeItem(storageKey(round.id));
    } catch {
      // Storage may be disabled. The server has already ended the round.
    }
    onAborted();
  }

  return (
    <AlertDialog.Root
      open={open}
      onOpenChange={(value) => {
        if (sending.current) return;
        setFailed(false);
        setOpen(value);
      }}
    >
      <AlertDialog.Trigger asChild>{children}</AlertDialog.Trigger>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-[110] bg-black/70" />
        <AlertDialog.Content
          className="styled-scrollbar fixed left-1/2 top-1/2 z-[111] max-h-[94dvh] w-[min(92vw,26rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border bg-card p-5 text-card-foreground shadow-xl"
          onKeyDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <AlertDialog.Title className="font-wow text-2xl">
            Abort ranked round {round.attempt}?
          </AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-sm leading-relaxed text-muted-foreground">
            This round still counts toward your three daily attempts on this
            course. You can’t resume it or post a score after you abort.
          </AlertDialog.Description>
          {failed && (
            <p role="alert" className="mt-3 text-sm text-destructive">
              Couldn’t confirm the abort. Your local progress is intact. Check
              your connection and try again.
            </p>
          )}
          <div className="mt-5 flex justify-end gap-3">
            <AlertDialog.Cancel asChild>
              <Button variant="outline" className="min-h-11" disabled={pending}>
                Cancel
              </Button>
            </AlertDialog.Cancel>
            <Button
              variant="destructive"
              className="min-h-11"
              aria-disabled={pending}
              onClick={abort}
            >
              {pending ? "Aborting…" : "Abort round"}
            </Button>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}

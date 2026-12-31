import { useState } from "react";
import { Dialog } from "radix-ui";
import { Button } from "@/components/ui/button";
import { replayPath, type Shot } from "./rounds";

export function ReplayShare({
  id,
  hole,
  shots,
  current,
  close,
  play,
}: {
  id: string;
  hole: number;
  shots: Shot[];
  current: number;
  close: () => void;
  play: (shot: number) => void;
}) {
  const [shot, setShot] = useState(current);
  const [copied, setCopied] = useState("");
  const [fallback, setFallback] = useState("");
  async function copy(label: string, path: string) {
    const link = location.origin + path;
    setFallback("");
    setCopied("");
    try {
      await navigator.clipboard.writeText(link);
      setCopied(label + " link copied");
    } catch {
      setFallback(link);
    }
  }
  return (
    <Dialog.Root open onOpenChange={close}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[110] bg-black/70" />
        <Dialog.Content className="styled-scrollbar fixed left-1/2 top-1/2 z-[111] grid max-h-[90dvh] w-[min(92vw,24rem)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-y-auto rounded-xl border bg-card p-5 text-card-foreground shadow-xl">
          <Dialog.Title className="font-wow text-2xl">
            Share replay · Hole {hole + 1}
          </Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground">
            Friends must sign in to watch. Shot numbers exclude penalty strokes.
          </Dialog.Description>
          <div className="grid grid-cols-2 gap-2">
            <Button
              variant="outline"
              onClick={() => copy("Round", replayPath(id))}
            >
              Copy round
            </Button>
            <Button
              variant="outline"
              onClick={() => copy("Hole", replayPath(id, hole + 1))}
            >
              Copy hole
            </Button>
          </div>
          <select
            className="h-11 w-full min-w-0 rounded-md border bg-background px-2 text-sm"
            aria-label="Choose shot"
            value={shot}
            onChange={(e) => {
              setShot(Number(e.target.value));
              setCopied("");
              setFallback("");
            }}
          >
            {shots.map((s, i) => (
              <option key={i} value={i}>
                Shot {i + 1} · {s.club} · {s.power}% ·{" "}
                {s.result === "ready" ? s.loft + "°" : s.result}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => play(shot)}>
              Play shot {shot + 1}
            </Button>
            <Button
              onClick={() => copy("Shot", replayPath(id, hole + 1, shot + 1))}
            >
              Copy shot {shot + 1}
            </Button>
          </div>
          <div role="status" className="text-center text-sm">
            {copied}
            {fallback && (
              <label>
                Copy this link
                <input
                  className="w-full"
                  readOnly
                  value={fallback}
                  onFocus={(e) => e.target.select()}
                />
              </label>
            )}
          </div>
          <Dialog.Close asChild>
            <Button variant="ghost">Close</Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

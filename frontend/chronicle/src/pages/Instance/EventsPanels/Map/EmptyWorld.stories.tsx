import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { emptyWorldFixture } from "./fixtures/emptyWorldFixture";
import { loadMapFixture } from "./fixtures/mapFixture";
import { useMapScene } from "./useMapScene";
import MapView3D from "./MapView3D";

function Replay({ normalized }: { normalized: boolean }) {
  const [loaded] = useState(() => {
    const loaded = loadMapFixture(emptyWorldFixture);
    if (normalized) {
      loaded.props.context.instance.positionCoordinateSpace = "ui-map-normalized";
      for (const encounter of loaded.props.result.encounters.values()) {
        for (const positions of encounter.positionsByUnit.values()) {
          for (const sample of positions) { sample.x /= 1000; sample.y /= 1000; }
        }
      }
    }
    return loaded;
  });
  const [elapsedMs, setElapsedMs] = useState(0);
  const scene = useMapScene(loaded.props, { preview: { elapsedMs, playing: false } });
  if (scene.status !== "ready") return <p>{scene.title}: {scene.detail}</p>;
  return <div className="space-y-2" style={{ width: 800 }}>
    <p>Map unavailable · showing position-only replay</p>
    <p>Flat map{normalized ? " · relative positions, yard scale unavailable" : ""}</p>
    <div style={{ height: 520 }}>
      <MapView3D ground={scene.ground} markers={scene.markers} projectSample={scene.projectSample}
        worldCoordinates={!normalized} cursorMs={scene.cursorMs} playing={false} playbackSpeed={1}
        view={{ viewport: scene.autoFit!, key: "empty-world" }} topDownKey={1}
        onUnavailable={() => console.warn("WebGL unavailable")} />
    </div>
    <input aria-label="Replay time" type="range" min={0} max={9999} value={elapsedMs}
      onChange={event => setElapsedMs(Number(event.target.value))} className="w-full" />
  </div>;
}

function EmptyWorldStory({ normalized }: { normalized: boolean }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={client}><Replay normalized={normalized} /></QueryClientProvider>;
}

const meta = {
  title: "Instance/Map/EmptyWorld", component: EmptyWorldStory,
  parameters: { layout: "centered" }, args: { normalized: false },
} satisfies Meta<typeof EmptyWorldStory>;
export default meta;
type Story = StoryObj<typeof meta>;
export const WorldSpace: Story = {};
export const Normalized: Story = { args: { normalized: true } };

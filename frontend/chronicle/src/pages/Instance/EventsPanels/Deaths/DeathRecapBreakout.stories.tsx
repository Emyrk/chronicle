import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { TooltipProvider } from "@/components/ui/Tooltip/tooltip";
import type { IncomingEventsWindow } from "../IncomingEvents/incomingEventsTimeline";
import { DeathRecapBreakout } from "./DeathRecapBreakout";
import { FloatingIncomingEventsBreakout } from "../IncomingEvents/FloatingIncomingEventsBreakout";
import type { DeathEvent } from "./deaths.processor";
import { BLAZEWING_DEATH_ABSOLUTE, BLAZEWING_DEATH_OFFSET, BLAZEWING_RECAP } from "./deathLogDemoData";

const death: DeathEvent = {
  dateMilli: BLAZEWING_DEATH_ABSOLUTE,
  offsetMilli: BLAZEWING_DEATH_OFFSET,
  eventIndex: 13,
  playerID: "guid-Blazewing",
  playerName: "Blazewing",
  className: "Mage",
  killerID: "guid-Ragnaros",
  killerName: "Ragnaros",
  encounterID: "ragnaros",
  attribution: { sourceName: "Lava Burst", amount: 5_200, school: 4, hitType: 0 },
  recap: BLAZEWING_RECAP,
  outgoingRecap: [],
};

function Harness() {
  const [window, setWindow] = useState<IncomingEventsWindow>(10);
  return (
    <TooltipProvider>
      <FloatingIncomingEventsBreakout
        initialPosition={{ x: 24, y: 24 }}
        onClose={() => {}}
        className="w-[min(1240px,96vw)]"
        defaultBodyHeight={460}
      >
        <DeathRecapBreakout
          death={death}
          instance={{ players: {}, realm: "" } as never}
          window={window}
          onWindowChange={setWindow}
          onClose={() => {}}
        />
      </FloatingIncomingEventsBreakout>
    </TooltipProvider>
  );
}

const meta: Meta<typeof Harness> = {
  title: "Panels/Deaths/DeathRecapBreakout",
  component: Harness,
  parameters: { layout: "fullscreen" },
};
export default meta;

export const Default: StoryObj<typeof Harness> = {};

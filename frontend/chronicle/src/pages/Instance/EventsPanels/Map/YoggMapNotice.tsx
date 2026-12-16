import { YOGG_CALIBRATION_ID } from "./yoggPositionExclusions";

/** Missing lower-realm telemetry is not a trajectory on the arena floor. */
export function YoggMapNotice({ active, calibrationId }: { active: boolean; calibrationId?: string }) {
  if (!active || calibrationId !== YOGG_CALIBRATION_ID) return null;
  return (
    <div role="note" className="shrink-0 border-t border-amber-400/30 bg-amber-950/90 px-3 py-2 text-xs text-amber-50">
      <strong>Missing illusion-room positions.</strong>{" "}
      Yogg-Saron’s map shows the upper arena. Players are hidden across logged Illusion Room visits,
      from their last measured position before entry until their first measured position after exit.
      Movement and trails are not drawn across these gaps. Units without supported floor geometry remain hidden.
    </div>
  );
}

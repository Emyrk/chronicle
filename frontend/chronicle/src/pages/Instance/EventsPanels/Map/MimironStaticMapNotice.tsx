/** This disclosure is independent of the dismissible hostile-telemetry warning. */
export function MimironStaticMapNotice({ active, calibrationId }: { active: boolean; calibrationId?: string }) {
  if (!active || calibrationId !== "chromie-ulduar-mimiron-static-opened-v1") return null;
  return (
    <div role="note" className="shrink-0 border-t border-amber-400/30 bg-amber-950/90 px-3 py-2 text-xs text-amber-50">
      <strong>Static map approximation.</strong>{" "}
      Mimiron’s elevator is shown in a fixed Opened pose; elevator phase changes are not replayed.
      Units without supported floor geometry remain hidden.
    </div>
  );
}

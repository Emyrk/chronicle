import { reparseSearch } from "./searchApi";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { useAuthorizationCheck } from "@/api/queries";
import type { InstanceSearchQuery } from "@/api/typesGenerated";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** query must be the submitted search, never the editor's draft or loaded rows. */
export function ReparseSearchButton({ query }: { query: InstanceSearchQuery }) {
  const { isAuthenticated } = useAuth();
  const { data: permissions } = useAuthorizationCheck({ adminLogs: "chronicle:chronicle#admin_logs" }, { enabled: isAuthenticated });
  const [confirmedQuery, setConfirmedQuery] = useState<InstanceSearchQuery | null>(null);
  const reparse = useMutation({ mutationFn: reparseSearch });

  if (!isAuthenticated || !permissions?.adminLogs) return null;
  return (
    <div className="space-y-2">
      <Button variant="outline" size="sm" disabled={reparse.isPending} onClick={() => setConfirmedQuery(query)}>
        {reparse.isPending ? "Collecting matches and queuing reparses…" : "Reparse all logs"}
      </Button>
      <Dialog open={confirmedQuery !== null} onOpenChange={(open) => { if (!open) setConfirmedQuery(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reparse all matching logs?</DialogTitle>
            <DialogDescription>
              This reruns the submitted search across every page, including results you have not loaded.
              Each matching upload is queued once. The entire upload is reparsed, including runs that do not match the search.
              Unsaved filter edits are not included. If collecting matches fails, no logs are queued.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmedQuery(null)}>Cancel</Button>
            <Button onClick={() => {
              if (confirmedQuery) reparse.mutate(confirmedQuery);
              setConfirmedQuery(null);
            }}>Reparse all logs</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {reparse.error && <p role="alert" className="text-sm text-destructive">{reparse.error.message}</p>}
      {reparse.data && (
        <div role="status" className="text-sm">
          <p>{reparse.data.enqueued} of {reparse.data.requested} matching uploads queued. {reparse.data.failed.length} failed.</p>
          {reparse.data.failed.length > 0 && (
            <ul className="max-h-48 overflow-y-auto styled-scrollbar">
              {reparse.data.failed.map((failure) => <li key={failure.log_group_id}>{failure.log_group_id}: {failure.detail}</li>)}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

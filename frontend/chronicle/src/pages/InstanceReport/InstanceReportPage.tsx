import { useEffect, useMemo } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { useInstance, useSiteConfig } from "@/api/queries";
import { DatasetProvider } from "@/hooks/useDatasetId";
import { InstanceEventsProvider } from "@/hooks/instanceEvents";
import { transformToInstance } from "../Instance/transformInstance";
import { useTenantGate } from "../Instance/TenantGate";
import { instancePath } from "../Instance/instanceRoute";
import { ReportWorkspace } from "./ReportWorkspace";

/** A standalone report experience. Never mounts the panel workspace or layout providers. */
export function InstanceReportPage() {
  const { instanceId = "" } = useParams<{ instanceId: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const metadata = useInstance(instanceId, { enabled: !!instanceId });
  const site = useSiteConfig();
  const instance = useMemo(() => metadata.data ? transformToInstance(metadata.data) : null, [metadata.data]);
  const tenant = useTenantGate(instance, { view: "report", search: location.search });

  useEffect(() => {
    if (instance?.slug && instanceId !== instance.slug) {
      navigate({ pathname: instancePath(instance.slug, "report"), search: location.search, hash: location.hash }, { replace: true });
    }
  }, [instance?.slug, instanceId, location.search, location.hash, navigate]);

  if (metadata.isLoading || site.isLoading) {
    return <div role="status" className="flex min-h-80 items-center justify-center gap-3 text-muted-foreground"><Loader2 className="size-5 animate-spin" />Loading report…</div>;
  }
  if (metadata.error || site.error || !instance) {
    return (
      <section className="mx-auto max-w-3xl px-6 py-16" aria-labelledby="report-error-title">
        <h1 id="report-error-title" className="text-xl font-semibold">Unable to load this report</h1>
        <p role="alert" className="my-4 text-muted-foreground">{metadata.error?.message || site.error?.message || "This instance could not be found."}</p>
        <button type="button" className="mr-4 underline underline-offset-4" onClick={() => { void metadata.refetch(); void site.refetch(); }}>Try again</button>
        <Link to="/logs" className="underline underline-offset-4">Back to logs</Link>
      </section>
    );
  }
  if (tenant.blocked) return <div className="p-6">{tenant.blocked}</div>;

  return (
    <DatasetProvider datasetId={instance.datasetId} iconBaseUrl={instance.iconBaseUrl}>
      <div className="mx-auto max-w-[1600px] px-3 py-4 sm:px-6">
        {tenant.banner && <div className="mb-3">{tenant.banner}</div>}
        <InstanceEventsProvider key={instance.id} instanceId={instance.id}>
          <ReportWorkspace instance={instance} />
        </InstanceEventsProvider>
      </div>
    </DatasetProvider>
  );
}

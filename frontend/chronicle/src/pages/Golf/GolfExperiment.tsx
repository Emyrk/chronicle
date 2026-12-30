import { lazy } from "react";
import { Navigate } from "react-router-dom";
import { useAuthorizationCheck } from "@/api/queries";
import { RouteLoadingFallback } from "@/components/Layout/RouteLoadingFallback";

const Golf = lazy(() => import("./Golf").then(({ Golf }) => ({ default: Golf })));

export default function GolfExperiment() {
  const { data, isPending } = useAuthorizationCheck(
    { admin: "chronicle:chronicle#admin_users" },
    { enabled: !import.meta.env.DEV },
  );
  if (import.meta.env.DEV) return <Golf />;
  if (isPending) return <RouteLoadingFallback />;
  return data?.admin === true ? <Golf /> : <Navigate to="/" replace />;
}

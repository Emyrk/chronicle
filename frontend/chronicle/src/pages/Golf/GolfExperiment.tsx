import { lazy, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuthorizationCheck } from "@/api/queries";
import { RouteLoadingFallback } from "@/components/Layout/RouteLoadingFallback";
import { experiment } from "./venue";

const Golf = lazy(() => import("./Golf").then(({ Golf }) => ({ default: Golf })));

export default function GolfExperiment() {
  const { data, isPending } = useAuthorizationCheck(
    { editGolf: "chronicle:chronicle#edit_golf" },
    { enabled: !import.meta.env.DEV },
  );
  const { search } = useLocation();
  const [setup] = useState(() => experiment(search));
  if (import.meta.env.DEV) return <Golf {...setup} />;
  if (isPending) return <RouteLoadingFallback />;
  return data?.editGolf === true ? <Golf {...setup} /> : <Navigate to="/" replace />;
}

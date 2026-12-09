import type { ReportMetric } from "./reportState";
import type { DeathsSummaryResult } from "../Instance/EventsPanels/Deaths/deathsSummary.processor";

export type ReportAmountMetric = Exclude<ReportMetric, "summary" | "deaths">;
export interface ReportRow {
  id: string;
  name: string;
  amount: number;
  hits?: number;
  crits?: number;
  misses?: number;
  overheal?: number;
  spellId?: number;
  className?: string;
}
export interface ReportFilters {
  actorGuid?: string | null;
  ability?: string | null;
  /** Recipient for outgoing metrics; attacker for damage taken. */
  targetGuid?: string | null;
}
export interface ReportInputs extends ReportFilters {
  reportMetric?: ReportMetric;
  binMs?: number;
}
export interface ReportSeries {
  id: string;
  name: string;
  /** Amounts, not rates. Empty bins are omitted. Offset includes encounter gaps. */
  points: Array<{ offsetMs: number; amount: number }>;
}
export interface ReportCell {
  actor: ReportRow;
  ability: string;
  target: ReportRow;
  stats: ReportRow;
  bins: Map<number, number>;
}
export interface InstanceReportResult {
  /** Sparse cube, keyed by JSON [actor ID, ability key, counterparty ID]. */
  metrics: Record<ReportAmountMetric, Map<string, ReportCell>>;
  deaths: DeathsSummaryResult;
  binMs: number;
  filters: ReportFilters;
}

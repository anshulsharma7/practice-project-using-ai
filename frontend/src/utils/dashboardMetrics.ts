import type { StatusCounts } from "../hooks/useTicketStatusCounts";
import type { TicketStats, TicketStatus } from "../types";

export interface DashboardKpis {
  total: number;
  openWorkload: number;
  resolved: number;
  /** Share of tickets that are Resolved or Closed, 0–100. */
  resolutionRate: number;
  highPriorityOpen: number;
  /** Tickets created per month, oldest first (last 8 months with data). */
  createdTrend: number[];
  /** Open + In Progress tickets per creation month, oldest first. */
  workloadTrend: number[];
}

const ACTIVE: TicketStatus[] = ["Open", "In Progress"];
const DONE: TicketStatus[] = ["Resolved", "Closed"];
const TREND_POINTS = 8;

export function computeKpis(
  counts: StatusCounts | undefined,
  stats: TicketStats | undefined,
): DashboardKpis {
  const get = (status: TicketStatus) => counts?.[status] ?? 0;
  const total = counts ? Object.values(counts).reduce((sum, n) => sum + n, 0) : 0;
  const openWorkload = ACTIVE.reduce((sum, s) => sum + get(s), 0);
  const resolved = DONE.reduce((sum, s) => sum + get(s), 0);

  const highPriorityOpen = (stats?.by_status_priority ?? [])
    .filter((cell) => cell.priority === "high" && ACTIVE.includes(cell.status))
    .reduce((sum, cell) => sum + cell.count, 0);

  const createdTrend = (stats?.created_by_month ?? [])
    .slice(-TREND_POINTS)
    .map((row) => row.count);

  const workloadByMonth = new Map<string, number>();
  for (const row of stats?.status_by_month ?? []) {
    if (ACTIVE.includes(row.status)) {
      workloadByMonth.set(row.month, (workloadByMonth.get(row.month) ?? 0) + row.count);
    }
  }
  const workloadTrend = [...workloadByMonth.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-TREND_POINTS)
    .map(([, n]) => n);

  return {
    total,
    openWorkload,
    resolved,
    resolutionRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
    highPriorityOpen,
    createdTrend,
    workloadTrend,
  };
}

export function greeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** Whole days between an ISO date and now (never negative). */
export function daysOpen(createdAt: string, now: Date = new Date()): number {
  return Math.max(
    0,
    Math.floor((now.getTime() - new Date(createdAt).getTime()) / 86_400_000),
  );
}

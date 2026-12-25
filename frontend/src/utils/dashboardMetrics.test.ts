import { describe, expect, it } from "vitest";

import type { TicketStats } from "../types";
import { computeKpis, daysOpen, greeting } from "./dashboardMetrics";

const counts = { Open: 30, "In Progress": 40, Resolved: 18, Closed: 20, Cancelled: 10 };

const stats: TicketStats = {
  by_status: counts,
  by_priority: { low: 40, medium: 50, high: 28 },
  by_status_priority: [
    { status: "Open", priority: "high", count: 5 },
    { status: "In Progress", priority: "high", count: 7 },
    { status: "Closed", priority: "high", count: 9 },
  ],
  created_by_month: [
    { month: "2026-10", count: 10 },
    { month: "2026-11", count: 20 },
    { month: "2026-12", count: 15 },
  ],
  status_by_month: [
    { month: "2026-11", status: "Open", count: 4 },
    { month: "2026-11", status: "In Progress", count: 6 },
    { month: "2026-12", status: "Open", count: 8 },
    { month: "2026-12", status: "Closed", count: 3 },
  ],
};

describe("computeKpis", () => {
  it("derives workload, resolution rate, high priority and trends", () => {
    const kpis = computeKpis(counts, stats);
    expect(kpis.total).toBe(118);
    expect(kpis.openWorkload).toBe(70);
    expect(kpis.resolved).toBe(38);
    expect(kpis.resolutionRate).toBe(32);
    expect(kpis.highPriorityOpen).toBe(12); // closed high-priority tickets excluded
    expect(kpis.createdTrend).toEqual([10, 20, 15]);
    expect(kpis.workloadTrend).toEqual([10, 8]);
  });

  it("is safe before data loads", () => {
    expect(computeKpis(undefined, undefined)).toMatchObject({
      total: 0,
      resolutionRate: 0,
      createdTrend: [],
    });
  });
});

describe("greeting and daysOpen", () => {
  it("greets by time of day", () => {
    expect(greeting(new Date(2026, 0, 1, 9))).toBe("Good morning");
    expect(greeting(new Date(2026, 0, 1, 14))).toBe("Good afternoon");
    expect(greeting(new Date(2026, 0, 1, 20))).toBe("Good evening");
  });

  it("counts whole days and never goes negative", () => {
    const now = new Date("2026-12-25T12:00:00Z");
    expect(daysOpen("2026-12-20T12:00:00Z", now)).toBe(5);
    expect(daysOpen("2026-12-26T12:00:00Z", now)).toBe(0);
  });
});

import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { useCountUp } from "../../hooks/useCountUp";
import { palette } from "../../theme/palette";
import type { TicketStats } from "../../types";
import { PRIORITIES, TICKET_STATUSES } from "../../utils/constants";
import { STATUS_STYLE } from "../../utils/statusStyles";

const AXIS = {
  tick: { fill: palette.muted, fontSize: 12 },
  axisLine: false,
  tickLine: false,
} as const;

const LEGEND = {
  iconType: "circle" as const,
  iconSize: 8,
  wrapperStyle: { fontSize: 12, paddingTop: 10 },
  formatter: (value: string) => (
    <span style={{ color: palette.muted, marginRight: 8 }}>{value}</span>
  ),
};

/** Friendly tooltip: white card, soft shadow, coloured dots. */
const TOOLTIP = {
  cursor: { fill: "rgba(59, 91, 253, 0.06)" },
  contentStyle: {
    border: "none",
    borderRadius: 14,
    boxShadow: "0 12px 30px rgba(27, 31, 59, 0.14)",
    fontSize: 12,
    padding: "10px 12px",
  },
  labelStyle: { fontWeight: 700, color: palette.ink, marginBottom: 4 },
} as const;

function formatPeriod(month: string): string {
  const [year, m] = month.split("-");
  if (!m || m.startsWith("Q")) return month;
  return new Date(Number(year), Number(m) - 1, 1).toLocaleDateString([], {
    month: "short",
    year: "2-digit",
  });
}

function ChartSkeleton({ height }: { height: number }) {
  return <Skeleton variant="rounded" height={height} sx={{ borderRadius: "16px" }} />;
}

/** Tickets created per month as a smooth gradient area. */
export function VolumeChart({
  stats,
  loading,
}: {
  stats?: TicketStats;
  loading: boolean;
}) {
  const data = useMemo(
    () =>
      (stats?.created_by_month ?? []).map((row) => ({
        period: formatPeriod(row.month),
        created: row.count,
      })),
    [stats],
  );
  if (loading) return <ChartSkeleton height={260} />;
  return (
    <Box sx={{ height: "100%", minHeight: 260 }}>
      <ResponsiveContainer width="100%" height="100%" minHeight={260}>
        <AreaChart data={data} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
          <defs>
            <linearGradient id="volumeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={palette.brand} stopOpacity={0.35} />
              <stop offset="100%" stopColor="#7B5CFA" stopOpacity={0.02} />
            </linearGradient>
            <linearGradient id="volumeStroke" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={palette.brand} />
              <stop offset="100%" stopColor="#7B5CFA" />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={palette.line} />
          <XAxis dataKey="period" {...AXIS} minTickGap={24} />
          <YAxis allowDecimals={false} {...AXIS} width={40} />
          <Tooltip {...TOOLTIP} />
          <Area
            type="monotone"
            dataKey="created"
            name="New tickets"
            stroke="url(#volumeStroke)"
            strokeWidth={3}
            fill="url(#volumeFill)"
            activeDot={{ r: 6, stroke: "#fff", strokeWidth: 3, fill: palette.brand }}
            animationDuration={1200}
          />
        </AreaChart>
      </ResponsiveContainer>
    </Box>
  );
}

/** Current status share as a donut with the total in the middle. */
export function StatusDonut({
  stats,
  loading,
  onSelect,
}: {
  stats?: TicketStats;
  loading: boolean;
  onSelect?: (status: (typeof TICKET_STATUSES)[number]) => void;
}) {
  const [active, setActive] = useState<number | null>(null);
  const data = useMemo(
    () =>
      TICKET_STATUSES.map((status) => ({
        status,
        value: stats?.by_status[status] ?? 0,
      })).filter((d) => d.value > 0),
    [stats],
  );
  const total = data.reduce((sum, d) => sum + d.value, 0);
  const shownTotal = useCountUp(loading ? 0 : total);
  const focus = active != null ? data[active] : null;

  if (loading) return <ChartSkeleton height={260} />;
  return (
    <Box sx={{ height: 260, position: "relative" }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            dataKey="value"
            nameKey="status"
            innerRadius="64%"
            outerRadius="92%"
            paddingAngle={3}
            cornerRadius={8}
            stroke="none"
            animationDuration={1100}
            onMouseEnter={(_, index) => setActive(index)}
            onMouseLeave={() => setActive(null)}
            onClick={(entry) => onSelect?.(entry.status)}
            style={{ cursor: onSelect ? "pointer" : "default" }}
          >
            {data.map((d, index) => (
              <Cell
                key={d.status}
                fill={STATUS_STYLE[d.status].accent}
                opacity={active == null || active === index ? 1 : 0.35}
              />
            ))}
          </Pie>
        </PieChart>
      </ResponsiveContainer>
      <Box
        sx={{
          position: "absolute",
          inset: 0,
          display: "grid",
          placeItems: "center",
          pointerEvents: "none",
          textAlign: "center",
        }}
      >
        <Box>
          <Typography
            sx={{
              fontSize: "2rem",
              fontWeight: 800,
              lineHeight: 1,
              letterSpacing: "-0.03em",
              color: focus ? STATUS_STYLE[focus.status].accent : palette.ink,
            }}
          >
            {focus ? focus.value : shownTotal}
          </Typography>
          <Typography variant="caption" sx={{ color: palette.muted, fontWeight: 600 }}>
            {focus
              ? `${focus.status}, ${Math.round((focus.value / total) * 100)}%`
              : "tickets"}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}

/** Priority × status as rounded stacked bars. */
export function PriorityStatusChart({
  stats,
  loading,
}: {
  stats?: TicketStats;
  loading: boolean;
}) {
  const data = useMemo(() => {
    if (!stats) return [];
    return PRIORITIES.map((priority) => {
      const row: Record<string, string | number> = {
        priority: priority.charAt(0).toUpperCase() + priority.slice(1),
      };
      for (const status of TICKET_STATUSES) {
        row[status] =
          stats.by_status_priority.find(
            (c) => c.priority === priority && c.status === status,
          )?.count ?? 0;
      }
      return row;
    });
  }, [stats]);

  if (loading) return <ChartSkeleton height={280} />;
  return (
    <Box sx={{ height: "100%", minHeight: 280 }}>
      <ResponsiveContainer width="100%" height="100%" minHeight={280}>
        <BarChart
          data={data}
          margin={{ top: 10, right: 8, left: -12, bottom: 0 }}
          barSize={44}
        >
          <CartesianGrid vertical={false} stroke={palette.line} />
          <XAxis dataKey="priority" {...AXIS} />
          <YAxis allowDecimals={false} {...AXIS} width={40} />
          <Tooltip {...TOOLTIP} />
          <Legend {...LEGEND} />
          {TICKET_STATUSES.map((status, index) => (
            <Bar
              key={status}
              dataKey={status}
              stackId="status"
              fill={STATUS_STYLE[status].accent}
              radius={
                index === TICKET_STATUSES.length - 1 ? [10, 10, 0, 0] : [0, 0, 0, 0]
              }
              animationDuration={900}
              animationBegin={index * 90}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </Box>
  );
}

/** Legend rows for the donut: status, count and share. */
export function StatusLegend({
  stats,
  onSelect,
}: {
  stats?: TicketStats;
  onSelect?: (status: (typeof TICKET_STATUSES)[number]) => void;
}) {
  const rows = TICKET_STATUSES.map((status) => ({
    status,
    value: stats?.by_status[status] ?? 0,
  }));
  const total = rows.reduce((sum, r) => sum + r.value, 0) || 1;
  return (
    <Box sx={{ display: "grid", gap: 0.25, mt: 1.5 }}>
      {rows.map((r) => (
        <Box
          key={r.status}
          component="button"
          type="button"
          onClick={() => onSelect?.(r.status)}
          aria-label={`${r.status}: ${r.value} tickets`}
          sx={{
            all: "unset",
            boxSizing: "border-box",
            cursor: onSelect ? "pointer" : "default",
            display: "grid",
            gridTemplateColumns: "10px 1fr auto auto",
            gap: 1,
            alignItems: "center",
            px: 1,
            py: 0.6,
            borderRadius: "10px",
            transition: "background-color 150ms",
            "&:hover": { bgcolor: STATUS_STYLE[r.status].tint },
            "&:focus-visible": { outline: `2px solid ${palette.brand}` },
          }}
        >
          <Box
            sx={{
              width: 10,
              height: 10,
              borderRadius: "3px",
              bgcolor: STATUS_STYLE[r.status].accent,
            }}
          />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {r.status}
          </Typography>
          <Typography
            variant="body2"
            sx={{ fontVariantNumeric: "tabular-nums", fontWeight: 700 }}
          >
            {r.value}
          </Typography>
          <Typography
            variant="caption"
            sx={{
              color: palette.muted,
              width: 36,
              textAlign: "right",
              fontVariantNumeric: "tabular-nums",
            }}
          >
            {Math.round((r.value / total) * 100)}%
          </Typography>
        </Box>
      ))}
    </Box>
  );
}

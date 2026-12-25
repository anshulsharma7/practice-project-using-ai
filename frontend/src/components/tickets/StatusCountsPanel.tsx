import Box from "@mui/material/Box";
import Paper from "@mui/material/Paper";
import Skeleton from "@mui/material/Skeleton";
import Stack from "@mui/material/Stack";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import AutorenewOutlinedIcon from "@mui/icons-material/AutorenewOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import ConfirmationNumberOutlinedIcon from "@mui/icons-material/ConfirmationNumberOutlined";
import DoNotDisturbOnOutlinedIcon from "@mui/icons-material/DoNotDisturbOnOutlined";
import InboxOutlinedIcon from "@mui/icons-material/InboxOutlined";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import type { ReactNode } from "react";

import { useCountUp } from "../../hooks/useCountUp";
import type { StatusCounts } from "../../hooks/useTicketStatusCounts";
import { ease, keyframes, noMotion } from "../../theme/motion";
import { palette } from "../../theme/palette";
import type { TicketStatus } from "../../types";
import { TICKET_STATUSES, type DateRangePreset } from "../../utils/constants";
import { ALL_COUNT_STYLE, STATUS_STYLE } from "../../utils/statusStyles";
import { DateRangeSelect } from "./DateRangeSelect";

interface StatusCountsPanelProps {
  counts?: StatusCounts;
  loading?: boolean;
  selectedStatus?: TicketStatus | "" | null;
  /** Called with a status, or "" for the All count. */
  onSelectStatus?: (status: TicketStatus | "") => void;
  dateRange: DateRangePreset;
  onDateRangeChange: (next: DateRangePreset) => void;
  /** Dashboard = horizontal strip; sidebar = narrow column. */
  variant?: "dashboard" | "sidebar";
  showDateRange?: boolean;
}

interface CountCellProps {
  label: string;
  /** Accessible name; defaults to the visible label. */
  name?: string;
  count: number;
  share: number | null;
  color: string;
  tint: string;
  loading: boolean;
  selected: boolean;
  onClick?: () => void;
  /** Position in the row, for the staggered entrance. */
  index?: number;
}

const STATUS_ICON: Record<string, ReactNode> = {
  All: <ConfirmationNumberOutlinedIcon />,
  Open: <InboxOutlinedIcon />,
  "In Progress": <AutorenewOutlinedIcon />,
  Resolved: <CheckCircleOutlineIcon />,
  Closed: <LockOutlinedIcon />,
  Cancelled: <DoNotDisturbOnOutlinedIcon />,
};

function CountCell({
  label,
  name,
  count,
  share,
  color,
  tint,
  loading,
  selected,
  onClick,
  index = 0,
}: CountCellProps) {
  const shown = useCountUp(loading ? 0 : count);
  return (
    <Box
      component={onClick ? "button" : "div"}
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-pressed={onClick ? selected : undefined}
      aria-label={`${name ?? label}: ${count} tickets`}
      sx={{
        display: "block",
        width: "100%",
        textAlign: "left",
        font: "inherit",
        color: "text.primary",
        border: 0,
        borderRadius: "18px",
        p: 1.75,
        cursor: onClick ? "pointer" : "default",
        bgcolor: tint,
        boxShadow: selected ? `0 0 0 2px ${color}, ${palette.shadow}` : "none",
        transition: `transform 300ms ${ease.spring}, box-shadow 200ms`,
        "@keyframes tileIn": keyframes.fadeUp,
        animation: `tileIn 500ms ${ease.out} ${index * 70}ms both`,
        "&:hover": onClick
          ? {
              transform: "translateY(-4px) scale(1.02)",
              boxShadow: selected
                ? `0 0 0 2px ${color}, ${palette.shadow}`
                : palette.shadow,
            }
          : undefined,
        "&:focus-visible": { outline: `2px solid ${palette.brand}`, outlineOffset: 2 },
        "@media (prefers-reduced-motion: reduce)": {
          transition: "none",
          animation: "none",
          "&:hover": { transform: "none" },
        },
      }}
    >
      <Stack direction="row" alignItems="center" justifyContent="space-between">
        <Box
          aria-hidden
          sx={{
            width: 34,
            height: 34,
            borderRadius: "11px",
            display: "grid",
            placeItems: "center",
            bgcolor: "#fff",
            color,
            "& svg": { fontSize: 19 },
          }}
        >
          {STATUS_ICON[name ?? label]}
        </Box>
        {share != null ? (
          <Typography variant="caption" sx={{ color, fontWeight: 700 }}>
            {share}%
          </Typography>
        ) : null}
      </Stack>
      {loading ? (
        <Skeleton width={48} height={40} />
      ) : (
        <Typography
          sx={{
            mt: 1.25,
            fontSize: "1.75rem",
            fontWeight: 800,
            letterSpacing: "-0.02em",
            lineHeight: 1.1,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {shown}
        </Typography>
      )}
      <Typography
        variant="body2"
        sx={{ fontWeight: 600, color: "text.secondary" }}
        noWrap
      >
        {label}
      </Typography>
    </Box>
  );
}

/** Proportional strip of where tickets currently are in the workflow. */
function DistributionBar({
  counts,
  total,
  selected,
}: {
  counts: StatusCounts;
  total: number;
  selected: TicketStatus | "" | null;
}) {
  return (
    <Box
      role="img"
      aria-label={TICKET_STATUSES.map((s) => `${s} ${counts[s]}`).join(", ")}
      sx={{
        display: "flex",
        gap: "4px",
        height: 14,
        mb: 2.5,
      }}
    >
      {TICKET_STATUSES.filter((s) => counts[s] > 0).map((status) => (
        <Tooltip key={status} title={`${status}: ${counts[status]}`}>
          <Box
            sx={{
              flexGrow: counts[status] / total,
              flexBasis: 0,
              minWidth: 6,
              borderRadius: 999,
              bgcolor: STATUS_STYLE[status].accent,
              transformOrigin: "left center",
              "@keyframes barIn": keyframes.growX,
              animation: `barIn 700ms ${ease.out} ${TICKET_STATUSES.indexOf(status) * 90}ms both`,
              ...noMotion,
              opacity: selected && selected !== status ? 0.3 : 1,
              transition: "opacity 150ms",
            }}
          />
        </Tooltip>
      ))}
    </Box>
  );
}

export function StatusCountsPanel({
  counts,
  loading = false,
  selectedStatus = null,
  onSelectStatus,
  dateRange,
  onDateRangeChange,
  variant = "dashboard",
  showDateRange = true,
}: StatusCountsPanelProps) {
  const total = counts
    ? TICKET_STATUSES.reduce((sum, status) => sum + counts[status], 0)
    : 0;
  const isDashboard = variant === "dashboard";
  const share = (n: number) => (total > 0 ? Math.round((n / total) * 100) : null);

  const cells = [
    <CountCell
      key="all"
      label="All tickets"
      name="All"
      count={total}
      share={null}
      color={ALL_COUNT_STYLE.accent}
      tint={ALL_COUNT_STYLE.tint}
      loading={loading}
      selected={selectedStatus === ""}
      onClick={onSelectStatus ? () => onSelectStatus("") : undefined}
    />,
    ...TICKET_STATUSES.map((status, i) => (
      <CountCell
        key={status}
        label={status}
        count={counts?.[status] ?? 0}
        share={share(counts?.[status] ?? 0)}
        color={STATUS_STYLE[status].accent}
        tint={STATUS_STYLE[status].tint}
        loading={loading}
        selected={selectedStatus === status}
        onClick={onSelectStatus ? () => onSelectStatus(status) : undefined}
        index={i + 1}
      />
    )),
  ];

  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label="Ticket status counts"
      sx={{ p: { xs: 2, md: 2.5 }, width: "100%" }}
    >
      <Stack
        direction={{ xs: "column", sm: "row" }}
        spacing={2}
        alignItems={{ sm: "center" }}
        justifyContent="space-between"
        sx={{ mb: 2 }}
      >
        <Box>
          <Typography variant="h6" component="h2">
            Where tickets are now
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Select a status to filter the ticket list.
          </Typography>
        </Box>
        {showDateRange ? (
          <DateRangeSelect
            value={dateRange}
            onChange={onDateRangeChange}
            idPrefix="counts-date-range"
            fullWidth={false}
            sx={{ minWidth: 180 }}
          />
        ) : null}
      </Stack>

      {isDashboard && counts && total > 0 && !loading ? (
        <DistributionBar counts={counts} total={total} selected={selectedStatus} />
      ) : null}

      <Box
        sx={
          isDashboard
            ? {
                display: "grid",
                gap: 1.5,
                gridTemplateColumns: {
                  xs: "repeat(2, 1fr)",
                  sm: "repeat(3, 1fr)",
                  md: "repeat(6, 1fr)",
                },
              }
            : { display: "grid", gap: 1 }
        }
      >
        {cells}
      </Box>
    </Paper>
  );
}

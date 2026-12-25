import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Skeleton from "@mui/material/Skeleton";

import type { StatusCounts } from "../../hooks/useTicketStatusCounts";
import { palette } from "../../theme/palette";
import type { TicketStatus } from "../../types";
import { TICKET_STATUSES } from "../../utils/constants";
import { ALL_COUNT_STYLE, STATUS_STYLE } from "../../utils/statusStyles";

export type StatusTabValue = TicketStatus | "";

interface StatusFilterTabsProps {
  value: StatusTabValue;
  onChange: (next: StatusTabValue) => void;
  counts?: StatusCounts;
  loading?: boolean;
}

interface TabDef {
  value: StatusTabValue;
  label: string;
  accent: string;
  tint: string;
  count: number;
}

/**
 * Status filter for the listing page (All + each status) as a segmented
 * control. Neutral until selected; the selected status takes its soft tint,
 * matching the dashboard distribution.
 */
export function StatusFilterTabs({
  value,
  onChange,
  counts,
  loading = false,
}: StatusFilterTabsProps) {
  const total = counts
    ? TICKET_STATUSES.reduce((sum, status) => sum + counts[status], 0)
    : 0;

  const tabs: TabDef[] = [
    {
      value: "",
      label: "All",
      accent: ALL_COUNT_STYLE.accent,
      tint: ALL_COUNT_STYLE.tint,
      count: total,
    },
    ...TICKET_STATUSES.map((status) => ({
      value: status as StatusTabValue,
      label: status,
      accent: STATUS_STYLE[status].accent,
      tint: STATUS_STYLE[status].tint,
      count: counts?.[status] ?? 0,
    })),
  ];

  return (
    <Box
      component="nav"
      aria-label="Filter by status"
      sx={{
        display: "inline-flex",
        flexWrap: "wrap",
        gap: 0.5,
        p: 0.5,
        mb: 2,
        borderRadius: "12px",
        bgcolor: palette.surface,
        border: 1,
        borderColor: palette.line,
      }}
    >
      {tabs.map((tab) => {
        const selected = value === tab.value;
        return (
          <ButtonBase
            key={tab.label}
            type="button"
            aria-pressed={selected}
            aria-label={
              loading
                ? `${tab.label} status filter`
                : `${tab.label}: ${tab.count} tickets`
            }
            onClick={() => onChange(tab.value)}
            sx={{
              display: "inline-flex",
              alignItems: "center",
              gap: 0.75,
              px: 1.25,
              py: 0.75,
              borderRadius: "8px",
              fontSize: "0.8125rem",
              fontWeight: 600,
              color: selected ? tab.accent : palette.muted,
              bgcolor: selected ? tab.tint : "transparent",
              transition: "background-color 120ms, color 120ms",
              "&:hover": { bgcolor: selected ? tab.tint : palette.canvas },
              "&.Mui-focusVisible": { outline: `2px solid ${palette.brand}` },
            }}
          >
            {tab.value ? (
              <Box
                component="span"
                aria-hidden
                sx={{ width: 7, height: 7, borderRadius: "2px", bgcolor: tab.accent }}
              />
            ) : null}
            {tab.label}
            {loading ? (
              <Skeleton width={18} height={16} />
            ) : (
              <Box
                component="span"
                sx={{
                  fontVariantNumeric: "tabular-nums",
                  color: selected ? tab.accent : palette.faint,
                  fontWeight: 600,
                }}
              >
                {tab.count}
              </Box>
            )}
          </ButtonBase>
        );
      })}
    </Box>
  );
}

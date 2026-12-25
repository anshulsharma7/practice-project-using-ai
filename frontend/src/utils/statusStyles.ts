import { palette, statusColors } from "../theme/palette";
import type { TicketStatus } from "../types";

/** Flat status colours: `accent` for marks and chart fills, `tint` for soft backgrounds. */
export const STATUS_STYLE: Record<TicketStatus, { accent: string; tint: string }> = {
  Open: { accent: statusColors.Open.fg, tint: statusColors.Open.tint },
  "In Progress": {
    accent: statusColors["In Progress"].fg,
    tint: statusColors["In Progress"].tint,
  },
  Resolved: { accent: statusColors.Resolved.fg, tint: statusColors.Resolved.tint },
  Closed: { accent: statusColors.Closed.fg, tint: statusColors.Closed.tint },
  Cancelled: { accent: statusColors.Cancelled.fg, tint: statusColors.Cancelled.tint },
};

/** Style for the aggregate "All" count. */
export const ALL_COUNT_STYLE = {
  accent: palette.brand,
  tint: palette.brandTint,
} as const;

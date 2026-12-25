import Box from "@mui/material/Box";

import type { TicketStatus } from "../../types";
import { STATUS_STYLE } from "../../utils/statusStyles";

interface StatusBadgeProps {
  status: TicketStatus;
  size?: "small" | "medium";
}

/** Soft status pill: tinted background, coloured dot and label. */
export function StatusBadge({ status, size = "small" }: StatusBadgeProps) {
  const style = STATUS_STYLE[status];
  return (
    <Box
      component="span"
      aria-label={`Status: ${status}`}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        px: size === "small" ? 1 : 1.25,
        py: size === "small" ? 0.25 : 0.5,
        borderRadius: 999,
        fontSize: size === "small" ? "0.75rem" : "0.8125rem",
        fontWeight: 600,
        lineHeight: 1.6,
        whiteSpace: "nowrap",
        color: style.accent,
        bgcolor: style.tint,
      }}
    >
      <Box
        component="span"
        aria-hidden
        sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: style.accent }}
      />
      {status}
    </Box>
  );
}

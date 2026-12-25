import Box from "@mui/material/Box";

import { priorityColors } from "../../theme/palette";
import type { Priority } from "../../types";

interface PriorityBadgeProps {
  priority: Priority;
  size?: "small" | "medium";
}

const LEVEL: Record<Priority, number> = { low: 1, medium: 2, high: 3 };

/** Priority shown as signal bars plus label, so it never competes with status. */
export function PriorityBadge({ priority, size = "small" }: PriorityBadgeProps) {
  const color = priorityColors[priority].fg;
  return (
    <Box
      component="span"
      aria-label={`Priority: ${priority}`}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        fontSize: size === "small" ? "0.75rem" : "0.8125rem",
        fontWeight: 600,
        color,
        textTransform: "capitalize",
        whiteSpace: "nowrap",
      }}
    >
      <Box
        component="span"
        aria-hidden
        sx={{ display: "inline-flex", alignItems: "flex-end", gap: "2px", height: 10 }}
      >
        {[1, 2, 3].map((bar) => (
          <Box
            key={bar}
            component="span"
            sx={{
              width: 3,
              height: 3 + bar * 2.5,
              borderRadius: "1px",
              bgcolor: bar <= LEVEL[priority] ? color : "#D5DDE0",
            }}
          />
        ))}
      </Box>
      {priority}
    </Box>
  );
}

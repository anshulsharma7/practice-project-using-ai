import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import CelebrationOutlinedIcon from "@mui/icons-material/CelebrationOutlined";
import { Link as RouterLink } from "react-router-dom";

import { ease, keyframes, noMotion } from "../../theme/motion";
import { palette, pastel } from "../../theme/palette";
import type { Ticket } from "../../types";
import { daysOpen } from "../../utils/dashboardMetrics";
import { StatusBadge } from "../common/StatusBadge";

interface NeedsAttentionProps {
  tickets: Ticket[];
  loading: boolean;
}

/** Oldest high-priority tickets that are still open: the "do this next" list. */
export function NeedsAttention({ tickets, loading }: NeedsAttentionProps) {
  if (loading) {
    return (
      <Box sx={{ display: "grid", gap: 1 }}>
        {[0, 1, 2, 3].map((i) => (
          <Skeleton
            key={i}
            variant="rounded"
            height={56}
            sx={{ borderRadius: "14px" }}
          />
        ))}
      </Box>
    );
  }
  if (tickets.length === 0) {
    return (
      <Box sx={{ textAlign: "center", py: 4, color: palette.muted }}>
        <Box
          sx={{
            display: "inline-grid",
            placeItems: "center",
            width: 52,
            height: 52,
            borderRadius: "16px",
            bgcolor: pastel.mint.tint,
            color: pastel.mint.fg,
            mb: 1.5,
          }}
        >
          <CelebrationOutlinedIcon />
        </Box>
        <Typography sx={{ fontWeight: 700, color: palette.ink }}>All clear</Typography>
        <Typography variant="body2">No high-priority tickets are waiting.</Typography>
      </Box>
    );
  }
  return (
    <Box sx={{ display: "grid", gap: 1 }}>
      {tickets.map((ticket, index) => {
        const days = daysOpen(ticket.created_at);
        const urgent = days >= 14;
        return (
          <Box
            key={ticket.id}
            component={RouterLink}
            to={`/tickets/${ticket.id}`}
            sx={{
              display: "grid",
              gridTemplateColumns: "auto 1fr auto",
              alignItems: "center",
              gap: 1.5,
              p: 1.25,
              pr: 1.5,
              borderRadius: "16px",
              textDecoration: "none",
              color: "inherit",
              bgcolor: "#FAFBFF",
              border: 1,
              borderColor: palette.line,
              "@keyframes rowIn": keyframes.slideFromLeft,
              animation: `rowIn 420ms ${ease.out} ${200 + index * 70}ms both`,
              transition: `transform 250ms ${ease.spring}, border-color 200ms, background-color 200ms`,
              "&:hover": {
                transform: "translateX(4px)",
                borderColor: pastel.rose.fg,
                bgcolor: "#fff",
              },
              "&:focus-visible": { outline: `2px solid ${palette.brand}` },
              ...noMotion,
            }}
          >
            <Box
              sx={{
                minWidth: 52,
                px: 1,
                py: 0.75,
                borderRadius: "12px",
                textAlign: "center",
                bgcolor: urgent ? pastel.rose.tint : pastel.peach.tint,
                color: urgent ? pastel.rose.fg : pastel.peach.fg,
              }}
            >
              <Typography
                sx={{ fontWeight: 800, lineHeight: 1, fontSize: "1.0625rem" }}
              >
                {days}d
              </Typography>
              <Typography sx={{ fontSize: "0.625rem", fontWeight: 700 }}>
                open
              </Typography>
            </Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
                {ticket.title}
              </Typography>
              <Typography variant="caption" sx={{ color: palette.muted }}>
                #{ticket.id}
              </Typography>
            </Box>
            <StatusBadge status={ticket.status} />
          </Box>
        );
      })}
    </Box>
  );
}

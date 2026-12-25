import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import { Link as RouterLink } from "react-router-dom";

import type { AssistantTicketCard } from "../../types";
import { relativeTime } from "../../utils/assistantLabels";
import { StatusPill } from "./StatusPill";
import { tokens } from "./tokens";

/** Clickable summary of a ticket returned by a live tool call. */
export function TicketCard({ ticket }: { ticket: AssistantTicketCard }) {
  return (
    <Box
      component={RouterLink}
      to={`/tickets/${ticket.id}`}
      aria-label={`Open ticket ${ticket.id}`}
      sx={{
        display: "grid",
        gridTemplateColumns: "auto 1fr auto",
        alignItems: "center",
        columnGap: 1.5,
        rowGap: 0.75,
        // Narrow containers (the chat widget, phones): status drops under the title.
        "@container (max-width: 420px)": {
          gridTemplateColumns: "auto 1fr",
          "& > .ticket-status": { gridColumn: "2", justifySelf: "start" },
        },
        px: 1.75,
        py: 1.25,
        borderRadius: "16px",
        border: 1,
        borderColor: "transparent",
        boxShadow: "0 1px 3px rgba(27, 31, 59, 0.08)",
        bgcolor: "#fff",
        color: "text.primary",
        textDecoration: "none",
        transition: "border-color 120ms, box-shadow 120ms",
        "&:hover": {
          borderColor: tokens.ink,
          boxShadow: "0 2px 8px rgba(15, 76, 92, 0.08)",
        },
        "&:focus-visible": { outline: `2px solid ${tokens.signal}`, outlineOffset: 2 },
        "@media (prefers-reduced-motion: reduce)": { transition: "none" },
      }}
    >
      <Typography
        sx={{ fontWeight: 600, color: tokens.ink, fontVariantNumeric: "tabular-nums" }}
      >
        #{ticket.id}
      </Typography>
      <Box sx={{ minWidth: 0 }}>
        <Typography variant="body2" noWrap sx={{ fontWeight: 500 }}>
          {ticket.title}
        </Typography>
        <Typography variant="caption" sx={{ color: tokens.muted }}>
          <Box component="span" sx={{ textTransform: "capitalize" }}>
            {ticket.priority}
          </Box>{" "}
          priority
          {ticket.updated_at ? `, updated ${relativeTime(ticket.updated_at)}` : ""}
        </Typography>
      </Box>
      <Box className="ticket-status">
        <StatusPill status={ticket.status} />
      </Box>
    </Box>
  );
}

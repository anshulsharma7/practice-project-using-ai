import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";

import type { AssistantHealth, AssistantTicketCard } from "../../types";
import { StatusPill } from "./StatusPill";
import { tokens } from "./tokens";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box
      component="section"
      sx={{
        mb: 2,
        p: 2,
        borderRadius: "20px",
        bgcolor: "#fff",
        boxShadow: "0 1px 3px rgba(27, 31, 59, 0.06)",
      }}
    >
      <Typography variant="subtitle2" component="h2" sx={{ mb: 1.25 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

function StatusRow({
  ok,
  label,
  detail,
}: {
  ok: boolean;
  label: string;
  detail: string;
}) {
  return (
    <Box sx={{ display: "grid", gridTemplateColumns: "12px 1fr", columnGap: 1, mb: 1 }}>
      <Box
        aria-hidden
        sx={{
          mt: 0.75,
          width: 8,
          height: 8,
          borderRadius: "50%",
          bgcolor: ok ? tokens.sage : tokens.amber,
          boxShadow: `0 0 0 3px ${ok ? tokens.sageSoft : tokens.amberSoft}`,
        }}
      />
      <Box>
        <Typography variant="body2" sx={{ fontWeight: 500 }}>
          {label}
        </Typography>
        <Typography variant="caption" sx={{ color: tokens.muted }}>
          {detail}
        </Typography>
      </Box>
    </Box>
  );
}

interface ContextPanelProps {
  tickets: AssistantTicketCard[] | undefined;
  loadingTickets: boolean;
  documents: string[];
  health: AssistantHealth | undefined;
  onAskAbout: (ticket: AssistantTicketCard) => void;
  /** Extra controls shown first, e.g. the user picker on small screens. */
  header?: ReactNode;
}

/** Right-hand context: your live tickets, sources used so far, system status. */
export function ContextPanel({
  tickets,
  loadingTickets,
  documents,
  health,
  onAskAbout,
  header,
}: ContextPanelProps) {
  return (
    <Box sx={{ p: 2, overflowY: "auto", height: "100%" }}>
      {header}
      <Section title="Your tickets">
        {loadingTickets ? (
          <>
            <Skeleton height={44} />
            <Skeleton height={44} />
          </>
        ) : null}
        {tickets?.length === 0 ? (
          <Typography variant="body2" sx={{ color: tokens.muted }}>
            You have no tickets yet. Ask me to create one.
          </Typography>
        ) : null}
        {tickets?.map((ticket) => (
          <ButtonBase
            key={ticket.id}
            onClick={() => onAskAbout(ticket)}
            aria-label={`Ask about ticket ${ticket.id}`}
            sx={{
              width: "100%",
              display: "block",
              textAlign: "left",
              px: 1.25,
              py: 1,
              mb: 0.5,
              borderRadius: 2,
              "&:hover": { bgcolor: "#F2F3FA" },
              "&.Mui-focusVisible": { outline: `2px solid ${tokens.signal}` },
            }}
          >
            <Typography
              variant="body2"
              sx={{
                fontWeight: 500,
                display: "-webkit-box",
                WebkitLineClamp: 2,
                WebkitBoxOrient: "vertical",
                overflow: "hidden",
              }}
            >
              {ticket.title}
            </Typography>
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, mt: 0.5 }}>
              <Typography
                variant="caption"
                sx={{ color: tokens.muted, fontVariantNumeric: "tabular-nums" }}
              >
                #{ticket.id}
              </Typography>
              <StatusPill status={ticket.status} />
            </Box>
          </ButtonBase>
        ))}
        {tickets && tickets.length > 0 ? (
          <Typography
            variant="caption"
            sx={{ display: "block", mt: 0.5, px: 1.25, color: tokens.muted }}
          >
            Select a ticket to ask for its latest update.
          </Typography>
        ) : null}
      </Section>

      <Section title="Used in this conversation">
        {documents.length === 0 ? (
          <Typography variant="body2" sx={{ color: tokens.muted }}>
            Policy documents I quote will be listed here.
          </Typography>
        ) : (
          <Box component="ul" sx={{ m: 0, pl: 2.25, "& li": { mb: 0.5 } }}>
            {documents.map((doc) => (
              <Typography component="li" variant="body2" key={doc}>
                {doc}
              </Typography>
            ))}
          </Box>
        )}
      </Section>

      {health ? (
        <Section title="System">
          <StatusRow
            ok={health.llm_configured}
            label={
              health.llm_configured ? "AI model connected" : "AI model not connected"
            }
            detail={
              health.llm_configured
                ? health.llm_model
                : "Replies use knowledge-base passages and live data only"
            }
          />
          <StatusRow
            ok={Boolean(health.knowledge_base_chunks)}
            label={
              health.knowledge_base_chunks
                ? "Knowledge base ready"
                : "Knowledge base unavailable"
            }
            detail={
              health.knowledge_base_chunks
                ? `${health.knowledge_base_chunks} passages, ${health.embedding_model ?? ""}`
                : "Policy questions can't be answered right now"
            }
          />
          <StatusRow
            ok={health.mcp_reachable}
            label={
              health.mcp_reachable ? "Ticket service online" : "Ticket service offline"
            }
            detail={
              health.mcp_reachable
                ? "Live lookups and changes available"
                : "Ticket lookups and changes paused"
            }
          />
        </Section>
      ) : null}
    </Box>
  );
}

import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Collapse from "@mui/material/Collapse";
import Typography from "@mui/material/Typography";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import { useId, useState } from "react";

import type { AssistantSource, AssistantToolCall } from "../../types";
import {
  ROUTE_LABELS,
  describeToolCall,
  documentTitle,
  errorLabel,
} from "../../utils/assistantLabels";
import { tokens } from "./tokens";

interface ProvenanceProps {
  route?: string | null;
  sources?: AssistantSource[];
  toolCalls?: AssistantToolCall[];
}

/**
 * The specifics behind a reply: which documents were used and which ticket
 * checks ran. The full technical trace sits behind "How I got this".
 */
export function Provenance({ route, sources = [], toolCalls = [] }: ProvenanceProps) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const docs = [...new Set(sources.map((s) => documentTitle(s.source)))];
  // The same check can run twice (agent read + safety pre-check); show it once.
  const checks = [
    ...new Map(
      toolCalls.map((call) => {
        const label = `${describeToolCall(call)}${call.ok ? "" : `: ${errorLabel(call.error_code)}`}`;
        return [label, { label, ok: call.ok }] as const;
      }),
    ).values(),
  ];
  const hasTrace = Boolean(route) || sources.length > 0 || toolCalls.length > 0;
  if (!hasTrace) return null;

  return (
    <Box sx={{ mt: 1.25 }}>
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          columnGap: 1.5,
          rowGap: 0.5,
          color: tokens.muted,
          fontSize: "0.75rem",
        }}
      >
        {docs.length > 0 ? <span>Sources: {docs.join(", ")}</span> : null}
        {checks.map((check) => (
          <Box
            component="span"
            key={check.label}
            sx={{ color: check.ok ? tokens.sage : tokens.alert, fontWeight: 500 }}
          >
            {check.label}
          </Box>
        ))}
        <ButtonBase
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-controls={detailsId}
          sx={{
            px: 0.5,
            borderRadius: 1,
            fontSize: "0.75rem",
            color: tokens.muted,
            textDecoration: "underline",
            textDecorationColor: tokens.rail,
            textUnderlineOffset: 3,
            "&:hover": { color: tokens.ink },
            "&.Mui-focusVisible": { outline: `2px solid ${tokens.signal}` },
          }}
        >
          How I got this
          <ExpandMoreIcon
            sx={{
              fontSize: 16,
              transition: "transform 150ms",
              transform: open ? "rotate(180deg)" : "none",
              "@media (prefers-reduced-motion: reduce)": { transition: "none" },
            }}
          />
        </ButtonBase>
      </Box>
      <Collapse in={open} id={detailsId}>
        <Box
          sx={{
            mt: 1,
            p: 1.5,
            borderRadius: 2,
            bgcolor: "#fff",
            border: 1,
            borderColor: tokens.rail,
            display: "grid",
            gap: 0.75,
          }}
        >
          {route ? (
            <Typography variant="caption" sx={{ color: "text.primary" }}>
              Path taken: <strong>{ROUTE_LABELS[route] ?? route}</strong>{" "}
              <Box component="code" sx={{ color: tokens.muted }}>
                ({route})
              </Box>
            </Typography>
          ) : null}
          {sources.map((s) => (
            <Typography variant="caption" key={`${s.source}-${s.section}`}>
              Retrieved <code>{s.source}</code>
              {s.score != null ? `, similarity ${s.score.toFixed(3)}` : ""}
            </Typography>
          ))}
          {toolCalls.map((call, index) => (
            <Typography variant="caption" key={index} sx={{ overflowWrap: "anywhere" }}>
              MCP tool <code>{call.name}</code>{" "}
              <code>{JSON.stringify(call.arguments)}</code> returned{" "}
              <strong>{call.ok ? "ok" : (call.error_code ?? "error")}</strong>
            </Typography>
          ))}
        </Box>
      </Collapse>
    </Box>
  );
}

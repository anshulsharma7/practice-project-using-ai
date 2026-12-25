import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";

import type { AssistantSession } from "../../types";
import { relativeTime } from "../../utils/assistantLabels";
import { tokens } from "./tokens";

function dayGroup(iso: string, now: Date): string {
  const day = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day(now) - day(new Date(iso))) / 86_400_000);
  if (diff <= 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return "This week";
  return "Earlier";
}

function timeLabel(iso: string, group: string): string {
  const date = new Date(iso);
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (group === "Yesterday") return time;
  return `${date.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })}, ${time}`;
}

interface SessionSidebarProps {
  sessions: AssistantSession[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onNew: () => void;
}

export function SessionSidebar({
  sessions,
  activeId,
  onSelect,
  onNew,
}: SessionSidebarProps) {
  const now = new Date();
  const groups = new Map<string, AssistantSession[]>();
  for (const session of sessions) {
    const key = dayGroup(session.updated_at, now);
    groups.set(key, [...(groups.get(key) ?? []), session]);
  }

  return (
    <Box
      sx={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}
    >
      <Box sx={{ p: 2 }}>
        <Button
          fullWidth
          variant="contained"
          startIcon={<AddIcon />}
          onClick={onNew}
          sx={{ py: 1.1 }}
        >
          New conversation
        </Button>
      </Box>
      <Box
        component="nav"
        aria-label="Conversations"
        sx={{ overflowY: "auto", flexGrow: 1, px: 1.25, pb: 2 }}
      >
        {sessions.length === 0 ? (
          <Typography variant="body2" sx={{ px: 1, color: tokens.muted }}>
            Past conversations appear here, so you can pick up where you left off.
          </Typography>
        ) : null}
        {[...groups.entries()].map(([label, items]) => (
          <Box key={label} sx={{ mb: 2 }}>
            <Typography
              variant="caption"
              component="h3"
              sx={{
                display: "block",
                px: 1,
                mb: 0.5,
                fontWeight: 600,
                color: tokens.muted,
              }}
            >
              {label}
            </Typography>
            {items.map((session) => {
              const active = session.id === activeId;
              return (
                <ButtonBase
                  key={session.id}
                  onClick={() => onSelect(session.id)}
                  aria-current={active ? "true" : undefined}
                  sx={{
                    width: "100%",
                    display: "block",
                    textAlign: "left",
                    px: 1.25,
                    py: 1,
                    borderRadius: "14px",
                    bgcolor: active ? tokens.inkSoft : "transparent",
                    boxShadow: "none",
                    "&:hover": { bgcolor: active ? tokens.inkSoft : "#F2F3FA" },
                    "&.Mui-focusVisible": { outline: `2px solid ${tokens.signal}` },
                  }}
                >
                  <Typography
                    variant="body2"
                    noWrap
                    sx={{ fontWeight: active ? 600 : 500, color: "text.primary" }}
                  >
                    {session.title}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{
                      color: session.pending_action ? tokens.signal : tokens.muted,
                      fontWeight: session.pending_action ? 600 : 400,
                    }}
                  >
                    {session.pending_action
                      ? "Waiting for your confirmation"
                      : label === "Today"
                        ? relativeTime(session.updated_at)
                        : timeLabel(session.updated_at, label)}
                  </Typography>
                </ButtonBase>
              );
            })}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

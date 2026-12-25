import Box from "@mui/material/Box";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import ListItemText from "@mui/material/ListItemText";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import ForumOutlinedIcon from "@mui/icons-material/ForumOutlined";
import InfoOutlinedIcon from "@mui/icons-material/InfoOutlined";
import { useEffect, useRef, useState } from "react";

import { useAssistant } from "../assistant/assistantContext";
import { ChatTranscript } from "../components/assistant/ChatTranscript";
import { Composer } from "../components/assistant/Composer";
import { ContextPanel } from "../components/assistant/ContextPanel";
import { EmptyState } from "../components/assistant/EmptyState";
import { SessionSidebar } from "../components/assistant/SessionSidebar";
import { tokens } from "../components/assistant/tokens";
import { ROLE_DESCRIPTIONS } from "../utils/assistantLabels";

/** Full-page assistant: conversations, chat and context side by side. */
export function AssistantPage() {
  const store = useAssistant();
  const {
    users,
    user,
    userId,
    setUserId,
    sessionId,
    sessionTitle,
    entries,
    sessions,
    myTickets,
    loadingTickets,
    health,
    documents,
    isSending,
    send,
    newConversation,
    openSession,
    askAbout,
  } = store;
  const [draft, setDraft] = useState("");
  const [drawer, setDrawer] = useState<"sessions" | "context" | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const firstName = user?.name.split(" ")[0] ?? "there";
  const llmOffline = health ? !health.llm_configured : false;
  const empty = entries.length === 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [entries, isSending]);

  function sendText(text: string) {
    if (!text.trim()) return;
    send(text);
    setDraft("");
    setDrawer(null);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  const userPicker = (
    <TextField
      select
      size="small"
      label="Chatting as"
      value={users.length ? userId : ""}
      onChange={(event) => setUserId(Number(event.target.value))}
      SelectProps={{
        renderValue: (value) => users.find((u) => u.id === Number(value))?.name ?? "",
      }}
      sx={{ width: { xs: "100%", sm: 200 }, flexShrink: 0 }}
    >
      {users.map((u) => (
        <MenuItem key={u.id} value={u.id}>
          <ListItemText
            primary={u.name}
            secondary={ROLE_DESCRIPTIONS[u.role] ?? u.role}
          />
        </MenuItem>
      ))}
    </TextField>
  );

  const composer = (
    <Composer
      value={draft}
      onChange={setDraft}
      onSend={() => sendText(draft)}
      disabled={isSending}
      inputRef={inputRef}
      size={empty ? "large" : "regular"}
      hint={
        empty
          ? undefined
          : "Enter to send, Shift+Enter for a new line. Ticket changes always need your confirmation."
      }
    />
  );

  const sidebar = (
    <SessionSidebar
      sessions={sessions}
      activeId={sessionId}
      onSelect={(id) => {
        setDrawer(null);
        void openSession(id);
      }}
      onNew={() => {
        setDrawer(null);
        newConversation();
      }}
    />
  );
  const context = (
    <ContextPanel
      tickets={myTickets}
      loadingTickets={loadingTickets}
      documents={documents}
      health={health}
      onAskAbout={(ticket) => {
        setDrawer(null);
        askAbout(ticket);
      }}
      header={
        <Box sx={{ display: { xs: "block", sm: "none" }, mb: 3 }}>{userPicker}</Box>
      }
    />
  );

  return (
    <Box
      sx={{
        display: "grid",
        gridTemplateColumns: {
          xs: "minmax(0, 1fr)",
          md: "248px minmax(0, 1fr)",
          lg: "248px minmax(0, 1fr) 288px",
        },
        height: { xs: "calc(100vh - 88px)", md: "calc(100vh - 48px)" },
        minHeight: 520,
        borderRadius: "28px",
        overflow: "hidden",
        bgcolor: "#fff",
        boxShadow: tokens.shadow,
      }}
    >
      <Box
        sx={{
          display: { xs: "none", md: "block" },
          bgcolor: "#FAFBFF",
          borderRight: 1,
          borderColor: tokens.rail,
          minHeight: 0,
        }}
      >
        {sidebar}
      </Box>

      <Box sx={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            px: { xs: 1.5, md: 3 },
            py: 1.5,
            borderBottom: 1,
            borderColor: tokens.rail,
          }}
        >
          <IconButton
            aria-label="Show conversations"
            onClick={() => setDrawer("sessions")}
            sx={{ display: { md: "none" } }}
          >
            <ForumOutlinedIcon />
          </IconButton>
          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
            <Typography
              variant="subtitle1"
              component="h1"
              noWrap
              sx={{ fontWeight: 800 }}
            >
              {sessionTitle ?? "New conversation"}
            </Typography>
            <Typography
              variant="caption"
              noWrap
              component="p"
              sx={{ color: tokens.muted }}
            >
              {user ? (ROLE_DESCRIPTIONS[user.role] ?? user.role) : "Loading"}
            </Typography>
          </Box>
          {llmOffline ? (
            <Tooltip title="The AI model isn't connected. Replies use knowledge-base passages and live ticket data only. Add GEMINI_API_KEY to backend/.env and restart the API.">
              <Box
                tabIndex={0}
                sx={{
                  display: { xs: "none", sm: "inline-flex" },
                  alignItems: "center",
                  gap: 0.75,
                  px: 1.25,
                  py: 0.5,
                  borderRadius: 999,
                  fontSize: "0.75rem",
                  fontWeight: 700,
                  color: tokens.amber,
                  bgcolor: tokens.amberSoft,
                  whiteSpace: "nowrap",
                  "&:focus-visible": { outline: `2px solid ${tokens.signal}` },
                }}
              >
                <Box
                  aria-hidden
                  sx={{
                    width: 6,
                    height: 6,
                    borderRadius: "50%",
                    bgcolor: tokens.amber,
                  }}
                />
                Limited mode
              </Box>
            </Tooltip>
          ) : null}
          <Box sx={{ display: { xs: "none", sm: "block" } }}>{userPicker}</Box>
          <IconButton
            aria-label="Show tickets and status"
            onClick={() => setDrawer("context")}
            sx={{ display: { lg: "none" } }}
          >
            <InfoOutlinedIcon />
          </IconButton>
        </Box>

        <Box
          ref={scrollRef}
          aria-live="polite"
          sx={{ flexGrow: 1, overflowY: "auto", px: { xs: 2, md: 4 }, py: 3 }}
        >
          {empty ? (
            <EmptyState name={firstName} composer={composer} onPick={sendText} />
          ) : (
            <Box sx={{ maxWidth: 760, mx: "auto" }}>
              <ChatTranscript />
            </Box>
          )}
        </Box>

        {!empty ? (
          <Box sx={{ px: { xs: 1.5, md: 4 }, pt: 1.5, pb: 1.5 }}>
            <Box sx={{ maxWidth: 760, mx: "auto" }}>{composer}</Box>
          </Box>
        ) : null}
      </Box>

      <Box
        sx={{
          display: { xs: "none", lg: "block" },
          bgcolor: "#FAFBFF",
          borderLeft: 1,
          borderColor: tokens.rail,
          minHeight: 0,
        }}
      >
        {context}
      </Box>

      <Drawer
        anchor="left"
        open={drawer === "sessions"}
        onClose={() => setDrawer(null)}
        PaperProps={{ sx: { width: 280, bgcolor: "#FAFBFF" } }}
      >
        {sidebar}
      </Drawer>
      <Drawer
        anchor="right"
        open={drawer === "context"}
        onClose={() => setDrawer(null)}
        PaperProps={{ sx: { width: 300, bgcolor: "#FAFBFF" } }}
      >
        {context}
      </Drawer>
    </Box>
  );
}

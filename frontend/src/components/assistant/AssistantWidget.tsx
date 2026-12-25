import Badge from "@mui/material/Badge";
import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Grow from "@mui/material/Grow";
import IconButton from "@mui/material/IconButton";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
import AddCommentOutlinedIcon from "@mui/icons-material/AddCommentOutlined";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import CloseFullscreenIcon from "@mui/icons-material/CloseFullscreen";
import CloseIcon from "@mui/icons-material/Close";
import KeyboardArrowDownIcon from "@mui/icons-material/KeyboardArrowDown";
import LaunchIcon from "@mui/icons-material/Launch";
import OpenInFullIcon from "@mui/icons-material/OpenInFull";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAssistant } from "../../assistant/assistantContext";
import { ease, keyframes, noMotion } from "../../theme/motion";
import { pastel } from "../../theme/palette";
import { ChatTranscript } from "./ChatTranscript";
import { Composer } from "./Composer";
import { FloAvatar } from "./ChatMessage";
import { tokens } from "./tokens";

type PanelSize = "compact" | "expanded";

const TEASER_KEY = "flo-teaser-dismissed";

const QUICK_REPLIES = [
  { label: "What's your SLA policy?", color: pastel.lavender },
  { label: "Status of my refund ticket?", color: pastel.mint },
  { label: "Create a ticket for a login issue", color: pastel.peach },
  { label: "What priority should I pick?", color: pastel.sky },
];

function readTeaserDismissed(): boolean {
  try {
    return sessionStorage.getItem(TEASER_KEY) === "1";
  } catch {
    return false;
  }
}

function HeaderButton({
  title,
  onClick,
  children,
  hideOnMobile,
}: {
  title: string;
  onClick: () => void;
  children: React.ReactNode;
  hideOnMobile?: boolean;
}) {
  return (
    <Tooltip title={title}>
      <IconButton
        aria-label={title}
        onClick={onClick}
        size="small"
        sx={{
          color: "#fff",
          display: hideOnMobile ? { xs: "none", sm: "inline-flex" } : "inline-flex",
          bgcolor: "rgba(255,255,255,0.12)",
          "&:hover": { bgcolor: "rgba(255,255,255,0.22)" },
          "&.Mui-focusVisible": { outline: "2px solid #fff" },
          "& svg": { fontSize: 18 },
        }}
      >
        {children}
      </IconButton>
    </Tooltip>
  );
}

/**
 * Floating Flo chat available on every page: launcher bubble, compact panel,
 * expanded right-hand panel, and a jump to the full assistant page (same
 * conversation, because state lives in AssistantProvider).
 */
export function AssistantWidget() {
  const location = useLocation();
  const navigate = useNavigate();
  const {
    user,
    entries,
    pending,
    health,
    isSending,
    send,
    newConversation,
    widgetOpen: open,
    setWidgetOpen,
  } = useAssistant();
  const reducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const setOpen = (next: boolean | ((value: boolean) => boolean)) =>
    setWidgetOpen(typeof next === "function" ? next(open) : next);
  const [size, setSize] = useState<PanelSize>("compact");
  const [draft, setDraft] = useState("");
  const [teaser, setTeaser] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);

  const onAssistantPage = location.pathname === "/assistant";
  const firstName = user?.name.split(" ")[0] ?? "there";
  const limited = health ? !health.llm_configured : false;
  const expanded = size === "expanded";

  // One friendly nudge per browser session.
  useEffect(() => {
    if (readTeaserDismissed()) return;
    const timer = window.setTimeout(() => setTeaser(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const frame = requestAnimationFrame(() => inputRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, size]);

  useEffect(() => {
    const el = scrollRef.current;
    if (open && el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [entries, isSending, open]);

  useEffect(() => {
    if (!open) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setWidgetOpen(false);
        launcherRef.current?.focus();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, setWidgetOpen]);

  function dismissTeaser() {
    setTeaser(false);
    try {
      sessionStorage.setItem(TEASER_KEY, "1");
    } catch {
      // storage unavailable: the teaser simply shows again next load
    }
  }

  function toggle() {
    dismissTeaser();
    setOpen((value) => !value);
  }

  function sendDraft(text = draft) {
    if (!text.trim()) return;
    send(text);
    setDraft("");
  }

  if (onAssistantPage) return null;

  return (
    <>
      <Grow
        in={open}
        style={{ transformOrigin: "bottom right" }}
        timeout={reducedMotion ? 0 : { enter: 380, exit: 200 }}
        easing={{ enter: ease.spring, exit: ease.out }}
        unmountOnExit
      >
        <Box
          role="dialog"
          aria-label="Chat with Flo"
          sx={{
            position: "fixed",
            zIndex: (theme) => theme.zIndex.modal - 1,
            display: "flex",
            flexDirection: "column",
            overflow: "hidden",
            bgcolor: "#fff",
            boxShadow:
              "0 24px 60px rgba(27, 31, 59, 0.22), 0 4px 14px rgba(59, 91, 253, 0.12)",
            // phones: full screen
            inset: { xs: 0 },
            borderRadius: { xs: 0, sm: "24px" },
            ...(expanded
              ? {
                  top: { sm: 16 },
                  bottom: { sm: 16 },
                  right: { sm: 16 },
                  left: { sm: "auto" },
                  width: { sm: "min(760px, calc(100vw - 32px))" },
                }
              : {
                  top: { sm: "auto" },
                  left: { sm: "auto" },
                  right: { sm: 24 },
                  bottom: { sm: 100 },
                  width: { sm: 400 },
                  height: { sm: "min(680px, calc(100vh - 124px))" },
                }),
          }}
        >
          {/* Header */}
          <Box
            sx={{
              position: "relative",
              overflow: "hidden",
              background: tokens.gradient,
              color: "#fff",
              px: 2,
              pt: 2,
              pb: 2.25,
              "&::after": {
                content: '""',
                position: "absolute",
                inset: 0,
                pointerEvents: "none",
                background:
                  "linear-gradient(110deg, transparent 30%, rgba(255,255,255,0.22) 50%, transparent 70%)",
                backgroundSize: "200% 100%",
                "@keyframes shimmer": keyframes.shimmer,
                animation: `shimmer 5s ${ease.inOut} infinite`,
              },
              "& > *": { position: "relative", zIndex: 1 },
              ...noMotion,
              display: "flex",
              alignItems: "center",
              gap: 1.5,
            }}
          >
            <Box
              sx={{
                borderRadius: "50%",
                boxShadow: "0 0 0 3px rgba(255,255,255,0.35)",
              }}
            >
              <FloAvatar size={40} />
            </Box>
            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
              <Typography
                sx={{ fontWeight: 800, fontSize: "1.0625rem", lineHeight: 1.2 }}
              >
                Flo
              </Typography>
              <Box
                sx={{ display: "flex", alignItems: "center", gap: 0.75, opacity: 0.92 }}
              >
                <Box
                  aria-hidden
                  sx={{
                    width: 7,
                    height: 7,
                    borderRadius: "50%",
                    bgcolor: limited ? "#FFD43B" : "#69DB7C",
                    boxShadow: "0 0 0 2px rgba(255,255,255,0.3)",
                  }}
                />
                <Typography variant="caption" noWrap sx={{ color: "inherit" }}>
                  {limited ? "Limited mode" : "Online now"}
                </Typography>
              </Box>
            </Box>
            <HeaderButton title="New conversation" onClick={newConversation}>
              <AddCommentOutlinedIcon />
            </HeaderButton>
            <HeaderButton
              title={expanded ? "Make smaller" : "Expand"}
              onClick={() => setSize(expanded ? "compact" : "expanded")}
              hideOnMobile
            >
              {expanded ? <CloseFullscreenIcon /> : <OpenInFullIcon />}
            </HeaderButton>
            <HeaderButton title="Open full page" onClick={() => navigate("/assistant")}>
              <LaunchIcon />
            </HeaderButton>
            <HeaderButton title="Close chat" onClick={() => setOpen(false)}>
              <CloseIcon />
            </HeaderButton>
          </Box>

          {/* Body */}
          <Box
            ref={scrollRef}
            aria-live="polite"
            sx={{
              flexGrow: 1,
              overflowY: "auto",
              px: 2,
              pt: 2.5,
              pb: 1,
              mt: -1.25,
              borderRadius: "18px 18px 0 0",
              bgcolor: "#fff",
            }}
          >
            {entries.length === 0 ? (
              <Box>
                <Box sx={{ display: "flex", alignItems: "flex-end", gap: 1.25, mb: 2 }}>
                  <FloAvatar />
                  <Box
                    sx={{
                      px: 2,
                      py: 1.5,
                      borderRadius: "20px 20px 20px 6px",
                      bgcolor: tokens.bubble,
                    }}
                  >
                    <Typography sx={{ fontWeight: 700, mb: 0.25 }}>
                      Hi {firstName}! 👋
                    </Typography>
                    <Typography variant="body2" sx={{ color: tokens.muted }}>
                      I can explain our policies, check your tickets live, and make
                      changes once you say OK. What can I help with?
                    </Typography>
                  </Box>
                </Box>
                <Box
                  sx={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: 1,
                    pl: `${36 + 10}px`,
                  }}
                >
                  {QUICK_REPLIES.map((reply) => (
                    <ButtonBase
                      key={reply.label}
                      onClick={() => sendDraft(reply.label)}
                      sx={{
                        px: 1.5,
                        py: 0.85,
                        borderRadius: 999,
                        fontSize: "0.8125rem",
                        fontWeight: 600,
                        color: reply.color.fg,
                        bgcolor: reply.color.tint,
                        transition: "transform 120ms",
                        "&:hover": { transform: "translateY(-1px)" },
                        "&.Mui-focusVisible": {
                          outline: `2px solid ${reply.color.fg}`,
                        },
                        "@media (prefers-reduced-motion: reduce)": {
                          transition: "none",
                          "&:hover": { transform: "none" },
                        },
                      }}
                    >
                      {reply.label}
                    </ButtonBase>
                  ))}
                </Box>
              </Box>
            ) : (
              <ChatTranscript />
            )}
          </Box>

          {/* Composer */}
          <Box sx={{ px: 1.5, pt: 1, pb: 1.5, borderTop: 1, borderColor: tokens.rail }}>
            <Composer
              value={draft}
              onChange={setDraft}
              onSend={() => sendDraft()}
              disabled={isSending}
              inputRef={inputRef}
            />
            <Typography
              variant="caption"
              sx={{ display: "block", textAlign: "center", mt: 0.75, color: "#9096B4" }}
            >
              Flo can make mistakes. Ticket changes always need your OK.
            </Typography>
          </Box>
        </Box>
      </Grow>

      {/* Teaser */}
      {teaser && !open ? (
        <Box
          sx={{
            position: "fixed",
            right: 24,
            bottom: 100,
            zIndex: (theme) => theme.zIndex.modal - 1,
            maxWidth: 260,
            display: { xs: "none", sm: "block" },
            "@keyframes teaserIn": {
              from: { opacity: 0, transform: "translateY(8px)" },
              to: { opacity: 1, transform: "none" },
            },
            animation: "teaserIn 220ms ease-out",
            "@media (prefers-reduced-motion: reduce)": { animation: "none" },
          }}
        >
          <ButtonBase
            onClick={toggle}
            sx={{
              display: "block",
              textAlign: "left",
              p: 1.75,
              pr: 4,
              borderRadius: "18px 18px 6px 18px",
              bgcolor: "#fff",
              boxShadow: "0 12px 30px rgba(27, 31, 59, 0.16)",
            }}
          >
            <Typography sx={{ fontWeight: 700, fontSize: "0.9rem" }}>
              Hi {firstName}! 👋
            </Typography>
            <Typography variant="body2" sx={{ color: tokens.muted }}>
              Need a hand with a ticket or a policy question?
            </Typography>
          </ButtonBase>
          <IconButton
            aria-label="Dismiss"
            size="small"
            onClick={dismissTeaser}
            sx={{ position: "absolute", top: 6, right: 6, "& svg": { fontSize: 16 } }}
          >
            <CloseIcon />
          </IconButton>
        </Box>
      ) : null}

      {/* Launcher */}
      <Box
        sx={{
          position: "fixed",
          right: 24,
          bottom: 24,
          zIndex: (theme) => theme.zIndex.modal - 1,
          // Hidden while the panel covers its spot: always when expanded, and on
          // phones where the panel is full screen.
          display: !open ? "block" : expanded ? "none" : { xs: "none", sm: "block" },
        }}
      >
        <Badge
          overlap="circular"
          color="secondary"
          variant="dot"
          invisible={!pending || open}
          sx={{
            "& .MuiBadge-dot": {
              width: 14,
              height: 14,
              borderRadius: "50%",
              border: "2px solid #fff",
            },
          }}
        >
          <ButtonBase
            ref={launcherRef}
            onClick={toggle}
            aria-label={open ? "Close chat with Flo" : "Chat with Flo"}
            aria-expanded={open}
            sx={{
              width: 60,
              height: 60,
              borderRadius: "50%",
              background: tokens.gradient,
              color: "#fff",
              boxShadow: "0 10px 24px rgba(59, 91, 253, 0.4)",
              transition: `transform 300ms ${ease.spring}`,
              "&:hover": { transform: "scale(1.08) rotate(-4deg)" },
              "&:active": { transform: "scale(0.94)" },
              ...(open
                ? {}
                : {
                    "@keyframes breathe": keyframes.breathe,
                    animation: "breathe 2.8s ease-out infinite",
                  }),
              "&.Mui-focusVisible": {
                outline: `3px solid ${pastel.lavender.fg}`,
                outlineOffset: 3,
              },
              "& svg": {
                fontSize: 28,
              },
              "@media (prefers-reduced-motion: reduce)": {
                transition: "none",
                animation: "none",
                "&:hover": { transform: "none" },
              },
            }}
          >
            {open ? <KeyboardArrowDownIcon /> : <AutoAwesomeIcon />}
          </ButtonBase>
        </Badge>
      </Box>
    </>
  );
}

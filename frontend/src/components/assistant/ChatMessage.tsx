import Box from "@mui/material/Box";
import Stack from "@mui/material/Stack";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import BlockOutlinedIcon from "@mui/icons-material/BlockOutlined";
import BoltOutlinedIcon from "@mui/icons-material/BoltOutlined";
import CheckCircleOutlineIcon from "@mui/icons-material/CheckCircleOutline";
import HelpOutlineIcon from "@mui/icons-material/HelpOutline";
import HourglassTopIcon from "@mui/icons-material/HourglassTop";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import SyncIcon from "@mui/icons-material/Sync";
import type { ReactNode } from "react";

import { ease, keyframes, noMotion } from "../../theme/motion";
import { pastel } from "../../theme/palette";
import type {
  AssistantSource,
  AssistantTicketCard,
  AssistantToolCall,
} from "../../types";
import {
  EVIDENCE_LABEL,
  evidenceKind,
  type EvidenceKind,
} from "../../utils/assistantEvidence";
import { MessageMarkdown } from "./MessageMarkdown";
import { Provenance } from "./Provenance";
import { TicketCard } from "./TicketCard";
import { RAIL_WIDTH, tokens } from "./tokens";

export interface ChatEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  route?: string | null;
  sources?: AssistantSource[];
  toolCalls?: AssistantToolCall[];
  tickets?: AssistantTicketCard[];
  degraded?: boolean;
  /** Arrived during this visit (not loaded from history): play entrance effects. */
  fresh?: boolean;
}

/** The text prompt is redundant once the Confirm / Cancel buttons are shown. */
const CONFIRM_PROMPT = /\n*Shall I go ahead\?[^\n]*$/;

/** Keep cards for tickets the reply is about; search results can be long. */
const MAX_TICKET_CARDS = 3;

const TAG: Record<EvidenceKind, { fg: string; tint: string; icon: ReactNode } | null> =
  {
    knowledge: { ...pastel.lavender, icon: <MenuBookOutlinedIcon /> },
    live: { ...pastel.mint, icon: <SyncIcon /> },
    changed: { ...pastel.mint, icon: <CheckCircleOutlineIcon /> },
    confirm: { ...pastel.peach, icon: <HourglassTopIcon /> },
    denied: { ...pastel.rose, icon: <ShieldOutlinedIcon /> },
    refused: { ...pastel.rose, icon: <BlockOutlinedIcon /> },
    limited: { ...pastel.lemon, icon: <BoltOutlinedIcon /> },
    abstain: { ...pastel.slate, icon: <HelpOutlineIcon /> },
    plain: null,
  };

/** Flo's avatar. `thinking` spins a rainbow ring around it. */
export function FloAvatar({
  size = RAIL_WIDTH,
  thinking = false,
  twinkle = true,
}: {
  size?: number;
  thinking?: boolean;
  twinkle?: boolean;
}) {
  return (
    <Box
      aria-hidden
      sx={{ position: "relative", width: size, height: size, flexShrink: 0 }}
    >
      {thinking ? (
        <Box
          sx={{
            position: "absolute",
            inset: -3,
            borderRadius: "50%",
            background:
              "conic-gradient(from 0deg, #3B5BFD, #7B5CFA, #E03159, #F76707, #0CA678, #3B5BFD)",
            "@keyframes orbit": keyframes.orbit,
            animation: "orbit 1.1s linear infinite",
            ...noMotion,
          }}
        />
      ) : null}
      <Box
        sx={{
          position: "relative",
          width: size,
          height: size,
          borderRadius: "50%",
          display: "grid",
          placeItems: "center",
          background: tokens.gradient,
          color: "#fff",
          boxShadow: thinking ? "0 0 0 2px #fff" : "0 6px 14px rgba(59, 91, 253, 0.28)",
          "& svg": {
            fontSize: size * 0.5,
            ...(twinkle
              ? {
                  "@keyframes twinkle": keyframes.twinkle,
                  animation: `twinkle 3.2s ${ease.inOut} infinite`,
                  ...noMotion,
                }
              : {}),
          },
        }}
      >
        <AutoAwesomeIcon />
      </Box>
    </Box>
  );
}

/** Small pastel tag saying what a reply is based on. */
export function EvidenceTag({
  kind,
  animate,
}: {
  kind: EvidenceKind;
  animate?: boolean;
}) {
  const tag = TAG[kind];
  if (!tag) return null;
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.5,
        px: 1,
        py: 0.25,
        mb: 0.75,
        borderRadius: 999,
        fontSize: "0.75rem",
        fontWeight: 700,
        color: tag.fg,
        bgcolor: tag.tint,
        "& svg": { fontSize: 14 },
        transformOrigin: "left center",
        ...(animate
          ? {
              "@keyframes tagPop": keyframes.popIn,
              animation: `tagPop 420ms ${ease.spring} 200ms both`,
              ...noMotion,
            }
          : {}),
      }}
    >
      {tag.icon}
      {EVIDENCE_LABEL[kind]}
    </Box>
  );
}

const CONFETTI_COLORS = [
  "#3B5BFD",
  "#7B5CFA",
  "#0CA678",
  "#F76707",
  "#E03159",
  "#F5B300",
];

/** A small celebratory burst when a ticket change succeeds. */
function Confetti() {
  const pieces = Array.from({ length: 18 }, (_, i) => {
    const angle = (i / 18) * Math.PI * 2;
    const distance = 60 + (i % 3) * 22;
    return {
      dx: `${Math.round(Math.cos(angle) * distance)}px`,
      dy: `${Math.round(Math.sin(angle) * distance - 20)}px`,
      rot: `${(i * 47) % 360}deg`,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      round: i % 3 === 0,
    };
  });
  return (
    <Box
      aria-hidden
      sx={{
        position: "absolute",
        left: 18,
        top: 18,
        pointerEvents: "none",
        [`@media (prefers-reduced-motion: reduce)`]: { display: "none" },
      }}
    >
      {pieces.map((p, i) => (
        <Box
          key={i}
          style={
            {
              "--dx": p.dx,
              "--dy": p.dy,
              "--rot": p.rot,
            } as React.CSSProperties
          }
          sx={{
            position: "absolute",
            width: p.round ? 7 : 6,
            height: p.round ? 7 : 10,
            borderRadius: p.round ? "50%" : "2px",
            bgcolor: p.color,
            opacity: 0,
            "@keyframes confetti": keyframes.confetti,
            animation: `confetti 900ms ${ease.out} ${150 + (i % 4) * 30}ms forwards`,
          }}
        />
      ))}
    </Box>
  );
}

/** Flo is working on a reply. */
export function TypingBubble() {
  return (
    <Stack
      direction="row"
      spacing={1.25}
      alignItems="flex-end"
      sx={{
        mb: 2.5,
        "@keyframes inLeft": keyframes.slideFromLeft,
        animation: `inLeft 320ms ${ease.out} both`,
        ...noMotion,
      }}
    >
      <FloAvatar thinking twinkle={false} />
      <Box
        role="status"
        aria-label="Flo is working on it"
        sx={{
          display: "flex",
          gap: 0.6,
          px: 2,
          py: 1.5,
          borderRadius: "20px 20px 20px 6px",
          bgcolor: tokens.bubble,
        }}
      >
        {[0, 1, 2].map((i) => (
          <Box
            key={i}
            sx={{
              width: 7,
              height: 7,
              borderRadius: "50%",
              background: tokens.gradient,
              "@keyframes typing": {
                "0%, 80%, 100%": {
                  opacity: 0.3,
                  transform: "translateY(0) scale(0.9)",
                },
                "40%": { opacity: 1, transform: "translateY(-4px) scale(1.1)" },
              },
              animation: `typing 1.1s ${i * 0.15}s infinite ${ease.inOut}`,
              ...noMotion,
            }}
          />
        ))}
      </Box>
    </Stack>
  );
}

interface ChatMessageProps {
  entry: ChatEntry;
  /** Rendered under the reply, e.g. the confirmation card. */
  footer?: ReactNode;
}

export function ChatMessage({ entry, footer }: ChatMessageProps) {
  if (entry.role === "user") {
    return (
      <Stack
        alignItems="flex-end"
        sx={{
          mb: 2.5,
          pl: 6,
          ...(entry.fresh
            ? {
                "@keyframes inRight": keyframes.slideFromRight,
                animation: `inRight 380ms ${ease.spring} both`,
                ...noMotion,
              }
            : {}),
        }}
      >
        <Box
          sx={{
            px: 2,
            py: 1.25,
            maxWidth: { xs: "100%", md: "75%" },
            background: tokens.gradient,
            color: "#fff",
            borderRadius: "20px 20px 6px 20px",
            boxShadow: "0 6px 16px rgba(59, 91, 253, 0.22)",
          }}
        >
          <MessageMarkdown text={entry.content} inverted />
        </Box>
      </Stack>
    );
  }

  const kind = evidenceKind({ ...entry, pending: Boolean(footer) });
  const tickets = entry.tickets ?? [];
  const mentioned = tickets.filter((t) => entry.content.includes(`#${t.id}`));
  const cards = (mentioned.length > 0 ? mentioned : tickets).slice(0, MAX_TICKET_CARDS);
  const text = footer
    ? entry.content.replace(CONFIRM_PROMPT, "").trim()
    : entry.content;
  const fresh = Boolean(entry.fresh);

  return (
    <Stack
      direction="row"
      spacing={1.25}
      alignItems="flex-end"
      sx={{
        mb: 2.5,
        position: "relative",
        ...(fresh
          ? {
              "@keyframes inLeft": keyframes.slideFromLeft,
              animation: `inLeft 420ms ${ease.spring} both`,
              ...noMotion,
            }
          : {}),
      }}
    >
      <FloAvatar />
      <Box
        sx={{
          position: "relative",
          minWidth: 0,
          maxWidth: { xs: "calc(100% - 46px)", md: 640 },
          px: 2,
          py: 1.5,
          borderRadius: "20px 20px 20px 6px",
          bgcolor: tokens.bubble,
        }}
      >
        {fresh && kind === "changed" ? <Confetti /> : null}
        <EvidenceTag kind={kind} animate={fresh} />
        <Box
          sx={
            fresh
              ? {
                  // Streaming reveal: a soft mask wipes the reply in, top to bottom.
                  maskImage:
                    "linear-gradient(to bottom, #000 0%, #000 50%, transparent 75%)",
                  maskSize: "100% 220%",
                  maskRepeat: "no-repeat",
                  "@keyframes reveal": keyframes.reveal,
                  animation: `reveal 900ms ${ease.out} 120ms both`,
                  ...noMotion,
                }
              : undefined
          }
        >
          <MessageMarkdown text={text} />
          {cards.length > 0 ? (
            <Stack spacing={1} sx={{ mt: 1.5 }}>
              {cards.map((ticket) => (
                <TicketCard key={ticket.id} ticket={ticket} />
              ))}
            </Stack>
          ) : null}
        </Box>
        {footer}
        <Provenance
          route={entry.route}
          sources={entry.sources}
          toolCalls={entry.toolCalls}
        />
      </Box>
    </Stack>
  );
}

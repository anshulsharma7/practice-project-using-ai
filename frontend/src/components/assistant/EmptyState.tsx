import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";
import ConfirmationNumberOutlinedIcon from "@mui/icons-material/ConfirmationNumberOutlined";
import EditNoteOutlinedIcon from "@mui/icons-material/EditNoteOutlined";
import MenuBookOutlinedIcon from "@mui/icons-material/MenuBookOutlined";
import WavingHandIcon from "@mui/icons-material/WavingHand";
import type { ReactNode } from "react";

import { ease, keyframes, noMotion } from "../../theme/motion";
import { pastel } from "../../theme/palette";
import { FloAvatar } from "./ChatMessage";
import { tokens } from "./tokens";

const STARTERS: {
  title: string;
  blurb: string;
  icon: ReactNode;
  color: { fg: string; tint: string };
  prompts: string[];
}[] = [
  {
    title: "Ask about a policy",
    blurb: "SLAs, priorities, how things work",
    icon: <MenuBookOutlinedIcon />,
    color: pastel.lavender,
    prompts: [
      "What is your ticket resolution or SLA policy?",
      "My issue is affecting all users. What priority should I select?",
    ],
  },
  {
    title: "Check your tickets",
    blurb: "Live status and latest updates",
    icon: <ConfirmationNumberOutlinedIcon />,
    color: pastel.mint,
    prompts: [
      "What is the current status of my refund ticket?",
      "I contacted you yesterday about my refund. Is there any update?",
    ],
  },
  {
    title: "Make a change",
    blurb: "Create, comment, close, always with your OK",
    icon: <EditNoteOutlinedIcon />,
    color: pastel.peach,
    prompts: [
      "Create a ticket for an issue with login.",
      "Please close my ticket #1003.",
    ],
  },
];

interface EmptyStateProps {
  name: string;
  composer: ReactNode;
  onPick: (prompt: string) => void;
}

/** First screen of a conversation: Flo says hi, composer, starter tiles. */
export function EmptyState({ name, composer, onPick }: EmptyStateProps) {
  return (
    <Box sx={{ maxWidth: 820, mx: "auto", pt: { xs: 2, md: 5 }, pb: 4 }}>
      <Box
        sx={{
          textAlign: "center",
          mb: 3.5,
          "@keyframes heroIn": keyframes.fadeUp,
          animation: `heroIn 600ms ${ease.out} both`,
          ...noMotion,
        }}
      >
        <Box
          sx={{
            position: "relative",
            display: "inline-flex",
            mb: 2.5,
            "@keyframes float": keyframes.float,
            animation: `float 4.5s ${ease.inOut} infinite`,
            ...noMotion,
          }}
        >
          <FloAvatar size={72} />
          {/* sparkles orbiting Flo */}
          <Box
            aria-hidden
            sx={{
              position: "absolute",
              inset: -22,
              "@keyframes orbit": keyframes.orbit,
              animation: "orbit 9s linear infinite",
              ...noMotion,
            }}
          >
            {[
              { top: 0, left: "50%", c: "#F5B300", s: 10 },
              { bottom: 6, left: 4, c: "#0CA678", s: 8 },
              { top: "40%", right: -2, c: "#E03159", s: 7 },
            ].map((dot, i) => (
              <Box
                key={i}
                sx={{
                  position: "absolute",
                  ...dot,
                  width: dot.s,
                  height: dot.s,
                  borderRadius: "50%",
                  bgcolor: dot.c,
                  boxShadow: `0 0 10px ${dot.c}`,
                  "@keyframes twinkle": keyframes.twinkle,
                  animation: `twinkle 2.4s ${ease.inOut} ${i * 0.6}s infinite`,
                  ...noMotion,
                }}
              />
            ))}
          </Box>
        </Box>
        <Typography
          component="h2"
          sx={{
            fontSize: { xs: "1.75rem", md: "2.375rem" },
            fontWeight: 800,
            lineHeight: 1.15,
            letterSpacing: "-0.03em",
            color: tokens.text,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 1,
          }}
        >
          Hi {name}!
          <Box
            component="span"
            aria-hidden
            sx={{
              display: "inline-flex",
              color: "#F5B300",
              "& svg": { fontSize: "0.9em" },
              transformOrigin: "70% 80%",
              "@keyframes wave": {
                "0%, 60%, 100%": { transform: "rotate(0deg)" },
                "15%, 45%": { transform: "rotate(14deg)" },
                "30%": { transform: "rotate(-8deg)" },
              },
              animation: "wave 1.6s ease-in-out 0.3s 1",
              "@media (prefers-reduced-motion: reduce)": { animation: "none" },
            }}
          >
            <WavingHandIcon />
          </Box>
        </Typography>
        <Typography
          sx={{
            color: tokens.muted,
            fontSize: "1.0625rem",
            mt: 1,
            mx: "auto",
            maxWidth: 520,
          }}
        >
          I'm Flo, your TaskFlow helper. I can explain our policies, check your tickets
          live, and make changes once you say OK.
        </Typography>
      </Box>

      <Box
        sx={{
          maxWidth: 680,
          mx: "auto",
          "@keyframes composerIn": keyframes.fadeUp,
          animation: `composerIn 600ms ${ease.out} 120ms both`,
          ...noMotion,
        }}
      >
        {composer}
      </Box>

      <Box
        sx={{
          mt: 4,
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "repeat(3, 1fr)" },
          gap: 2,
        }}
      >
        {STARTERS.map((group, index) => (
          <Box
            key={group.title}
            sx={{
              p: 2,
              borderRadius: "22px",
              bgcolor: group.color.tint,
              "@keyframes tileIn": keyframes.fadeUp,
              animation: `tileIn 600ms ${ease.out} ${240 + index * 110}ms both`,
              transition: `transform 350ms ${ease.spring}, box-shadow 250ms`,
              "&:hover": {
                transform: "translateY(-4px) rotate(-0.4deg)",
                boxShadow: `0 16px 32px ${group.color.fg}22`,
              },
              ...noMotion,
            }}
          >
            <Box sx={{ mb: 1.5 }}>
              <Box
                aria-hidden
                sx={{
                  width: 40,
                  height: 40,
                  mb: 1.25,
                  borderRadius: "13px",
                  display: "grid",
                  placeItems: "center",
                  bgcolor: "#fff",
                  color: group.color.fg,
                  "& svg": { fontSize: 22 },
                }}
              >
                {group.icon}
              </Box>
              <Typography variant="subtitle1" component="h3" sx={{ lineHeight: 1.3 }}>
                {group.title}
              </Typography>
              <Typography variant="body2" sx={{ color: tokens.muted }}>
                {group.blurb}
              </Typography>
            </Box>
            {group.prompts.map((prompt) => (
              <ButtonBase
                key={prompt}
                onClick={() => onPick(prompt)}
                sx={{
                  width: "100%",
                  display: "block",
                  textAlign: "left",
                  mt: 1,
                  px: 1.5,
                  py: 1.1,
                  borderRadius: "14px",
                  bgcolor: "#fff",
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                  lineHeight: 1.45,
                  color: tokens.text,
                  boxShadow: "0 1px 2px rgba(27, 31, 59, 0.06)",
                  transition: "transform 140ms, box-shadow 140ms",
                  "&:hover": {
                    transform: "translateY(-2px)",
                    boxShadow: "0 8px 18px rgba(27, 31, 59, 0.10)",
                  },
                  "&.Mui-focusVisible": {
                    outline: `2px solid ${group.color.fg}`,
                    outlineOffset: 2,
                  },
                  "@media (prefers-reduced-motion: reduce)": {
                    transition: "none",
                    "&:hover": { transform: "none" },
                  },
                }}
              >
                {prompt}
              </ButtonBase>
            ))}
          </Box>
        ))}
      </Box>
    </Box>
  );
}

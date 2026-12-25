import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import Typography from "@mui/material/Typography";

import { useAssistant } from "../../assistant/assistantContext";
import { ease, keyframes, noMotion } from "../../theme/motion";
import { palette } from "../../theme/palette";
import { FloAvatar } from "../assistant/ChatMessage";

const QUESTIONS = [
  "What's the response target for a P1 ticket?",
  "How should I pick a ticket's priority?",
  "What's the difference between Resolved and Closed?",
];

/** Gradient banner that opens Flo with a ready-made question. */
export function AskFloCard() {
  const { askFlo } = useAssistant();
  return (
    <Box
      component="section"
      aria-label="Ask Flo"
      sx={{
        position: "relative",
        overflow: "hidden",
        p: { xs: 2.25, md: 3 },
        borderRadius: "24px",
        color: "#fff",
        background: "linear-gradient(120deg, #3B5BFD 0%, #7B5CFA 55%, #B45CE0 100%)",
        boxShadow: "0 16px 40px rgba(59, 91, 253, 0.28)",
        display: "flex",
        flexDirection: { xs: "column", md: "row" },
        alignItems: { md: "center" },
        gap: { xs: 2, md: 3 },
        "@keyframes cardIn": keyframes.fadeUp,
        animation: `cardIn 560ms ${ease.out} 420ms both`,
        // drifting light blobs
        "&::before, &::after": {
          content: '""',
          position: "absolute",
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(255,255,255,0.28), transparent 65%)",
          "@keyframes drift": keyframes.drift,
        },
        "&::before": {
          width: 260,
          height: 260,
          right: -60,
          top: -120,
          animation: "drift 18s ease-in-out infinite",
        },
        "&::after": {
          width: 200,
          height: 200,
          left: "35%",
          bottom: -140,
          animation: "drift 24s ease-in-out infinite reverse",
        },
        "& > *": { position: "relative" },
        ...noMotion,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }}>
        <Box
          sx={{
            borderRadius: "50%",
            boxShadow: "0 0 0 4px rgba(255,255,255,0.25)",
            "@keyframes float": keyframes.float,
            animation: `float 4.5s ${ease.inOut} infinite`,
            ...noMotion,
          }}
        >
          <FloAvatar size={52} />
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 800, fontSize: "1.125rem", lineHeight: 1.2 }}>
            Questions about the numbers?
          </Typography>
          <Typography variant="body2" sx={{ opacity: 0.9 }}>
            Ask Flo. Answers come straight from our support policies.
          </Typography>
        </Box>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, ml: { md: "auto" } }}>
        {QUESTIONS.map((question) => (
          <ButtonBase
            key={question}
            onClick={() => askFlo(question)}
            sx={{
              px: 1.75,
              py: 1,
              borderRadius: 999,
              fontSize: "0.8125rem",
              fontWeight: 700,
              color: palette.ink,
              bgcolor: "rgba(255,255,255,0.92)",
              transition: `transform 250ms ${ease.spring}, background-color 200ms`,
              "&:hover": { bgcolor: "#fff", transform: "translateY(-2px)" },
              "&.Mui-focusVisible": { outline: "2px solid #fff", outlineOffset: 2 },
              ...noMotion,
            }}
          >
            {question}
          </ButtonBase>
        ))}
      </Box>
    </Box>
  );
}

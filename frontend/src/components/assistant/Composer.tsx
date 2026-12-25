import Box from "@mui/material/Box";
import IconButton from "@mui/material/IconButton";
import InputBase from "@mui/material/InputBase";
import Typography from "@mui/material/Typography";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import { useState, type FormEvent, type KeyboardEvent, type Ref } from "react";

import { ease, keyframes, noMotion } from "../../theme/motion";

import { tokens } from "./tokens";

interface ComposerProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  disabled?: boolean;
  inputRef?: Ref<HTMLTextAreaElement>;
  size?: "large" | "regular";
  hint?: string;
}

export function Composer({
  value,
  onChange,
  onSend,
  disabled,
  inputRef,
  size = "regular",
  hint,
}: ComposerProps) {
  const large = size === "large";
  // Each send replays the arrow's fly-up animation.
  const [flights, setFlights] = useState(0);

  function submit() {
    if (!value.trim() || disabled) return;
    setFlights((n) => n + 1);
    onSend();
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    submit();
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <Box component="form" onSubmit={onSubmit}>
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-end",
          gap: 1,
          pl: 2.25,
          pr: 1,
          py: large ? 1.25 : 0.75,
          borderRadius: large ? "28px" : "24px",
          border: "2px solid transparent",
          // White fill + gradient border; the border lights up and flows on focus.
          background: `linear-gradient(#fff, #fff) padding-box, linear-gradient(90deg, ${tokens.rail}, ${tokens.rail}) border-box`,
          boxShadow: large
            ? "0 10px 30px rgba(59, 91, 253, 0.10)"
            : "0 2px 10px rgba(27, 31, 59, 0.06)",
          transition: `box-shadow 250ms ${ease.out}`,
          "&:focus-within": {
            background:
              "linear-gradient(#fff, #fff) padding-box, linear-gradient(90deg, #3B5BFD, #7B5CFA, #E03159, #7B5CFA, #3B5BFD) border-box",
            backgroundSize: "100% 100%, 300% 100%",
            boxShadow: `0 0 0 5px ${tokens.inkSoft}, 0 12px 30px rgba(59, 91, 253, 0.16)`,
            "@keyframes borderFlow": {
              from: { backgroundPosition: "0 0, 0% 0" },
              to: { backgroundPosition: "0 0, 300% 0" },
            },
            animation: "borderFlow 6s linear infinite",
          },
          ...noMotion,
        }}
      >
        <InputBase
          multiline
          maxRows={6}
          fullWidth
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={onKeyDown}
          inputRef={inputRef}
          placeholder={
            large
              ? "Ask about a policy, or about one of your tickets"
              : "Reply, or ask something new"
          }
          inputProps={{ "aria-label": "Message", maxLength: 4000 }}
          sx={{ py: 0.75, fontSize: large ? "1.0625rem" : "0.9375rem" }}
        />
        <IconButton
          type="submit"
          aria-label="Send message"
          disabled={disabled || !value.trim()}
          sx={{
            width: large ? 44 : 38,
            height: large ? 44 : 38,
            flexShrink: 0,
            background: tokens.gradient,
            color: "#fff",
            boxShadow: "0 6px 14px rgba(59, 91, 253, 0.3)",
            "&:hover": { filter: "brightness(1.06)" },
            "&.Mui-disabled": {
              background: "#E7E9F3",
              color: "#9096B4",
              boxShadow: "none",
            },
            "&.Mui-focusVisible": {
              outline: `2px solid ${tokens.ink}`,
              outlineOffset: 2,
            },
          }}
        >
          <Box
            key={flights}
            component="span"
            sx={{
              display: "flex",
              ...(flights > 0
                ? {
                    "@keyframes flyUp": keyframes.flyUp,
                    animation: `flyUp 520ms ${ease.inOut}`,
                    ...noMotion,
                  }
                : {}),
            }}
          >
            <ArrowUpwardIcon fontSize="small" />
          </Box>
        </IconButton>
      </Box>
      {hint ? (
        <Typography
          variant="caption"
          sx={{ display: "block", mt: 0.75, px: 1, color: tokens.muted }}
        >
          {hint}
        </Typography>
      ) : null}
    </Box>
  );
}

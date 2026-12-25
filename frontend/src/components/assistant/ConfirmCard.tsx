import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import HourglassTopIcon from "@mui/icons-material/HourglassTop";

import type { AssistantPendingAction } from "../../types";
import { PENDING_ACTION_LABELS } from "../../utils/assistantLabels";
import { keyframes, noMotion } from "../../theme/motion";
import { tokens } from "./tokens";

interface ConfirmCardProps {
  action: AssistantPendingAction;
  disabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Nothing changes in the ticket system until the user presses Confirm. */
export function ConfirmCard({
  action,
  disabled,
  onConfirm,
  onCancel,
}: ConfirmCardProps) {
  return (
    <Box
      role="group"
      aria-label="Action waiting for confirmation"
      sx={{
        mt: 1.5,
        p: 2,
        borderRadius: "18px",
        position: "relative",
        bgcolor: "#fff",
      }}
    >
      {/* Dashed outline that slowly "marches" to draw the eye to the decision. */}
      <Box
        component="svg"
        aria-hidden
        sx={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          overflow: "visible",
          pointerEvents: "none",
          "& rect": {
            width: "calc(100% - 2px)",
            height: "calc(100% - 2px)",
            "@keyframes march": keyframes.march,
            animation: "march 1.2s linear infinite",
            ...noMotion,
          },
        }}
      >
        <rect
          x="1"
          y="1"
          rx="18"
          fill="none"
          stroke={tokens.signal}
          strokeWidth="2"
          strokeDasharray="12 12"
        />
      </Box>
      <Stack direction="row" spacing={1.25} alignItems="flex-start">
        <Box
          aria-hidden
          sx={{
            width: 32,
            height: 32,
            borderRadius: "10px",
            display: "grid",
            placeItems: "center",
            bgcolor: tokens.signalSoft,
            color: tokens.signal,
            "& svg": { fontSize: 18 },
          }}
        >
          <HourglassTopIcon />
        </Box>
        <Box>
          <Typography variant="subtitle2" sx={{ color: tokens.text }}>
            {PENDING_ACTION_LABELS[action.tool] ?? "Go ahead with this?"}
          </Typography>
          <Typography variant="caption" sx={{ color: tokens.muted }}>
            Nothing has changed yet. Your permissions are checked again when you
            confirm.
          </Typography>
        </Box>
      </Stack>
      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <Button
          variant="contained"
          size="small"
          onClick={onConfirm}
          disabled={disabled}
        >
          Yes, go ahead
        </Button>
        <Button
          size="small"
          onClick={onCancel}
          disabled={disabled}
          sx={{ color: tokens.muted }}
        >
          Cancel
        </Button>
      </Stack>
    </Box>
  );
}

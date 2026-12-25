import Box from "@mui/material/Box";

import { STATUS_DOT, STATUS_TINT } from "./tokens";

/** Quiet status indicator (dot + label) for dense assistant surfaces. */
export function StatusPill({ status }: { status: string }) {
  const color = STATUS_DOT[status] ?? "#6b7680";
  return (
    <Box
      component="span"
      aria-label={`Status: ${status}`}
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.75,
        px: 1,
        py: 0.25,
        borderRadius: 999,
        fontSize: "0.75rem",
        fontWeight: 600,
        whiteSpace: "nowrap",
        color,
        bgcolor: STATUS_TINT[status] ?? "#EEF1F2",
      }}
    >
      <Box
        component="span"
        aria-hidden
        sx={{ width: 6, height: 6, borderRadius: "50%", bgcolor: color }}
      />
      {status}
    </Box>
  );
}

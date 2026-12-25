import { createTheme } from "@mui/material/styles";

import { palette } from "./palette";

const FONT = '"Montserrat", "Helvetica Neue", Arial, sans-serif';

export const theme = createTheme({
  palette: {
    mode: "light",
    primary: { main: palette.brand, dark: palette.brandHover, contrastText: "#fff" },
    secondary: { main: palette.saffron, contrastText: "#fff" },
    success: { main: palette.success },
    error: { main: palette.danger },
    warning: { main: palette.saffron },
    text: { primary: palette.ink, secondary: palette.muted },
    divider: palette.line,
    background: { default: palette.canvas, paper: palette.surface },
    action: { hover: "rgba(59, 91, 253, 0.05)", selected: palette.brandTint },
  },
  shape: { borderRadius: 14 },
  typography: {
    fontFamily: FONT,
    fontSize: 14,
    h4: {
      fontSize: "1.875rem",
      fontWeight: 800,
      letterSpacing: "-0.025em",
      lineHeight: 1.2,
    },
    h5: { fontSize: "1.375rem", fontWeight: 700, letterSpacing: "-0.015em" },
    h6: { fontSize: "1.0625rem", fontWeight: 700, letterSpacing: "-0.01em" },
    subtitle1: { fontWeight: 700 },
    subtitle2: { fontWeight: 700, fontSize: "0.875rem" },
    body1: { fontSize: "0.9375rem", lineHeight: 1.6 },
    body2: { fontSize: "0.875rem", lineHeight: 1.55 },
    caption: { fontSize: "0.75rem", lineHeight: 1.5 },
    button: { textTransform: "none", fontWeight: 700, letterSpacing: 0 },
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: { body: { WebkitFontSmoothing: "antialiased" } },
    },
    MuiButton: {
      defaultProps: { disableElevation: true },
      styleOverrides: {
        root: {
          borderRadius: 999,
          paddingInline: 18,
          transition:
            "transform 160ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 200ms",
          "&:active": { transform: "scale(0.96)" },
          "@media (prefers-reduced-motion: reduce)": {
            "&:active": { transform: "none" },
          },
        },
        containedPrimary: {
          boxShadow: "0 6px 16px rgba(59, 91, 253, 0.25)",
          "&:hover": { boxShadow: "0 8px 20px rgba(59, 91, 253, 0.32)" },
        },
        outlined: { borderColor: palette.lineStrong, color: palette.ink },
      },
    },
    MuiPaper: {
      styleOverrides: {
        outlined: { borderColor: palette.line, boxShadow: palette.shadowSoft },
        rounded: { borderRadius: 20 },
      },
    },
    MuiOutlinedInput: {
      styleOverrides: {
        root: {
          borderRadius: 14,
          backgroundColor: palette.surface,
          "& .MuiOutlinedInput-notchedOutline": { borderColor: palette.lineStrong },
          "&:hover .MuiOutlinedInput-notchedOutline": { borderColor: palette.faint },
        },
      },
    },
    MuiChip: { styleOverrides: { root: { borderRadius: 999, fontWeight: 700 } } },
    MuiTableCell: {
      styleOverrides: {
        root: { borderColor: palette.line },
        head: { color: palette.muted, fontWeight: 700, fontSize: "0.8125rem" },
      },
    },
    MuiTableRow: {
      styleOverrides: {
        root: { "&.MuiTableRow-hover:hover": { backgroundColor: "#F8F9FF" } },
      },
    },
    MuiAlert: { styleOverrides: { root: { borderRadius: 14 } } },
    MuiTooltip: {
      styleOverrides: {
        tooltip: { backgroundColor: palette.ink, fontSize: "0.75rem", borderRadius: 8 },
      },
    },
  },
});

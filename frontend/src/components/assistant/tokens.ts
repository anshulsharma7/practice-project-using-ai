import { palette, pastel, statusColors } from "../../theme/palette";

/** Assistant tokens, derived from the app palette so every page stays consistent. */
export const tokens = {
  ink: palette.brand,
  inkSoft: palette.brandTint,
  gradient: palette.brandGradient,
  signal: pastel.peach.fg,
  signalSoft: pastel.peach.tint,
  sage: pastel.mint.fg,
  sageSoft: pastel.mint.tint,
  alert: pastel.rose.fg,
  alertSoft: pastel.rose.tint,
  amber: pastel.lemon.fg,
  amberSoft: pastel.lemon.tint,
  mist: palette.canvas,
  rail: palette.line,
  muted: palette.muted,
  text: palette.ink,
  bubble: "#F2F3FA",
  shadow: palette.shadow,
} as const;

export const STATUS_DOT: Record<string, string> = Object.fromEntries(
  Object.entries(statusColors).map(([status, c]) => [status, c.fg]),
);

export const STATUS_TINT: Record<string, string> = Object.fromEntries(
  Object.entries(statusColors).map(([status, c]) => [status, c.tint]),
);

/** Size of Flo's avatar; also used to indent things aligned with replies. */
export const RAIL_WIDTH = 36;

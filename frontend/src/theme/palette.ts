/**
 * "Friendly" design tokens: a confident blue for actions, a pastel family
 * where each kind of thing has its own soft colour, deep navy text.
 */
export const palette = {
  ink: "#1B1F3B",
  brand: "#3B5BFD",
  brandHover: "#2C47E0",
  brandTint: "#ECEFFF",
  brandGradient: "linear-gradient(135deg, #3B5BFD 0%, #7B5CFA 100%)",
  canvas: "#F5F6FB",
  surface: "#FFFFFF",
  line: "#E7E9F3",
  lineStrong: "#D5D9EA",
  muted: "#5D6487",
  faint: "#9096B4",
  saffron: "#F08C00",
  saffronTint: "#FFF1DE",
  success: "#0CA678",
  successTint: "#DDF6EC",
  danger: "#E03159",
  dangerTint: "#FFE6EC",
  shadow: "0 8px 24px rgba(59, 91, 253, 0.08), 0 2px 6px rgba(27, 31, 59, 0.04)",
  shadowSoft: "0 2px 10px rgba(27, 31, 59, 0.05)",
} as const;

/** Pastel pairs: `fg` for icons/text, `tint` for soft backgrounds. */
export const pastel = {
  lavender: { fg: "#7048E8", tint: "#EFEAFF" },
  mint: { fg: "#0CA678", tint: "#DDF6EC" },
  peach: { fg: "#F76707", tint: "#FFEBDC" },
  sky: { fg: "#1C7ED6", tint: "#E3F0FF" },
  rose: { fg: "#E03159", tint: "#FFE6EC" },
  lemon: { fg: "#D99100", tint: "#FFF4CC" },
  slate: { fg: "#5D6487", tint: "#ECEEF6" },
} as const;

export const statusColors = {
  Open: pastel.sky,
  "In Progress": pastel.peach,
  Resolved: pastel.mint,
  Closed: pastel.slate,
  Cancelled: pastel.rose,
} as const;

export const priorityColors = {
  low: pastel.slate,
  medium: pastel.sky,
  high: pastel.rose,
} as const;

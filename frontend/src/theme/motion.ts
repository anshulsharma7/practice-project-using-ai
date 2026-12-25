/**
 * Motion language: one set of easings and keyframes so every animation feels
 * related. Everything is disabled under `prefers-reduced-motion`.
 */
export const ease = {
  /** Friendly overshoot for things that appear. */
  spring: "cubic-bezier(0.34, 1.56, 0.64, 1)",
  /** Calm deceleration for things that move into place. */
  out: "cubic-bezier(0.22, 1, 0.36, 1)",
  inOut: "cubic-bezier(0.65, 0, 0.35, 1)",
} as const;

export const REDUCED = "@media (prefers-reduced-motion: reduce)";

/** Spread into an sx object to switch animations/transitions off for reduced motion. */
export const noMotion = {
  [REDUCED]: { animation: "none !important", transition: "none !important" },
} as const;

export const keyframes = {
  fadeUp: {
    from: { opacity: 0, transform: "translateY(12px)" },
    to: { opacity: 1, transform: "none" },
  },
  popIn: {
    "0%": { opacity: 0, transform: "scale(0.6)" },
    "100%": { opacity: 1, transform: "scale(1)" },
  },
  slideFromLeft: {
    from: { opacity: 0, transform: "translateX(-14px) scale(0.97)" },
    to: { opacity: 1, transform: "none" },
  },
  slideFromRight: {
    from: { opacity: 0, transform: "translateX(14px) scale(0.97)" },
    to: { opacity: 1, transform: "none" },
  },
  /** Streaming reveal: a soft mask wipes the text in top to bottom. */
  reveal: {
    from: { maskPosition: "0 100%" },
    to: { maskPosition: "0 0" },
  },
  float: {
    "0%, 100%": { transform: "translateY(0)" },
    "50%": { transform: "translateY(-8px)" },
  },
  twinkle: {
    "0%, 100%": { opacity: 0.25, transform: "scale(0.7) rotate(0deg)" },
    "50%": { opacity: 1, transform: "scale(1.1) rotate(20deg)" },
  },
  orbit: {
    from: { transform: "rotate(0deg)" },
    to: { transform: "rotate(360deg)" },
  },
  breathe: {
    "0%, 100%": { boxShadow: "0 0 0 0 rgba(123, 92, 250, 0.45)" },
    "50%": { boxShadow: "0 0 0 14px rgba(123, 92, 250, 0)" },
  },
  shimmer: {
    from: { backgroundPosition: "-200% 0" },
    to: { backgroundPosition: "200% 0" },
  },
  drift: {
    "0%, 100%": { transform: "translate(0, 0) scale(1)" },
    "33%": { transform: "translate(40px, -30px) scale(1.08)" },
    "66%": { transform: "translate(-30px, 25px) scale(0.95)" },
  },
  growX: {
    from: { transform: "scaleX(0)" },
    to: { transform: "scaleX(1)" },
  },
  /** Marching-ants outline: animate an SVG stroke's dash offset. */
  march: {
    to: { strokeDashoffset: -24 },
  },
  confetti: {
    "0%": { opacity: 1, transform: "translate(0, 0) rotate(0deg) scale(1)" },
    "100%": {
      opacity: 0,
      transform: "translate(var(--dx), var(--dy)) rotate(var(--rot)) scale(0.6)",
    },
  },
  flyUp: {
    "0%": { transform: "translateY(0)", opacity: 1 },
    "45%": { transform: "translateY(-22px)", opacity: 0 },
    "55%": { transform: "translateY(22px)", opacity: 0 },
    "100%": { transform: "translateY(0)", opacity: 1 },
  },
} as const;

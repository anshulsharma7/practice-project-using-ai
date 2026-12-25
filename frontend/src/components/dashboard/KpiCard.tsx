import Box from "@mui/material/Box";
import Skeleton from "@mui/material/Skeleton";
import Typography from "@mui/material/Typography";
import { useId, type ReactNode } from "react";
import { Area, AreaChart, ResponsiveContainer } from "recharts";

import { useCountUp } from "../../hooks/useCountUp";
import { ease, keyframes, noMotion } from "../../theme/motion";
import { palette } from "../../theme/palette";

interface KpiCardProps {
  label: string;
  value: number;
  suffix?: string;
  caption: string;
  icon: ReactNode;
  color: { fg: string; tint: string };
  trend?: number[];
  /** 0–100: draws a progress ring instead of a sparkline. */
  ring?: number;
  loading?: boolean;
  index?: number;
  onClick?: () => void;
}

function Ring({ percent, color }: { percent: number; color: string }) {
  const r = 22;
  const circumference = 2 * Math.PI * r;
  const shown = useCountUp(percent, 1100);
  return (
    <Box component="svg" viewBox="0 0 56 56" sx={{ width: 56, height: 56 }} aria-hidden>
      <circle cx="28" cy="28" r={r} fill="none" stroke={palette.line} strokeWidth="6" />
      <circle
        cx="28"
        cy="28"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="6"
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - shown / 100)}
        transform="rotate(-90 28 28)"
      />
    </Box>
  );
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
  const gradientId = useId().replace(/:/g, "");
  if (data.length < 2) return null;
  return (
    <Box sx={{ width: 96, height: 44 }} aria-hidden>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart
          data={data.map((v, i) => ({ i, v }))}
          margin={{ top: 4, bottom: 0, left: 0, right: 0 }}
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity={0.35} />
              <stop offset="100%" stopColor={color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={2.2}
            fill={`url(#${gradientId})`}
            animationDuration={1100}
          />
        </AreaChart>
      </ResponsiveContainer>
    </Box>
  );
}

/** Headline metric: icon, count-up number, caption, and a sparkline or ring. */
export function KpiCard({
  label,
  value,
  suffix = "",
  caption,
  icon,
  color,
  trend,
  ring,
  loading,
  index = 0,
  onClick,
}: KpiCardProps) {
  const shown = useCountUp(loading ? 0 : value);
  return (
    <Box
      component={onClick ? "button" : "div"}
      type={onClick ? "button" : undefined}
      onClick={onClick}
      aria-label={`${label}: ${value}${suffix}`}
      sx={{
        all: "unset",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        gap: 1.5,
        p: { xs: 1.75, sm: 2.25 },
        borderRadius: "22px",
        bgcolor: palette.surface,
        boxShadow: palette.shadowSoft,
        cursor: onClick ? "pointer" : "default",
        position: "relative",
        overflow: "hidden",
        "@keyframes kpiIn": keyframes.fadeUp,
        animation: `kpiIn 520ms ${ease.out} ${index * 80}ms both`,
        transition: `transform 300ms ${ease.spring}, box-shadow 250ms`,
        "&:hover": { transform: "translateY(-4px)", boxShadow: palette.shadow },
        "&:focus-visible": { outline: `2px solid ${palette.brand}`, outlineOffset: 2 },
        // soft colour wash in the corner
        "&::before": {
          content: '""',
          position: "absolute",
          width: 140,
          height: 140,
          right: -50,
          top: -60,
          borderRadius: "50%",
          bgcolor: color.tint,
          opacity: 0.7,
        },
        "& > *": { position: "relative" },
        ...noMotion,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
        <Box
          aria-hidden
          sx={{
            width: 38,
            height: 38,
            borderRadius: "12px",
            display: "grid",
            placeItems: "center",
            bgcolor: color.tint,
            color: color.fg,
            "& svg": { fontSize: 20 },
          }}
        >
          {icon}
        </Box>
        <Typography variant="body2" sx={{ fontWeight: 700, color: palette.muted }}>
          {label}
        </Typography>
      </Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 1,
        }}
      >
        <Box>
          {loading ? (
            <Skeleton width={72} height={48} />
          ) : (
            <Typography
              sx={{
                fontSize: { xs: "1.75rem", sm: "2.25rem" },
                fontWeight: 800,
                letterSpacing: "-0.03em",
                lineHeight: 1,
                fontVariantNumeric: "tabular-nums",
              }}
            >
              {shown}
              {suffix}
            </Typography>
          )}
          <Typography
            variant="caption"
            sx={{ color: palette.muted, display: "block", mt: 0.75 }}
          >
            {caption}
          </Typography>
        </Box>
        <Box sx={{ display: { xs: "none", sm: "block" } }}>
          {ring != null && !loading ? <Ring percent={ring} color={color.fg} /> : null}
          {trend && !loading ? <Sparkline data={trend} color={color.fg} /> : null}
        </Box>
      </Box>
    </Box>
  );
}

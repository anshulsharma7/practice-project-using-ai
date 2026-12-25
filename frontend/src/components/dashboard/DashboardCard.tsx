import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import type { ReactNode } from "react";

import { ease, keyframes, noMotion } from "../../theme/motion";
import { palette } from "../../theme/palette";

interface DashboardCardProps {
  title: string;
  subtitle?: string;
  action?: ReactNode;
  children: ReactNode;
  delay?: number;
}

/** White rounded panel used for every dashboard section. */
export function DashboardCard({
  title,
  subtitle,
  action,
  children,
  delay = 0,
}: DashboardCardProps) {
  return (
    <Box
      component="section"
      aria-label={title}
      sx={{
        p: { xs: 2, md: 2.75 },
        borderRadius: "24px",
        bgcolor: palette.surface,
        boxShadow: palette.shadowSoft,
        height: "100%",
        display: "flex",
        flexDirection: "column",
        minWidth: 0,
        "@keyframes cardIn": keyframes.fadeUp,
        animation: `cardIn 560ms ${ease.out} ${delay}ms both`,
        ...noMotion,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 2, mb: 2 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Typography variant="h6" component="h2">
            {title}
          </Typography>
          {subtitle ? (
            <Typography variant="body2" sx={{ color: palette.muted }}>
              {subtitle}
            </Typography>
          ) : null}
        </Box>
        {action}
      </Box>
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>{children}</Box>
    </Box>
  );
}

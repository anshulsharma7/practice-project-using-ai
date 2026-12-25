import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Drawer from "@mui/material/Drawer";
import IconButton from "@mui/material/IconButton";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import AutoAwesomeOutlinedIcon from "@mui/icons-material/AutoAwesomeOutlined";
import ConfirmationNumberOutlinedIcon from "@mui/icons-material/ConfirmationNumberOutlined";
import DashboardOutlinedIcon from "@mui/icons-material/DashboardOutlined";
import FileDownloadOutlinedIcon from "@mui/icons-material/FileDownloadOutlined";
import ListAltOutlinedIcon from "@mui/icons-material/ListAltOutlined";
import MenuIcon from "@mui/icons-material/Menu";
import { useLayoutEffect, useRef, useState } from "react";
import { Link as RouterLink, Outlet, useLocation } from "react-router-dom";

import { DEFAULT_USER_ID } from "../../api/client";
import { getErrorMessage } from "../../api/errors";
import { useExportTickets } from "../../hooks/useExportTickets";
import { useUsers } from "../../hooks/useUsers";
import { ease, keyframes, noMotion } from "../../theme/motion";
import { palette, pastel } from "../../theme/palette";
import { AssistantWidget } from "../assistant/AssistantWidget";
import { ErrorAlert } from "../common/ErrorAlert";

const SIDEBAR_WIDTH = 256;

const NAV_ITEMS = [
  {
    label: "Dashboard",
    to: "/",
    icon: <DashboardOutlinedIcon />,
    color: pastel.sky,
    match: (pathname: string) => pathname === "/",
  },
  {
    label: "Tickets",
    to: "/tickets",
    icon: <ListAltOutlinedIcon />,
    color: pastel.mint,
    match: (pathname: string) =>
      pathname === "/tickets" ||
      (pathname.startsWith("/tickets/") &&
        !pathname.endsWith("/new") &&
        !pathname.includes("/edit")),
  },
  {
    label: "Create ticket",
    to: "/tickets/new",
    icon: <AddIcon />,
    color: pastel.peach,
    match: (pathname: string) => pathname === "/tickets/new",
  },
  {
    label: "AI assistant",
    to: "/assistant",
    icon: <AutoAwesomeOutlinedIcon />,
    color: pastel.lavender,
    match: (pathname: string) => pathname === "/assistant",
  },
] as const;

const ROLE_NAMES: Record<string, string> = {
  requester: "Customer",
  agent: "Support agent",
  admin: "Administrator",
};

function BrandMark() {
  return (
    <Box
      component={RouterLink}
      to="/"
      sx={{
        display: "flex",
        alignItems: "center",
        gap: 1.25,
        color: "text.primary",
        textDecoration: "none",
        "&:focus-visible": { outline: `2px solid ${palette.brand}`, borderRadius: 1 },
      }}
    >
      <Box
        aria-hidden
        sx={{
          width: 34,
          height: 34,
          borderRadius: "11px",
          display: "grid",
          placeItems: "center",
          background: palette.brandGradient,
          boxShadow: "0 6px 14px rgba(59, 91, 253, 0.3)",
          color: "#fff",
          "& svg": { fontSize: 18 },
        }}
      >
        <ConfirmationNumberOutlinedIcon />
      </Box>
      <Box sx={{ lineHeight: 1.1 }}>
        <Typography
          sx={{ fontWeight: 800, fontSize: "0.9375rem", letterSpacing: "-0.01em" }}
        >
          TaskFlow Support
        </Typography>
        <Typography variant="caption" sx={{ color: palette.faint }}>
          Ticket desk
        </Typography>
      </Box>
    </Box>
  );
}

/** Slow, soft colour glows behind the app; purely decorative. */
function Aurora() {
  const blob = (
    color: string,
    size: number,
    pos: object,
    duration: number,
    delay = 0,
  ) => ({
    position: "absolute" as const,
    width: size,
    height: size,
    borderRadius: "50%",
    background: `radial-gradient(circle, ${color} 0%, transparent 65%)`,
    filter: "blur(20px)",
    opacity: 0.55,
    "@keyframes drift": keyframes.drift,
    animation: `drift ${duration}s ${ease.inOut} ${delay}s infinite`,
    ...pos,
    ...noMotion,
  });
  return (
    <Box
      aria-hidden
      sx={{
        position: "fixed",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
        zIndex: 0,
      }}
    >
      <Box sx={blob("rgba(123, 92, 250, 0.22)", 620, { top: -180, right: -120 }, 26)} />
      <Box
        sx={blob("rgba(28, 126, 214, 0.18)", 560, { bottom: -220, left: 120 }, 32, -8)}
      />
      <Box
        sx={blob("rgba(247, 103, 7, 0.12)", 420, { top: "40%", right: "28%" }, 38, -14)}
      />
    </Box>
  );
}

export function AppLayout() {
  const location = useLocation();
  const { data: users = [] } = useUsers();
  const exportMutation = useExportTickets();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ top: number; height: number } | null>(null);

  // Measure the active nav item so the white pill can glide to it.
  useLayoutEffect(() => {
    const active = navRef.current?.querySelector<HTMLElement>('[aria-current="page"]');
    setPill(active ? { top: active.offsetTop, height: active.offsetHeight } : null);
  }, [location.pathname]);

  const activeUser = users.find((user) => user.id === DEFAULT_USER_ID);
  const initials = (activeUser?.name ?? "User")
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const sidebar = (
    <Box sx={{ display: "flex", flexDirection: "column", height: "100%", p: 2 }}>
      <Box sx={{ px: 1, pt: 0.5, pb: 3 }}>
        <BrandMark />
      </Box>

      <Box
        component="nav"
        aria-label="Main navigation"
        ref={navRef}
        sx={{ display: "grid", gap: 0.5, position: "relative" }}
      >
        {pill ? (
          <Box
            aria-hidden
            sx={{
              position: "absolute",
              left: 0,
              right: 0,
              top: pill.top,
              height: pill.height,
              borderRadius: "14px",
              bgcolor: palette.surface,
              boxShadow: palette.shadow,
              transition: `top 420ms ${ease.spring}, height 300ms ${ease.out}`,
              ...noMotion,
            }}
          />
        ) : null}
        {NAV_ITEMS.map((item) => {
          const active = item.match(location.pathname);
          return (
            <Box
              key={item.to}
              component={RouterLink}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              aria-current={active ? "page" : undefined}
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 1.5,
                px: 1,
                py: 0.75,
                borderRadius: "14px",
                textDecoration: "none",
                fontSize: "0.875rem",
                fontWeight: active ? 700 : 600,
                color: active ? palette.ink : palette.muted,
                position: "relative",
                zIndex: 1,
                bgcolor: "transparent",
                transition: `color 200ms`,
                "& .nav-icon": {
                  width: 32,
                  height: 32,
                  borderRadius: "10px",
                  display: "grid",
                  placeItems: "center",
                  bgcolor: item.color.tint,
                  color: item.color.fg,
                  "& svg": { fontSize: 18 },
                  transition: `transform 300ms ${ease.spring}`,
                },
                "&:hover": { color: palette.ink },
                "&:hover .nav-icon": { transform: "scale(1.12) rotate(-6deg)" },
                ...noMotion,
                "&:focus-visible": {
                  outline: `2px solid ${palette.brand}`,
                  outlineOffset: 1,
                },
              }}
            >
              <Box component="span" className="nav-icon" aria-hidden>
                {item.icon}
              </Box>
              {item.label}
            </Box>
          );
        })}
      </Box>

      <Box sx={{ flexGrow: 1 }} />

      <Box
        sx={{
          p: 1.5,
          borderRadius: "18px",
          bgcolor: palette.surface,
          border: 1,
          borderColor: palette.line,
        }}
      >
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, mb: 1.5 }}>
          <Box
            aria-hidden
            sx={{
              width: 34,
              height: 34,
              borderRadius: "50%",
              display: "grid",
              placeItems: "center",
              bgcolor: palette.brandTint,
              color: palette.brand,
              fontWeight: 700,
              fontSize: "0.8125rem",
            }}
          >
            {initials}
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
              {activeUser?.name ?? `User #${DEFAULT_USER_ID}`}
            </Typography>
            <Typography variant="caption" sx={{ color: palette.muted }}>
              {activeUser ? (ROLE_NAMES[activeUser.role] ?? activeUser.role) : ""}{" "}
              (demo)
            </Typography>
          </Box>
        </Box>
        <Button
          fullWidth
          size="small"
          variant="outlined"
          startIcon={<FileDownloadOutlinedIcon />}
          onClick={() => exportMutation.mutate({})}
          disabled={exportMutation.isPending}
          sx={{ bgcolor: "#fff", whiteSpace: "nowrap", fontSize: "0.8125rem" }}
        >
          {exportMutation.isPending ? "Exporting…" : "Export my tickets"}
        </Button>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: "flex", minHeight: "100vh", bgcolor: "background.default" }}>
      <Aurora />
      <Box
        component="aside"
        sx={{
          width: SIDEBAR_WIDTH,
          flexShrink: 0,
          display: { xs: "none", md: "block" },
          position: "sticky",
          top: 0,
          height: "100vh",
          zIndex: 1,
          bgcolor: "rgba(238, 240, 249, 0.72)",
          backdropFilter: "blur(18px) saturate(140%)",
          borderRight: 0,
          borderColor: "divider",
        }}
      >
        {sidebar}
      </Box>

      <Drawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        sx={{ display: { md: "none" } }}
        PaperProps={{ sx: { width: 272, bgcolor: "#EEF0F9" } }}
      >
        {sidebar}
      </Drawer>

      <Box
        sx={{
          flexGrow: 1,
          minWidth: 0,
          display: "flex",
          flexDirection: "column",
          position: "relative",
          zIndex: 1,
        }}
      >
        <Box
          component="header"
          sx={{
            display: { xs: "flex", md: "none" },
            alignItems: "center",
            gap: 1,
            px: 1.5,
            height: 56,
            position: "sticky",
            top: 0,
            zIndex: (theme) => theme.zIndex.appBar,
            bgcolor: "rgba(255, 255, 255, 0.8)",
            backdropFilter: "blur(14px)",
            borderBottom: 1,
            borderColor: "divider",
          }}
        >
          <IconButton aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
            <MenuIcon />
          </IconButton>
          <BrandMark />
        </Box>

        <Box
          component="main"
          sx={{ flexGrow: 1, minWidth: 0, px: { xs: 2, md: 4 }, py: { xs: 2, md: 3 } }}
        >
          {exportMutation.isError ? (
            <ErrorAlert message={getErrorMessage(exportMutation.error)} />
          ) : null}
          <Box
            key={location.pathname}
            sx={{
              "@keyframes pageIn": keyframes.fadeUp,
              animation: `pageIn 420ms ${ease.out} both`,
              ...noMotion,
            }}
          >
            <Outlet />
          </Box>
        </Box>
      </Box>
      <AssistantWidget />
    </Box>
  );
}

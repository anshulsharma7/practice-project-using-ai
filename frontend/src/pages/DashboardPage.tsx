import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Typography from "@mui/material/Typography";
import AddIcon from "@mui/icons-material/Add";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import BoltOutlinedIcon from "@mui/icons-material/BoltOutlined";
import InboxOutlinedIcon from "@mui/icons-material/InboxOutlined";
import PriorityHighRoundedIcon from "@mui/icons-material/PriorityHighRounded";
import TaskAltOutlinedIcon from "@mui/icons-material/TaskAltOutlined";
import { useMemo, useState } from "react";
import { Link as RouterLink, createSearchParams, useNavigate } from "react-router-dom";

import { getErrorMessage } from "../api/errors";
import { useAssistant } from "../assistant/assistantContext";
import { ErrorAlert } from "../components/common/ErrorAlert";
import { AskFloCard } from "../components/dashboard/AskFloCard";
import { DashboardCard } from "../components/dashboard/DashboardCard";
import {
  PriorityStatusChart,
  StatusDonut,
  StatusLegend,
  VolumeChart,
} from "../components/dashboard/DashboardCharts";
import { KpiCard } from "../components/dashboard/KpiCard";
import { NeedsAttention } from "../components/dashboard/NeedsAttention";
import { DateRangeSelect } from "../components/tickets/DateRangeSelect";
import { useTicketStatusCounts } from "../hooks/useTicketStatusCounts";
import { useTicketStats } from "../hooks/useTicketStats";
import { useTickets } from "../hooks/useTickets";
import { ease, keyframes, noMotion } from "../theme/motion";
import { palette, pastel } from "../theme/palette";
import type { TicketListParams, TicketStatus } from "../types";
import {
  DATE_RANGE_OPTIONS,
  DEFAULT_DATE_RANGE,
  createdAfterFromPreset,
  type DateRangePreset,
} from "../utils/constants";
import { computeKpis, greeting } from "../utils/dashboardMetrics";

const ATTENTION_LIMIT = 5;

export function DashboardPage() {
  const navigate = useNavigate();
  const { user, setWidgetOpen } = useAssistant();
  const [dateRange, setDateRange] = useState<DateRangePreset>(DEFAULT_DATE_RANGE);
  const createdAfter = useMemo(() => createdAfterFromPreset(dateRange), [dateRange]);
  const statsParams = useMemo(
    () => (createdAfter ? { created_after: createdAfter } : {}),
    [createdAfter],
  );

  const statusCountsQuery = useTicketStatusCounts(createdAfter);
  const statsQuery = useTicketStats(statsParams);

  const attentionParams = (status: TicketStatus): TicketListParams => ({
    priority: "high",
    status,
    limit: 100,
    ...(createdAfter ? { created_after: createdAfter } : {}),
  });
  const highOpen = useTickets(attentionParams("Open"));
  const highInProgress = useTickets(attentionParams("In Progress"));

  const kpis = useMemo(
    () => computeKpis(statusCountsQuery.data, statsQuery.data),
    [statusCountsQuery.data, statsQuery.data],
  );
  const attention = useMemo(
    () =>
      [...(highOpen.data?.items ?? []), ...(highInProgress.data?.items ?? [])]
        .sort((a, b) => a.created_at.localeCompare(b.created_at))
        .slice(0, ATTENTION_LIMIT),
    [highOpen.data, highInProgress.data],
  );

  const rangeLabel =
    dateRange === "all"
      ? "all time"
      : (DATE_RANGE_OPTIONS.find((o) => o.value === dateRange)?.label.toLowerCase() ??
        "the selected period");
  const firstName = user?.name.split(" ")[0] ?? "there";
  const loading = statusCountsQuery.isLoading || statsQuery.isLoading;

  const openListing = (
    status: TicketStatus | "",
    extra: Record<string, string> = {},
  ) => {
    const params: Record<string, string> = { dateRange, ...extra };
    if (status) params.status = status;
    void navigate({
      pathname: "/tickets",
      search: `?${createSearchParams(params).toString()}`,
    });
  };

  return (
    <Box sx={{ display: "grid", gap: 3 }}>
      {/* Greeting + actions */}
      <Box
        sx={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "flex-end",
          gap: 2,
          "@keyframes heroIn": keyframes.fadeUp,
          animation: `heroIn 520ms ${ease.out} both`,
          ...noMotion,
        }}
      >
        <Box sx={{ flexGrow: 1, minWidth: 260 }}>
          <Typography
            component="h1"
            sx={{
              fontSize: { xs: "1.75rem", md: "2.25rem" },
              fontWeight: 800,
              letterSpacing: "-0.03em",
              lineHeight: 1.15,
            }}
          >
            {greeting()}, {firstName} 👋
          </Typography>
          <Typography sx={{ color: palette.muted, mt: 0.5 }}>
            Here's how support is doing for {rangeLabel}.
          </Typography>
        </Box>
        <DateRangeSelect
          value={dateRange}
          onChange={setDateRange}
          idPrefix="dashboard-date-range"
          fullWidth={false}
          sx={{ minWidth: 170 }}
        />
        <Button
          variant="outlined"
          startIcon={<AutoAwesomeIcon />}
          onClick={() => setWidgetOpen(true)}
          sx={{ bgcolor: "#fff" }}
        >
          Ask Flo
        </Button>
        <Button
          variant="contained"
          startIcon={<AddIcon />}
          component={RouterLink}
          to="/tickets/new"
        >
          Create ticket
        </Button>
      </Box>

      {statusCountsQuery.isError || statsQuery.isError ? (
        <ErrorAlert
          message={getErrorMessage(statusCountsQuery.error ?? statsQuery.error)}
          onRetry={() => {
            void statusCountsQuery.refetch();
            void statsQuery.refetch();
          }}
        />
      ) : null}

      {/* Headline numbers */}
      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: {
            xs: "repeat(2, minmax(0, 1fr))",
            lg: "repeat(4, minmax(0, 1fr))",
          },
        }}
      >
        <KpiCard
          index={0}
          label="Open workload"
          value={kpis.openWorkload}
          caption="Open and in progress right now"
          icon={<InboxOutlinedIcon />}
          color={pastel.sky}
          trend={kpis.workloadTrend}
          loading={loading}
          onClick={() => openListing("Open")}
        />
        <KpiCard
          index={1}
          label="Resolution rate"
          value={kpis.resolutionRate}
          suffix="%"
          caption={`${kpis.resolved} of ${kpis.total} resolved or closed`}
          icon={<TaskAltOutlinedIcon />}
          color={pastel.mint}
          ring={kpis.resolutionRate}
          loading={loading}
          onClick={() => openListing("Resolved")}
        />
        <KpiCard
          index={2}
          label="High priority"
          value={kpis.highPriorityOpen}
          caption="Still open, need attention first"
          icon={<PriorityHighRoundedIcon />}
          color={pastel.rose}
          loading={loading}
          onClick={() => openListing("", { priority: "high" })}
        />
        <KpiCard
          index={3}
          label="New tickets"
          value={kpis.total}
          caption={`Created in ${rangeLabel}`}
          icon={<BoltOutlinedIcon />}
          color={pastel.lavender}
          trend={kpis.createdTrend}
          loading={loading}
          onClick={() => openListing("")}
        />
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 2fr) minmax(0, 1fr)" },
        }}
      >
        <DashboardCard
          title="Ticket volume"
          subtitle="New tickets created each month"
          delay={120}
        >
          <VolumeChart stats={statsQuery.data} loading={statsQuery.isLoading} />
        </DashboardCard>
        <DashboardCard
          title="Where tickets are now"
          subtitle="Click a slice or a row to see those tickets"
          delay={200}
        >
          <StatusDonut
            stats={statsQuery.data}
            loading={statsQuery.isLoading}
            onSelect={(status) => openListing(status)}
          />
          <StatusLegend
            stats={statsQuery.data}
            onSelect={(status) => openListing(status)}
          />
        </DashboardCard>
      </Box>

      <Box
        sx={{
          display: "grid",
          gap: 2,
          gridTemplateColumns: { xs: "1fr", lg: "minmax(0, 3fr) minmax(0, 2fr)" },
        }}
      >
        <DashboardCard
          title="Priority vs status"
          subtitle="Where each priority level currently sits"
          delay={260}
        >
          <PriorityStatusChart stats={statsQuery.data} loading={statsQuery.isLoading} />
        </DashboardCard>
        <DashboardCard
          title="Needs attention"
          subtitle="Oldest high-priority tickets still open"
          delay={320}
          action={
            <Button size="small" onClick={() => openListing("", { priority: "high" })}>
              View all
            </Button>
          }
        >
          <NeedsAttention
            tickets={attention}
            loading={highOpen.isLoading || highInProgress.isLoading}
          />
        </DashboardCard>
      </Box>

      <AskFloCard />
    </Box>
  );
}

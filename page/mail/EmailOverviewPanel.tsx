// EmailOverviewPanel — inbox Overview.
//
// Rendered in the /messages main pane when `emailOverviewActiveAtom` is set.
// v1: snapshot stats from `email_get_overview`. v2: timescale series +
// hour×weekday heatmap from `email_get_timeseries` (email_stats_daily cache).
// v3 (pending): first-response latency. isDevMode falls back to sample data
// so the UI previews with no accounts / a stale binary.

import { useEffect, useState, useCallback } from "react";
import { invoke } from "./lib/host";
import { RefreshCw, Inbox, Send, AlertCircle, Paperclip, Users } from "lucide-react";
import { useAtomValue } from "jotai";
import { selectedAccountIdAtom } from "./stores/emailAtoms";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { isDevMode } from "./lib/env";

// Recharts theming to match the app (mirrors src/dev/DevPerfPage.tsx).
const axisTickStyle = { fontSize: 10, fill: "color-mix(in oklch, var(--foreground) 60%, transparent)" };
const gridStroke = "color-mix(in oklch, var(--foreground) 8%, transparent)";
const axisStroke = "color-mix(in oklch, var(--foreground) 15%, transparent)";
const tooltipStyle = {
  contentStyle: {
    backgroundColor: "color-mix(in oklch, var(--background) 96%, transparent)",
    border: "1px solid var(--border)",
    borderRadius: 6,
    fontSize: 11,
  },
  labelStyle: { color: "color-mix(in oklch, var(--foreground) 80%, transparent)" },
  itemStyle: { color: "color-mix(in oklch, var(--foreground) 90%, transparent)" },
};

interface OverviewRoleCount {
  role: string | null;
  total: number;
  unread: number;
}
interface OverviewSender {
  address: string;
  name: string | null;
  count: number;
}
interface OverviewDomain {
  domain: string;
  count: number;
}
interface EmailOverview {
  accountCount: number;
  totalMessages: number;
  inboundCount: number;
  outboundCount: number;
  totalUnread: number;
  attachmentRate: number;
  totalContacts: number;
  activeContacts30d: number;
  openUnanswered: number;
  oldestUnanswered: string | null;
  byRole: OverviewRoleCount[];
  topSenders: OverviewSender[];
  topDomains: OverviewDomain[];
}

// v2 timescale
interface DayStat {
  day: string;
  inbound: number;
  outbound: number;
  answered: number;
  newContacts: number;
  withAttachment: number;
}
interface HeatCell {
  weekday: number; // 0 = Sun … 6 = Sat
  hour: number; // 0..23
  count: number;
}
interface LatencySummary {
  replyCount: number;
  meanSecs: number;
  medianSecs: number;
  buckets: number[]; // [<15m, <1h, <4h, <1d, <3d, ≥3d]
}
interface EmailTimeseries {
  start: string;
  end: string;
  days: DayStat[];
  heatmap: HeatCell[];
  latency: LatencySummary;
}

const SERIES_DAYS = 90;
const LATENCY_LABELS = ["<15m", "<1h", "<4h", "<1d", "<3d", "≥3d"];

function fmtDuration(secs: number): string {
  if (secs <= 0) return "—";
  if (secs < 3600) return `${Math.round(secs / 60)}m`;
  if (secs < 86400) return `${(secs / 3600).toFixed(1)}h`;
  return `${(secs / 86400).toFixed(1)}d`;
}

// Dev-only sample data so the Overview UI can be previewed with no email
// accounts registered (or against a binary that lacks email_get_overview).
// Gated behind isDevMode — never shown in production.
const DEV_MOCK: EmailOverview = {
  accountCount: 3,
  totalMessages: 12481,
  inboundCount: 8230,
  outboundCount: 4251,
  totalUnread: 342,
  attachmentRate: 0.23,
  totalContacts: 1894,
  activeContacts30d: 271,
  openUnanswered: 47,
  oldestUnanswered: new Date(Date.now() - 5 * 86_400_000).toISOString(),
  byRole: [
    { role: "inbox", total: 8230, unread: 342 },
    { role: "sent", total: 4251, unread: 0 },
    { role: "archive", total: 1530, unread: 0 },
    { role: "trash", total: 369, unread: 0 },
    { role: "spam", total: 88, unread: 5 },
    { role: "drafts", total: 12, unread: 0 },
  ],
  topSenders: [
    { address: "notifications@github.com", name: "GitHub", count: 1204 },
    { address: "receipts@stripe.com", name: "Stripe", count: 889 },
    { address: "team@notion.so", name: "Notion", count: 640 },
    { address: "no-reply@linear.app", name: "Linear", count: 512 },
    { address: "hello@figma.com", name: "Figma", count: 443 },
    { address: "updates@vercel.com", name: "Vercel", count: 388 },
    { address: "news@producthunt.com", name: "Product Hunt", count: 301 },
    { address: "support@slack.com", name: "Slack", count: 265 },
  ],
  topDomains: [
    { domain: "github.com", count: 1204 },
    { domain: "stripe.com", count: 889 },
    { domain: "notion.so", count: 640 },
    { domain: "linear.app", count: 512 },
    { domain: "figma.com", count: 443 },
    { domain: "vercel.com", count: 388 },
    { domain: "producthunt.com", count: 301 },
    { domain: "slack.com", count: 265 },
  ],
};

// Dev-only synthetic timescale data (90 days + heatmap) for previewing the
// v2 charts with no accounts / stale binary. Gated behind isDevMode.
function devMockSeries(): EmailTimeseries {
  const days: DayStat[] = [];
  const now = Date.now();
  for (let i = SERIES_DAYS - 1; i >= 0; i--) {
    const d = new Date(now - i * 86_400_000);
    const dow = d.getUTCDay();
    const weekend = dow === 0 || dow === 6 ? 0.35 : 1;
    const inbound = Math.round((28 + Math.random() * 46) * weekend);
    const outbound = Math.round(inbound * (0.3 + Math.random() * 0.3));
    days.push({
      day: d.toISOString().slice(0, 10),
      inbound,
      outbound,
      answered: Math.round(inbound * (0.45 + Math.random() * 0.35)),
      newContacts: Math.round(Math.random() * 8 * weekend),
      withAttachment: Math.round(inbound * (0.15 + Math.random() * 0.2)),
    });
  }
  const heatmap: HeatCell[] = [];
  for (let wd = 0; wd < 7; wd++) {
    for (let h = 0; h < 24; h++) {
      const business = h >= 8 && h <= 18 && wd >= 1 && wd <= 5 ? 1 : 0.12;
      heatmap.push({ weekday: wd, hour: h, count: Math.round(Math.random() * 45 * business) });
    }
  }
  const buckets = [820, 540, 360, 190, 70, 40];
  const replyCount = buckets.reduce((a, b) => a + b, 0);
  return {
    start: days[0]?.day ?? "",
    end: days[days.length - 1]?.day ?? "",
    days,
    heatmap,
    latency: { replyCount, meanSecs: 9400, medianSecs: 2700, buckets },
  };
}

function fmt(n: number): string {
  return n.toLocaleString();
}

function daysAgo(iso: string | null): string | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const days = Math.floor((Date.now() - t) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  return months === 1 ? "1 month ago" : `${months} months ago`;
}

function roleLabel(role: string | null): string {
  if (!role) return "Other";
  return role.charAt(0).toUpperCase() + role.slice(1);
}

// The in-view header + tabs are retired. The Overview (Browse) is the whole
// view now; Settings + Agent moved into the generic settings modal, opened by
// clicking the "Messages" name in the app-header pill. That builder is
// registered in MessagesPage (the always-mounted container) so the pill is
// clickable on every Messages sub-view, not only Overview.
export default function EmailOverviewPanel() {
  return (
    <div className="comp-email-overview-page flex flex-col flex-1 min-w-0 h-full bg-background">
      <div className="comp-email-overview-page__body relative flex-1 min-h-0">
        <div className="absolute inset-0">
          <OverviewBrowse />
        </div>
      </div>
    </div>
  );
}

function OverviewBrowse() {
  const [data, setData] = useState<EmailOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mock, setMock] = useState(false);
  const [series, setSeries] = useState<EmailTimeseries | null>(null);
  // One Email Applet holds one account: the Overview is always that account.
  const accountId = useAtomValue(selectedAccountIdAtom);

  const load = useCallback(() => {
    if (accountId == null) return;
    setLoading(true);
    setError(null);
    setMock(false);
    invoke<EmailOverview>("email_get_overview", { accountId })
      .then((d) => {
        // Dev-only: with no accounts (or empty db) fall back to sample data
        // so the UI can be previewed.
        if (isDevMode && (!d || d.accountCount === 0)) {
          setData(DEV_MOCK);
          setMock(true);
        } else {
          setData(d);
        }
      })
      .catch((e) => {
        // Dev-only: also fall back when the command is missing (stale binary).
        if (isDevMode) {
          setData(DEV_MOCK);
          setMock(true);
        } else {
          setError(String(e));
        }
      })
      .finally(() => setLoading(false));

    // Timescale series (v2) — independent of the snapshot above.
    invoke<EmailTimeseries>("email_get_timeseries", { accountId, days: SERIES_DAYS })
      .then((s) => {
        const empty = !s || s.days.every((d) => d.inbound + d.outbound === 0);
        if (isDevMode && empty) setSeries(devMockSeries());
        else setSeries(s);
      })
      .catch(() => {
        if (isDevMode) setSeries(devMockSeries());
        else setSeries(null);
      });
  }, [accountId]);

  useEffect(() => {
    load();
  }, [load]);

  const attachPct = data ? Math.round(data.attachmentRate * 100) : 0;
  const totalDir = data ? data.inboundCount + data.outboundCount : 0;
  const inboundPct = totalDir > 0 ? Math.round((data!.inboundCount / totalDir) * 100) : 0;
  const oldest = daysAgo(data?.oldestUnanswered ?? null);

  return (
    <div className="comp-email-overview flex-1 min-w-0 h-full overflow-y-auto bg-background">
      <div className="comp-email-overview__inner max-w-5xl mx-auto px-6 py-5">
        {/* Header */}
        <div className="comp-email-overview__header flex items-center gap-2 mb-5">
          <h1 className="comp-email-overview__title text-lg font-semibold">Overview</h1>
          {mock && (
            <span className="comp-email-overview__mock-pill px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400">
              Sample data (dev)
            </span>
          )}
          <span className="flex-1" />
          <button
            onClick={load}
            className="comp-email-overview__refresh flex items-center justify-center w-7 h-7 rounded-md hover:bg-foreground/10 opacity-70 hover:opacity-100"
            title="Refresh"
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
          </button>
        </div>

        {error && (
          <div className="comp-email-overview__error flex items-center gap-2 px-3 py-2 mb-4 rounded-md bg-destructive/10 text-destructive">
            <AlertCircle size={14} className="shrink-0" />
            <span className="flex-1 min-w-0 truncate">{error}</span>
          </div>
        )}

        {!data && loading && (
          <div className="comp-email-overview__loading opacity-70 py-8 text-center">Loading…</div>
        )}

        {data && (
          <>
            {/* Headline tiles */}
            <div className="comp-email-overview__tiles grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
              <StatTile label="Total messages" value={fmt(data.totalMessages)} icon={<Inbox size={14} />} />
              <StatTile label="Unread" value={fmt(data.totalUnread)} icon={<Inbox size={14} />} accent />
              <StatTile
                label="Needs reply"
                value={fmt(data.openUnanswered)}
                icon={<AlertCircle size={14} />}
                sub={oldest ? `oldest ${oldest}` : undefined}
                accent={data.openUnanswered > 0}
              />
              <StatTile
                label="Accounts"
                value={fmt(data.accountCount)}
                icon={<Send size={14} />}
              />
            </div>

            {/* Direction + attachment row */}
            <div className="comp-email-overview__bars grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
              <div className="comp-email-overview__panel rounded-lg border-[0.5px] border-border p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="opacity-70">Inbound vs outbound</span>
                  <span className="tabular-nums opacity-70">
                    {inboundPct}% / {100 - inboundPct}%
                  </span>
                </div>
                <div className="comp-email-overview__ratio h-2 w-full rounded-full overflow-hidden bg-foreground/10 flex">
                  <div className="h-full bg-primary" style={{ width: `${inboundPct}%` }} />
                  <div className="h-full bg-foreground/30" style={{ width: `${100 - inboundPct}%` }} />
                </div>
                <div className="flex items-center justify-between mt-2 tabular-nums">
                  <span>{fmt(data.inboundCount)} in</span>
                  <span>{fmt(data.outboundCount)} out</span>
                </div>
              </div>

              <div className="comp-email-overview__panel rounded-lg border-[0.5px] border-border p-3 flex items-center gap-4">
                <div className="flex-1">
                  <div className="flex items-center gap-1.5 mb-1 opacity-70">
                    <Paperclip size={13} /> Attachment rate
                  </div>
                  <div className="text-xl font-semibold tabular-nums">{attachPct}%</div>
                </div>
                <div className="flex-1 border-l-[0.5px] border-border pl-4">
                  <div className="flex items-center gap-1.5 mb-1 opacity-70">
                    <Users size={13} /> Contacts
                  </div>
                  <div className="text-xl font-semibold tabular-nums">{fmt(data.totalContacts)}</div>
                  <div className="opacity-70 tabular-nums">{fmt(data.activeContacts30d)} active (30d)</div>
                </div>
              </div>
            </div>

            {/* Activity over time (v2) */}
            {series && series.days.length > 0 && (
              <div className="comp-email-overview__activity mb-5">
                <div className="flex items-center justify-between mb-2">
                  <h2 className="comp-email-overview__section-title font-medium opacity-80">
                    Activity · last {SERIES_DAYS} days
                  </h2>
                  <ResponseRate series={series} />
                </div>
                <div className="comp-email-overview__panel rounded-lg border-[0.5px] border-border p-3">
                  <MessagesChart days={series.days} />
                </div>
                <div className="comp-email-overview__panel rounded-lg border-[0.5px] border-border p-3 mt-3">
                  <ActivityHeatmap heatmap={series.heatmap} />
                </div>
                {series.latency.replyCount > 0 && (
                  <div className="comp-email-overview__panel rounded-lg border-[0.5px] border-border p-3 mt-3">
                    <ResponseTime latency={series.latency} />
                  </div>
                )}
              </div>
            )}

            {/* Per-role breakdown */}
            {data.byRole.length > 0 && (
              <div className="comp-email-overview__roles mb-5">
                <h2 className="comp-email-overview__section-title font-medium mb-2 opacity-80">By folder</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {data.byRole.map((r) => (
                    <div
                      key={r.role ?? "other"}
                      className="comp-email-overview__role-row flex items-center justify-between rounded-md border-[0.5px] border-border px-3 py-2"
                    >
                      <span className="truncate">{roleLabel(r.role)}</span>
                      <span className="tabular-nums opacity-70 shrink-0">
                        {fmt(r.total)}
                        {r.unread > 0 && <span className="text-primary"> · {fmt(r.unread)} unread</span>}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Top senders + top domains */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <RankList title="Top senders" items={data.topSenders.map((s) => ({
                key: s.address,
                label: s.name || s.address,
                value: s.count,
              }))} />
              <RankList title="Top domains" items={data.topDomains.map((d) => ({
                key: d.domain,
                label: d.domain,
                value: d.count,
              }))} />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Overall response rate (answered ÷ inbound) across the window.
function ResponseRate({ series }: { series: EmailTimeseries }) {
  const inbound = series.days.reduce((s, d) => s + d.inbound, 0);
  const answered = series.days.reduce((s, d) => s + d.answered, 0);
  const pct = inbound > 0 ? Math.round((answered / inbound) * 100) : 0;
  return (
    <span className="comp-email-overview__response-rate tabular-nums opacity-70">
      {pct}% answered
    </span>
  );
}

function fmtAxisDate(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", timeZone: "UTC" });
}
function fmtFullDate(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return day;
  return d.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

// Full-width daily messages: inbound (primary) stacked under outbound (muted),
// real date X-axis and count Y-axis, via recharts.
function MessagesChart({ days }: { days: DayStat[] }) {
  const tickInterval = Math.max(0, Math.floor(days.length / 8));
  return (
    <div className="comp-email-overview__chart">
      <div className="flex items-center mb-2 opacity-70">
        <span>Messages / day</span>
      </div>
      <div style={{ width: "100%", height: 220 }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={days} margin={{ top: 4, right: 8, left: -12, bottom: 0 }} barCategoryGap={1}>
            <CartesianGrid strokeDasharray="3 3" stroke={gridStroke} vertical={false} />
            <XAxis
              dataKey="day"
              tick={axisTickStyle}
              stroke={axisStroke}
              interval={tickInterval}
              tickFormatter={fmtAxisDate}
              tickMargin={6}
              minTickGap={8}
            />
            <YAxis tick={axisTickStyle} stroke={axisStroke} width={36} allowDecimals={false} />
            <Tooltip {...tooltipStyle} cursor={{ fill: "color-mix(in oklch, var(--foreground) 6%, transparent)" }} labelFormatter={(l) => fmtFullDate(String(l))} />
            <Legend wrapperStyle={{ fontSize: 11 }} iconType="circle" iconSize={8} />
            <Bar dataKey="inbound" name="Inbound" stackId="a" fill="var(--primary)" />
            <Bar
              dataKey="outbound"
              name="Outbound"
              stackId="a"
              fill="color-mix(in oklch, var(--foreground) 28%, transparent)"
              radius={[2, 2, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEKDAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function heatClass(intensity: number): string {
  if (intensity <= 0) return "bg-foreground/[0.04]";
  if (intensity < 0.2) return "bg-primary/20";
  if (intensity < 0.4) return "bg-primary/35";
  if (intensity < 0.6) return "bg-primary/55";
  if (intensity < 0.8) return "bg-primary/75";
  return "bg-primary";
}

// Inbound volume by weekday × hour-of-day — shows when mail lands.
interface HeatTip {
  x: number;
  y: number;
  day: string;
  hours: string;
  count: number;
  share: number; // % of window's busiest cell
}

function ActivityHeatmap({ heatmap }: { heatmap: HeatCell[] }) {
  const [tip, setTip] = useState<HeatTip | null>(null);
  const cells = new Map<string, number>();
  let max = 0;
  let total = 0;
  for (const c of heatmap) {
    cells.set(`${c.weekday}-${c.hour}`, c.count);
    total += c.count;
    if (c.count > max) max = c.count;
  }
  const denom = max || 1;

  return (
    <div className="comp-email-overview__heatmap">
      <div className="flex items-center justify-between mb-2 opacity-70">
        <span>When mail arrives</span>
        <span>inbound by hour (UTC)</span>
      </div>
      {/* Hour axis (x) — label every 3 hours */}
      <div className="comp-email-overview__heatmap-hours flex items-center gap-1 mb-1">
        <span className="w-8 shrink-0" />
        <div className="flex gap-px flex-1">
          {Array.from({ length: 24 }, (_, h) => (
            <span
              key={h}
              className="flex-1 text-center opacity-50 tabular-nums"
              style={{ fontSize: 9 }}
            >
              {h % 3 === 0 ? h : ""}
            </span>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-px" onMouseLeave={() => setTip(null)}>
        {WEEKDAY_LABELS.map((label, wd) => (
          <div key={wd} className="flex items-center gap-1">
            <span className="comp-email-overview__heatmap-day w-8 shrink-0 pr-1.5 text-right opacity-60 tabular-nums">
              {label}
            </span>
            <div className="flex gap-px flex-1">
              {Array.from({ length: 24 }, (_, h) => {
                const c = cells.get(`${wd}-${h}`) ?? 0;
                const hh = String(h).padStart(2, "0");
                const hh2 = String((h + 1) % 24).padStart(2, "0");
                const show = (e: React.MouseEvent) =>
                  setTip({
                    x: e.clientX,
                    y: e.clientY,
                    day: WEEKDAY_FULL[wd],
                    hours: `${hh}:00–${hh2}:00`,
                    count: c,
                    share: max > 0 ? Math.round((c / max) * 100) : 0,
                  });
                return (
                  <div
                    key={h}
                    className={`comp-email-overview__heatmap-cell flex-1 aspect-square rounded-[2px] ${heatClass(c / denom)}`}
                    onMouseEnter={show}
                    onMouseMove={show}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {tip && (
        <div
          className="comp-email-overview__heatmap-tip"
          style={{
            position: "fixed",
            left: tip.x + 14,
            top: tip.y + 14,
            zIndex: 60,
            pointerEvents: "none",
            backgroundColor: "color-mix(in oklch, var(--background) 96%, transparent)",
            border: "1px solid var(--border)",
            borderRadius: 6,
            padding: "5px 9px",
            fontSize: 11,
            whiteSpace: "nowrap",
            boxShadow: "0 4px 14px color-mix(in oklch, var(--foreground) 12%, transparent)",
          }}
        >
          <div className="font-medium">
            {tip.day} · {tip.hours}
          </div>
          <div className="opacity-70 tabular-nums">
            {fmt(tip.count)} message{tip.count === 1 ? "" : "s"}
            {total > 0 && tip.count > 0 ? ` · ${tip.share}% of peak` : ""}
          </div>
        </div>
      )}
    </div>
  );
}

// First-response time (v3): median + mean headline and a bucket distribution.
function ResponseTime({ latency }: { latency: LatencySummary }) {
  const total = latency.buckets.reduce((a, b) => a + b, 0) || 1;
  return (
    <div className="comp-email-overview__latency">
      <div className="flex items-baseline gap-3 mb-2">
        <span className="opacity-70">First response time</span>
        <span className="text-xl font-semibold tabular-nums">{fmtDuration(latency.medianSecs)}</span>
        <span className="opacity-70">median</span>
        <span className="flex-1" />
        <span className="opacity-70 tabular-nums">
          {fmtDuration(latency.meanSecs)} mean · {fmt(latency.replyCount)} replies
        </span>
      </div>
      <div className="comp-email-overview__latency-bar flex h-2.5 w-full rounded-full overflow-hidden bg-foreground/10">
        {latency.buckets.map((b, i) => {
          const pct = (b / total) * 100;
          if (pct <= 0) return null;
          // Faster buckets brighter; slower fade toward muted.
          const shade = ["bg-primary", "bg-primary/80", "bg-primary/60", "bg-primary/45", "bg-primary/30", "bg-foreground/30"][i];
          return (
            <div
              key={i}
              className={shade}
              style={{ width: `${pct}%` }}
              title={`${LATENCY_LABELS[i]} — ${fmt(b)} (${Math.round(pct)}%)`}
            />
          );
        })}
      </div>
      <div className="flex justify-between mt-1.5 opacity-70 tabular-nums">
        {LATENCY_LABELS.map((l, i) => (
          <span key={i}>
            {l} {Math.round((latency.buckets[i] / total) * 100)}%
          </span>
        ))}
      </div>
    </div>
  );
}

function StatTile({
  label,
  value,
  sub,
  icon,
  accent,
}: {
  label: string;
  value: string;
  sub?: string;
  icon?: React.ReactNode;
  accent?: boolean;
}) {
  return (
    <div className="comp-email-overview__tile rounded-lg border-[0.5px] border-border p-3">
      <div className="comp-email-overview__tile-label flex items-center gap-1.5 opacity-70 mb-1">
        {icon}
        <span className="truncate">{label}</span>
      </div>
      <div className={`comp-email-overview__tile-value text-2xl font-semibold tabular-nums ${accent ? "text-primary" : ""}`}>
        {value}
      </div>
      {sub && <div className="comp-email-overview__tile-sub opacity-70 mt-0.5">{sub}</div>}
    </div>
  );
}

function RankList({
  title,
  items,
}: {
  title: string;
  items: { key: string; label: string; value: number }[];
}) {
  const max = items.reduce((m, i) => Math.max(m, i.value), 0) || 1;
  return (
    <div className="comp-email-overview__rank">
      <h2 className="comp-email-overview__section-title font-medium mb-2 opacity-80">{title}</h2>
      {items.length === 0 ? (
        <div className="opacity-70 py-2">No data yet.</div>
      ) : (
        <div className="flex flex-col gap-1.5">
          {items.map((i) => (
            <div key={i.key} className="comp-email-overview__rank-row flex items-center gap-2">
              <div className="comp-email-overview__rank-bar relative flex-1 min-w-0 h-6 rounded-md bg-foreground/[0.04] overflow-hidden">
                <div
                  className="absolute inset-y-0 left-0 bg-primary/15"
                  style={{ width: `${Math.max(4, Math.round((i.value / max) * 100))}%` }}
                />
                <span className="relative z-10 px-2 leading-6 truncate block">{i.label}</span>
              </div>
              <span className="comp-email-overview__rank-value tabular-nums opacity-70 shrink-0 w-12 text-right">
                {fmt(i.value)}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

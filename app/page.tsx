"use client";

import { useEffect, useMemo, useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Line, ComposedChart, Cell,
} from "recharts";
import {
  BUCKET_LABELS,
  BUCKET_ORDER,
  BUCKET_COLORS,
  BucketKey,
} from "@/lib/stages";
import {
  PeriodKey, PERIOD_LABELS, getRange, previousRange,
  lastNMonths, monthKey, monthLabel, lastNQuarters,
} from "@/lib/period";
import {
  Opp, metricsFor, funnelFor, bucketsFor, PeriodMetrics,
  trailingBaseline, unifiedQuarters, UnifiedQuarter, TrailingBaseline,
  Event,
} from "@/lib/metrics";
import {
  progressiveFunnel, rollingRevenueSeries, rollingMeetingsSeries,
  pipelineByStage, coverageRatio, salesVelocityMonthly, stageAging,
  sourceBreakdown, lossReasons, quarterlyMonthlyBreakdown,
  monthToDateMeetings,
} from "@/lib/advanced";
import {
  FunnelChart, RollingHeadline, PipelineByStage, CoverageGauge,
  VelocityTrend, StageAging, SourceChart, SourceCloseRateChart,
  LossReasonsChart, QuarterMonthlyHUD,
} from "./charts";

const fmtMoney = (n: number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  }).format(n || 0);

const fmtCompact = (n: number) =>
  new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(n || 0);

const pct = (n: number) => `${Math.round(n * 100)}%`;

const delta = (current: number, prev: number) => {
  if (prev === 0 && current === 0) return { txt: "—", tone: "text-zinc-500" };
  if (prev === 0) return { txt: "new", tone: "text-emerald-400" };
  const change = (current - prev) / Math.abs(prev);
  const arrow = change >= 0 ? "▲" : "▼";
  const tone = change >= 0 ? "text-emerald-400" : "text-rose-400";
  return { txt: `${arrow} ${Math.abs(Math.round(change * 100))}%`, tone };
};

type TabKey = "overview" | "diagnostics";

export default function Dashboard() {
  const [opps, setOpps] = useState<Opp[] | null>(null);
  const [events, setEvents] = useState<Event[]>([]);
  const [targets, setTargets] = useState<{ monthly: number; quarterly: number; dealSize: number }>({
    monthly: 50000,
    quarterly: 150000,
    dealSize: 12000,
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState<PeriodKey>("this_month");
  const [tab, setTab] = useState<TabKey>("overview");
  const [showAdd, setShowAdd] = useState(false);
  const [syncedAt, setSyncedAt] = useState<string | null>(null);

  const load = async () => {
    try {
      const res = await fetch("/api/pipeline");
      const json = await res.json();
      if (json.error) throw new Error(json.error);
      setOpps(json.opportunities);
      setEvents(json.events || []);
      if (json.targets) setTargets(json.targets);
      setSyncedAt(json.updatedAt);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const id = setInterval(load, 120_000);
    return () => clearInterval(id);
  }, []);

  const range = useMemo(() => getRange(period), [period]);
  const prevR = useMemo(() => previousRange(period), [period]);

  const metrics: PeriodMetrics | null = useMemo(
    () => (opps ? metricsFor(opps, range) : null),
    [opps, range]
  );
  const prevMetrics: PeriodMetrics | null = useMemo(
    () => (opps ? metricsFor(opps, prevR) : null),
    [opps, prevR]
  );
  const funnel = useMemo(
    () => (opps ? funnelFor(opps, range) : []),
    [opps, range]
  );
  const buckets = useMemo(
    () => (opps ? bucketsFor(opps) : null),
    [opps]
  );

  const monthly = useMemo(() => {
    if (!opps) return [];
    const keys = lastNMonths(12);
    const index: Record<string, { key: string; label: string; won: number; lost: number; wonCount: number; lostCount: number; closeRate: number }> = {};
    for (const k of keys) {
      index[k] = { key: k, label: monthLabel(k), won: 0, lost: 0, wonCount: 0, lostCount: 0, closeRate: 0 };
    }
    for (const o of opps) {
      if (!o.closedAt) continue;
      if (!o.isWon && !o.isLost) continue;
      const d = new Date(o.closedAt);
      const k = monthKey(d);
      if (!index[k]) continue;
      if (o.isWon) {
        index[k].won += o.value;
        index[k].wonCount++;
      } else {
        index[k].lost += o.value;
        index[k].lostCount++;
      }
    }
    for (const k of keys) {
      const r = index[k];
      const t = r.wonCount + r.lostCount;
      r.closeRate = t > 0 ? Math.round((r.wonCount / t) * 100) : 0;
    }
    return keys.map((k) => index[k]);
  }, [opps]);

  const baseline: TrailingBaseline | null = useMemo(() => {
    if (!opps) return null;
    const b = trailingBaseline(opps, 3);
    // Forecast uses the user's standard contract price, not historical avg.
    return {
      ...b,
      avgWonValue: b.avgWonCount * targets.dealSize,
    };
  }, [opps, targets.dealSize]);

  const timeline: UnifiedQuarter[] = useMemo(
    () => (opps && baseline ? unifiedQuarters(opps, baseline, 5, 3) : []),
    [opps, baseline]
  );

  // Advanced metrics
  const funnelProgressive = useMemo(
    () => (opps ? progressiveFunnel(opps) : []),
    [opps]
  );
  const revenueRolling = useMemo(
    () => (opps ? rollingRevenueSeries(opps) : []),
    [opps]
  );
  const meetingsRolling = useMemo(
    () => rollingMeetingsSeries(events),
    [events]
  );
  const meetingsMTD = useMemo(
    () => monthToDateMeetings(events),
    [events]
  );
  const stageValues = useMemo(
    () => (opps ? pipelineByStage(opps) : []),
    [opps]
  );
  const coverage = useMemo(
    () => (opps ? coverageRatio(opps, targets.quarterly) : null),
    [opps, targets.quarterly]
  );
  const velocity = useMemo(
    () => (opps ? salesVelocityMonthly(opps, 12) : []),
    [opps]
  );
  const aging = useMemo(
    () => (opps ? stageAging(opps) : []),
    [opps]
  );
  const sources = useMemo(
    () => (opps ? sourceBreakdown(opps) : []),
    [opps]
  );
  const losses = useMemo(
    () => (opps ? lossReasons(opps) : []),
    [opps]
  );
  const monthlyByQuarter = useMemo(
    () => (opps ? quarterlyMonthlyBreakdown(opps, events, 4) : []),
    [opps, events]
  );

  if (loading && !opps) {
    return <div className="p-8 text-zinc-400">Loading pipeline from GoHighLevel…</div>;
  }
  if (error) {
    return (
      <div className="p-8">
        <div className="text-rose-400 font-semibold mb-2">Error</div>
        <div className="text-zinc-400 text-sm">{error}</div>
      </div>
    );
  }
  if (!opps || !metrics || !prevMetrics || !buckets) return null;

  const kpis = [
    {
      label: "Closed Won",
      value: fmtMoney(metrics.wonValue),
      sub: `${metrics.wonCount} deal${metrics.wonCount === 1 ? "" : "s"}`,
      tone: "text-emerald-300",
      d: delta(metrics.wonValue, prevMetrics.wonValue),
    },
    {
      label: "Closed Lost",
      value: fmtMoney(metrics.lostValue),
      sub: `${metrics.lostCount} deal${metrics.lostCount === 1 ? "" : "s"}`,
      tone: "text-rose-300",
      d: delta(metrics.lostValue, prevMetrics.lostValue),
    },
    {
      label: "Net Pipeline Closed",
      value: fmtMoney(metrics.netClosed),
      sub: "Won − Lost",
      tone: metrics.netClosed >= 0 ? "text-emerald-300" : "text-rose-300",
      d: delta(metrics.netClosed, prevMetrics.netClosed),
    },
    {
      label: "Close Rate (MAP+)",
      value: pct(metrics.closeRate),
      sub: `${metrics.qualifiedWon}/${metrics.qualifiedWon + metrics.qualifiedLost} qualified`,
      tone: "text-violet-300",
      d: delta(metrics.closeRate, prevMetrics.closeRate),
    },
    {
      label: "New Leads",
      value: String(metrics.newLeads),
      sub: "created in period",
      tone: "text-sky-300",
      d: delta(metrics.newLeads, prevMetrics.newLeads),
    },
    {
      label: "Active Pipeline",
      value: fmtMoney(metrics.activePipelineValue),
      sub: `${metrics.activePipelineCount} open deals`,
      tone: "text-fuchsia-300",
      d: { txt: "live", tone: "text-zinc-500" },
    },
  ];

  return (
    <main className="p-6 max-w-[1600px] mx-auto">
      <header className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Sales Pipeline — CRO Dashboard</h1>
          <div className="text-xs text-zinc-500 mt-1">
            {syncedAt && <>Synced {new Date(syncedAt).toLocaleTimeString()} · </>}
            auto-refresh every 2 min
          </div>
        </div>
        <div className="flex gap-2 items-center">
          <div className="flex rounded-lg border border-zinc-800 bg-zinc-900 overflow-hidden text-xs">
            {(["overview", "diagnostics"] as TabKey[]).map((k) => (
              <button
                key={k}
                onClick={() => setTab(k)}
                className={`px-3 py-2 transition capitalize ${
                  tab === k
                    ? "bg-violet-600 text-white font-medium"
                    : "text-zinc-400 hover:bg-zinc-800"
                }`}
              >
                {k}
              </button>
            ))}
          </div>
          <div className="flex rounded-lg border border-zinc-800 bg-zinc-900 overflow-hidden text-xs">
            {(Object.keys(PERIOD_LABELS) as PeriodKey[]).map((k) => (
              <button
                key={k}
                onClick={() => setPeriod(k)}
                className={`px-3 py-2 transition ${
                  period === k
                    ? "bg-emerald-600 text-white font-medium"
                    : "text-zinc-400 hover:bg-zinc-800"
                }`}
              >
                {PERIOD_LABELS[k]}
              </button>
            ))}
          </div>
          <button
            onClick={load}
            className="px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-sm"
          >
            Refresh
          </button>
          <button
            onClick={() => setShowAdd(true)}
            className="px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium"
          >
            + Add Prospect
          </button>
        </div>
      </header>

      <div className="text-xs text-zinc-500 mb-3">
        Showing: <span className="text-zinc-300 font-medium">{range.label}</span>
        {" · "}vs <span className="text-zinc-400">{prevR.label}</span>
      </div>

      {tab === "overview" && (
        <>
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3 mb-6">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4"
          >
            <div className="flex items-start justify-between">
              <div className="text-[11px] uppercase tracking-wide text-zinc-500">
                {k.label}
              </div>
              <div className={`text-[11px] font-medium ${k.d.tone}`}>{k.d.txt}</div>
            </div>
            <div className={`text-2xl font-bold mt-1 ${k.tone}`}>{k.value}</div>
            <div className="text-[11px] text-zinc-500 mt-1">{k.sub}</div>
          </div>
        ))}
      </section>

      {/* Main screen: 3-second view */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <RollingHeadline title="Rolling 30-day Revenue" series={revenueRolling} format="money" color="#10b981" />
        <RollingHeadline
          title="Rolling 30-day Meetings Booked"
          series={meetingsRolling}
          format="number"
          color="#38bdf8"
          footer={{
            label: `Booked in ${meetingsMTD.monthLabel} (MTD)`,
            value: meetingsMTD.count,
            prev: meetingsMTD.prev,
          }}
        />
        {coverage && (
          <CoverageGauge
            coverage={coverage}
            onTargetChange={async (q) => {
              const monthly = Math.round(q / 3);
              setTargets({ monthly, quarterly: q });
              await fetch("/api/targets", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ monthly, quarterly: q }),
              });
              load();
            }}
          />
        )}
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-8">
        <div className="lg:col-span-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="flex items-baseline justify-between mb-3">
            <div className="font-semibold">Conversion Funnel</div>
            <div className="text-[11px] text-zinc-500">All open + closed deals</div>
          </div>
          <FunnelChart steps={funnelProgressive} />
        </div>
        <div className="lg:col-span-3 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="flex items-baseline justify-between mb-3">
            <div className="font-semibold">Pipeline Value by Stage</div>
            <div className="text-[11px] text-zinc-500">
              Raw vs weighted · quarterly target line
            </div>
          </div>
          <PipelineByStage data={stageValues} quarterlyTarget={targets.quarterly} />
        </div>
      </section>

      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-8">
        <div className="lg:col-span-2 rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="flex items-baseline justify-between mb-3">
            <div className="font-semibold">Monthly Closed Won vs Lost</div>
            <div className="text-[11px] text-zinc-500">Last 12 months · close rate as line</div>
          </div>
          <div className="h-72">
            <ResponsiveContainer>
              <ComposedChart data={monthly}>
                <CartesianGrid stroke="#27272a" vertical={false} />
                <XAxis dataKey="label" stroke="#71717a" fontSize={11} />
                <YAxis
                  yAxisId="left"
                  stroke="#71717a"
                  fontSize={11}
                  tickFormatter={(v) => `$${fmtCompact(v)}`}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  stroke="#71717a"
                  fontSize={11}
                  tickFormatter={(v) => `${v}%`}
                  domain={[0, 100]}
                />
                <Tooltip
                  contentStyle={{ background: "#0b0d12", border: "1px solid #27272a", borderRadius: 8, fontSize: 12 }}
                  formatter={(v: any, name: any) => {
                    if (name === "Close Rate") return [`${v}%`, name];
                    return [fmtMoney(Number(v)), name];
                  }}
                />
                <Bar yAxisId="left" dataKey="won" name="Won $" fill="#10b981" radius={[4, 4, 0, 0]} />
                <Bar yAxisId="left" dataKey="lost" name="Lost $" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="closeRate"
                  name="Close Rate"
                  stroke="#a78bfa"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
          <div className="flex items-baseline justify-between mb-3">
            <div className="font-semibold">Conversion Funnel</div>
            <div className="text-[11px] text-zinc-500">{range.label}</div>
          </div>
          <Funnel steps={funnel} />
        </div>
      </section>

      {monthlyByQuarter.length > 0 && (
        <section className="mb-8">
          <div className="flex items-baseline justify-between mb-3">
            <div className="font-semibold">Quarter → Month Breakdown</div>
            <div className="text-[11px] text-zinc-500">
              L = leads · D = discovery calls · W = won · X = lost · $ = net
            </div>
          </div>
          <QuarterMonthlyHUD quarters={monthlyByQuarter} />
        </section>
      )}

      {timeline.length > 0 && baseline && (
        <section className="mb-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
            <div className="font-semibold">Quarterly Performance & Forecast</div>
            <div className="text-[11px] text-zinc-500 flex items-center gap-2">
              <span>
                Forecast = {baseline.avgWonCount.toFixed(1)} deals/quarter ×{" "}
              </span>
              <EditableDealSize
                value={targets.dealSize}
                onChange={async (v) => {
                  setTargets({ ...targets, dealSize: v });
                  await fetch("/api/targets", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ dealSize: v }),
                  });
                  load();
                }}
              />
              <span>
                ={" "}
                <span className="text-emerald-300 font-medium">
                  {fmtMoney(baseline.avgWonValue)}
                </span>
                /quarter
              </span>
            </div>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-9 gap-3">
            {timeline.map((q) => (
              <QuarterCard key={q.key} q={q} />
            ))}
          </div>
        </section>
      )}

      <section>
        <div className="font-semibold mb-3">Pipeline Board (live)</div>
        <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-3">
          {BUCKET_ORDER.map((key) => {
            const items = [...buckets[key]].sort((a, b) => {
              const da = a.closedAt || a.updatedAt || a.createdAt || "";
              const db = b.closedAt || b.updatedAt || b.createdAt || "";
              return db.localeCompare(da);
            });
            return (
              <div
                key={key}
                className={`rounded-xl border ${BUCKET_COLORS[key]} p-3 min-h-[200px]`}
              >
                <div className="flex items-baseline justify-between mb-3">
                  <div className="font-semibold text-xs">{BUCKET_LABELS[key]}</div>
                  <div className="text-[10px] opacity-70">{items.length}</div>
                </div>
                <div className="space-y-2">
                  {items.slice(0, 25).map((o) => (
                    <div
                      key={o.id}
                      className="rounded-lg bg-zinc-950/60 border border-zinc-800 p-2 text-[11px]"
                    >
                      <div className="text-zinc-200 font-medium truncate">
                        {o.contactName || o.name}
                      </div>
                      {o.value ? (
                        <div className="text-emerald-400 mt-1">{fmtMoney(o.value)}</div>
                      ) : null}
                    </div>
                  ))}
                  {items.length > 25 && (
                    <div className="text-[10px] text-zinc-500 text-center pt-1">
                      +{items.length - 25} more
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      </>
      )}

      {tab === "diagnostics" && (
        <>
          <section className="mb-6">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex items-baseline justify-between mb-3">
                <div className="font-semibold">Sales Velocity</div>
                <div className="text-[11px] text-zinc-500">
                  (opps × avg deal × win rate) / cycle days · last 12 months
                </div>
              </div>
              <VelocityTrend data={velocity} />
            </div>
          </section>

          <section className="mb-6">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex items-baseline justify-between mb-3">
                <div className="font-semibold">Stage Ageing — Open Deals</div>
                <div className="text-[11px] text-zinc-500">
                  Green = typical · Amber = slowing · Red = stuck (chase or kill)
                </div>
              </div>
              <StageAging items={aging} />
            </div>
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex items-baseline justify-between mb-3">
                <div className="font-semibold">Open Pipeline by Source</div>
                <div className="text-[11px] text-zinc-500">Top {sources.length}</div>
              </div>
              <SourceChart sources={sources} />
            </div>
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex items-baseline justify-between mb-3">
                <div className="font-semibold">Close Rate by Source</div>
                <div className="text-[11px] text-zinc-500">Qualified deals only</div>
              </div>
              <SourceCloseRateChart sources={sources} />
            </div>
          </section>

          <section className="mb-6">
            <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
              <div className="flex items-baseline justify-between mb-3">
                <div className="font-semibold">Win/Loss Reasons</div>
                <div className="text-[11px] text-zinc-500">
                  From GHL lostReasonId · see flag below if showing IDs
                </div>
              </div>
              <LossReasonsChart reasons={losses} />
            </div>
          </section>
        </>
      )}

      {showAdd && <AddProspectModal onClose={() => setShowAdd(false)} onAdded={load} />}
    </main>
  );
}

function EditableDealSize({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(value));
  const save = () => {
    const n = Number(draft);
    if (Number.isFinite(n) && n > 0) onChange(n);
    setEditing(false);
  };
  if (!editing) {
    return (
      <button
        onClick={() => {
          setDraft(String(value));
          setEditing(true);
        }}
        className="text-zinc-200 font-medium hover:text-emerald-300 underline decoration-dotted"
      >
        ${value.toLocaleString()}/deal
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1">
      <span>$</span>
      <input
        autoFocus
        type="number"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
          if (e.key === "Escape") setEditing(false);
        }}
        className="w-20 bg-zinc-950 border border-zinc-700 rounded px-1 py-0.5 text-zinc-200"
      />
      <span>/deal</span>
    </span>
  );
}

function QuarterCard({ q }: { q: UnifiedQuarter }) {
  const isActual = q.kind === "actual";
  const isInProgress = q.kind === "in_progress";
  const isForecast = q.kind === "forecast";

  const border = isActual
    ? "border-zinc-800 bg-zinc-900/50"
    : isInProgress
    ? "border-amber-500/30 bg-gradient-to-br from-amber-500/5 to-transparent"
    : "border-emerald-500/20 bg-gradient-to-br from-emerald-500/5 to-transparent";

  const tag = isActual ? (
    <span className="text-[9px] uppercase tracking-wider text-zinc-500">actual</span>
  ) : isInProgress ? (
    <span className="text-[9px] uppercase tracking-wider text-amber-400">in progress</span>
  ) : (
    <span className="text-[9px] uppercase tracking-wider text-emerald-400">forecast</span>
  );

  const valueColor = isActual
    ? "text-zinc-100"
    : isInProgress
    ? "text-amber-300"
    : "text-emerald-300";

  return (
    <div className={`rounded-xl border ${border} p-3`}>
      <div className="flex items-center justify-between">
        <div className="text-xs font-semibold text-zinc-300">{q.label}</div>
        {tag}
      </div>
      <div className={`text-xl font-bold mt-2 ${valueColor}`}>
        {new Intl.NumberFormat("en-US", {
          style: "currency",
          currency: "USD",
          notation: "compact",
          maximumFractionDigits: 1,
        }).format(q.projectedWon || 0)}
      </div>
      <div className="text-[10px] text-zinc-500">
        {isForecast ? "projected won" : "won"}
      </div>
      <div className="mt-2 space-y-1 text-[10px]">
        {(isActual || isInProgress) && (
          <div className="flex justify-between text-zinc-500">
            <span>Actual</span>
            <span className="text-zinc-300">
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
                notation: "compact",
                maximumFractionDigits: 1,
              }).format(q.actualWon)}
            </span>
          </div>
        )}
        {(isActual || isInProgress) && q.actualLost > 0 && (
          <div className="flex justify-between text-zinc-500">
            <span>Lost</span>
            <span className="text-rose-300">
              {new Intl.NumberFormat("en-US", {
                style: "currency",
                currency: "USD",
                notation: "compact",
                maximumFractionDigits: 1,
              }).format(q.actualLost)}
            </span>
          </div>
        )}
        <div className="flex justify-between text-zinc-500">
          <span>Close rate</span>
          <span className="text-violet-300">{Math.round(q.closeRate * 100)}%</span>
        </div>
      </div>
    </div>
  );
}

function Funnel({ steps }: { steps: { key: string; label: string; count: number }[] }) {
  const max = Math.max(...steps.map((s) => s.count), 1);
  return (
    <div className="space-y-2">
      {steps.map((s, i) => {
        const width = (s.count / max) * 100;
        const prev = i > 0 ? steps[i - 1].count : null;
        const conv = prev && prev > 0 ? Math.round((s.count / prev) * 100) : null;
        return (
          <div key={s.key}>
            <div className="flex items-baseline justify-between text-xs">
              <div className="text-zinc-300">{s.label}</div>
              <div className="text-zinc-400">
                {s.count}
                {conv !== null && (
                  <span className="ml-2 text-zinc-600">({conv}%)</span>
                )}
              </div>
            </div>
            <div className="h-3 bg-zinc-900 rounded-full overflow-hidden mt-1">
              <div
                className="h-full bg-gradient-to-r from-sky-500 to-emerald-500 rounded-full transition-all"
                style={{ width: `${Math.max(width, 2)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

function AddProspectModal({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: () => void;
}) {
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    dealName: "",
    monetaryValue: "",
  });
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    try {
      const res = await fetch("/api/prospects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed");
      onAdded();
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const input =
    "w-full rounded-lg bg-zinc-950 border border-zinc-800 px-3 py-2 text-sm";

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <form
        onSubmit={submit}
        className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 w-full max-w-md space-y-3"
      >
        <div className="text-lg font-semibold">Add Prospect</div>
        <div className="text-xs text-zinc-500">
          Creates a contact + opportunity in "New Lead" in GoHighLevel.
        </div>
        <input required placeholder="First name *" className={input}
          value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
        <input placeholder="Last name" className={input}
          value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
        <input type="email" placeholder="Email" className={input}
          value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input placeholder="Phone" className={input}
          value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        <input placeholder="Deal name (optional)" className={input}
          value={form.dealName} onChange={(e) => setForm({ ...form, dealName: e.target.value })} />
        <input type="number" placeholder="Deal value $ (optional)" className={input}
          value={form.monetaryValue} onChange={(e) => setForm({ ...form, monetaryValue: e.target.value })} />
        {err && <div className="text-rose-400 text-xs">{err}</div>}
        <div className="flex gap-2 pt-2">
          <button type="button" onClick={onClose}
            className="flex-1 px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm">
            Cancel
          </button>
          <button type="submit" disabled={saving}
            className="flex-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-medium">
            {saving ? "Saving…" : "Add to GHL"}
          </button>
        </div>
      </form>
    </div>
  );
}

"use client";

import { useState } from "react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Line, LineChart, Area, AreaChart, ReferenceLine, Cell,
} from "recharts";
import type {
  FunnelStep, RollingPoint, StageValue, Coverage, VelocityPoint,
  AgingItem, SourceBreakdown, LossReason, QuarterBreakdown,
} from "@/lib/advanced";

const fmtMoney = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n || 0);
const fmtCompact = (n: number) =>
  new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(n || 0);
const pct = (n: number) => `${Math.round((n || 0) * 100)}%`;

// ─────────────────────────────────────────────────────────────
// 1. Stacked funnel with conversion %s between steps
// ─────────────────────────────────────────────────────────────

export function FunnelChart({ steps }: { steps: FunnelStep[] }) {
  const max = Math.max(...steps.map((s) => s.count), 1);
  return (
    <div className="space-y-1">
      {steps.map((s, i) => {
        const width = (s.count / max) * 100;
        const drop =
          i > 0 && s.conversionFromPrev !== null
            ? Math.round((1 - s.conversionFromPrev) * 100)
            : null;
        return (
          <div key={s.key}>
            {i > 0 && s.conversionFromPrev !== null && (
              <div className="flex items-center gap-2 pl-2 my-1">
                <div className="h-px w-3 bg-zinc-700" />
                <div className="text-[10px] text-zinc-500">
                  {pct(s.conversionFromPrev)} pass
                  {drop !== null && drop > 0 && (
                    <span className="text-rose-400 ml-1">· {drop}% drop</span>
                  )}
                </div>
              </div>
            )}
            <div className="flex items-center gap-3">
              <div className="w-24 text-xs text-zinc-300 shrink-0">{s.label}</div>
              <div className="flex-1 h-9 bg-zinc-950 rounded-md overflow-hidden relative">
                <div
                  className="h-full bg-gradient-to-r from-sky-500 via-indigo-500 to-emerald-500 flex items-center px-2"
                  style={{ width: `${Math.max(width, 4)}%` }}
                >
                  <span className="text-[11px] font-semibold text-white">{s.count}</span>
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 2. Rolling 30-day headline with sparkline
// ─────────────────────────────────────────────────────────────

export function RollingHeadline({
  title,
  series,
  format = "money",
  color = "#10b981",
  footer,
}: {
  title: string;
  series: RollingPoint[];
  format?: "money" | "number";
  color?: string;
  footer?: { label: string; value: number; prev?: number };
}) {
  const latest = series.length > 0 ? series[series.length - 1].value : 0;
  const prev = series.length > 30 ? series[series.length - 31].value : latest;
  const diff = latest - prev;
  const diffPct = prev > 0 ? diff / prev : 0;
  const fmt = format === "money" ? fmtMoney : (n: number) => n.toLocaleString();
  const tone =
    diff > 0 ? "text-emerald-400" : diff < 0 ? "text-rose-400" : "text-zinc-500";
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-5">
      <div className="text-[11px] uppercase tracking-wide text-zinc-500">{title}</div>
      <div className="flex items-baseline gap-3 mt-1">
        <div className="text-3xl font-bold" style={{ color }}>
          {fmt(latest)}
        </div>
        <div className={`text-xs font-medium ${tone}`}>
          {diff >= 0 ? "▲" : "▼"} {fmt(Math.abs(diff))}
          {prev > 0 && <span className="ml-1 text-zinc-500">({Math.round(diffPct * 100)}%)</span>}
        </div>
      </div>
      <div className="text-[10px] text-zinc-500">rolling 30 days · vs 30 days prior</div>
      <div className="h-16 mt-2">
        <ResponsiveContainer>
          <AreaChart data={series}>
            <defs>
              <linearGradient id={`grad-${title}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.4} />
                <stop offset="100%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <Area
              type="monotone"
              dataKey="value"
              stroke={color}
              strokeWidth={2}
              fill={`url(#grad-${title})`}
              isAnimationActive={false}
            />
            <Tooltip
              contentStyle={{ background: "#0b0d12", border: "1px solid #27272a", borderRadius: 6, fontSize: 11 }}
              labelFormatter={(l) => l as string}
              formatter={(v: any) => [fmt(Number(v)), title]}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {footer && (() => {
        const fDiff = footer.prev != null ? footer.value - footer.prev : 0;
        const fTone = fDiff > 0 ? "text-emerald-400" : fDiff < 0 ? "text-rose-400" : "text-zinc-500";
        return (
          <div className="mt-3 pt-3 border-t border-zinc-800 flex items-baseline justify-between">
            <div>
              <div className="text-[10px] uppercase tracking-wide text-zinc-500">{footer.label}</div>
              <div className="text-xl font-semibold mt-0.5" style={{ color }}>
                {footer.value.toLocaleString()}
              </div>
            </div>
            {footer.prev != null && (
              <div className={`text-xs font-medium ${fTone}`}>
                {fDiff >= 0 ? "▲" : "▼"} {Math.abs(fDiff).toLocaleString()}
                <span className="ml-1 text-zinc-500">vs prior MTD ({footer.prev.toLocaleString()})</span>
              </div>
            )}
          </div>
        );
      })()}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 3. Pipeline value by stage (horizontal bars with target line)
// ─────────────────────────────────────────────────────────────

export function PipelineByStage({
  data,
  quarterlyTarget,
}: {
  data: StageValue[];
  quarterlyTarget: number;
}) {
  const chartData = [...data]
    .filter((d) => d.openValue > 0)
    .map((d) => ({
      label: d.label,
      raw: d.openValue,
      weighted: d.weightedValue,
      count: d.count,
    }));
  return (
    <div className="h-[320px]">
      <ResponsiveContainer>
        <BarChart data={chartData} layout="vertical" margin={{ left: 20, right: 40 }}>
          <CartesianGrid stroke="#27272a" horizontal={false} />
          <XAxis type="number" stroke="#71717a" fontSize={10} tickFormatter={(v) => `$${fmtCompact(v)}`} />
          <YAxis dataKey="label" type="category" stroke="#71717a" fontSize={11} width={110} />
          <Tooltip
            contentStyle={{ background: "#0b0d12", border: "1px solid #27272a", borderRadius: 6, fontSize: 11 }}
            formatter={(v: any, name: any) => [fmtMoney(Number(v)), name]}
          />
          <Bar dataKey="raw" name="Open $" fill="#38bdf8" radius={[0, 4, 4, 0]} />
          <Bar dataKey="weighted" name="Weighted $" fill="#a78bfa" radius={[0, 4, 4, 0]} />
          <ReferenceLine
            x={quarterlyTarget}
            stroke="#f59e0b"
            strokeDasharray="4 4"
            label={{
              value: `Q target ${fmtMoney(quarterlyTarget)}`,
              fill: "#f59e0b",
              fontSize: 10,
              position: "top",
            }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 4. Coverage gauge
// ─────────────────────────────────────────────────────────────

export function CoverageGauge({
  coverage,
  onTargetChange,
}: {
  coverage: Coverage;
  onTargetChange: (quarterly: number) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(String(coverage.target));
  const toneClass =
    coverage.status === "green"
      ? "text-emerald-300 border-emerald-500/40 from-emerald-500/10"
      : coverage.status === "amber"
      ? "text-amber-300 border-amber-500/40 from-amber-500/10"
      : "text-rose-300 border-rose-500/40 from-rose-500/10";
  const ratioPct = Math.min(coverage.ratio / 4, 1);

  const save = () => {
    const n = Number(draft);
    if (Number.isFinite(n) && n > 0) onTargetChange(n);
    setEditing(false);
  };

  return (
    <div className={`rounded-xl border bg-gradient-to-br to-transparent p-5 ${toneClass}`}>
      <div className="flex items-start justify-between">
        <div className="text-[11px] uppercase tracking-wide text-zinc-500">
          Pipeline Coverage (Quarter)
        </div>
        {!editing && (
          <button
            onClick={() => {
              setDraft(String(coverage.target));
              setEditing(true);
            }}
            className="text-[10px] text-zinc-500 hover:text-zinc-200 underline"
          >
            edit target
          </button>
        )}
      </div>
      <div className={`text-4xl font-bold mt-2`}>{coverage.ratio.toFixed(1)}×</div>
      <div className="text-[11px] text-zinc-500 mt-1">
        {fmtMoney(coverage.openValue)} open /{" "}
        {editing ? (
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
              className="w-24 bg-zinc-950 border border-zinc-700 rounded px-1 py-0.5 text-zinc-200"
            />
            <span className="text-zinc-600">quarter</span>
          </span>
        ) : (
          <>{fmtMoney(coverage.target)} target</>
        )}
      </div>
      <div className="h-2 bg-zinc-900 rounded-full mt-3 overflow-hidden">
        <div
          className={`h-full rounded-full ${
            coverage.status === "green"
              ? "bg-emerald-500"
              : coverage.status === "amber"
              ? "bg-amber-500"
              : "bg-rose-500"
          }`}
          style={{ width: `${ratioPct * 100}%` }}
        />
      </div>
      <div className="flex justify-between text-[9px] text-zinc-500 mt-1">
        <span>0×</span>
        <span>2×</span>
        <span>3×</span>
        <span>4×+</span>
      </div>
      <div className="text-[10px] text-zinc-500 mt-2">
        Weighted: <span className="text-zinc-300">{coverage.weightedRatio.toFixed(1)}×</span>
        {" · "}
        <span className={
          coverage.status === "green" ? "text-emerald-400" :
          coverage.status === "amber" ? "text-amber-400" : "text-rose-400"
        }>
          {coverage.status === "green" ? "healthy" : coverage.status === "amber" ? "tight" : "at risk"}
        </span>
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 5. Sales velocity trend
// ─────────────────────────────────────────────────────────────

export function VelocityTrend({ data }: { data: VelocityPoint[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <LineChart data={data}>
          <CartesianGrid stroke="#27272a" vertical={false} />
          <XAxis dataKey="label" stroke="#71717a" fontSize={11} />
          <YAxis stroke="#71717a" fontSize={11} tickFormatter={(v) => `$${fmtCompact(v)}`} />
          <Tooltip
            contentStyle={{ background: "#0b0d12", border: "1px solid #27272a", borderRadius: 6, fontSize: 11 }}
            formatter={(v: any, name: any) => {
              if (name === "velocity") return [`${fmtMoney(Number(v))}/day`, "Velocity"];
              return [v, name];
            }}
          />
          <Line
            type="monotone"
            dataKey="velocity"
            stroke="#a78bfa"
            strokeWidth={2}
            dot={{ r: 3, fill: "#a78bfa" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 6. Stage ageing bars
// ─────────────────────────────────────────────────────────────

export function StageAging({ items }: { items: AgingItem[] }) {
  const max = Math.max(...items.map((i) => i.daysInStage), 1);
  return (
    <div className="space-y-1 max-h-[420px] overflow-y-auto pr-2">
      {items.slice(0, 40).map((it) => {
        const width = (it.daysInStage / max) * 100;
        const color =
          it.tone === "green"
            ? "bg-emerald-500/60"
            : it.tone === "amber"
            ? "bg-amber-500/60"
            : "bg-rose-500/70";
        return (
          <div key={it.id} className="flex items-center gap-2 text-[11px]">
            <div className="w-32 truncate text-zinc-300 shrink-0">{it.name}</div>
            <div className="w-24 text-zinc-500 text-[10px] shrink-0">{it.stageLabel}</div>
            <div className="flex-1 h-5 bg-zinc-950 rounded overflow-hidden relative">
              <div
                className={`h-full ${color}`}
                style={{ width: `${Math.max(width, 4)}%` }}
              />
              <div className="absolute inset-0 flex items-center px-2 text-[10px] text-white font-medium">
                {it.daysInStage}d
                <span className="ml-1 text-zinc-400">
                  (typ {it.medianForStage}d)
                </span>
              </div>
            </div>
          </div>
        );
      })}
      {items.length > 40 && (
        <div className="text-[10px] text-zinc-500 text-center pt-2">
          +{items.length - 40} more open deals
        </div>
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 7. Source attribution
// ─────────────────────────────────────────────────────────────

export function SourceChart({ sources }: { sources: SourceBreakdown[] }) {
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <BarChart data={sources} layout="vertical" margin={{ left: 20 }}>
          <CartesianGrid stroke="#27272a" horizontal={false} />
          <XAxis type="number" stroke="#71717a" fontSize={10} tickFormatter={(v) => `$${fmtCompact(v)}`} />
          <YAxis dataKey="source" type="category" stroke="#71717a" fontSize={10} width={120} />
          <Tooltip
            contentStyle={{ background: "#0b0d12", border: "1px solid #27272a", borderRadius: 6, fontSize: 11 }}
            formatter={(v: any) => [fmtMoney(Number(v)), "Open $"]}
          />
          <Bar dataKey="openValue" fill="#38bdf8" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function SourceCloseRateChart({ sources }: { sources: SourceBreakdown[] }) {
  const data = sources.map((s) => ({
    source: s.source,
    rate: Math.round(s.closeRate * 100),
    decided: s.wonCount + s.lostCount,
  }));
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 20 }}>
          <CartesianGrid stroke="#27272a" horizontal={false} />
          <XAxis type="number" stroke="#71717a" fontSize={10} domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
          <YAxis dataKey="source" type="category" stroke="#71717a" fontSize={10} width={120} />
          <Tooltip
            contentStyle={{ background: "#0b0d12", border: "1px solid #27272a", borderRadius: 6, fontSize: 11 }}
            formatter={(v: any, _n: any, entry: any) => [`${v}% (${entry.payload.decided} decided)`, "Close rate"]}
          />
          <Bar dataKey="rate" fill="#a78bfa" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 9. Quarterly HUD with monthly drill-down
// ─────────────────────────────────────────────────────────────

export function QuarterMonthlyHUD({ quarters }: { quarters: QuarterBreakdown[] }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
      {quarters.map((q) => (
        <div
          key={q.key}
          className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-4"
        >
          <div className="flex items-baseline justify-between mb-2">
            <div className="font-semibold text-sm text-zinc-200">{q.label}</div>
            <div className="text-[10px] text-zinc-500">quarter total</div>
          </div>

          <div className="grid grid-cols-3 gap-2 pb-3 border-b border-zinc-800 text-[10px]">
            <div>
              <div className="text-zinc-500">Leads</div>
              <div className="text-sky-300 font-semibold text-sm">{q.totals.newLeads}</div>
            </div>
            <div>
              <div className="text-zinc-500">Disc calls</div>
              <div className="text-violet-300 font-semibold text-sm">
                {q.totals.discoveriesBooked}
                {q.totals.discoveriesCancelled > 0 && (
                  <span className="text-zinc-600 font-normal ml-1">
                    ({q.totals.discoveriesCancelled} canc.)
                  </span>
                )}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Close rt</div>
              <div className="text-emerald-300 font-semibold text-sm">
                {q.totals.closeRate > 0 ? `${Math.round(q.totals.closeRate * 100)}%` : "—"}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Won</div>
              <div className="text-emerald-300 font-semibold text-sm">
                {q.totals.wonCount} · {fmtCompactMoney(q.totals.wonValue)}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Lost</div>
              <div className="text-rose-300 font-semibold text-sm">
                {q.totals.lostCount} · {fmtCompactMoney(q.totals.lostValue)}
              </div>
            </div>
            <div>
              <div className="text-zinc-500">Net</div>
              <div
                className={`font-semibold text-sm ${
                  q.totals.netValue >= 0 ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {fmtCompactMoney(q.totals.netValue)}
              </div>
            </div>
          </div>

          <div className="space-y-2 mt-3">
            {q.months.map((m) => (
              <div key={m.monthKey} className="text-[10px]">
                <div className="flex items-baseline justify-between mb-0.5">
                  <div className="text-zinc-400 font-medium">{m.label}</div>
                  <div className="text-zinc-600">
                    {m.closeRate > 0 && `${Math.round(m.closeRate * 100)}% cr`}
                  </div>
                </div>
                <div className="grid grid-cols-5 gap-1 text-[10px]">
                  <span title="New leads" className="text-sky-300">
                    {m.newLeads}L
                  </span>
                  <span title="Discovery calls" className="text-violet-300">
                    {m.discoveriesBooked}D
                  </span>
                  <span title="Won" className="text-emerald-300">
                    {m.wonCount}W
                  </span>
                  <span title="Lost" className="text-rose-300">
                    {m.lostCount}X
                  </span>
                  <span
                    title="Net value"
                    className={m.netValue >= 0 ? "text-emerald-300" : "text-rose-300"}
                  >
                    {fmtCompactMoney(m.netValue)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

const fmtCompactMoney = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1000) return `${n < 0 ? "-" : ""}$${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1)}k`;
  return `$${n}`;
};

// ─────────────────────────────────────────────────────────────
// 8. Loss reasons
// ─────────────────────────────────────────────────────────────

export function LossReasonsChart({
  reasons,
  reasonNames,
}: {
  reasons: LossReason[];
  reasonNames?: Record<string, string>;
}) {
  const data = reasons.map((r) => ({
    name: reasonNames?.[r.reasonId] || r.reasonId.slice(0, 8),
    count: r.count,
    value: r.value,
  }));
  return (
    <div className="h-64">
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 20 }}>
          <CartesianGrid stroke="#27272a" horizontal={false} />
          <XAxis type="number" stroke="#71717a" fontSize={10} />
          <YAxis dataKey="name" type="category" stroke="#71717a" fontSize={10} width={120} />
          <Tooltip
            contentStyle={{ background: "#0b0d12", border: "1px solid #27272a", borderRadius: 6, fontSize: 11 }}
            formatter={(v: any, _n: any, entry: any) => [`${v} deals (${fmtMoney(entry.payload.value)})`, "Lost"]}
          />
          <Bar dataKey="count" fill="#f43f5e" radius={[0, 4, 4, 0]} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

import {
  Opp, Event, QUALIFIED_STAGE_IDS, bucketOf,
} from "./metrics";
import {
  STAGE_TO_BUCKET, BUCKET_ORDER, BUCKET_LABELS, BucketKey,
} from "./stages";

const DAY_MS = 24 * 60 * 60 * 1000;

// ─────────────────────────────────────────────────────────────
// 1. Funnel (counts per bucket progression + conversion %s)
// ─────────────────────────────────────────────────────────────

export type FunnelStep = {
  key: string;
  label: string;
  count: number;
  conversionFromPrev: number | null; // 0..1
};

// Each deal has a "reach level" based on its bucket. Terminal exit stages
// (Closed-lost / Nurture / Ghosted) don't tell us how far the deal actually got,
// so those are excluded from the funnel entirely.
const BUCKET_LEVEL: Record<string, number> = {
  new_lead: 0,
  in_conversation: 1,
  discovery_booked: 2,
  no_show: 2,
  active_deal: 3,
  closed_won: 4,
};

const STAGE_LEVEL: Record<string, number> = {};
for (const [stageId, bucket] of Object.entries(STAGE_TO_BUCKET)) {
  const level = BUCKET_LEVEL[bucket];
  if (level !== undefined) STAGE_LEVEL[stageId] = level;
}

const FUNNEL_LABELS = ["Lead", "In Conversation", "Discovery", "Active Deal", "Closed Won"];

export function progressiveFunnel(opps: Opp[]): FunnelStep[] {
  const counts = [0, 0, 0, 0, 0];
  let excluded = 0;
  for (const o of opps) {
    const level = STAGE_LEVEL[o.stageId];
    if (level === undefined) {
      excluded++;
      continue;
    }
    counts[level]++;
  }
  // Cumulative from the right: "reached level N or beyond".
  const cum = [0, 0, 0, 0, 0];
  cum[4] = counts[4];
  for (let i = 3; i >= 0; i--) cum[i] = cum[i + 1] + counts[i];

  const out: FunnelStep[] = [];
  for (let i = 0; i < 5; i++) {
    out.push({
      key: `level_${i}`,
      label: FUNNEL_LABELS[i],
      count: cum[i],
      conversionFromPrev: i > 0 && cum[i - 1] > 0 ? cum[i] / cum[i - 1] : null,
    });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 2. Rolling daily sums (for run-rate sparklines)
// ─────────────────────────────────────────────────────────────

export type RollingPoint = { date: string; value: number };

export function rollingSum(
  events: { at: string; amount: number }[],
  windowDays: number,
  seriesDays: number,
  now: Date
): RollingPoint[] {
  // Bucket events into days first.
  const daily: Record<string, number> = {};
  for (const e of events) {
    if (!e.at) continue;
    const d = new Date(e.at);
    if (isNaN(d.getTime())) continue;
    const key = d.toISOString().slice(0, 10);
    daily[key] = (daily[key] || 0) + e.amount;
  }
  // Build N-day rolling sum for the last `seriesDays` days.
  const out: RollingPoint[] = [];
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let i = seriesDays - 1; i >= 0; i--) {
    const end = new Date(startOfToday.getTime() - i * DAY_MS);
    let sum = 0;
    for (let j = 0; j < windowDays; j++) {
      const d = new Date(end.getTime() - j * DAY_MS);
      const key = d.toISOString().slice(0, 10);
      sum += daily[key] || 0;
    }
    out.push({ date: end.toISOString().slice(0, 10), value: sum });
  }
  return out;
}

export function rollingRevenueSeries(opps: Opp[], window = 30, series = 90, now = new Date()): RollingPoint[] {
  const events = opps
    .filter((o) => o.isWon && o.closedAt)
    .map((o) => ({ at: o.closedAt!, amount: o.value }));
  return rollingSum(events, window, series, now);
}

export function rollingMeetingsSeries(events: Event[], window = 30, series = 90, now = new Date()): RollingPoint[] {
  const items = events.map((e) => ({ at: e.bookedAt || e.startTime, amount: 1 }));
  return rollingSum(items, window, series, now);
}

// Meetings booked month-to-date vs the same day-count window of the previous month.
// "count" = events with bookedAt from the 1st of the current month through `now`.
// "prev" = events with bookedAt from the 1st of the prior month through the same day-of-month.
export function monthToDateMeetings(
  events: Event[],
  now = new Date()
): { count: number; prev: number; monthLabel: string } {
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const startOfPrevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const prevWindowEnd = new Date(
    now.getFullYear(),
    now.getMonth() - 1,
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds()
  );
  let count = 0;
  let prev = 0;
  for (const e of events) {
    const ts = e.bookedAt || e.startTime;
    if (!ts) continue;
    const d = new Date(ts);
    if (isNaN(d.getTime())) continue;
    if (d >= startOfMonth && d <= now) count++;
    else if (d >= startOfPrevMonth && d <= prevWindowEnd) prev++;
  }
  const monthLabel = now.toLocaleString("en-US", { month: "short" });
  return { count, prev, monthLabel };
}

// ─────────────────────────────────────────────────────────────
// 3. Pipeline value by stage (horizontal bars + target line)
// ─────────────────────────────────────────────────────────────

export type StageValue = {
  bucket: BucketKey;
  label: string;
  count: number;
  openValue: number;       // raw $
  weightedValue: number;   // $ × stage probability
};

// Bucket-level win probabilities — used to weight pipeline value.
// These are position-based defaults; adjust if your pipeline is different.
const BUCKET_PROBABILITY: Record<string, number> = {
  new_lead: 0.1,
  in_conversation: 0.2,
  discovery_booked: 0.35,
  no_show: 0.15,
  active_deal: 0.55,
  closed_won: 1.0,
  closed_lost: 0,
  nurture: 0.1,
  ghosted: 0,
};

// Derive per-stage probability from bucket mapping
const STAGE_PROBABILITY: Record<string, number> = {};
for (const [stageId, bucket] of Object.entries(STAGE_TO_BUCKET)) {
  STAGE_PROBABILITY[stageId] = BUCKET_PROBABILITY[bucket] ?? 0;
}

export function pipelineByStage(opps: Opp[]): StageValue[] {
  const out: StageValue[] = [];
  for (const bucket of BUCKET_ORDER) {
    if (bucket === "closed_won" || bucket === "closed_lost" || bucket === "ghosted") continue;
    const items = opps.filter((o) => {
      const b = bucketOf(o);
      return b === bucket && o.status === "open";
    });
    const openValue = items.reduce((s, o) => s + o.value, 0);
    const weightedValue = items.reduce(
      (s, o) => s + o.value * (STAGE_PROBABILITY[o.stageId] ?? 0),
      0
    );
    out.push({
      bucket,
      label: BUCKET_LABELS[bucket],
      count: items.length,
      openValue,
      weightedValue,
    });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 4. Coverage ratio
// ─────────────────────────────────────────────────────────────

export type Coverage = {
  openValue: number;
  weightedValue: number;
  target: number;
  ratio: number;           // openValue / target
  weightedRatio: number;   // weightedValue / target
  status: "red" | "amber" | "green";
};

// "Active" pipeline = open deals that are actually being worked on this quarter.
// Excludes: terminal closed stages, Nurture (paused), Ghosted.
const ACTIVE_BUCKETS: Set<BucketKey> = new Set([
  "new_lead", "in_conversation", "discovery_booked", "no_show", "active_deal",
]);
const ACTIVE_FUNNEL_STAGES = new Set(
  Object.entries(STAGE_TO_BUCKET)
    .filter(([_, bucket]) => ACTIVE_BUCKETS.has(bucket))
    .map(([stageId]) => stageId)
);

export function coverageRatio(opps: Opp[], quarterlyTarget: number): Coverage {
  const active = opps.filter(
    (o) => o.status === "open" && ACTIVE_FUNNEL_STAGES.has(o.stageId)
  );
  const openValue = active.reduce((s, o) => s + o.value, 0);
  const weightedValue = active.reduce(
    (s, o) => s + o.value * (STAGE_PROBABILITY[o.stageId] ?? 0),
    0
  );
  const ratio = quarterlyTarget > 0 ? openValue / quarterlyTarget : 0;
  const weightedRatio = quarterlyTarget > 0 ? weightedValue / quarterlyTarget : 0;
  const status: "red" | "amber" | "green" =
    ratio < 2 ? "red" : ratio < 3 ? "amber" : "green";
  return { openValue, weightedValue, target: quarterlyTarget, ratio, weightedRatio, status };
}

// ─────────────────────────────────────────────────────────────
// 5. Sales velocity (monthly)
// ─────────────────────────────────────────────────────────────

export type VelocityPoint = {
  month: string;      // "2026-03"
  label: string;      // "Mar 26"
  opportunities: number;
  avgDeal: number;
  winRate: number;
  cycleDays: number;
  velocity: number;   // ( opps × avgDeal × winRate ) / cycleDays
};

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

export function salesVelocityMonthly(opps: Opp[], months = 12, now = new Date()): VelocityPoint[] {
  const out: VelocityPoint[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const start = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const end = new Date(now.getFullYear(), now.getMonth() - i + 1, 1);
    const inMonth = (o: Opp) => {
      if (!o.closedAt) return false;
      const d = new Date(o.closedAt);
      return d >= start && d < end;
    };
    const wonInMonth = opps.filter((o) => o.isWon && inMonth(o) && QUALIFIED_STAGE_IDS.has(o.stageId));
    const lostInMonth = opps.filter((o) => o.isLost && inMonth(o) && QUALIFIED_STAGE_IDS.has(o.stageId));
    const opportunities = wonInMonth.length + lostInMonth.length;
    const wonValues = wonInMonth.map((o) => o.value).filter((v) => v > 0);
    const avgDeal = wonValues.length > 0 ? wonValues.reduce((a, b) => a + b, 0) / wonValues.length : 0;
    const winRate = opportunities > 0 ? wonInMonth.length / opportunities : 0;
    const cycles = wonInMonth
      .filter((o) => o.createdAt && o.closedAt)
      .map((o) => (new Date(o.closedAt!).getTime() - new Date(o.createdAt!).getTime()) / DAY_MS)
      .filter((d) => d > 0);
    const cycleDays = cycles.length > 0 ? cycles.reduce((a, b) => a + b, 0) / cycles.length : 0;
    const velocity = cycleDays > 0 ? (opportunities * avgDeal * winRate) / cycleDays : 0;
    const key = monthKey(start);
    out.push({
      month: key,
      label: monthLabel(key),
      opportunities,
      avgDeal,
      winRate,
      cycleDays,
      velocity,
    });
  }
  return out;
}

// ─────────────────────────────────────────────────────────────
// 6. Stage ageing (open deals sorted by days-in-stage)
// ─────────────────────────────────────────────────────────────

export type AgingItem = {
  id: string;
  name: string;
  bucket: BucketKey;
  stageLabel: string;
  value: number;
  daysInStage: number;
  medianForStage: number;
  tone: "green" | "amber" | "red";
};

export function stageAging(opps: Opp[], now = new Date()): AgingItem[] {
  const open = opps.filter((o) => o.status === "open" && o.lastStageChangeAt);
  const dayDiff = (iso: string) => (now.getTime() - new Date(iso).getTime()) / DAY_MS;

  // Compute p50 / p75 per stage from current open deals.
  const byStage: Record<string, number[]> = {};
  for (const o of open) {
    const d = dayDiff(o.lastStageChangeAt!);
    (byStage[o.stageId] ||= []).push(d);
  }
  const stats: Record<string, { p50: number; p75: number }> = {};
  for (const [s, arr] of Object.entries(byStage)) {
    const sorted = [...arr].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] || 0;
    const p75 = sorted[Math.floor(sorted.length * 0.75)] || p50;
    stats[s] = { p50, p75 };
  }

  return open
    .map((o) => {
      const days = dayDiff(o.lastStageChangeAt!);
      const { p50, p75 } = stats[o.stageId] || { p50: 0, p75: 0 };
      const b = bucketOf(o) || "new_lead";
      const tone: "green" | "amber" | "red" =
        days <= p50 ? "green" : days <= p75 ? "amber" : "red";
      return {
        id: o.id,
        name: o.contactName || o.name,
        bucket: b,
        stageLabel: stageNameById(o.stageId),
        value: o.value,
        daysInStage: Math.round(days),
        medianForStage: Math.round(p50),
        tone,
      };
    })
    .sort((a, b) => b.daysInStage - a.daysInStage);
}

// Use bucket labels as stage display names (derived from mapping)
function stageNameById(id: string) {
  const bucket = STAGE_TO_BUCKET[id];
  return bucket ? BUCKET_LABELS[bucket] : id.slice(0, 8);
}

// ─────────────────────────────────────────────────────────────
// 7. Source attribution
// ─────────────────────────────────────────────────────────────

export type SourceBreakdown = {
  source: string;
  openValue: number;
  count: number;
  wonCount: number;
  lostCount: number;
  closeRate: number;
};

// Normalize the messy GHL source field into a handful of canonical buckets.
// Rules are keyword-based, case-insensitive. Order matters — first match wins.
export function normalizeSource(raw: string | null | undefined): string {
  if (!raw || raw.trim() === "") return "No source set";
  const s = raw.toLowerCase().trim();
  if (s.includes("webinar")) return "Webinar";
  if (s.includes("referr") || s.includes("refferal") || s.includes("current client")) return "Referral";
  if (s.includes("newsletter")) return "Newsletter";
  if (
    s.includes("strategy call") ||
    s.includes("calendly") ||
    s.includes("funnel") ||
    s.includes("booking") ||
    s.includes("inbound")
  ) return "Inbound";
  if (
    s.includes("linkedin") ||
    s.includes("linkenin") ||
    /\bli\b/.test(s) ||
    s.includes("li-") ||
    s.includes("li ") ||
    s.includes("- li") ||
    s.includes("outbound")
  ) return "LinkedIn Outbound";
  if (s.includes("webinar")) return "Webinar";
  return "Other";
}

export function sourceBreakdown(opps: Opp[], topN = 8): SourceBreakdown[] {
  const map: Record<string, {
    openValue: number;
    count: number;
    wonCount: number;
    lostCount: number;
  }> = {};
  for (const o of opps) {
    const key = normalizeSource(o.source);
    const rec = (map[key] ||= { openValue: 0, count: 0, wonCount: 0, lostCount: 0 });
    rec.count++;
    if (o.status === "open") rec.openValue += o.value;
    if (o.isWon && QUALIFIED_STAGE_IDS.has(o.stageId)) rec.wonCount++;
    if (o.isLost && QUALIFIED_STAGE_IDS.has(o.stageId)) rec.lostCount++;
  }
  return Object.entries(map)
    .map(([source, r]) => ({
      source,
      ...r,
      closeRate: r.wonCount + r.lostCount > 0 ? r.wonCount / (r.wonCount + r.lostCount) : 0,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, topN);
}

// ─────────────────────────────────────────────────────────────
// 9. Monthly breakdown grouped by quarter
// ─────────────────────────────────────────────────────────────

export type MonthStats = {
  monthKey: string;         // "2026-03"
  label: string;            // "Mar"
  newLeads: number;
  discoveriesBooked: number;
  discoveriesCancelled: number;
  wonCount: number;
  wonValue: number;
  lostCount: number;
  lostValue: number;
  netValue: number;
  closeRate: number;        // qualified close rate within month
};

export type QuarterBreakdown = {
  key: string;              // "2026-Q1"
  label: string;            // "Q1 2026"
  year: number;
  quarter: number;          // 1..4
  months: MonthStats[];
  totals: Omit<MonthStats, "monthKey" | "label">;
};

function monthIndexInRange(d: Date, year: number, quarter: number) {
  const qStart = (quarter - 1) * 3;
  if (d.getFullYear() !== year) return -1;
  const m = d.getMonth();
  if (m < qStart || m >= qStart + 3) return -1;
  return m - qStart;
}

export function quarterlyMonthlyBreakdown(
  opps: Opp[],
  events: Event[],
  quartersBack = 4,
  now = new Date()
): QuarterBreakdown[] {
  const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const result: QuarterBreakdown[] = [];
  const currentY = now.getFullYear();
  const currentQ = Math.floor(now.getMonth() / 3);
  // Include current quarter + the past `quartersBack - 1`
  for (let i = quartersBack - 1; i >= 0; i--) {
    const totalQ = currentY * 4 + currentQ - i;
    const year = Math.floor(totalQ / 4);
    const qq = totalQ % 4;
    const quarter = qq + 1;
    const months: MonthStats[] = [0, 1, 2].map((mi) => ({
      monthKey: `${year}-${String(qq * 3 + mi + 1).padStart(2, "0")}`,
      label: MONTH_NAMES[qq * 3 + mi],
      newLeads: 0,
      discoveriesBooked: 0,
      discoveriesCancelled: 0,
      wonCount: 0,
      wonValue: 0,
      lostCount: 0,
      lostValue: 0,
      netValue: 0,
      closeRate: 0,
    }));

    // Per-month qualified counters for close rate math
    const qualified = months.map(() => ({ qw: 0, ql: 0 }));

    for (const o of opps) {
      if (o.createdAt) {
        const d = new Date(o.createdAt);
        const idx = monthIndexInRange(d, year, quarter);
        if (idx >= 0) months[idx].newLeads++;
      }
      if (o.isWon && o.closedAt) {
        const d = new Date(o.closedAt);
        const idx = monthIndexInRange(d, year, quarter);
        if (idx >= 0) {
          months[idx].wonCount++;
          months[idx].wonValue += o.value;
          if (QUALIFIED_STAGE_IDS.has(o.stageId)) qualified[idx].qw++;
        }
      }
      if (o.isLost && o.closedAt) {
        const d = new Date(o.closedAt);
        const idx = monthIndexInRange(d, year, quarter);
        if (idx >= 0) {
          months[idx].lostCount++;
          months[idx].lostValue += o.value;
          if (QUALIFIED_STAGE_IDS.has(o.stageId)) qualified[idx].ql++;
        }
      }
    }

    for (const e of events) {
      if (!e.startTime) continue;
      const d = new Date(e.startTime);
      const idx = monthIndexInRange(d, year, quarter);
      if (idx < 0) continue;
      const status = (e.status || "").toLowerCase();
      if (status === "cancelled") months[idx].discoveriesCancelled++;
      else months[idx].discoveriesBooked++;
    }

    for (let mi = 0; mi < 3; mi++) {
      months[mi].netValue = months[mi].wonValue - months[mi].lostValue;
      const { qw, ql } = qualified[mi];
      months[mi].closeRate = qw + ql > 0 ? qw / (qw + ql) : 0;
    }

    const totals = months.reduce(
      (acc, m) => ({
        newLeads: acc.newLeads + m.newLeads,
        discoveriesBooked: acc.discoveriesBooked + m.discoveriesBooked,
        discoveriesCancelled: acc.discoveriesCancelled + m.discoveriesCancelled,
        wonCount: acc.wonCount + m.wonCount,
        wonValue: acc.wonValue + m.wonValue,
        lostCount: acc.lostCount + m.lostCount,
        lostValue: acc.lostValue + m.lostValue,
        netValue: acc.netValue + m.netValue,
        closeRate: 0,
      }),
      {
        newLeads: 0, discoveriesBooked: 0, discoveriesCancelled: 0,
        wonCount: 0, wonValue: 0, lostCount: 0, lostValue: 0, netValue: 0, closeRate: 0,
      }
    );
    const totalQw = qualified.reduce((s, q) => s + q.qw, 0);
    const totalQl = qualified.reduce((s, q) => s + q.ql, 0);
    totals.closeRate = totalQw + totalQl > 0 ? totalQw / (totalQw + totalQl) : 0;

    result.push({
      key: `${year}-Q${quarter}`,
      label: `Q${quarter} ${year}`,
      year,
      quarter,
      months,
      totals,
    });
  }
  return result;
}

// ─────────────────────────────────────────────────────────────
// 10. Loss reasons (raw IDs — name mapping needs GHL config)
// ─────────────────────────────────────────────────────────────

export type LossReason = {
  reasonId: string;
  count: number;
  value: number;
};

export function lossReasons(opps: Opp[]): LossReason[] {
  const map: Record<string, { count: number; value: number }> = {};
  for (const o of opps) {
    if (!o.isLost) continue;
    const key = o.lostReasonId || "(no reason set)";
    const rec = (map[key] ||= { count: 0, value: 0 });
    rec.count++;
    rec.value += o.value;
  }
  return Object.entries(map)
    .map(([reasonId, r]) => ({ reasonId, ...r }))
    .sort((a, b) => b.count - a.count);
}

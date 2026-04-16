import { STAGE_TO_BUCKET, BucketKey, BUCKET_ORDER } from "./stages";
import { Range, inRange } from "./period";

// Stages where a deal is considered "qualified" (reached Active Deal or beyond).
// Close rate is computed only from deals that reached one of these stages.
// Derived dynamically from your STAGE_TO_BUCKET mapping in lib/stages.ts.
const QUALIFIED_BUCKETS: Set<BucketKey> = new Set(["active_deal", "closed_won", "closed_lost"]);
export const QUALIFIED_STAGE_IDS = new Set<string>(
  Object.entries(STAGE_TO_BUCKET)
    .filter(([_, bucket]) => QUALIFIED_BUCKETS.has(bucket))
    .map(([stageId]) => stageId)
);

export type Opp = {
  id: string;
  name: string;
  status: string;
  stageId: string;
  value: number;
  source?: string | null;
  lostReasonId?: string | null;
  isWon?: boolean;
  isLost?: boolean;
  createdAt?: string;
  updatedAt?: string;
  closedAt?: string;
  lastStageChangeAt?: string;
  contactName?: string;
  contactEmail?: string;
};

export type Event = {
  id: string;
  calendarId: string;
  title?: string;
  startTime: string;
  status?: string | null;
  bookedAt: string;
};

export function bucketOf(o: Opp): BucketKey | undefined {
  if (o.isWon) return "closed_won";
  if (o.isLost) return "closed_lost";
  if (o.status === "abandoned") return "ghosted";
  return STAGE_TO_BUCKET[o.stageId];
}

export function isClosed(o: Opp) {
  return !!o.isWon || !!o.isLost || o.status === "abandoned";
}

export type PeriodMetrics = {
  label: string;
  newLeads: number;
  wonCount: number;
  lostCount: number;
  wonValue: number;
  lostValue: number;
  netClosed: number;
  closeRate: number;
  qualifiedWon: number;
  qualifiedLost: number;
  activePipelineValue: number;
  activePipelineCount: number;
};

export function metricsFor(opps: Opp[], range: Range): PeriodMetrics {
  const newLeads = opps.filter((o) => inRange(o.createdAt, range)).length;

  const wonInRange = opps.filter((o) => o.isWon && inRange(o.closedAt, range));
  const lostInRange = opps.filter((o) => o.isLost && inRange(o.closedAt, range));

  const wonCount = wonInRange.length;
  const lostCount = lostInRange.length;
  const wonValue = wonInRange.reduce((s, o) => s + o.value, 0);
  const lostValue = lostInRange.reduce((s, o) => s + o.value, 0);

  // Close rate is computed only from deals that reached MAP or beyond.
  const qualifiedWon = wonInRange.filter((o) => QUALIFIED_STAGE_IDS.has(o.stageId)).length;
  const qualifiedLost = lostInRange.filter((o) => QUALIFIED_STAGE_IDS.has(o.stageId)).length;
  const closeRate =
    qualifiedWon + qualifiedLost > 0 ? qualifiedWon / (qualifiedWon + qualifiedLost) : 0;

  const active = opps.filter((o) => o.status === "open");
  const activePipelineValue = active.reduce((s, o) => s + o.value, 0);

  return {
    label: range.label,
    newLeads,
    wonCount,
    lostCount,
    wonValue,
    lostValue,
    netClosed: wonValue - lostValue,
    closeRate,
    qualifiedWon,
    qualifiedLost,
    activePipelineValue,
    activePipelineCount: active.length,
  };
}

export type FunnelStep = { key: string; label: string; count: number };

export function funnelFor(opps: Opp[], range: Range): FunnelStep[] {
  // Funnel counts everything *created* within the range at each stage or beyond
  const created = opps.filter((o) => inRange(o.createdAt, range));

  const reached = (bucketsFromHere: BucketKey[]) =>
    created.filter((o) => {
      const b = bucketOf(o);
      return b ? bucketsFromHere.includes(b) : false;
    }).length;

  // Progression order for the funnel
  return [
    {
      key: "leads",
      label: "Leads",
      count: created.length,
    },
    {
      key: "conversation",
      label: "In Conversation",
      count: reached([
        "in_conversation",
        "discovery_booked",
        "no_show",
        "active_deal",
        "closed_won",
        "closed_lost",
        "nurture",
        "ghosted",
      ]),
    },
    {
      key: "discovery",
      label: "Discovery Booked",
      count: reached([
        "discovery_booked",
        "no_show",
        "active_deal",
        "closed_won",
        "closed_lost",
      ]),
    },
    {
      key: "active",
      label: "Active Deal",
      count: reached(["active_deal", "closed_won", "closed_lost"]),
    },
    {
      key: "won",
      label: "Closed Won",
      count: reached(["closed_won"]),
    },
  ];
}

export function bucketsFor(opps: Opp[]) {
  const out: Record<BucketKey, Opp[]> = {
    new_lead: [],
    in_conversation: [],
    discovery_booked: [],
    no_show: [],
    active_deal: [],
    closed_won: [],
    closed_lost: [],
    nurture: [],
    ghosted: [],
  };
  for (const o of opps) {
    const b = bucketOf(o);
    if (b) out[b].push(o);
  }
  return out;
}

export { BUCKET_ORDER };

export type Assumptions = {
  leadsPerMonth: number;
  qualifyRate: number;   // 0..1 — lead -> reaches MAP+
  closeRate: number;     // 0..1 — qualified -> won
  avgDealSize: number;   // $
};

// Derive sensible defaults from the actual historic data.
export function deriveAssumptions(opps: Opp[]): Assumptions {
  // Trailing 3 completed months (exclude current month to avoid partial data).
  const now = new Date();
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const counts: Record<string, number> = {};
  for (const o of opps) {
    if (!o.createdAt) continue;
    const d = new Date(o.createdAt);
    const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    counts[k] = (counts[k] || 0) + 1;
  }
  const currentKey = `${currentYear}-${String(currentMonth + 1).padStart(2, "0")}`;
  const completedKeys = Object.keys(counts)
    .filter((k) => k < currentKey)
    .sort();
  const last3 = completedKeys.slice(-3);
  const leadsPerMonth =
    last3.length > 0
      ? last3.reduce((s, k) => s + counts[k], 0) / last3.length
      : 0;

  const qualified = opps.filter((o) => QUALIFIED_STAGE_IDS.has(o.stageId));
  const qualifyRate = opps.length > 0 ? qualified.length / opps.length : 0;

  const qWon = opps.filter((o) => o.isWon && QUALIFIED_STAGE_IDS.has(o.stageId));
  const qLost = opps.filter((o) => o.isLost && QUALIFIED_STAGE_IDS.has(o.stageId));
  const closeRate =
    qWon.length + qLost.length > 0
      ? qWon.length / (qWon.length + qLost.length)
      : 0;

  const wonDeals = opps.filter((o) => o.isWon && o.value > 0);
  const avgDealSize =
    wonDeals.length > 0
      ? wonDeals.reduce((s, o) => s + o.value, 0) / wonDeals.length
      : 0;

  return { leadsPerMonth, qualifyRate, closeRate, avgDealSize };
}

export type ForecastQuarter = {
  key: string;
  label: string;
  leads: number;
  qualified: number;
  wonCount: number;
  wonValue: number;
};

export function forecastQuarters(a: Assumptions, n = 4, now = new Date()): ForecastQuarter[] {
  const y = now.getFullYear();
  const m = now.getMonth();
  const q = Math.floor(m / 3);
  const out: ForecastQuarter[] = [];
  for (let i = 0; i < n; i++) {
    const totalQ = y * 4 + q + i;
    const qy = Math.floor(totalQ / 4);
    const qq = totalQ % 4;
    const leads = a.leadsPerMonth * 3;
    const qualified = leads * a.qualifyRate;
    const wonCount = qualified * a.closeRate;
    const wonValue = wonCount * a.avgDealSize;
    out.push({
      key: `${qy}-Q${qq + 1}`,
      label: `Q${qq + 1} ${qy}`,
      leads,
      qualified,
      wonCount,
      wonValue,
    });
  }
  return out;
}

export type TrailingBaseline = {
  avgWonValue: number;   // avg $ won per completed quarter
  avgWonCount: number;   // avg # deals won per completed quarter
  avgLostValue: number;  // avg $ lost per completed quarter
  avgCloseRate: number;  // qualified close rate across trailing quarters
  sourceQuarterLabels: string[];
};

function startOfQuarter(d: Date) {
  return new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1);
}

function quarterLabel(d: Date) {
  return `Q${Math.floor(d.getMonth() / 3) + 1} ${d.getFullYear()}`;
}

export function trailingBaseline(
  opps: Opp[],
  n = 3,
  now = new Date()
): TrailingBaseline {
  const currentStart = startOfQuarter(now);
  const quarters: { start: Date; end: Date; label: string }[] = [];
  for (let i = 1; i <= n; i++) {
    const s = new Date(currentStart);
    s.setMonth(s.getMonth() - 3 * i);
    const e = new Date(s);
    e.setMonth(e.getMonth() + 3);
    quarters.push({ start: s, end: e, label: quarterLabel(s) });
  }

  let wonTotal = 0;
  let wonCount = 0;
  let lostTotal = 0;
  let qWon = 0;
  let qLost = 0;
  for (const q of quarters) {
    const range = { ...q };
    const w = opps.filter((o) => o.isWon && inRange(o.closedAt, range));
    const l = opps.filter((o) => o.isLost && inRange(o.closedAt, range));
    wonTotal += w.reduce((s, o) => s + o.value, 0);
    wonCount += w.length;
    lostTotal += l.reduce((s, o) => s + o.value, 0);
    qWon += w.filter((o) => QUALIFIED_STAGE_IDS.has(o.stageId)).length;
    qLost += l.filter((o) => QUALIFIED_STAGE_IDS.has(o.stageId)).length;
  }

  return {
    avgWonValue: wonTotal / n,
    avgWonCount: wonCount / n,
    avgLostValue: lostTotal / n,
    avgCloseRate: qWon + qLost > 0 ? qWon / (qWon + qLost) : 0,
    sourceQuarterLabels: quarters.map((q) => q.label).reverse(),
  };
}

export type QuarterKind = "actual" | "in_progress" | "forecast";

export type UnifiedQuarter = {
  key: string;
  label: string;
  kind: QuarterKind;
  start: Date;
  end: Date;
  // Actual so far (from data). For forecast quarters this is 0.
  actualWon: number;
  actualWonCount: number;
  actualLost: number;
  actualLostCount: number;
  // Projected total for the full quarter (actual + forecasted remainder).
  projectedWon: number;
  projectedWonCount: number;
  closeRate: number; // Actual close rate for past quarters; historic assumption for forecast.
};

function quarterIndex(d: Date) {
  return d.getFullYear() * 4 + Math.floor(d.getMonth() / 3);
}

export function unifiedQuarters(
  opps: Opp[],
  baseline: TrailingBaseline,
  pastN = 4,
  futureN = 3,
  now = new Date()
): UnifiedQuarter[] {
  const currentIdx = quarterIndex(now);
  const out: UnifiedQuarter[] = [];

  for (let i = -pastN; i <= futureN; i++) {
    const idx = currentIdx + i;
    const qy = Math.floor(idx / 4);
    const qq = idx % 4;
    const start = new Date(qy, qq * 3, 1);
    const end = new Date(qy, qq * 3 + 3, 1);
    const range = { start, end, label: `Q${qq + 1} ${qy}` };

    const wonInRange = opps.filter((o) => o.isWon && inRange(o.closedAt, range));
    const lostInRange = opps.filter((o) => o.isLost && inRange(o.closedAt, range));
    const qWon = wonInRange.filter((o) => QUALIFIED_STAGE_IDS.has(o.stageId)).length;
    const qLost = lostInRange.filter((o) => QUALIFIED_STAGE_IDS.has(o.stageId)).length;

    const actualWon = wonInRange.reduce((s, o) => s + o.value, 0);
    const actualWonCount = wonInRange.length;
    const actualLost = lostInRange.reduce((s, o) => s + o.value, 0);
    const actualLostCount = lostInRange.length;

    let kind: QuarterKind;
    let projectedWon = actualWon;
    let projectedWonCount = actualWonCount;
    let closeRate = qWon + qLost > 0 ? qWon / (qWon + qLost) : 0;

    if (end <= now) {
      kind = "actual";
    } else if (start <= now && now < end) {
      kind = "in_progress";
      // Prorate trailing quarter baseline for the remaining portion of the quarter.
      const totalMs = end.getTime() - start.getTime();
      const elapsedMs = now.getTime() - start.getTime();
      const remainingFraction = Math.max(0, 1 - elapsedMs / totalMs);
      projectedWon = actualWon + baseline.avgWonValue * remainingFraction;
      projectedWonCount = actualWonCount + baseline.avgWonCount * remainingFraction;
      if (qWon + qLost === 0) closeRate = baseline.avgCloseRate;
    } else {
      kind = "forecast";
      projectedWon = baseline.avgWonValue;
      projectedWonCount = baseline.avgWonCount;
      closeRate = baseline.avgCloseRate;
    }

    out.push({
      key: `${qy}-Q${qq + 1}`,
      label: `Q${qq + 1} ${qy}`,
      kind,
      start,
      end,
      actualWon,
      actualWonCount,
      actualLost,
      actualLostCount,
      projectedWon,
      projectedWonCount,
      closeRate,
    });
  }
  return out;
}

export type PeriodKey =
  | "this_month"
  | "last_month"
  | "this_quarter"
  | "last_quarter"
  | "ytd"
  | "all_time";

export type Range = { start: Date; end: Date; label: string };

export const PERIOD_LABELS: Record<PeriodKey, string> = {
  this_month: "This Month",
  last_month: "Last Month",
  this_quarter: "This Quarter",
  last_quarter: "Last Quarter",
  ytd: "Year to Date",
  all_time: "All Time",
};

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

export function quarterOf(month: number) {
  return Math.floor(month / 3);
}

export function getRange(period: PeriodKey, now = new Date()): Range {
  const y = now.getFullYear();
  const m = now.getMonth();
  const q = quarterOf(m);

  switch (period) {
    case "this_month":
      return {
        start: new Date(y, m, 1),
        end: new Date(y, m + 1, 1),
        label: `${MONTHS[m]} ${y}`,
      };
    case "last_month": {
      const lm = m === 0 ? 11 : m - 1;
      const ly = m === 0 ? y - 1 : y;
      return {
        start: new Date(ly, lm, 1),
        end: new Date(ly, lm + 1, 1),
        label: `${MONTHS[lm]} ${ly}`,
      };
    }
    case "this_quarter":
      return {
        start: new Date(y, q * 3, 1),
        end: new Date(y, q * 3 + 3, 1),
        label: `Q${q + 1} ${y}`,
      };
    case "last_quarter": {
      const lq = q === 0 ? 3 : q - 1;
      const ly = q === 0 ? y - 1 : y;
      return {
        start: new Date(ly, lq * 3, 1),
        end: new Date(ly, lq * 3 + 3, 1),
        label: `Q${lq + 1} ${ly}`,
      };
    }
    case "ytd":
      return {
        start: new Date(y, 0, 1),
        end: new Date(y + 1, 0, 1),
        label: `${y} YTD`,
      };
    case "all_time":
      return {
        start: new Date(2000, 0, 1),
        end: new Date(2999, 0, 1),
        label: "All Time",
      };
  }
}

export function previousRange(period: PeriodKey, now = new Date()): Range {
  switch (period) {
    case "this_month":
      return getRange("last_month", now);
    case "last_month": {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 1);
      return getRange("last_month", d);
    }
    case "this_quarter":
      return getRange("last_quarter", now);
    case "last_quarter": {
      const d = new Date(now);
      d.setMonth(d.getMonth() - 3);
      return getRange("last_quarter", d);
    }
    case "ytd": {
      const y = now.getFullYear() - 1;
      return {
        start: new Date(y, 0, 1),
        end: new Date(y + 1, 0, 1),
        label: `${y} YTD`,
      };
    }
    case "all_time":
      return getRange("all_time", now);
  }
}

export function inRange(dateStr: string | undefined, r: Range) {
  if (!dateStr) return false;
  const d = new Date(dateStr);
  return d >= r.start && d < r.end;
}

export function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${String(y).slice(2)}`;
}

export function lastNMonths(n: number, now = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    out.push(monthKey(d));
  }
  return out;
}

export function lastNQuarters(n: number, now = new Date()): { key: string; label: string; start: Date; end: Date }[] {
  const out = [];
  const y = now.getFullYear();
  const q = quarterOf(now.getMonth());
  for (let i = n - 1; i >= 0; i--) {
    const totalQ = y * 4 + q - i;
    const qy = Math.floor(totalQ / 4);
    const qq = totalQ % 4;
    out.push({
      key: `${qy}-Q${qq + 1}`,
      label: `Q${qq + 1} ${String(qy).slice(2)}`,
      start: new Date(qy, qq * 3, 1),
      end: new Date(qy, qq * 3 + 3, 1),
    });
  }
  return out;
}

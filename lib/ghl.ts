const BASE = "https://services.leadconnectorhq.com";
const VERSION = "2021-07-28";

function headers() {
  const token = process.env.GHL_PRIVATE_TOKEN;
  if (!token) throw new Error("Missing GHL_PRIVATE_TOKEN — add it to .env.local");
  return {
    Authorization: `Bearer ${token}`,
    Version: VERSION,
    Accept: "application/json",
    "Content-Type": "application/json",
  };
}

export type Opportunity = {
  id: string;
  name: string;
  pipelineStageId: string;
  status: string;
  source?: string | null;
  lostReasonId?: string | null;
  assignedTo?: string | null;
  monetaryValue?: number;
  contact?: { id: string; name?: string; email?: string; phone?: string };
  contactId?: string;
  updatedAt?: string;
  createdAt?: string;
  lastStatusChangeAt?: string;
  lastStageChangeAt?: string;
};

export type CalendarEvent = {
  id: string;
  calendarId: string;
  contactId?: string;
  title?: string;
  startTime: string;
  endTime?: string;
  appointmentStatus?: string;
  dateAdded: string;
};

export async function fetchCalendars(): Promise<{ id: string; name: string }[]> {
  const locationId = process.env.GHL_LOCATION_ID!;
  const res = await fetch(
    `${BASE}/calendars/?locationId=${locationId}`,
    { headers: { ...headers(), Version: "2021-04-15" }, cache: "no-store" }
  );
  if (!res.ok) return [];
  const data = await res.json();
  return (data.calendars ?? []).map((c: any) => ({ id: c.id, name: c.name }));
}

export async function fetchCalendarEvents(daysBack = 120): Promise<CalendarEvent[]> {
  const locationId = process.env.GHL_LOCATION_ID!;
  const cals = await fetchCalendars();
  const now = Date.now();
  const start = now - daysBack * 24 * 60 * 60 * 1000;
  const all: CalendarEvent[] = [];
  for (const c of cals) {
    const url = `${BASE}/calendars/events?locationId=${locationId}&calendarId=${c.id}&startTime=${start}&endTime=${now}`;
    const res = await fetch(url, {
      headers: { ...headers(), Version: "2021-04-15" },
      cache: "no-store",
    });
    if (!res.ok) continue;
    const data = await res.json();
    const events: CalendarEvent[] = data.events ?? [];
    all.push(...events);
  }
  return all;
}

export async function fetchOpportunities(): Promise<Opportunity[]> {
  const locationId = process.env.GHL_LOCATION_ID!;
  const pipelineId = process.env.GHL_PIPELINE_ID!;
  const all: Opportunity[] = [];
  const seen = new Set<string>();
  const limit = 100;
  let startAfter: string | null = null;
  let startAfterId: string | null = null;

  for (let safety = 0; safety < 50; safety++) {
    const params = new URLSearchParams({
      location_id: locationId,
      pipeline_id: pipelineId,
      limit: String(limit),
    });
    if (startAfter) params.set("startAfter", startAfter);
    if (startAfterId) params.set("startAfterId", startAfterId);

    const url = `${BASE}/opportunities/search?${params.toString()}`;
    const res = await fetch(url, { headers: headers(), cache: "no-store" });
    if (!res.ok) throw new Error(`GHL opportunities ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const batch: Opportunity[] = data.opportunities ?? [];

    let added = 0;
    for (const o of batch) {
      if (!seen.has(o.id)) {
        seen.add(o.id);
        all.push(o);
        added++;
      }
    }

    const meta = data.meta ?? {};
    if (batch.length < limit || added === 0) break;
    if (!meta.startAfter || !meta.startAfterId) break;
    startAfter = String(meta.startAfter);
    startAfterId = String(meta.startAfterId);
  }
  return all;
}

export async function createContact(input: {
  firstName: string;
  lastName?: string;
  email?: string;
  phone?: string;
  source?: string;
}) {
  const locationId = process.env.GHL_LOCATION_ID!;
  const res = await fetch(`${BASE}/contacts/`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({ locationId, ...input }),
  });
  if (!res.ok) throw new Error(`GHL createContact ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function createOpportunity(input: {
  contactId: string;
  name: string;
  pipelineStageId: string;
  monetaryValue?: number;
}) {
  const locationId = process.env.GHL_LOCATION_ID!;
  const pipelineId = process.env.GHL_PIPELINE_ID!;
  const res = await fetch(`${BASE}/opportunities/`, {
    method: "POST",
    headers: headers(),
    body: JSON.stringify({
      locationId,
      pipelineId,
      status: "open",
      ...input,
    }),
  });
  if (!res.ok) throw new Error(`GHL createOpportunity ${res.status}: ${await res.text()}`);
  return res.json();
}

import { NextResponse } from "next/server";
import { promises as fs } from "fs";
import path from "path";
import { fetchOpportunities, fetchCalendarEvents } from "@/lib/ghl";
import { STAGE_TO_BUCKET } from "@/lib/stages";

async function readTargets() {
  try {
    const raw = await fs.readFile(path.join(process.cwd(), "data", "targets.json"), "utf-8");
    const p = JSON.parse(raw);
    return {
      monthly: Number(p.monthly) || 50000,
      quarterly: Number(p.quarterly) || 150000,
      dealSize: Number(p.dealSize) || 12000,
    };
  } catch {
    return { monthly: 50000, quarterly: 150000, dealSize: 12000 };
  }
}

// Derive won/lost stage IDs dynamically from your stage mapping
const WON_STAGE_IDS = new Set(
  Object.entries(STAGE_TO_BUCKET).filter(([_, b]) => b === "closed_won").map(([id]) => id)
);
const LOST_STAGE_IDS = new Set(
  Object.entries(STAGE_TO_BUCKET).filter(([_, b]) => b === "closed_lost").map(([id]) => id)
);

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const [opps, events, targets] = await Promise.all([
      fetchOpportunities(),
      fetchCalendarEvents(365).catch(() => []),
      readTargets(),
    ]);

    const slim = opps.map((o) => {
      const status = (o.status || "open").toLowerCase();
      const isWonByStage = WON_STAGE_IDS.has(o.pipelineStageId);
      const isLostByStage = LOST_STAGE_IDS.has(o.pipelineStageId);
      const isWon = status === "won" || isWonByStage;
      const isLost = status === "lost" || isLostByStage;
      const closedAt =
        isWonByStage || isLostByStage
          ? o.lastStageChangeAt || o.lastStatusChangeAt || o.updatedAt
          : o.lastStatusChangeAt || o.lastStageChangeAt || o.updatedAt;
      return {
        id: o.id,
        name: o.name,
        status,
        stageId: o.pipelineStageId,
        value: o.monetaryValue || 0,
        source: o.source || null,
        lostReasonId: o.lostReasonId || null,
        isWon,
        isLost,
        createdAt: o.createdAt,
        updatedAt: o.updatedAt,
        closedAt,
        lastStageChangeAt: o.lastStageChangeAt,
        contactName: o.contact?.name,
        contactEmail: o.contact?.email,
      };
    });

    const slimEvents = events.map((e) => ({
      id: e.id,
      calendarId: e.calendarId,
      title: e.title,
      startTime: e.startTime,
      status: e.appointmentStatus || null,
      bookedAt: e.dateAdded,
    }));

    return NextResponse.json({
      updatedAt: new Date().toISOString(),
      opportunities: slim,
      events: slimEvents,
      targets,
    });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

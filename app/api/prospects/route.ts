import { NextResponse } from "next/server";
import { createContact, createOpportunity } from "@/lib/ghl";
import { STAGE_TO_BUCKET } from "@/lib/stages";

// Find the first stage mapped to "new_lead" bucket
const NEW_LEAD_STAGE_ID = Object.entries(STAGE_TO_BUCKET)
  .find(([_, bucket]) => bucket === "new_lead")?.[0] || "";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { firstName, lastName, email, phone, dealName, monetaryValue, pipelineStageId } = body;
    if (!firstName) {
      return NextResponse.json({ error: "firstName required" }, { status: 400 });
    }

    const contactRes = await createContact({
      firstName,
      lastName,
      email,
      phone,
      source: "Pipeline Dashboard",
    });
    const contactId = contactRes?.contact?.id || contactRes?.id;
    if (!contactId) throw new Error("Contact created but no id returned");

    const oppRes = await createOpportunity({
      contactId,
      name: dealName || `${firstName}${lastName ? " " + lastName : ""}`,
      pipelineStageId: pipelineStageId || NEW_LEAD_STAGE_ID,
      monetaryValue: monetaryValue ? Number(monetaryValue) : undefined,
    });

    return NextResponse.json({ ok: true, contactId, opportunity: oppRes });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

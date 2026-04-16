// ─────────────────────────────────────────────────────────────
// STAGE MAPPING — Customise this file to match YOUR GHL pipeline
// ─────────────────────────────────────────────────────────────
// Each key is a GHL pipeline stage UUID. The value is the bucket
// it maps to in the dashboard. You can find your stage IDs in GHL
// under Opportunities → Pipeline → click each stage → look at the URL,
// or ask Claude Code to fetch them from the API for you.
//
// Run `claude` in this directory and say:
//   "Map my GHL pipeline stages"
// Claude will pull your stages from the API and update this file.
// ─────────────────────────────────────────────────────────────

export type BucketKey =
  | "new_lead"
  | "in_conversation"
  | "discovery_booked"
  | "no_show"
  | "active_deal"
  | "closed_won"
  | "closed_lost"
  | "nurture"
  | "ghosted";

// ⬇️ REPLACE these example UUIDs with your own GHL stage IDs ⬇️
export const STAGE_TO_BUCKET: Record<string, BucketKey> = {
  // "your-new-lead-stage-id":            "new_lead",
  // "your-follow-up-1-stage-id":         "in_conversation",
  // "your-follow-up-2-stage-id":         "in_conversation",
  // "your-follow-up-3-stage-id":         "in_conversation",
  // "your-discovery-call-stage-id":      "discovery_booked",
  // "your-discovery-followup-stage-id":  "no_show",
  // "your-call-no-show-stage-id":        "no_show",
  // "your-mutual-action-plan-stage-id":  "active_deal",
  // "your-negotiating-stage-id":         "active_deal",
  // "your-closed-won-stage-id":          "closed_won",
  // "your-closed-lost-stage-id":         "closed_lost",
  // "your-nurture-stage-id":             "nurture",
  // "your-ghosted-stage-id":             "ghosted",
};

export const BUCKET_LABELS: Record<BucketKey, string> = {
  new_lead: "New Leads",
  in_conversation: "In Conversation",
  discovery_booked: "Discovery Booked",
  no_show: "No-show / Follow-up",
  active_deal: "Active Deals",
  closed_won: "Closed Won",
  closed_lost: "Closed Lost",
  nurture: "Nurture",
  ghosted: "Ghosted",
};

export const BUCKET_ORDER: BucketKey[] = [
  "new_lead",
  "in_conversation",
  "discovery_booked",
  "no_show",
  "active_deal",
  "closed_won",
  "closed_lost",
  "nurture",
  "ghosted",
];

export const BUCKET_COLORS: Record<BucketKey, string> = {
  new_lead: "bg-sky-500/10 border-sky-500/30 text-sky-300",
  in_conversation: "bg-indigo-500/10 border-indigo-500/30 text-indigo-300",
  discovery_booked: "bg-violet-500/10 border-violet-500/30 text-violet-300",
  no_show: "bg-amber-500/10 border-amber-500/30 text-amber-300",
  active_deal: "bg-fuchsia-500/10 border-fuchsia-500/30 text-fuchsia-300",
  closed_won: "bg-emerald-500/10 border-emerald-500/30 text-emerald-300",
  closed_lost: "bg-rose-500/10 border-rose-500/30 text-rose-300",
  nurture: "bg-teal-500/10 border-teal-500/30 text-teal-300",
  ghosted: "bg-zinc-500/10 border-zinc-500/30 text-zinc-300",
};

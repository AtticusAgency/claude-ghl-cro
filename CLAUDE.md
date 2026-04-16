# Claude GHL CRO — Sales Pipeline Dashboard

An AI-powered sales pipeline dashboard that syncs live with GoHighLevel (GHL). Built to run locally with Claude Code as your CRO co-pilot.

## Tech Stack
- **Next.js 14** (App Router) + TypeScript + Tailwind CSS
- **Recharts** for data viz
- **GoHighLevel API** (v2, Private Integration token) for CRM data

## Architecture
- `lib/ghl.ts` — GHL API client (opportunities, calendar events, contacts)
- `lib/stages.ts` — **Your pipeline stage mapping** (edit this to match your GHL pipeline)
- `lib/metrics.ts` — Core metrics: close rate, funnel, period comparisons
- `lib/advanced.ts` — Rolling revenue, velocity, coverage, source attribution, ageing
- `app/page.tsx` — Main dashboard (overview + diagnostics tabs)
- `app/charts.tsx` — Reusable chart components
- `app/api/pipeline/route.ts` — Aggregates GHL data for the frontend
- `app/api/prospects/route.ts` — Creates contacts + opportunities in GHL
- `app/api/targets/route.ts` — Revenue target CRUD (persisted to `data/targets.json`)

## Setup
1. Copy `.env.example` to `.env.local` and fill in your GHL credentials
2. Edit `lib/stages.ts` to map your GHL pipeline stage IDs to dashboard buckets
3. `npm install && npm run dev`

Or just run `claude` in this directory and say **"Set up my pipeline"** — Claude will walk you through it.

## Key Commands for Claude Code
When working in this project, Claude Code can help you:

- **"Set up my pipeline"** — Walks through GHL credentials + stage mapping
- **"Map my GHL pipeline stages"** — Fetches stages from the GHL API and updates `lib/stages.ts`
- **"Add [Name] as a [stage]"** — Creates a contact + opportunity in GHL at any stage
- **"Update [Name]'s company to [Company]"** — Updates contact details in GHL
- **"Change quarterly target to $X"** — Updates revenue targets
- **"Show me my pipeline health"** — Analyzes current data and gives recommendations
- **"Add a new chart for [metric]"** — Extends the dashboard with custom visualizations

## Environment Variables
- `GHL_PRIVATE_TOKEN` — GoHighLevel Private Integration bearer token
- `GHL_LOCATION_ID` — GHL sub-account / location ID
- `GHL_PIPELINE_ID` — The pipeline to track

## Customization
- **Stage mapping**: Edit `lib/stages.ts` to match your pipeline stages
- **Source normalization**: Edit `normalizeSource()` in `lib/advanced.ts` to match your lead sources
- **Bucket labels/colors**: Edit the exports in `lib/stages.ts`
- **Revenue targets**: Edit from the dashboard UI or `data/targets.json`

## Need Help?
This dashboard was built by Atticus Agency. If you'd like help customising it for your business, or want us to build something more advanced:

**Book a call: https://app.gohighlevel.com/v2/preview/ZMkad5J1jeex7dUgchHP**

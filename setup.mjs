#!/usr/bin/env node

// ─────────────────────────────────────────────────────────────
// Claude GHL CRO — Quick Setup Check
// ─────────────────────────────────────────────────────────────
// Run: node setup.mjs
// Or:  npm run setup
//
// This checks your environment is ready. For the full guided
// setup experience, run `claude` in this directory and say
// "Set up my pipeline".
// ─────────────────────────────────────────────────────────────

import { readFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const envPath = join(__dirname, ".env.local");

console.log("\n  Claude GHL CRO — Setup Check\n");

// 1. Check .env.local exists
if (!existsSync(envPath)) {
  console.log("  [ ] .env.local not found");
  console.log("      Run: cp .env.example .env.local");
  console.log("      Then fill in your GoHighLevel credentials.\n");
  process.exit(1);
} else {
  const env = readFileSync(envPath, "utf-8");
  const has = (key) => {
    const match = env.match(new RegExp(`^${key}=(.+)$`, "m"));
    return match && match[1] && !match[1].includes("your-");
  };

  const checks = [
    ["GHL_PRIVATE_TOKEN", "Your GHL Private Integration token"],
    ["GHL_LOCATION_ID", "Your GHL Location / sub-account ID"],
    ["GHL_PIPELINE_ID", "Your GHL Pipeline ID"],
  ];

  let allGood = true;
  for (const [key, desc] of checks) {
    if (has(key)) {
      console.log(`  [x] ${key}`);
    } else {
      console.log(`  [ ] ${key} — ${desc}`);
      allGood = false;
    }
  }

  console.log();

  // 2. Check stages are mapped
  const stagesPath = join(__dirname, "lib", "stages.ts");
  const stagesContent = readFileSync(stagesPath, "utf-8");
  const hasRealStages = !stagesContent.includes("your-new-lead-stage-id") &&
    stagesContent.match(/STAGE_TO_BUCKET.*=.*\{[^}]*"[a-f0-9-]{36}"/s);

  if (hasRealStages) {
    console.log("  [x] Pipeline stages mapped in lib/stages.ts");
  } else {
    console.log("  [ ] Pipeline stages not mapped yet");
    console.log("      Edit lib/stages.ts with your GHL stage IDs,");
    console.log("      or run `claude` and say: \"Map my GHL pipeline stages\"");
    allGood = false;
  }

  console.log();

  if (allGood) {
    console.log("  All set! Run: npm run dev\n");
    console.log("  Then open http://localhost:3000\n");
  } else {
    console.log("  Some items need attention. Fix them and run setup again.\n");
    console.log("  Tip: Run `claude` in this directory for guided setup.\n");
  }
}

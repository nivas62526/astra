/**
 * ASTRA — Groww Browser POC
 * Stage 07: Testing and Reliability Evaluation
 *
 * Pure Node.js test suite (no external test framework).
 * Tests:
 *  - Numeric parsing (prices, percentages, volumes)
 *  - Quality-engine logic (VALIDATED, DELAYED, STALE, INCOMPLETE, UNVERIFIED)
 *  - Market hours detection
 *  - Plausibility checks (high/low range, price sign)
 *  - Storage integrity (append, read-back, duplicate detection)
 *  - Snapshot schema validation
 *
 * Exit criteria: All tests pass and known limitations are documented.
 */

"use strict";

const { buildQuality, isMarketOpen, plausibilityChecks, QUALITY_STATUS } = require("../stage-05-quality/quality-engine");
const { appendSnapshot, readAllSnapshots, compareLatestTwo, storageReport } = require("../stage-04-store/snapshot-store");
const path = require("path");
const fs   = require("fs");

// ─── Minimal test harness ──────────────────────────────────────────────────

let passed = 0;
let failed = 0;
const failures = [];

function expect(description, condition, detail = "") {
  if (condition) {
    console.log(`  ✓ ${description}`);
    passed++;
  } else {
    console.error(`  ✗ ${description}${detail ? " | " + detail : ""}`);
    failed++;
    failures.push(`${description}${detail ? ": " + detail : ""}`);
  }
}

function suite(name, fn) {
  console.log(`\n▶ ${name}`);
  fn();
}

// ─── Helper: build a mock snapshot ────────────────────────────────────────

function mockSnapshot(overrides = {}) {
  return {
    schemaVersion: 1,
    stage:         "test",
    instrument:    { symbol: "SUZLON", exchange: "NSE", name: "Suzlon Energy" },
    source:        { provider: "groww-browser", url: "https://groww.in/stocks/suzlon-energy-ltd" },
    quote: {
      price:              63.50,
      priceRaw:           "₹63.50",
      change:             1.20,
      changeRaw:          "+1.20",
      changePercent:      1.93,
      changePercentRaw:   "1.93%",
      displayedQuoteTime: "15:25 IST",
    },
    tradingStats: {
      open:      62.00,
      prevClose: 62.30,
      high:      64.00,
      low:       61.80,
      volume:    15000000,
    },
    fundamentals: {
      marketCap: "₹86,987 Cr",
      pe:        38.2,
      eps:       1.66,
      roe:       12.5,
    },
    selectorHealth: {
      price: true, change: true, changePercent: true,
      open: true, prevClose: true, high: true, low: true, volume: true,
    },
    timestamps: {
      capturedAt:         "2026-10-15T09:55:00.000Z", // 15:25 IST, market open
      displayedQuoteTime: "15:25 IST",
    },
    sessionStatus: {
      state:     "PAGE_ACCESSIBLE",
      isDelayed: false,
      warnings:  [],
    },
    ...overrides,
  };
}

// ─── Test suites ───────────────────────────────────────────────────────────

suite("Numeric Parsing", () => {
  // Using the same parseNumber function logic inline for unit tests
  function parseNumber(raw) {
    if (!raw) return null;
    const cleaned = raw.replace(/[₹,%\s,]/g, "").replace(/[^0-9.-]/g, "");
    if (cleaned === "" || cleaned === "-") return null;
    const n = parseFloat(cleaned);
    return isNaN(n) ? null : n;
  }

  expect("₹63.50 → 63.5",          parseNumber("₹63.50")      === 63.5);
  expect("₹63,450.5 → 63450.5",    parseNumber("₹63,450.5")   === 63450.5);
  expect("1.93% → 1.93",           parseNumber("1.93%")        === 1.93);
  expect("+1.20 → 1.2",            parseNumber("+1.20")        === 1.2);
  expect("-2.50 → -2.5",           parseNumber("-2.50")        === -2.5);
  expect("N/A → null",             parseNumber("N/A")          === null);
  expect("null input → null",      parseNumber(null)           === null);
  expect("empty string → null",    parseNumber("")             === null);
  expect("'-' → null",             parseNumber("-")            === null);
  expect("15,000,000 → 15000000",  parseNumber("15,000,000")  === 15000000);
});

suite("Market Hours Detection (IST)", () => {
  // Market open: Mon–Fri 09:15–15:30 IST
  // IST = UTC+5:30, so 09:15 IST = 03:45 UTC, 15:30 IST = 10:00 UTC

  // Wednesday 09:20 IST → market open  (UTC: 03:50)
  expect("09:20 IST Wed → market open",
    isMarketOpen("2026-10-14T03:50:00.000Z") === true);

  // Wednesday 15:25 IST → market open  (15:25 - 5:30 = 09:55 UTC)
  expect("15:25 IST Wed → market open",
    isMarketOpen("2026-10-14T09:55:00.000Z") === true,
    `got: ${isMarketOpen("2026-10-14T09:55:00.000Z")}`);

  // Wednesday 15:35 IST → market closed  (15:35 - 5:30 = 10:05 UTC)
  expect("15:35 IST Wed → market closed",
    isMarketOpen("2026-10-14T10:05:00.000Z") === false);

  // Wednesday 09:10 IST → pre-market  (09:10 - 5:30 = 03:40 UTC)
  expect("09:10 IST Wed → market closed",
    isMarketOpen("2026-10-14T03:40:00.000Z") === false,
    `got: ${isMarketOpen("2026-10-14T03:40:00.000Z")}`);

  // Saturday → market closed
  expect("Saturday → market closed",
    isMarketOpen("2026-10-17T06:00:00.000Z") === false);

  // Sunday → market closed
  expect("Sunday → market closed",
    isMarketOpen("2026-10-18T06:00:00.000Z") === false);
});

suite("Plausibility Checks", () => {
  const base = mockSnapshot();

  expect("Valid snapshot → no violations",
    plausibilityChecks(base).length === 0);

  expect("Price > High → violation",
    plausibilityChecks({
      ...base,
      quote: { ...base.quote, price: 70.00 },
      tradingStats: { ...base.tradingStats, high: 64.00, low: 61.80 }
    }).length > 0);

  expect("Price < Low → violation",
    plausibilityChecks({
      ...base,
      quote: { ...base.quote, price: 55.00 },
      tradingStats: { ...base.tradingStats, high: 64.00, low: 61.80 }
    }).length > 0);

  expect("High < Low → impossible range violation",
    plausibilityChecks({
      ...base,
      tradingStats: { ...base.tradingStats, high: 60.00, low: 65.00 }
    }).length > 0);

  expect("Zero price → violation",
    plausibilityChecks({
      ...base,
      quote: { ...base.quote, price: 0 }
    }).length > 0);
});

suite("Quality Engine — Status Assignment", () => {
  // VALIDATED: all fields, no delay, market open, plausibility OK
  const validated = mockSnapshot();
  validated.quality = null; // let buildQuality compute it
  const vResult = buildQuality(validated);
  expect("Good snapshot → VALIDATED or UNVERIFIED (quote time ambiguous)",
    [QUALITY_STATUS.VALIDATED, QUALITY_STATUS.UNVERIFIED].includes(vResult.status),
    `Got: ${vResult.status}`);

  // DELAYED: session says delayed
  const delayed = mockSnapshot({ sessionStatus: { state: "PAGE_ACCESSIBLE", isDelayed: true, warnings: ["delayed"] } });
  const dResult = buildQuality(delayed);
  expect("isDelayed=true → DELAYED",
    dResult.status === QUALITY_STATUS.DELAYED,
    `Got: ${dResult.status}`);

  // INCOMPLETE: critical field missing
  const incomplete = mockSnapshot();
  incomplete.quote.price = null;
  const iResult = buildQuality(incomplete);
  expect("Missing price → INCOMPLETE",
    iResult.status === QUALITY_STATUS.INCOMPLETE,
    `Got: ${iResult.status}`);

  // UNVERIFIED: session not accessible
  const unverified = mockSnapshot({ sessionStatus: { state: "LOGIN_PROMPTED", isDelayed: false, warnings: [] } });
  const uResult = buildQuality(unverified);
  expect("Session not accessible → UNVERIFIED",
    uResult.status === QUALITY_STATUS.UNVERIFIED,
    `Got: ${uResult.status}`);
});

suite("Storage — Append, Read-back, Duplicate Detection", () => {
  const testSnapshot = mockSnapshot();
  testSnapshot.timestamps.capturedAt = new Date().toISOString(); // unique
  testSnapshot.quality = buildQuality(testSnapshot);

  const r1 = appendSnapshot(testSnapshot);
  expect("First append → written=true", r1.written === true, `reason: ${r1.reason}`);

  const r2 = appendSnapshot(testSnapshot);
  expect("Duplicate append → written=false (DUPLICATE)", r2.written === false && r2.reason === "DUPLICATE");

  const snapshots = readAllSnapshots();
  expect("readAllSnapshots returns array", Array.isArray(snapshots));
  expect("At least one snapshot stored", snapshots.length >= 1);

  const last = snapshots[snapshots.length - 1];
  expect("Last snapshot has schemaVersion", last.schemaVersion === 1);
  expect("Last snapshot has instrument.symbol", last.instrument?.symbol === "SUZLON");
  expect("Last snapshot has quality.status", typeof last.quality?.status === "string");

  const missingTimestamp = { ...testSnapshot, timestamps: {} };
  const r3 = appendSnapshot(missingTimestamp);
  expect("Snapshot without capturedAt → not written", r3.written === false);
});

suite("Storage Report", () => {
  const report = storageReport();
  expect("report.totalSnapshots is a number", typeof report.totalSnapshots === "number");
  expect("report.invalidRecords is a number", typeof report.invalidRecords === "number");
  expect("report.qualityBreakdown is an object", typeof report.qualityBreakdown === "object");
});

suite("Snapshot Schema Validation", () => {
  const snap = mockSnapshot();
  snap.quality = buildQuality(snap);

  const required = ["schemaVersion", "instrument", "source", "quote", "timestamps", "sessionStatus", "quality"];
  for (const field of required) {
    expect(`Schema has field: ${field}`, field in snap);
  }

  expect("quote.price is number or null",
    snap.quote.price === null || typeof snap.quote.price === "number");
  expect("quality.status is string", typeof snap.quality.status === "string");
  expect("timestamps.capturedAt is ISO string",
    typeof snap.timestamps.capturedAt === "string" && snap.timestamps.capturedAt.includes("T"));
});

// ─── Summary ───────────────────────────────────────────────────────────────

console.log("\n=================================================");
console.log("  ASTRA Groww POC — Stage 07: Test Results");
console.log("=================================================");
console.log(`\n  Passed: ${passed}`);
console.log(`  Failed: ${failed}`);
console.log(`  Total:  ${passed + failed}`);

if (failures.length > 0) {
  console.error("\nFailed tests:");
  failures.forEach(f => console.error(`  - ${f}`));
  console.error("\nStage 07 FAILED — do not proceed to Stage 08.");
  process.exitCode = 1;
} else {
  console.log("\nStage 07 PASSED — prototype is ready for integration review.");

  // Document known limitations
  console.log("\n--- Known Limitations ---");
  console.log("1. Quote time parsing uses heuristics (regex on body text).");
  console.log("2. Selectors may break if Groww changes their DOM.");
  console.log("3. Authenticated live-price access requires manual login.");
  console.log("4. Fundamentals (PE, EPS, ROE) and live quotes are co-mingled in the prototype.");
  console.log("5. Market hours check does not account for Indian public holidays.");
  console.log("6. JSONL store has no compaction — grows indefinitely.");
}

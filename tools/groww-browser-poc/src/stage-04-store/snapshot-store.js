/**
 * ASTRA — Groww Browser POC
 * Stage 04: Storage and Historical Snapshots
 *
 * Appends records to a local JSONL file.
 * Preserves previous snapshots — never overwrites.
 * Detects duplicates. Stores source + timestamps with every record.
 *
 * Exit criteria: Multiple captures can be read back, compared and traced.
 */

"use strict";

const fs   = require("fs");
const path = require("path");

const SNAPSHOTS_DIR  = path.join(__dirname, "../../snapshots");
const SNAPSHOTS_FILE = path.join(SNAPSHOTS_DIR, "market-snapshots.jsonl");
const INDEX_FILE     = path.join(SNAPSHOTS_DIR, "snapshot-index.json");

// ─── Ensure directory exists ───────────────────────────────────────────────

function ensureSnapshotsDir() {
  if (!fs.existsSync(SNAPSHOTS_DIR)) {
    fs.mkdirSync(SNAPSHOTS_DIR, { recursive: true });
    console.log(`[store] Created snapshots directory: ${SNAPSHOTS_DIR}`);
  }
}

// ─── Append a snapshot to the JSONL store ─────────────────────────────────

/**
 * Append a single snapshot record to the JSONL file.
 * Each line is a complete JSON object.
 * Detects obvious duplicates (same capturedAt).
 *
 * @param {object} snapshot - The structured snapshot from Stage 03.
 * @returns {{ written: boolean, reason: string }}
 */
function appendSnapshot(snapshot) {
  ensureSnapshotsDir();

  if (!snapshot || !snapshot.timestamps?.capturedAt) {
    return { written: false, reason: "MISSING_TIMESTAMP" };
  }

  // Duplicate detection — check last N lines for same capturedAt
  if (isDuplicate(snapshot.timestamps.capturedAt)) {
    console.warn(`[store] Duplicate capture detected: ${snapshot.timestamps.capturedAt} — skipping.`);
    return { written: false, reason: "DUPLICATE" };
  }

  const line = JSON.stringify(snapshot) + "\n";
  fs.appendFileSync(SNAPSHOTS_FILE, line, "utf8");

  // Update index
  updateIndex(snapshot);

  console.log(`[store] Appended snapshot: ${snapshot.timestamps.capturedAt}`);
  return { written: true, reason: "OK" };
}

/** Check last 20 lines for an identical capturedAt timestamp */
function isDuplicate(capturedAt) {
  if (!fs.existsSync(SNAPSHOTS_FILE)) return false;

  const content = fs.readFileSync(SNAPSHOTS_FILE, "utf8");
  const lines   = content.split("\n").filter(Boolean);
  const recent  = lines.slice(-20);

  return recent.some(line => {
    try {
      const rec = JSON.parse(line);
      return rec.timestamps?.capturedAt === capturedAt;
    } catch {
      return false;
    }
  });
}

// ─── Index: quick summary of all stored snapshots ─────────────────────────

function updateIndex(snapshot) {
  let index = [];

  if (fs.existsSync(INDEX_FILE)) {
    try {
      index = JSON.parse(fs.readFileSync(INDEX_FILE, "utf8"));
    } catch {
      index = [];
    }
  }

  index.push({
    capturedAt:    snapshot.timestamps.capturedAt,
    stage:         snapshot.stage,
    symbol:        snapshot.instrument?.symbol,
    price:         snapshot.quote?.price,
    qualityStatus: snapshot.quality?.status,
  });

  fs.writeFileSync(INDEX_FILE, JSON.stringify(index, null, 2));
}

// ─── Read all snapshots back ───────────────────────────────────────────────

/**
 * Read all stored snapshots from JSONL.
 * @returns {object[]}
 */
function readAllSnapshots() {
  if (!fs.existsSync(SNAPSHOTS_FILE)) return [];

  const content = fs.readFileSync(SNAPSHOTS_FILE, "utf8");
  return content
    .split("\n")
    .filter(Boolean)
    .map(line => {
      try { return JSON.parse(line); }
      catch { return null; }
    })
    .filter(Boolean);
}

// ─── Compare two successive snapshots ─────────────────────────────────────

/**
 * Compare the two most recent snapshots.
 * @returns {{ priceChanged: boolean, priceDelta: number|null, summary: string }}
 */
function compareLatestTwo() {
  const all = readAllSnapshots();

  if (all.length < 2) {
    return { priceChanged: null, priceDelta: null, summary: "Not enough snapshots to compare." };
  }

  const [prev, curr] = [all[all.length - 2], all[all.length - 1]];
  const prevPrice = prev.quote?.price;
  const currPrice = curr.quote?.price;

  if (prevPrice === null || currPrice === null) {
    return {
      priceChanged: null,
      priceDelta:   null,
      summary: `Cannot compare — price missing. prev=${prevPrice} curr=${currPrice}`
    };
  }

  const delta   = parseFloat((currPrice - prevPrice).toFixed(4));
  const changed = delta !== 0;

  return {
    priceChanged: changed,
    priceDelta:   delta,
    prevCapturedAt: prev.timestamps.capturedAt,
    currCapturedAt: curr.timestamps.capturedAt,
    prevPrice,
    currPrice,
    summary: changed
      ? `Price changed: ${prevPrice} → ${currPrice} (delta ${delta > 0 ? "+" : ""}${delta})`
      : `Price unchanged at ${currPrice} between the last two captures.`
  };
}

// ─── Storage integrity report ──────────────────────────────────────────────

function storageReport() {
  const snapshots = readAllSnapshots();
  const invalid   = snapshots.filter(s => !s.timestamps?.capturedAt).length;
  const byStatus  = {};

  for (const s of snapshots) {
    const st = s.quality?.status || "UNKNOWN";
    byStatus[st] = (byStatus[st] || 0) + 1;
  }

  return {
    totalSnapshots:   snapshots.length,
    invalidRecords:   invalid,
    qualityBreakdown: byStatus,
    storageFile:      SNAPSHOTS_FILE,
    indexFile:        INDEX_FILE,
  };
}

// ─── Standalone runner ─────────────────────────────────────────────────────

if (require.main === module) {
  console.log("=================================================");
  console.log("  ASTRA Groww POC — Stage 04: Storage Report");
  console.log("=================================================\n");

  const report = storageReport();
  console.log(JSON.stringify(report, null, 2));

  const comparison = compareLatestTwo();
  console.log("\n--- Latest Comparison ---");
  console.log(comparison.summary);
}

module.exports = {
  appendSnapshot,
  readAllSnapshots,
  compareLatestTwo,
  storageReport,
};

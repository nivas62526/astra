/**
 * ASTRA — Groww Browser POC
 * Stage 05: Freshness and Data-Quality Engine
 *
 * Distinguishes capture time from quote's displayed time.
 * Attaches an explicit quality status to every snapshot:
 *
 *   VALIDATED    — all critical fields present, no delay warning, plausibility checks pass
 *   DELAYED      — page shows a delayed-price warning
 *   STALE        — capture time vs quoted time gap is too large
 *   INCOMPLETE   — one or more critical fields are missing
 *   UNVERIFIED   — session not authenticated; quality cannot be confirmed
 *   MARKET_CLOSED — market is outside normal trading hours (IST)
 *
 * Exit criteria: ASTRA cannot mistake a successful page load for verified live data.
 */

"use strict";

// Indian market hours (IST, UTC+5:30)
const MARKET_OPEN_HOUR  = 9;
const MARKET_OPEN_MIN   = 15;
const MARKET_CLOSE_HOUR = 15;
const MARKET_CLOSE_MIN  = 30;

// If capture time vs displayed quote time differs by more than this, mark STALE
const STALE_THRESHOLD_MINUTES = 20;

const QUALITY_STATUS = {
  VALIDATED:     "VALIDATED",
  DELAYED:       "DELAYED",
  STALE:         "STALE",
  INCOMPLETE:    "INCOMPLETE",
  UNVERIFIED:    "UNVERIFIED",
  MARKET_CLOSED: "MARKET_CLOSED",
};

// ─── Market hours check ────────────────────────────────────────────────────

function isMarketOpen(isoTimestamp) {
  // Convert UTC to IST (UTC+5:30)
  const utc = new Date(isoTimestamp);
  const ist = new Date(utc.getTime() + (5.5 * 60 * 60 * 1000));

  // Use UTC getters because we manually shifted the timestamp by +5:30;
  // getHours() would return the local machine timezone, not IST.
  const day  = ist.getUTCDay();   // 0=Sun, 6=Sat
  const hour = ist.getUTCHours();
  const min  = ist.getUTCMinutes();

  if (day === 0 || day === 6) return false; // Weekend

  const afterOpen  = (hour > MARKET_OPEN_HOUR)  || (hour === MARKET_OPEN_HOUR  && min >= MARKET_OPEN_MIN);
  const beforeClose = (hour < MARKET_CLOSE_HOUR) || (hour === MARKET_CLOSE_HOUR && min <= MARKET_CLOSE_MIN);

  return afterOpen && beforeClose;
}

// ─── Plausibility checks ───────────────────────────────────────────────────

/**
 * Check field relationships that must hold for any valid stock data.
 * Returns array of violation strings (empty = all OK).
 */
function plausibilityChecks(snapshot) {
  const violations = [];
  const { quote, tradingStats } = snapshot;

  if (quote?.price !== null && tradingStats) {
    // Price should be within High/Low range if all three are present
    if (tradingStats.high !== null && tradingStats.low !== null) {
      if (quote.price > tradingStats.high * 1.01) {
        violations.push(`Price (${quote.price}) exceeds High (${tradingStats.high}).`);
      }
      if (quote.price < tradingStats.low * 0.99) {
        violations.push(`Price (${quote.price}) is below Low (${tradingStats.low}).`);
      }
      if (tradingStats.high < tradingStats.low) {
        violations.push(`High (${tradingStats.high}) < Low (${tradingStats.low}) — impossible range.`);
      }
    }

    // Price must be positive
    if (quote.price <= 0) {
      violations.push(`Price (${quote.price}) is non-positive.`);
    }
  }

  return violations;
}

// ─── Missing field detection ───────────────────────────────────────────────

const CRITICAL_FIELDS = ["quote.price", "timestamps.capturedAt"];

function detectMissingFields(snapshot) {
  const missing = [];

  for (const field of CRITICAL_FIELDS) {
    const parts = field.split(".");
    let obj = snapshot;
    for (const p of parts) {
      obj = obj?.[p];
    }
    if (obj === null || obj === undefined) {
      missing.push(field);
    }
  }

  // Non-critical but notable
  const notable = [];
  if (!snapshot.quote?.displayedQuoteTime) notable.push("quote.displayedQuoteTime");
  if (!snapshot.tradingStats?.open)        notable.push("tradingStats.open");
  if (!snapshot.tradingStats?.volume)      notable.push("tradingStats.volume");

  return { missing, notable };
}

// ─── Staleness check ──────────────────────────────────────────────────────

/**
 * Returns staleness info if displayedQuoteTime is parseable.
 * Groww shows times like "15:25 IST" — we compare to capturedAt.
 */
function checkStaleness(snapshot) {
  const capturedAt       = snapshot.timestamps?.capturedAt;
  const displayedTimeRaw = snapshot.timestamps?.displayedQuoteTime;

  if (!capturedAt || !displayedTimeRaw) {
    return { isStale: null, staleMinutes: null, reason: "Cannot determine — quote time not available." };
  }

  // Parse displayedQuoteTime as today's IST date
  const match = displayedTimeRaw.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM|IST)?/i);
  if (!match) {
    return { isStale: null, staleMinutes: null, reason: `Cannot parse displayed time: "${displayedTimeRaw}"` };
  }

  const captureDate = new Date(capturedAt);
  const ist = new Date(captureDate.getTime() + 5.5 * 60 * 60 * 1000);

  let hours   = parseInt(match[1], 10);
  const mins  = parseInt(match[2], 10);
  const ampm  = match[4]?.toUpperCase();

  if (ampm === "PM" && hours !== 12) hours += 12;
  if (ampm === "AM" && hours === 12) hours = 0;

  const quoteTime = new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(),
             hours - 5, mins - 30) // convert IST back to UTC
  );

  const diffMin = (captureDate - quoteTime) / (60 * 1000);
  const isStale = diffMin > STALE_THRESHOLD_MINUTES;

  return {
    isStale,
    staleMinutes:   Math.round(diffMin),
    quoteTimeUtc:   quoteTime.toISOString(),
    capturedAtUtc:  capturedAt,
  };
}

// ─── Build quality assessment ──────────────────────────────────────────────

/**
 * Main entry point called by Stage 03 extractor.
 * @param {object} snapshot - Partially built snapshot (no quality field yet).
 * @returns {object} quality block
 */
function buildQuality(snapshot) {
  const warnings    = [];
  const violations  = [];

  // 1. Session-level quality
  const sessionState = snapshot.sessionStatus?.state;
  const isDelayed    = snapshot.sessionStatus?.isDelayed ?? false;

  if (sessionState !== "PAGE_ACCESSIBLE") {
    return {
      status:       QUALITY_STATUS.UNVERIFIED,
      isDelayed:    null,
      missingFields: [],
      violations:   [],
      warnings:     [`Session state: ${sessionState}. Cannot verify data quality.`],
    };
  }

  // 2. Market hours
  const capturedAt = snapshot.timestamps?.capturedAt;
  if (capturedAt && !isMarketOpen(capturedAt)) {
    warnings.push("Captured outside NSE market hours (09:15–15:30 IST, Mon–Fri).");
  }

  // 3. Delayed-price detection
  if (isDelayed) {
    warnings.push("Page shows delayed-price warning — data is NOT real-time.");
  }

  // 4. Missing fields
  const { missing, notable } = detectMissingFields(snapshot);
  if (notable.length > 0) {
    warnings.push(`Notable missing fields: ${notable.join(", ")}`);
  }

  // 5. Plausibility
  const plausibilityViolations = plausibilityChecks(snapshot);
  violations.push(...plausibilityViolations);
  if (plausibilityViolations.length > 0) {
    warnings.push("Plausibility violations detected — see violations array.");
  }

  // 6. Staleness
  const staleness = checkStaleness(snapshot);
  if (staleness.isStale === true) {
    warnings.push(`Data is stale by ~${staleness.staleMinutes} minutes.`);
  }

  // 7. Determine final status
  let status;
  if (missing.length > 0) {
    status = QUALITY_STATUS.INCOMPLETE;
  } else if (violations.length > 0) {
    status = QUALITY_STATUS.STALE;
  } else if (isDelayed) {
    status = QUALITY_STATUS.DELAYED;
  } else if (staleness.isStale === true) {
    status = QUALITY_STATUS.STALE;
  } else if (warnings.length > 0) {
    status = QUALITY_STATUS.UNVERIFIED;
  } else {
    status = QUALITY_STATUS.VALIDATED;
  }

  return {
    status,
    isDelayed,
    missingCriticalFields: missing,
    notableAbsent:         notable,
    violations,
    staleness,
    marketOpen:            capturedAt ? isMarketOpen(capturedAt) : null,
    warnings,
  };
}

// ─── Standalone runner ─────────────────────────────────────────────────────

if (require.main === module) {
  console.log("=================================================");
  console.log("  ASTRA Groww POC — Stage 05: Quality Engine");
  console.log("=================================================\n");

  const { readAllSnapshots } = require("../stage-04-store/snapshot-store");
  const all = readAllSnapshots();

  if (all.length === 0) {
    console.log("No snapshots found. Run `npm run extract` first.");
  } else {
    const last = all[all.length - 1];
    const quality = buildQuality(last);
    console.log("Quality assessment of latest snapshot:");
    console.log(JSON.stringify(quality, null, 2));
  }
}

module.exports = { buildQuality, isMarketOpen, checkStaleness, plausibilityChecks, QUALITY_STATUS };

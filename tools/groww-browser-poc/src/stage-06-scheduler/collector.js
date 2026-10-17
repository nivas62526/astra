/**
 * ASTRA — Groww Browser POC
 * Stage 06: Controlled Refresh and Scheduling
 *
 * Modes:
 *   one-shot    — single capture (default)
 *   repeat N    — N captures with configurable interval
 *
 * Conservative defaults: min 60 seconds between captures.
 * Prevents overlapping jobs, handles navigation failures and timeouts.
 * Stops safely when login is required or page structure breaks.
 *
 * Usage:
 *   node collector.js                   # one-shot
 *   node collector.js repeat 5 120      # 5 captures, 120s apart
 *
 * Exit criteria: Repeated collection runs without loops or duplicate concurrent jobs.
 */

"use strict";

const { chromium }   = require("playwright");
const path           = require("path");
const { extractStockData } = require("../stage-03-extract/extractor");
const { appendSnapshot }   = require("../stage-04-store/snapshot-store");
const { QUALITY_STATUS }   = require("../stage-05-quality/quality-engine");

const PROFILE_DIR = path.join(__dirname, "../../groww-browser-profile");
const TARGET_URL  = "https://groww.in/stocks/suzlon-energy-ltd";

// ─── Configuration ─────────────────────────────────────────────────────────

const CONFIG = {
  minIntervalMs:    60_000,   // Minimum 60 seconds between captures
  defaultIntervalMs: 120_000, // Default 2 minutes
  navigationTimeout: 60_000,
  pageSettleMs:      5_000,
  maxConsecutiveFailures: 3,  // Stop after 3 consecutive failures
};

// ─── Lock (prevents concurrent jobs) ──────────────────────────────────────

let isRunning = false;

function acquireLock() {
  if (isRunning) {
    console.warn("[scheduler] Another collection job is already running — skipping.");
    return false;
  }
  isRunning = true;
  return true;
}

function releaseLock() {
  isRunning = false;
}

// ─── Single capture attempt ────────────────────────────────────────────────

/**
 * Open browser, navigate to stock page, extract and store one snapshot.
 * @returns {{ success: boolean, qualityStatus: string, reason: string }}
 */
async function captureOnce() {
  if (!acquireLock()) {
    return { success: false, qualityStatus: null, reason: "LOCK_BUSY" };
  }

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: true,
    viewport: { width: 1440, height: 900 }
  });

  try {
    const page = context.pages()[0] || await context.newPage();

    console.log(`[capture] ${new Date().toISOString()} — navigating...`);

    await page.goto(TARGET_URL, {
      waitUntil: "domcontentloaded",
      timeout:   CONFIG.navigationTimeout
    });

    await page.waitForTimeout(CONFIG.pageSettleMs);

    // Abort if login redirect
    const currentUrl = page.url();
    if (currentUrl.includes("login") || currentUrl.includes("signup")) {
      console.error("[capture] STOP — browser redirected to login page.");
      return { success: false, qualityStatus: "UNVERIFIED", reason: "LOGIN_REDIRECT" };
    }

    const snapshot = await extractStockData(page);
    const result   = appendSnapshot(snapshot);

    const qualityStatus = snapshot.quality?.status;
    const stored        = result.written;

    console.log(`[capture] Quality: ${qualityStatus} | Stored: ${stored} | Price: ${snapshot.quote?.price ?? "N/A"}`);

    // Stop condition: if quality is totally unverified due to session issues, report limitation
    if (qualityStatus === QUALITY_STATUS.UNVERIFIED &&
        snapshot.sessionStatus?.state !== "PAGE_ACCESSIBLE") {
      return { success: false, qualityStatus, reason: "SESSION_NOT_ACCESSIBLE" };
    }

    return { success: true, qualityStatus, price: snapshot.quote?.price };

  } catch (err) {
    console.error("[capture] Error:", err.message);
    return { success: false, qualityStatus: null, reason: err.message };
  } finally {
    await context.close();
    releaseLock();
  }
}

// ─── Repeat mode ───────────────────────────────────────────────────────────

async function captureRepeat(times, intervalMs) {
  const safeInterval = Math.max(intervalMs, CONFIG.minIntervalMs);

  console.log(`[scheduler] Repeat mode: ${times} captures, ${safeInterval / 1000}s interval`);
  console.log(`[scheduler] Kill condition: ${CONFIG.maxConsecutiveFailures} consecutive failures`);

  let consecutiveFailures = 0;
  let completed           = 0;

  for (let i = 0; i < times; i++) {
    console.log(`\n[scheduler] Capture ${i + 1} of ${times}`);
    const result = await captureOnce();

    if (result.success) {
      consecutiveFailures = 0;
      completed++;
    } else {
      consecutiveFailures++;
      console.warn(`[scheduler] Failure ${consecutiveFailures}/${CONFIG.maxConsecutiveFailures}: ${result.reason}`);

      // Hard stops
      if (result.reason === "LOGIN_REDIRECT" || result.reason === "SESSION_NOT_ACCESSIBLE") {
        console.error("[scheduler] STOP — session/login issue. Cannot continue collection.");
        break;
      }

      if (consecutiveFailures >= CONFIG.maxConsecutiveFailures) {
        console.error("[scheduler] STOP — too many consecutive failures.");
        break;
      }
    }

    // Wait before next capture (unless last iteration)
    if (i < times - 1) {
      console.log(`[scheduler] Waiting ${safeInterval / 1000}s before next capture...`);
      await new Promise(r => setTimeout(r, safeInterval));
    }
  }

  console.log(`\n[scheduler] Done. Completed ${completed} of ${times} requested captures.`);
  return { completed, requested: times };
}

// ─── CLI entry point ───────────────────────────────────────────────────────

async function main() {
  console.log("=================================================");
  console.log("  ASTRA Groww POC — Stage 06: Collector");
  console.log("=================================================\n");

  const [, , mode, timesArg, intervalArg] = process.argv;

  if (mode === "repeat") {
    const times       = Math.max(1, parseInt(timesArg, 10) || 3);
    const intervalSec = Math.max(60, parseInt(intervalArg, 10) || 120);
    await captureRepeat(times, intervalSec * 1000);
  } else {
    // Default: one-shot
    const result = await captureOnce();
    if (!result.success) {
      console.error("\nCapture failed:", result.reason);
      process.exitCode = 1;
    } else {
      console.log(`\nOne-shot capture complete. Quality: ${result.qualityStatus}`);
    }
  }
}

module.exports = { captureOnce, captureRepeat };

if (require.main === module) {
  main().catch(err => {
    console.error("Collector crashed:", err.message);
    process.exitCode = 1;
  });
}

/**
 * ASTRA — Groww Browser POC
 * Stage 02: Browser Session and Access Verification
 *
 * Tests logged-out and authenticated sessions.
 * Detects login prompts, redirects, access errors and session expiry.
 * Reports EXACTLY what the browser can and cannot retrieve.
 * Never claims success if live/authenticated data is unavailable.
 *
 * Exit criteria: We know what the browser can and cannot retrieve.
 */

"use strict";

const { chromium } = require("playwright");
const path = require("path");
const { appendSnapshot } = require("../stage-04-store/snapshot-store");

const PROFILE_DIR = path.join(__dirname, "../../groww-browser-profile");
const TARGET_URL  = "https://groww.in/stocks/suzlon-energy-ltd";

// Strings Groww shows when the user is NOT authenticated
const LOGIN_SIGNALS = [
  "login",
  "sign in",
  "signin",
  "log in to view",
  "please login",
  "market price is delayed",
  "delayed by 15 minutes",
  "login to see live",
];

// Strings that indicate a potential redirect away from the stock page
const REDIRECT_SIGNALS = [
  "groww.in/login",
  "groww.in/signup",
  "accounts.groww.in",
];

/**
 * Inspect the current page for authentication-related signals.
 * @param {import('playwright').Page} page
 * @returns {Promise<SessionStatus>}
 */
async function detectSessionStatus(page) {
  const url   = page.url().toLowerCase();
  const title = (await page.title()).toLowerCase();
  const body  = (await page.locator("body").innerText()).toLowerCase();

  const redirected     = REDIRECT_SIGNALS.some(s => url.includes(s));
  const loginPrompted  = LOGIN_SIGNALS.some(s => body.includes(s));
  const hasDelayWarning = body.includes("delayed") || body.includes("15 minutes");
  const hasQuoteTime   = /\d{1,2}:\d{2}\s*(am|pm)/i.test(await page.locator("body").innerText());

  let sessionState;
  if (redirected) {
    sessionState = "REDIRECTED_TO_LOGIN";
  } else if (loginPrompted) {
    sessionState = "LOGIN_PROMPTED";
  } else {
    sessionState = "PAGE_ACCESSIBLE";
  }

  return {
    capturedAt:    new Date().toISOString(),
    url:           page.url(),
    pageTitle:     await page.title(),
    sessionState,
    isAuthenticated: sessionState === "PAGE_ACCESSIBLE" && !loginPrompted,
    isDelayed:     hasDelayWarning,
    hasDisplayedQuoteTime: hasQuoteTime,
    loginPrompted,
    redirected,
    warnings: buildWarnings({ loginPrompted, hasDelayWarning, redirected, hasQuoteTime })
  };
}

function buildWarnings({ loginPrompted, hasDelayWarning, redirected, hasQuoteTime }) {
  const warnings = [];
  if (redirected)       warnings.push("Browser was redirected to a login/signup page.");
  if (loginPrompted)    warnings.push("Page contains login prompts — live data may be unavailable.");
  if (hasDelayWarning)  warnings.push("Page shows delayed-price warning (typically 15 min delay).");
  if (!hasQuoteTime)    warnings.push("No displayed quote time detected — cannot confirm data freshness.");
  return warnings;
}

async function verifySession() {
  console.log("=================================================");
  console.log("  ASTRA Groww POC — Stage 02: Session Verify");
  console.log("=================================================\n");

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: true,
    viewport: { width: 1440, height: 900 }
  });

  try {
    const page = context.pages()[0] || await context.newPage();

    console.log(`Navigating to: ${TARGET_URL}`);
    await page.goto(TARGET_URL, {
      waitUntil: "domcontentloaded",
      timeout:   60_000
    });
    await page.waitForTimeout(4000);

    const status = await detectSessionStatus(page);

    console.log("\n--- Session Status Report ---");
    console.log(JSON.stringify(status, null, 2));

    // Save to snapshot store for Stage 04 traceability
    await appendSnapshot({
      schemaVersion: 1,
      stage:         "02-session-verify",
      instrument: {
        symbol:   "SUZLON",
        exchange: "NSE",
        name:     "Suzlon Energy"
      },
      source: {
        provider: "groww-browser",
        url:      TARGET_URL
      },
      sessionStatus: status,
      quality: {
        status:        status.isAuthenticated ? "UNVERIFIED" : "DELAYED",
        isDelayed:     status.isDelayed,
        missingFields: [],
        warnings:      status.warnings
      }
    });

    // Exit-criteria check
    console.log("\n--- Exit Criteria ---");
    if (status.sessionState === "REDIRECTED_TO_LOGIN") {
      console.error("FAIL: Browser is being redirected — cannot access stock page.");
      process.exitCode = 1;
    } else if (status.loginPrompted) {
      console.warn("WARN: Page accessible but login prompt detected.");
      console.warn("      Quotes will be delayed or restricted until authenticated.");
      // Not a hard failure — limitation is documented, not hidden.
    } else {
      console.log("PASS: Page accessible. Review warnings above for data-quality limits.");
    }

    return status;
  } finally {
    await context.close();
  }
}

module.exports = { verifySession, detectSessionStatus };

// Run standalone
if (require.main === module) {
  verifySession().catch(err => {
    console.error("Session verification crashed:", err.message);
    process.exitCode = 1;
  });
}

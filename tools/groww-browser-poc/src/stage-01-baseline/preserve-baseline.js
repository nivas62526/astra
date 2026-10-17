/**
 * ASTRA — Groww Browser POC
 * Stage 01: Baseline Preservation
 *
 * Records the current environment and proves the existing extraction
 * still works before any further changes are made.
 *
 * Exit criteria: Reproducible extraction without touching other ASTRA modules.
 */

"use strict";

const { chromium } = require("playwright");
const fs   = require("fs");
const path = require("path");

const BASELINE_FILE = path.join(__dirname, "../../baseline-record.json");
const PROFILE_DIR   = path.join(__dirname, "../../groww-browser-profile");
const TARGET_URL    = "https://groww.in/stocks/suzlon-energy-ltd";

async function recordBaseline() {
  console.log("=================================================");
  console.log("  ASTRA Groww POC — Stage 01: Baseline Check");
  console.log("=================================================\n");

  // ---------- environment snapshot ----------
  const env = {
    recordedAt:       new Date().toISOString(),
    stage:            "01-baseline",
    nodeVersion:      process.version,
    playwrightVersion: require("playwright/package.json").version,
    platform:         process.platform,
    scope:            "Suzlon stock page — read-only, no trading actions",
    targetUrl:        TARGET_URL,
    profileDir:       PROFILE_DIR,
    profileExists:    fs.existsSync(PROFILE_DIR)
  };

  console.log("Environment snapshot:");
  console.log(JSON.stringify(env, null, 2));
  console.log();

  // ---------- quick headless extraction to prove baseline works ----------
  console.log("Opening browser for baseline extraction...");
  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: true,
    viewport: { width: 1440, height: 900 }
  });

  let extractionOk  = false;
  let extractionErr = null;
  let pageTitle     = null;
  let bodyLength    = 0;

  try {
    const page = context.pages()[0] || await context.newPage();

    await page.goto(TARGET_URL, {
      waitUntil: "domcontentloaded",
      timeout:   60_000
    });

    await page.waitForTimeout(3000);

    pageTitle  = await page.title();
    const body = await page.locator("body").innerText();
    bodyLength = body.length;

    // Baseline check: title must contain Suzlon and body must be non-trivial
    if (pageTitle.toLowerCase().includes("suzlon") && bodyLength > 500) {
      extractionOk = true;
      console.log(`OK  Title : ${pageTitle}`);
      console.log(`OK  Body  : ${bodyLength} chars extracted`);
    } else {
      extractionErr = `Unexpected title "${pageTitle}" or body too short (${bodyLength} chars)`;
      console.error("FAIL", extractionErr);
    }
  } catch (err) {
    extractionErr = err.message;
    console.error("FAIL Browser error:", extractionErr);
  } finally {
    await context.close();
  }

  // ---------- write baseline record ----------
  const record = {
    ...env,
    extraction: {
      ok:          extractionOk,
      pageTitle,
      bodyLength,
      error:       extractionErr
    }
  };

  fs.writeFileSync(BASELINE_FILE, JSON.stringify(record, null, 2));
  console.log(`\nBaseline record written: ${BASELINE_FILE}`);

  if (!extractionOk) {
    console.error("\nStage 01 FAILED — baseline extraction did not meet criteria.");
    process.exitCode = 1;
  } else {
    console.log("\nStage 01 PASSED — baseline is reproducible. Safe to proceed.");
  }
}

recordBaseline().catch(err => {
  console.error("Baseline script crashed:", err.message);
  process.exitCode = 1;
});

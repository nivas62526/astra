/**
 * ASTRA — Groww Browser POC
 * Stage 03: Structured Extraction and Normalization
 *
 * Extracts and normalizes all available fields from the Groww stock page:
 *   - Instrument identity
 *   - Quote (price, change, changePercent, displayedQuoteTime)
 *   - Trading statistics (open, prevClose, high, low, volume)
 *   - Fundamentals (marketCap, pe, eps, roe, 52wHigh, 52wLow)
 *   - Metadata (capturedAt, schemaVersion, extractionStatus)
 *
 * Prices and percentages become numbers where valid.
 * Missing / malformed values are explicit nulls, never silent guesses.
 *
 * Exit criteria: A predictable structured record is generated and validated.
 */

"use strict";

const { chromium } = require("playwright");
const path = require("path");
const { detectSessionStatus } = require("../stage-02-session/session-verify");
const { appendSnapshot }       = require("../stage-04-store/snapshot-store");
const { buildQuality }         = require("../stage-05-quality/quality-engine");

const PROFILE_DIR = path.join(__dirname, "../../groww-browser-profile");
const TARGET_URL  = "https://groww.in/stocks/suzlon-energy-ltd";

// ─── Selector candidates (tried in order, first non-empty wins) ────────────
// Groww's DOM can change; we try multiple selectors and flag selector health.
const SELECTORS = {
  price: [
    "[class*='ltp']",
    "[class*='currentPrice']",
    "[class*='stk_header_ltp']",
    "[data-testid='stock-price']",
    "h1 ~ * [class*='ltp']",
  ],
  change: [
    "[class*='dayChange'] [class*='ltp']",
    "[class*='priceChange']:not([class*='exchange'])",
    "[class*='stockHeaderPriceChange']",
    "[class*='headerChange']",
  ],
  changePercent: [
    "[class*='percentChange']:not([class*='exchange'])",
    "[class*='priceChangePercent']",
    "[class*='headerChangePercent']",
  ],
  open: [
    // Fundamentals table cells — label + value pattern
    "//td[normalize-space(text())='Open']/following-sibling::td",
  ],
  prevClose: [
    "//td[normalize-space(text())='Prev. Close']/following-sibling::td",
    "//td[normalize-space(text())='Previous Close']/following-sibling::td",
  ],
  high: [
    "//td[normalize-space(text())='High']/following-sibling::td",
  ],
  low: [
    "//td[normalize-space(text())='Low']/following-sibling::td",
  ],
  volume: [
    "//td[normalize-space(text())='Volume']/following-sibling::td",
  ],
  marketCap: [
    "//td[normalize-space(text())='Market Cap']/following-sibling::td",
  ],
  pe: [
    "//td[normalize-space(text())='P/E Ratio']/following-sibling::td",
    "//td[normalize-space(text())='PE Ratio']/following-sibling::td",
    "//td[normalize-space(text())='P/E']/following-sibling::td",
  ],
  eps: [
    "//td[normalize-space(text())='EPS']/following-sibling::td",
    "//td[normalize-space(text())='Earnings Per Share']/following-sibling::td",
  ],
  roe: [
    "//td[normalize-space(text())='ROE']/following-sibling::td",
  ],
  weekHigh52: [
    "//td[normalize-space(text())='52W High']/following-sibling::td",
    "//td[normalize-space(text())='52 Week High']/following-sibling::td",
  ],
  weekLow52: [
    "//td[normalize-space(text())='52W Low']/following-sibling::td",
    "//td[normalize-space(text())='52 Week Low']/following-sibling::td",
  ],
};

// ─── Helpers ───────────────────────────────────────────────────────────────

/**
 * Try each selector in order; return the first non-empty text, or null.
 * Also tracks whether the selector itself was found (selector health).
 */
async function tryExtract(page, fieldName, selectorList) {
  for (const sel of selectorList) {
    try {
      const isXPath = sel.startsWith("//");
      const loc = isXPath
        ? page.locator(`xpath=${sel}`)
        : page.locator(sel);

      const count = await loc.count();
      if (count === 0) continue;

      const text = (await loc.first().innerText({ timeout: 2000 })).trim();
      if (text.length === 0) continue;

      // Sanity guard for CSS selectors: reject values with no digit.
      // XPath table-cell selectors are trusted because they match explicit labels.
      if (!isXPath && !/\d/.test(text)) {
        continue; // e.g. "NSE", "BSE" — not a numeric field value
      }

      return { raw: text, selectorUsed: sel, found: true };
    } catch {
      // Selector timed out or errored — try the next
    }

  }
  return { raw: null, selectorUsed: null, found: false };
}

/** Parse "₹63.50" → 63.5 | "63,450.5" → 63450.5 | "N/A" → null */
function parseNumber(raw) {
  if (!raw) return null;
  const cleaned = raw.replace(/[₹,%\s,]/g, "").replace(/[^0-9.-]/g, "");
  if (cleaned === "" || cleaned === "-") return null;
  const n = parseFloat(cleaned);
  return isNaN(n) ? null : n;
}

/** Extract a displayed time string like "15:25 IST" from page text */
async function extractDisplayedQuoteTime(page) {
  try {
    const body = await page.locator("body").innerText();
    const match = body.match(/(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM|IST|GMT)?)/i);
    return match ? match[1].trim() : null;
  } catch {
    return null;
  }
}

// ─── Main extraction logic ─────────────────────────────────────────────────

async function extractStockData(page) {
  const capturedAt = new Date().toISOString();

  // Parallel extraction of all fields
  const [
    priceResult, changeResult, changePctResult,
    openResult, prevCloseResult, highResult, lowResult, volumeResult,
    mcapResult, peResult, epsResult, roeResult, w52HResult, w52LResult
  ] = await Promise.all([
    tryExtract(page, "price",        SELECTORS.price),
    tryExtract(page, "change",       SELECTORS.change),
    tryExtract(page, "changePercent",SELECTORS.changePercent),
    tryExtract(page, "open",         SELECTORS.open),
    tryExtract(page, "prevClose",    SELECTORS.prevClose),
    tryExtract(page, "high",         SELECTORS.high),
    tryExtract(page, "low",          SELECTORS.low),
    tryExtract(page, "volume",       SELECTORS.volume),
    tryExtract(page, "marketCap",    SELECTORS.marketCap),
    tryExtract(page, "pe",           SELECTORS.pe),
    tryExtract(page, "eps",          SELECTORS.eps),
    tryExtract(page, "roe",          SELECTORS.roe),
    tryExtract(page, "weekHigh52",   SELECTORS.weekHigh52),
    tryExtract(page, "weekLow52",    SELECTORS.weekLow52),
  ]);

  const displayedQuoteTime = await extractDisplayedQuoteTime(page);
  const sessionStatus      = await detectSessionStatus(page);

  // ── Build structured snapshot ──
  const snapshot = {
    schemaVersion: 1,
    stage:         "03-extraction",
    instrument: {
      symbol:   "SUZLON",
      exchange: "NSE",
      name:     "Suzlon Energy",
    },
    source: {
      provider: "groww-browser",
      url:      page.url(),
    },
    quote: {
      price:              parseNumber(priceResult.raw),
      priceRaw:           priceResult.raw,
      change:             parseNumber(changeResult.raw),
      changeRaw:          changeResult.raw,
      changePercent:      parseNumber(changePctResult.raw),
      changePercentRaw:   changePctResult.raw,
      displayedQuoteTime: displayedQuoteTime,
    },
    tradingStats: {
      open:          parseNumber(openResult.raw),
      openRaw:       openResult.raw,
      prevClose:     parseNumber(prevCloseResult.raw),
      prevCloseRaw:  prevCloseResult.raw,
      high:          parseNumber(highResult.raw),
      highRaw:       highResult.raw,
      low:           parseNumber(lowResult.raw),
      lowRaw:        lowResult.raw,
      volume:        parseNumber(volumeResult.raw),
      volumeRaw:     volumeResult.raw,
    },
    fundamentals: {
      marketCap:     mcapResult.raw,
      pe:            parseNumber(peResult.raw),
      peRaw:         peResult.raw,
      eps:           parseNumber(epsResult.raw),
      epsRaw:        epsResult.raw,
      roe:           parseNumber(roeResult.raw),
      roeRaw:        roeResult.raw,
      weekHigh52:    parseNumber(w52HResult.raw),
      weekHigh52Raw: w52HResult.raw,
      weekLow52:     parseNumber(w52LResult.raw),
      weekLow52Raw:  w52LResult.raw,
    },
    selectorHealth: {
      price:         priceResult.found,
      change:        changeResult.found,
      changePercent: changePctResult.found,
      open:          openResult.found,
      prevClose:     prevCloseResult.found,
      high:          highResult.found,
      low:           lowResult.found,
      volume:        volumeResult.found,
      marketCap:     mcapResult.found,
      pe:            peResult.found,
    },
    timestamps: {
      capturedAt,
      displayedQuoteTime,
    },
    sessionStatus: {
      state:      sessionStatus.sessionState,
      isDelayed:  sessionStatus.isDelayed,
      warnings:   sessionStatus.warnings,
    },
    quality: null, // populated below
  };

  // Attach quality assessment (Stage 05)
  snapshot.quality = buildQuality(snapshot);

  return snapshot;
}

// ─── Standalone runner ─────────────────────────────────────────────────────

async function runExtractor() {
  console.log("=================================================");
  console.log("  ASTRA Groww POC — Stage 03: Extraction");
  console.log("=================================================\n");

  const context = await chromium.launchPersistentContext(PROFILE_DIR, {
    headless: true,
    viewport: { width: 1440, height: 900 }
  });

  try {
    const page = context.pages()[0] || await context.newPage();

    console.log(`Navigating: ${TARGET_URL}`);
    await page.goto(TARGET_URL, {
      waitUntil: "domcontentloaded",
      timeout:   60_000
    });
    await page.waitForTimeout(4000);

    const snapshot = await extractStockData(page);

    console.log("\n--- Extracted Snapshot ---");
    console.log(JSON.stringify(snapshot, null, 2));

    await appendSnapshot(snapshot);
    console.log("\nSnapshot saved to JSONL store.");

    // Exit criteria check
    const { status } = snapshot.quality;
    if (status === "VALIDATED") {
      console.log("\nStage 03 PASSED — extraction validated.");
    } else {
      console.warn(`\nStage 03 PARTIAL — quality status: ${status}`);
      console.warn("Check warnings in the snapshot for missing fields or delays.");
    }

    return snapshot;
  } finally {
    await context.close();
  }
}

module.exports = { extractStockData, runExtractor };

if (require.main === module) {
  runExtractor().catch(err => {
    console.error("Extractor crashed:", err.message);
    process.exitCode = 1;
  });
}

const { chromium } = require("playwright");
const readline = require("node:readline/promises");

async function main() {
  const context = await chromium.launchPersistentContext(
    "./groww-browser-profile",
    {
      headless: false,
      viewport: { width: 1440, height: 900 }
    }
  );

  try {
    const page = context.pages()[0] || await context.newPage();

    await page.goto("https://groww.in/stocks/suzlon-energy-ltd", {
      waitUntil: "domcontentloaded",
      timeout: 60000
    });

    console.log("\nASTRA - Suzlon Market Data Test");
    console.log("URL:", page.url());
    console.log("Title:", await page.title());

    await page.waitForTimeout(3000);

    console.log("\nVisible page text:");
    console.log(
      (await page.locator("body").innerText()).slice(0, 10000)
    );

    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    await rl.question(
      "\nInspect the browser. Log in if needed, then press ENTER here..."
    );
    rl.close();

    console.log("\n--- UPDATED PAGE DATA ---");
    console.log("URL:", page.url());
    console.log(
      (await page.locator("body").innerText()).slice(0, 10000)
    );

    await page.screenshot({
      path: "suzlon-page.png",
      fullPage: false
    });

    console.log("\nScreenshot saved: suzlon-page.png");
    console.log("No orders were placed.");
  } finally {
    await context.close();
  }
}

main().catch(error => {
  console.error("Automation error:", error.message);
  process.exitCode = 1;
});

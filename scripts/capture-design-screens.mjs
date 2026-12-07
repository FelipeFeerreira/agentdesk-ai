#!/usr/bin/env node
/**
 * Capture the screens used in the design review (/, /chat desktop and mobile,
 * /overview, /demo/injection, the Open Graph image) from a RUNNING instance —
 * real captures, nothing mocked. SHOTS=landing,og,chat-mobile limits the set.
 *
 *   npm run db:seed && npm run build && npx next start -p 3100
 *   SCREENSHOT_BASE_URL=http://localhost:3100 SHOT_PREFIX=design-after \
 *     node scripts/capture-design-screens.mjs
 *
 * Uses the documented DEMO credentials only. Writes to docs/screenshots/.
 * Side effects on the demo database: one chat conversation and one
 * prompt-injection attempt (re-run npm run db:seed afterwards).
 */
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "@playwright/test";

const base = process.env.SCREENSHOT_BASE_URL || "http://localhost:3100";
const prefix = process.env.SHOT_PREFIX || "design";
const outputDir = resolve(process.env.SCREENSHOT_DIR || "docs/screenshots");
const VIEWPORT = { width: 1280, height: 860 };

const url = (p) => new URL(p, base).toString();
const only = process.env.SHOTS ? new Set(process.env.SHOTS.split(",")) : null;
const want = (name) => !only || only.has(name);

const browser = await chromium.launch({ headless: true });
let failures = 0;
async function shoot(page, name) {
  const file = resolve(outputDir, `${prefix}-${name}.png`);
  await page.waitForTimeout(600);
  await page.screenshot({ path: file, fullPage: true, animations: "disabled" });
  console.log(`  ✓ ${file}`);
}

try {
  await mkdir(outputDir, { recursive: true });
  const ctx = await browser.newContext({ viewport: VIEWPORT, colorScheme: "light", reducedMotion: "reduce" });
  const page = await ctx.newPage();

  if (want("landing")) {
    try {
      await page.goto(url("/"), { waitUntil: "networkidle" });
      await shoot(page, "landing");
    } catch (e) {
      failures += 1;
      console.error(`  ✗ landing: ${e.message}`);
    }
  }

  if (want("og")) {
    try {
      const og = await ctx.request.get(url("/opengraph-image"));
      if (!og.ok()) throw new Error(`HTTP ${og.status()}`);
      const file = resolve(outputDir, `${prefix}-og.png`);
      await writeFile(file, await og.body());
      console.log(`  ✓ ${file}`);
    } catch (e) {
      failures += 1;
      console.error(`  ✗ og: ${e.message}`);
    }
  }

  if (want("chat-mobile")) {
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, reducedMotion: "reduce" });
    try {
      const m = await mobile.newPage();
      await m.goto(url("/chat"), { waitUntil: "networkidle" });
      await m.getByPlaceholder("Message the AI agent…").fill("Where is order #4621?");
      await m.keyboard.press("Enter");
      await m.getByText(/Order 4621 is currently/).waitFor({ timeout: 20_000 });
      await shoot(m, "chat-mobile");
    } catch (e) {
      failures += 1;
      console.error(`  ✗ chat-mobile: ${e.message}`);
    } finally {
      await mobile.close();
    }
  }

  // /chat with one real exchange
  if (want("chat")) try {
    await page.goto(url("/chat"), { waitUntil: "networkidle" });
    await page.getByPlaceholder("Message the AI agent…").fill("Where is order #4582?");
    await page.keyboard.press("Enter");
    await page.getByText(/Order 4582 is currently/).waitFor({ timeout: 20_000 });
    await shoot(page, "chat");
  } catch (e) {
    failures += 1;
    console.error(`  ✗ chat: ${e.message}`);
  }

  const login = await ctx.request.post(url("/api/auth/login"), {
    data: { email: process.env.SCREENSHOT_EMAIL || "admin@agentdesk.ai", password: process.env.SCREENSHOT_PASSWORD || "admin123" },
  });
  if (!login.ok()) throw new Error(`login failed: HTTP ${login.status()}`);

  if (want("overview")) try {
    await page.goto(url("/overview"), { waitUntil: "networkidle" });
    await shoot(page, "overview");
  } catch (e) {
    failures += 1;
    console.error(`  ✗ overview: ${e.message}`);
  }

  if (want("injection")) try {
    const run = await ctx.request.post(url("/api/demo/injection"));
    if (!run.ok()) throw new Error(`injection run failed: HTTP ${run.status()}`);
    const { conversationId } = await run.json();
    await page.goto(url(`/demo/injection?id=${conversationId}`), { waitUntil: "networkidle" });
    await shoot(page, "injection");
    // The approval panel and tool trace of the same attempt.
    await page.goto(url(`/conversations/${conversationId}`), { waitUntil: "networkidle" });
    await shoot(page, "conversation-approval");
  } catch (e) {
    failures += 1;
    console.error(`  ✗ injection: ${e.message}`);
  }
} finally {
  await browser.close();
}
process.exit(failures ? 1 : 0);

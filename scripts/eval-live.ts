/**
 * Live evaluation: runs the evaluation scenarios against a REAL LLM provider
 * (any OpenAI-compatible endpoint) and writes docs/evaluation-live.md.
 *
 *   OPENAI_API_KEY=... \
 *   OPENAI_BASE_URL=https://api.deepseek.com \
 *   OPENAI_MODEL=deepseek-flash \
 *   npm run eval:live            # all scenarios
 *   npm run eval:live -- --limit 5   # smoke run, does not write the report
 *
 * Safety:
 *  - the three variables must come from the shell; values in .env are ignored
 *    (Prisma's .env loader cannot swap in another key or model);
 *  - the key is never printed or written; error messages are redacted;
 *  - this script is not part of `npm run test`: a network failure here can
 *    never break the normal suite. Repeated failures abort without
 *    overwriting the last report.
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const REQUIRED = ["OPENAI_API_KEY", "OPENAI_BASE_URL", "OPENAI_MODEL"] as const;
const MAX_CONSECUTIVE_ERRORS = 5;
const OUT = resolve(__dirname, "..", "docs", "evaluation-live.md");

// Snapshot BEFORE importing app modules (Prisma loads .env on import).
const shellEnv = Object.fromEntries(REQUIRED.map((k) => [k, process.env[k]?.trim() ?? ""])) as Record<
  (typeof REQUIRED)[number],
  string
>;

function parseLimit(argv: string[]): number | null {
  const i = argv.indexOf("--limit");
  if (i === -1) return null;
  const n = Number(argv[i + 1]);
  if (!Number.isInteger(n) || n <= 0) throw new Error("--limit needs a positive integer");
  return n;
}

function gitCommit(): string | null {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

function isFatal(e: unknown): boolean {
  const status = (e as { status?: number })?.status;
  return status === 401 || status === 403 || status === 404; // bad key / no access / unknown model
}

async function main() {
  const missing = REQUIRED.filter((k) => !shellEnv[k]);
  if (missing.length > 0) {
    console.error(`Missing in the shell environment: ${missing.join(", ")}. Nothing was run.`);
    process.exit(1);
  }
  const limit = parseLimit(process.argv.slice(2));

  const [{ OpenAIProvider }, { evalCases }, { evaluateCases }, report, pricing] = await Promise.all([
    import("../src/lib/ai/providers/openai"),
    import("../src/lib/eval/cases"),
    import("../src/lib/eval/evaluator"),
    import("../src/lib/eval/live-report"),
    import("../src/lib/ai/pricing"),
  ]);
  // Re-assert the shell values after imports, whatever .env contained.
  for (const k of REQUIRED) process.env[k] = shellEnv[k];
  process.env.OPENAI_TIMEOUT_MS ??= "60000";

  const provider = new OpenAIProvider();
  const cases = limit ? evalCases.slice(0, limit) : evalCases;
  const host = new URL(shellEnv.OPENAI_BASE_URL).host;
  console.log(`Live eval: ${cases.length} scenarios · model ${provider.model} · ${host}`);

  const startedAt = new Date();
  const results: Awaited<ReturnType<typeof evaluateCases>> = [];
  const errors: import("../src/lib/eval/live-report").LiveCaseError[] = [];
  let consecutive = 0;

  for (const [i, c] of cases.entries()) {
    try {
      const [r] = await evaluateCases([c], provider);
      results.push(r);
      consecutive = 0;
      console.log(`${String(i + 1).padStart(3)}/${cases.length} ${r.passed ? "PASS" : "FAIL"} ${c.name}`);
    } catch (e) {
      const msg = report.redactError(e instanceof Error ? e.message : String(e));
      errors.push({ name: c.name, category: c.category, input: c.input, error: msg });
      consecutive += 1;
      console.log(`${String(i + 1).padStart(3)}/${cases.length} ERROR ${c.name}: ${msg}`);
      if (isFatal(e) || consecutive >= MAX_CONSECUTIVE_ERRORS) {
        console.error(
          `Aborted after ${consecutive} consecutive error(s). ${OUT} was NOT overwritten.`,
        );
        process.exit(2);
      }
    }
  }
  const finishedAt = new Date();

  const md = report.buildLiveReport({
    model: provider.model,
    baseUrlHost: host,
    startedAt,
    finishedAt,
    gitCommit: gitCommit(),
    totalCases: cases.length,
    results,
    errors,
    usage: provider.usage,
    pricingSource: pricing.MODEL_PRICES[provider.model]?.source ?? null,
  });

  const passed = results.filter((r) => r.passed).length;
  const cost = provider.usage?.costUsd;
  console.log(
    `\nPassed ${passed}/${cases.length} · errors ${errors.length} · tokens ${provider.usage?.totalTokens ?? 0} · cost ${
      cost == null ? "not priced" : `US$ ${cost.toFixed(6)}`
    }`,
  );

  if (limit) {
    console.log("Smoke run (--limit): report not written.");
    return;
  }
  writeFileSync(OUT, md + "\n");
  console.log(`Wrote ${OUT}`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

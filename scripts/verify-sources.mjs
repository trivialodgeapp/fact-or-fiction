#!/usr/bin/env node
/**
 * Check that every true-fact source URL in data/facts.json responds.
 * Does not call the xAI API. Safe to run locally; it is not part of CI
 * because publishers sometimes block or rate-limit datacenter fetches.
 *
 *   node scripts/verify-sources.mjs
 *   node scripts/verify-sources.mjs --concurrency 5 --timeout 20000
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
function flag(name, fallback) {
  const index = args.indexOf(name);
  if (index === -1) return fallback;
  const value = Number(args[index + 1]);
  return Number.isFinite(value) ? value : fallback;
}

const concurrency = flag("--concurrency", 5);
const timeoutMs = flag("--timeout", 20000);
const bank = JSON.parse(readFileSync(new URL("../data/facts.json", import.meta.url), "utf8"));

if (!Array.isArray(bank)) {
  console.error("data/facts.json must be an array");
  process.exit(1);
}

const rows = bank.map((round, index) => ({
  index,
  id: round?.id ?? `#${index}`,
  url: round?.true_fact?.source_url,
}));

const userAgent =
  "FactOrFictionSourceCheck/1.0 (educational portfolio; checks that cited pages respond; +https://github.com/trivialodgeapp/fact-or-fiction)";

async function probe(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": userAgent,
        accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
      },
    });
    await response.body?.cancel();
    return { status: response.status, finalUrl: response.url, error: "" };
  } catch (error) {
    const message = error instanceof Error ? error.name === "AbortError" ? "timeout" : error.message : "fetch failed";
    return { status: 0, finalUrl: "", error: message };
  } finally {
    clearTimeout(timer);
  }
}

async function probeWithRetry(url) {
  let last = await probe(url);
  for (let attempt = 1; attempt <= 2 && (last.status === 429 || last.status === 503 || last.status === 0); attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
    last = await probe(url);
  }
  return last;
}

const results = new Array(rows.length);
let cursor = 0;

async function worker() {
  while (cursor < rows.length) {
    const current = cursor;
    cursor += 1;
    const row = rows[current];
    if (typeof row.url !== "string" || !row.url.startsWith("https://")) {
      results[current] = { ...row, status: 0, finalUrl: "", error: "missing https URL", ok: false };
      continue;
    }
    const probed = await probeWithRetry(row.url);
    const ok = probed.status >= 200 && probed.status < 300;
    results[current] = { ...row, ...probed, ok };
    const mark = ok ? "ok " : "FAIL";
    console.log(`${mark} ${row.id} ${probed.status || probed.error} ${row.url}`);
  }
}

await Promise.all(Array.from({ length: Math.max(1, concurrency) }, () => worker()));

const failed = results.filter((row) => !row.ok);
console.log(`\n${results.length - failed.length}/${results.length} sources responded with HTTP 2xx.`);
if (failed.length > 0) {
  console.log("\nFailed:");
  for (const row of failed) {
    console.log(`- ${row.id}\t${row.status || row.error}\t${row.url}`);
  }
  process.exit(1);
}

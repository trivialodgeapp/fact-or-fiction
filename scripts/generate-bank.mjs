#!/usr/bin/env node
/**
 * REFERENCE ONLY. The shipped game does not call this script.
 *
 * Shows how data/facts.json could be regenerated with the xAI Responses API:
 * web search, a strict JSON schema, and your own key. Playing the game and
 * calling /mcp never uses this path, so the live demo costs $0 in model fees.
 *
 * Do not commit XAI_API_KEY. This script is not run in CI.
 *
 *   XAI_API_KEY=... node scripts/generate-bank.mjs --topic "volcanoes" --yes
 *
 * Recheck https://docs.x.ai/docs/guides/structured-outputs and the web-search
 * guide before you spend money. Prices change. This file was aligned with the
 * public docs on 6 December 2026 and was not executed in this repository.
 */
import { readFileSync, writeFileSync } from "node:fs";

const args = new Set(process.argv.slice(2));
function option(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? undefined : process.argv[index + 1];
}

const help = !args.has("--yes");
if (help || args.has("--help")) {
  console.log(`Usage:
  XAI_API_KEY=... node scripts/generate-bank.mjs --topic "volcanoes" --yes

Options:
  --topic     Topic string sent to the model (required)
  --model     Defaults to grok-4.3 (cheaper). Override with MODEL or --model.
  --write     Merge a validated round into data/facts.json
  --id        Id to use with --write, such as space-099
  --yes       Required. Confirms you accept the API cost.

The key is read from the environment only. Nothing is sent without --yes.`);
  process.exit(help && !args.has("--help") ? 1 : 0);
}

const topic = option("--topic");
if (!topic || topic.length > 80) {
  console.error("Pass --topic with 1–80 characters.");
  process.exit(1);
}

const apiKey = process.env.XAI_API_KEY;
if (!apiKey) {
  console.error("Set XAI_API_KEY in the environment. Do not commit it.");
  process.exit(1);
}

const model = option("--model") || process.env.MODEL || "grok-4.3";

const schema = {
  type: "object",
  additionalProperties: false,
  properties: {
    topic: { type: "string" },
    difficulty: { type: "string", enum: ["easy", "medium", "hard"] },
    true_fact: {
      type: "object",
      additionalProperties: false,
      properties: {
        text: { type: "string" },
        source_url: { type: "string" },
        source_title: { type: "string" },
      },
      required: ["text", "source_url", "source_title"],
    },
    fake_fact: {
      type: "object",
      additionalProperties: false,
      properties: {
        text: { type: "string" },
        why_fake: { type: "string" },
      },
      required: ["text", "why_fake"],
    },
  },
  required: ["topic", "difficulty", "true_fact", "fake_fact"],
};

const body = {
  model,
  input: [
    {
      role: "system",
      content:
        "You write one round for a game called Fact or Fiction. Research a real, specific, well-established fact with the web_search tool. The true fact must be supported by a reputable https page you actually found (encyclopedia, scientific institution, government, museum, or established reference). Copy that page URL. Then invent one plausible false statement in a similar length and tone, plus one or two sentences explaining why it is false. Do not write medical advice, legal advice, or anything sexual involving minors. No inline citation markers in the statement text.",
    },
    { role: "user", content: `Topic: ${topic}` },
  ],
  tools: [{ type: "web_search" }],
  max_turns: 2,
  include: ["no_inline_citations"],
  text: {
    format: {
      type: "json_schema",
      name: "fact_or_fiction_round",
      strict: true,
      schema,
    },
  },
};

console.error(`Calling the xAI Responses API with ${model}. This can cost money.`);

const response = await fetch("https://api.x.ai/v1/responses", {
  method: "POST",
  headers: {
    "content-type": "application/json",
    authorization: `Bearer ${apiKey}`,
  },
  body: JSON.stringify(body),
});

const payload = await response.json();
if (!response.ok) {
  console.error(`xAI request failed with HTTP ${response.status}.`);
  console.error(JSON.stringify(payload?.error ?? { message: "request failed" }, null, 2).slice(0, 2000));
  process.exit(1);
}

const text = extractText(payload);
if (!text) {
  console.error("No output text found. Top-level keys:", Object.keys(payload));
  process.exit(1);
}

const round = JSON.parse(text);
console.log(JSON.stringify(round, null, 2));

if (args.has("--write")) {
  const id = option("--id");
  if (!id || !/^[a-z0-9]+-\d{3}$/.test(id)) {
    console.error("Pass --id like space-099 when using --write.");
    process.exit(1);
  }
  const file = new URL("../data/facts.json", import.meta.url);
  const bank = JSON.parse(readFileSync(file, "utf8"));
  const slug = id.replace(/-\d{3}$/, "");
  bank.push({
    id,
    topic: round.topic,
    topic_slug: slug,
    difficulty: round.difficulty,
    true_fact: round.true_fact,
    fake_fact: round.fake_fact,
  });
  writeFileSync(file, `${JSON.stringify(bank, null, 2)}\n`);
  console.error(`Appended ${id}. Run npm run validate and npm run verify-sources before you commit.`);
}

function extractText(payload) {
  if (typeof payload.output_text === "string") return payload.output_text;
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    const content = Array.isArray(item.content) ? item.content : [];
    for (const part of content) {
      if (typeof part.text === "string" && part.text.trim().startsWith("{")) return part.text;
    }
  }
  return "";
}

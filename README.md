# Fact or Fiction

A single-player game: two statements appear, one is a real fact and one is a convincing fake, you guess which is true, and the reveal shows a source plus why the fake is wrong.

**[Play it live](https://factorfiction.trivialodge.app)**
· [MCP endpoint](https://factorfiction.trivialodge.app/mcp)
· **[Source](https://github.com/trivialodgeapp/fact-or-fiction)**

The game is live on Cloudflare’s free plan at $0. The earlier [workers.dev](https://fact-or-fiction.trivialodge.workers.dev) address still works.

![The live Fact or Fiction game loads two statements, a guess is chosen, and the reveal shows the source.](docs/demo.gif)

Built with [Grok](https://grok.com) and [Cloudflare Workers](https://developers.cloudflare.com/workers/). Not affiliated with xAI.

by trivialodgeapp

---

## What you do

1. Pick a topic, or leave it on Random.
2. Two statements appear, in an order that changes from round to round.
3. Tap the one you think is real.
4. See the source for the true fact, and a short explanation of why the other is fake.
5. Keep a streak. Your best streak stays in this browser. Share a result card on X if you want.

The true facts were written ahead of time and linked to public pages. That check can still be wrong. Open the source if you want to be sure.

---

## How it works

```
Browser
  →  Cloudflare Worker
       • static pages, plus /api and /mcp
       • question bank bundled with the Worker
       • no API key, no database, no account
       • optional per-IP speed bump (Workers Rate Limiting)
```

Nothing in the running game calls a model. A round is dealt from `data/facts.json`. The answer is not in the round response. After you guess, `/api/guess` returns the source and the explanation. Streaks live in `localStorage`.

The bank is in this public repository, so a determined reader can look up answers. The page itself does not show them early.

---

## Built with Grok

Grok wrote this question bank during development: 340 rounds across 20 topics, each with a true statement, a source URL, a plausible fake, and a one- or two-sentence explanation. The facts favor well-established claims (science, history, geography, animals, space, food, sports, the human body, language, and more).

Each round links to a public source. A sample of rounds was compared with the cited page, and a few wordings were tightened to match what the page actually says. That check can still be wrong, and the game does not re-check sources on each play.

`scripts/generate-bank.mjs` shows how you could regenerate rounds with the xAI Responses API, including web search and a JSON schema. You supply `XAI_API_KEY` yourself. The script is not run in CI, and the key is never committed. The shipped Worker does not call it.

Playing a round costs $0 in model fees. Hosting is meant for the Cloudflare Workers free tier. As of the pricing page checked on 6 December 2026, that tier includes 100,000 requests a day. The Workers pricing page does not list a separate charge for the Rate Limiting binding. If a future account rejects that binding, delete the `ratelimits` block in `wrangler.jsonc`. The Worker fails open and the game still runs.

---

## Stack

- Cloudflare Workers, with static assets served by the same Worker
- TypeScript and [Hono](https://hono.dev) for `/api`
- A remote MCP server at `/mcp` (Streamable HTTP), reading the same bank
- A Workers Rate Limiting binding as a free per-IP speed bump (120 requests per 60 seconds, per location, approximate)

There is no KV namespace, no Durable Object, and no secret.

---

## Local development

You need Node.js 20 or newer.

```bash
git clone https://github.com/trivialodgeapp/fact-or-fiction
cd fact-or-fiction
npm install
npm test
npm run validate
npx wrangler dev
```

Open the URL Wrangler prints, usually <http://127.0.0.1:8787>.

`npm run verify-sources` fetches every source URL. It is not part of CI, because publishers sometimes rate-limit datacenter traffic. It does not call xAI.

---

## Deploy

This copy is already live at [https://factorfiction.trivialodge.app](https://factorfiction.trivialodge.app), on Cloudflare’s free plan, at $0. The earlier [https://fact-or-fiction.trivialodge.workers.dev](https://fact-or-fiction.trivialodge.workers.dev) address still works. A quick check is `GET /api/health`, which should return `"ok": true`.

To run your own copy, deploy from your Cloudflare account:

```bash
npx wrangler login
npx wrangler deploy
```

The first deploy on a new account may ask you to register a `workers.dev` subdomain. No secrets and no KV namespace are required.

`namespace_id` on the rate limiter is account-wide. `74001` is arbitrary. Change it if another Worker in the same account already uses that id, or the counters will be shared.

---

## HTTP API

### `GET /api/health`

A quick check that the Worker is up. Open `/api/health` in a browser, or `curl` it.

```json
{ "ok": true, "mode": "static-bank", "rounds": 340, "topics": 20 }
```

### `GET /api/topics`

```json
{ "topics": [{ "slug": "space", "label": "Space", "count": 17 }] }
```

### `POST /api/round`

```json
{ "topic": "space", "exclude": ["space-001"] }
```

`topic` may be a slug, a label, `"random"`, or omitted. `exclude` is an optional list of recent ids so the same round is less likely to repeat.

```json
{
  "round_id": "space-004",
  "seed": "…",
  "topic": "Space",
  "topic_slug": "space",
  "difficulty": "easy",
  "statements": [
    { "id": "a", "text": "…" },
    { "id": "b", "text": "…" }
  ]
}
```

### `POST /api/guess`

```json
{ "round_id": "space-004", "seed": "…", "choice_id": "a" }
```

```json
{
  "correct": true,
  "true_text": "…",
  "fake_text": "…",
  "source_url": "https://…",
  "source_title": "…",
  "why_fake": "…",
  "true_statement_id": "a"
}
```

Errors: `400` for a bad topic or body, `404` for an unknown round, `429` if the rate limit trips.

Streaks are stored in the browser, not on the server.

---

## MCP connector

The same Worker serves a remote MCP server at:

`https://factorfiction.trivialodge.app/mcp`

The earlier `https://fact-or-fiction.trivialodge.workers.dev/mcp` address still works.

Grok can attach it as a Remote MCP tool on the **Responses API**. The transport is Streaming HTTP. Checked against [Remote MCP tools](https://docs.grok.com/developers/tools/remote-mcp) on 6 December 2026:

- Supported on the xAI SDK, the Responses API, the Vercel AI SDK (`xai.tools.mcpServer()`), and Speech-to-Speech.
- Required fields are `server_url` and `server_label`. Optional fields include `server_description`, `allowed_tools` (SDK: `allowed_tool_names`), `authorization`, and `headers`.
- `require_approval` and `connector_id` are not supported.
- The docs’ examples use `grok-4.7` on `POST https://api.x.ai/v1/responses`. Remote MCP is not shown as a Chat Completions feature.
- This server does not require a bearer token. The data is the public bank. Invoking the tool is not an xAI tool-call charge by itself. Grok still uses tokens when it decides to call.

### Tools

| Tool | Arguments | What it returns |
| --- | --- | --- |
| `get_fact_or_fiction` | `topic` (optional), `count` (1–5, default 1), `reveal` (optional boolean, default false) | Rounds. The answer and source are omitted unless `reveal` is true. |
| `list_topics` | none | Topic labels, slugs, and counts. |
| `reveal_answer` | `round_id` | The true fact, source, fake, and explanation. |

There is no live `check_claim` tool.

### Example: attach it to Grok

```bash
curl https://api.x.ai/v1/responses \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $XAI_API_KEY" \
  -d '{
    "model": "grok-4.7",
    "input": "Give me one fact-or-fiction round about space, then reveal the answer.",
    "tools": [{
      "type": "mcp",
      "server_url": "https://factorfiction.trivialodge.app/mcp",
      "server_label": "fact-or-fiction",
      "server_description": "Deal sourced fact-or-fiction rounds from a fixed question bank.",
      "allowed_tools": ["get_fact_or_fiction", "list_topics", "reveal_answer"]
    }]
  }'
```

More clients, including the xAI SDK, the Vercel AI SDK, a direct `curl` of `/mcp`, and MCP Inspector: [`examples/mcp-client.md`](examples/mcp-client.md).

Inspector, while `npx wrangler dev` is running:

```bash
npx @modelcontextprotocol/inspector@latest
```

Use transport **Streamable HTTP** and URL `http://127.0.0.1:8787/mcp`. No token.

---

## Contributing

Add a round to `data/facts.json`:

- Give it a new id like `space-018`.
- Keep the true statement accurate, in your own words, and between 40 and 280 characters.
- Point `source_url` at an `https` page that actually supports the sentence. Encyclopedia, museum, government, and scientific pages are the right kind of source.
- Write a fake of similar length and tone, plus one or two sentences on why it is wrong.
- Do not commit API keys, `.dev.vars`, or `.env` files.

Then run:

```bash
npm run validate
npm test
npm run verify-sources
```

`npm run generate-bank` is optional and spends money if you pass `--yes` and `XAI_API_KEY`. Review anything it prints before you add it to the bank.

---

## Trademarks, sources, and takedowns

**Trademarks.** "TriviaLodge" and "trivialodgeapp" are names used by TriviaLodge LLC. The MIT license covers this code. It does not grant rights to those names or to "Fact or Fiction" branding. If you publish a fork, please give it a different name and don't imply it's ours.

**Sources.** Each true statement is written in our own words and links to a Wikipedia article. Wikipedia text is © its contributors under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/); none is copied here.

**Privacy.** No accounts, cookies, or analytics. Your streak stays in your browser. Cloudflare processes request data, including IP addresses, to serve and protect the site and keeps short-lived logs.

**Errors and takedowns.** Errors, corrections, or takedown requests: open a [GitHub issue](https://github.com/trivialodgeapp/fact-or-fiction/issues) or email [trivialodgeapp@gmail.com](mailto:trivialodgeapp@gmail.com).

---

## License

[MIT](LICENSE)

© 2026 Tyler Williams

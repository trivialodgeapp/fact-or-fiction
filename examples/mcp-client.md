# Connect a client to the Fact or Fiction MCP server

The Worker serves a remote MCP endpoint at `/mcp` over Streamable HTTP. It reads the same checked-in question bank as the game. It does not call the xAI API, so the tools themselves do not spend model credits. Grok still uses tokens on *its* side when it decides to call a tool.

Checked against the [Remote MCP tools](https://docs.grok.com/developers/tools/remote-mcp) page on 6 December 2026:

- Supported on the xAI SDK, the Responses API (`POST https://api.x.ai/v1/responses`), the Vercel AI SDK (`xai.tools.mcpServer()`), and Speech-to-Speech.
- The server URL must be Streaming HTTP or SSE. `/mcp` is Streaming HTTP (JSON-RPC `POST`; a standalone SSE stream is not offered).
- Required fields: `server_url`, `server_label`.
- Optional: `server_description`, `allowed_tools` (xAI SDK: `allowed_tool_names`), `authorization`, `headers` (xAI SDK: `extra_headers`).
- `require_approval` and `connector_id` from OpenAI’s Responses API are not supported.
- Remote MCP is documented on the Responses API, not as a Chat Completions example.

This server does not require a bearer token. The bank is public static data. A free Workers Rate Limiting binding caps each IP at about 120 requests a minute per location.

The live server is `https://factorfiction.trivialodge.app` (MCP: `https://factorfiction.trivialodge.app/mcp`). The earlier `https://fact-or-fiction.trivialodge.workers.dev` address still works. If you deploy your own copy, replace the URL with yours. Locally, use the URL `wrangler dev` prints, usually `http://127.0.0.1:8787`.

## Tools

| Tool | Arguments | Returns |
| --- | --- | --- |
| `get_fact_or_fiction` | `topic` (optional), `count` (1–5, default 1), `reveal` (optional boolean, default false) | Rounds. The answer and source are omitted unless `reveal` is true. |
| `list_topics` | none | Topic labels, slugs, and round counts. |
| `reveal_answer` | `round_id` | The true fact, source URL, fake fact, and why the fake is wrong. |

There is no `check_claim` tool. Claims are not sent to a live model.

## Responses API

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

The docs’ own example uses `grok-4.7`. Any current Responses model that supports remote MCP will do. You only need `XAI_API_KEY` for this call, on your machine, not in the Worker.

## xAI SDK

```python
import os
from xai_sdk import Client
from xai_sdk.chat import user
from xai_sdk.tools import mcp

client = Client(api_key=os.environ["XAI_API_KEY"])
chat = client.chat.create(
    model="grok-4.7",
    tools=[
        mcp(
            server_url="https://factorfiction.trivialodge.app/mcp",
            server_label="fact-or-fiction",
            server_description="Deal sourced fact-or-fiction rounds from a fixed question bank.",
            allowed_tool_names=["get_fact_or_fiction", "list_topics", "reveal_answer"],
        )
    ],
)
chat.append(user("List the topics, then deal one hidden round about oceans."))
for response, chunk in chat.stream():
    if chunk.content:
        print(chunk.content, end="", flush=True)
```

## Vercel AI SDK

```javascript
import { xai } from "@ai-sdk/xai";
import { generateText } from "ai";

const { text } = await generateText({
  model: xai("grok-4.7"),
  prompt: "Deal one fact-or-fiction round about animals and then reveal it.",
  tools: {
    factOrFiction: xai.tools.mcpServer({
      serverUrl: "https://factorfiction.trivialodge.app/mcp",
      serverLabel: "fact-or-fiction",
      serverDescription: "Deal sourced fact-or-fiction rounds from a fixed question bank.",
      allowedTools: ["get_fact_or_fiction", "list_topics", "reveal_answer"],
    }),
  },
});

console.log(text);
```

## Call the Worker directly

You do not need an xAI key to try the tools. This is the same JSON-RPC body an MCP client sends.

```bash
curl -s http://127.0.0.1:8787/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "get_fact_or_fiction",
      "arguments": { "topic": "space", "count": 1, "reveal": false }
    }
  }'
```

Pass `"reveal": true`, or call `reveal_answer` with the `round_id`, when you want the source.

## MCP Inspector

With the Worker running (`npm run dev`):

```bash
npx @modelcontextprotocol/inspector@latest
```

Choose **Streamable HTTP** and set the URL to `http://127.0.0.1:8787/mcp`. Leave the bearer token empty. You should see `get_fact_or_fiction`, `list_topics`, and `reveal_answer`.

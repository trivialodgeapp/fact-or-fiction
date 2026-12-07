import { describe, expect, it } from "vitest";
import { getRound } from "../src/bank";
import { handleMcp } from "../src/mcp";

const rng = () => 0.25;

async function rpc(method: string, params?: unknown, id: number | null = 1) {
  const body: Record<string, unknown> = { jsonrpc: "2.0", method };
  if (id !== null) body.id = id;
  if (params !== undefined) body.params = params;
  const response = await handleMcp(
    new Request("http://game.test/mcp", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
      body: JSON.stringify(body),
    }),
    rng,
  );
  const text = await response.text();
  return { status: response.status, json: text ? JSON.parse(text) : null, text };
}

function toolPayload(response: { json: { result: { content: { text: string }[] } } }) {
  return JSON.parse(response.json.result.content[0].text);
}

describe("MCP server", () => {
  it("initializes and lists three tools", async () => {
    const init = await rpc("initialize", {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "test", version: "0" },
    });
    expect(init.status).toBe(200);
    expect(init.json.result.protocolVersion).toBe("2025-03-26");
    expect(init.json.result.serverInfo.name).toBe("fact-or-fiction");

    const note = await handleMcp(
      new Request("http://game.test/mcp", {
        method: "POST",
        body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }),
      }),
    );
    expect(note.status).toBe(202);

    const tools = await rpc("tools/list");
    const names = tools.json.result.tools.map((tool: { name: string }) => tool.name);
    expect(names).toEqual(["get_fact_or_fiction", "list_topics", "reveal_answer"]);
  });

  it("hides the answer unless reveal is set, then reveal_answer shows the source", async () => {
    const hidden = await rpc("tools/call", {
      name: "get_fact_or_fiction",
      arguments: { topic: "animals", count: 2, reveal: false },
    });
    expect(hidden.json.error).toBeUndefined();
    const hiddenBody = toolPayload(hidden);
    expect(hiddenBody.rounds).toHaveLength(2);
    for (const item of hiddenBody.rounds) {
      expect(item.note).toBe(
        "One statement is true and one is false. Don't present either as fact until you call reveal_answer.",
      );
      expect(item).not.toHaveProperty("true_fact");
    }
    const serialized = JSON.stringify(hiddenBody);
    expect(serialized).not.toContain("source_url");
    expect(serialized).not.toContain("why_fake");

    const roundId = hiddenBody.rounds[0].round_id as string;
    const bankRound = getRound(roundId);
    expect(bankRound).toBeDefined();

    const revealed = await rpc("tools/call", {
      name: "reveal_answer",
      arguments: { round_id: roundId },
    });
    const answer = toolPayload(revealed);
    expect(answer.true_fact.source_url).toBe(bankRound?.true_fact.source_url);
    expect(answer.fake_fact.why_fake).toBe(bankRound?.fake_fact.why_fake);
  });

  it("can return the answer inside get_fact_or_fiction when reveal is true", async () => {
    const response = await rpc("tools/call", {
      name: "get_fact_or_fiction",
      arguments: { topic: "random", count: 1, reveal: true },
    });
    const body = toolPayload(response);
    expect(body.rounds[0].true_fact.source_url).toMatch(/^https:\/\//);
    expect(["a", "b"]).toContain(body.rounds[0].true_statement_id);
  });

  it("lists topics and rejects a count above 5", async () => {
    const topics = await rpc("tools/call", { name: "list_topics", arguments: {} });
    const body = toolPayload(topics);
    expect(body.topics.length).toBeGreaterThanOrEqual(10);

    const tooMany = await rpc("tools/call", {
      name: "get_fact_or_fiction",
      arguments: { count: 6 },
    });
    expect(tooMany.json.error.code).toBe(-32602);
  });

  it("answers GET with 405 because the transport is POST JSON-RPC", async () => {
    const response = await handleMcp(new Request("http://game.test/mcp", { method: "GET" }));
    expect(response.status).toBe(405);
  });
});

import { listTopics, roundsForTopic, resolveTopic, getRound } from "./bank";
import { dealRound, sample, type Rng } from "./game";
import type { Round } from "./types";

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const DEFAULT_PROTOCOL = "2025-03-26";
const MAX_COUNT = 5;

type JsonRpcId = string | number | null;

type ToolDef = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

const TOOLS: ToolDef[] = [
  {
    name: "get_fact_or_fiction",
    description:
      "Deal fact-or-fiction rounds from the checked-in bank. Each round has two statements. The answer, source, and explanation are omitted unless reveal is true. Pass the round_id to reveal_answer.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        topic: {
          type: "string",
          description:
            'Topic slug or label, such as "space" or "Space". Omit, or pass "random", to draw from the whole bank.',
        },
        count: {
          type: "integer",
          minimum: 1,
          maximum: MAX_COUNT,
          description: "How many rounds to return. Defaults to 1. Maximum 5.",
        },
        reveal: {
          type: "boolean",
          description:
            "When true, include which statement is true, the source URL, and why the fake is wrong. Defaults to false.",
        },
      },
    },
  },
  {
    name: "list_topics",
    description: "List every topic in the question bank and how many rounds it has.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {},
    },
  },
  {
    name: "reveal_answer",
    description: "Reveal the true fact, source, fake fact, and explanation for a round id.",
    inputSchema: {
      type: "object",
      additionalProperties: false,
      properties: {
        round_id: {
          type: "string",
          description: 'Round id from get_fact_or_fiction, such as "space-001".',
        },
      },
      required: ["round_id"],
    },
  },
];

function corsHeaders(): Headers {
  return new Headers({
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "POST, GET, DELETE, OPTIONS",
    "access-control-allow-headers": "content-type, accept, mcp-session-id, mcp-protocol-version, last-event-id, authorization",
    "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
    "cache-control": "no-store",
  });
}

function jsonRpc(id: JsonRpcId, result: unknown, status = 200): Response {
  const headers = corsHeaders();
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, result }), { status, headers });
}

function jsonRpcError(id: JsonRpcId, code: number, message: string, status = 200): Response {
  const headers = corsHeaders();
  headers.set("content-type", "application/json");
  return new Response(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }), { status, headers });
}

function toolText(payload: unknown, isError = false): { content: { type: "text"; text: string }[]; isError: boolean } {
  return {
    content: [{ type: "text", text: JSON.stringify(payload, null, 2) }],
    isError,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readCount(value: unknown): number | { error: string } {
  if (value === undefined) return 1;
  if (typeof value !== "number" || !Number.isInteger(value)) {
    return { error: "count must be an integer from 1 to 5." };
  }
  if (value < 1 || value > MAX_COUNT) return { error: "count must be from 1 to 5." };
  return value;
}

function hiddenRound(round: Round, rng: Rng) {
  const dealt = dealRound(round, randomSeedFrom(rng));
  return {
    round_id: dealt.round_id,
    topic: dealt.topic,
    topic_slug: dealt.topic_slug,
    difficulty: dealt.difficulty,
    statements: dealt.statements,
    note: "One statement is true and one is false. Don't present either as fact until you call reveal_answer.",
  };
}

function revealedRound(round: Round, rng: Rng) {
  const dealt = dealRound(round, randomSeedFrom(rng));
  const trueStatement = dealt.statements.find((statement) => statement.text === round.true_fact.text);
  return {
    round_id: round.id,
    topic: round.topic,
    topic_slug: round.topic_slug,
    difficulty: round.difficulty,
    statements: dealt.statements,
    true_statement_id: trueStatement?.id ?? "a",
    true_fact: round.true_fact,
    fake_fact: round.fake_fact,
  };
}

function randomSeedFrom(rng: Rng): string {
  // 16 hex chars. rng() is injectable so tests can still shuffle cards.
  let hex = "";
  for (let i = 0; i < 8; i++) {
    const byte = Math.min(255, Math.floor(rng() * 256));
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

function callTool(name: string, args: Record<string, unknown>, rng: Rng): { result?: unknown; error?: string } {
  if (name === "list_topics") {
    return { result: toolText({ topics: listTopics() }) };
  }

  if (name === "reveal_answer") {
    const roundId = args.round_id;
    if (typeof roundId !== "string" || roundId.trim().length === 0) {
      return { error: "round_id is required." };
    }
    const round = getRound(roundId.trim());
    if (!round) return { error: `Unknown round_id "${roundId}".` };
    return {
      result: toolText({
        round_id: round.id,
        topic: round.topic,
        topic_slug: round.topic_slug,
        difficulty: round.difficulty,
        true_fact: round.true_fact,
        fake_fact: round.fake_fact,
      }),
    };
  }

  if (name === "get_fact_or_fiction") {
    const count = readCount(args.count);
    if (typeof count !== "number") return { error: count.error };
    if (args.topic !== undefined && typeof args.topic !== "string") {
      return { error: "topic must be a string." };
    }
    if (args.reveal !== undefined && typeof args.reveal !== "boolean") {
      return { error: "reveal must be a boolean." };
    }
    const topic = typeof args.topic === "string" ? args.topic : undefined;
    if (topic && topic.length > 80) return { error: "topic must be 80 characters or fewer." };
    const resolved = resolveTopic(topic);
    if (!resolved.ok) return { error: `Unknown topic "${topic}". Call list_topics.` };
    const pool = roundsForTopic(resolved.slug);
    if (pool.length === 0) return { error: "No rounds are available." };
    const picked = sample(pool, count, rng);
    const reveal = args.reveal === true;
    const rounds = picked.map((round) => (reveal ? revealedRound(round, rng) : hiddenRound(round, rng)));
    return { result: toolText({ rounds }) };
  }

  return { error: `Unknown tool "${name}".` };
}

export async function handleMcp(request: Request, rng: Rng = Math.random): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders() });
  }
  if (request.method === "GET") {
    const headers = corsHeaders();
    headers.set("allow", "POST, DELETE, OPTIONS");
    headers.set("content-type", "application/json");
    return new Response(
      JSON.stringify({ error: "POST JSON-RPC messages to this endpoint. A standalone SSE stream is not offered." }),
      { status: 405, headers },
    );
  }
  if (request.method === "DELETE") {
    return new Response(null, { status: 200, headers: corsHeaders() });
  }
  if (request.method !== "POST") {
    const headers = corsHeaders();
    headers.set("allow", "POST, GET, DELETE, OPTIONS");
    return new Response(JSON.stringify({ error: "Method not allowed." }), { status: 405, headers });
  }

  const raw = await request.text();
  if (raw.length > 100_000) {
    return jsonRpcError(null, -32600, "Request is too large.", 400);
  }
  let message: unknown;
  try {
    message = JSON.parse(raw);
  } catch {
    return jsonRpcError(null, -32700, "Parse error.", 400);
  }
  if (Array.isArray(message)) {
    return jsonRpcError(null, -32600, "JSON-RPC batches are not supported.", 400);
  }
  if (!isRecord(message) || message.jsonrpc !== "2.0" || typeof message.method !== "string") {
    const id = isRecord(message) && (typeof message.id === "string" || typeof message.id === "number") ? message.id : null;
    return jsonRpcError(id, -32600, "Invalid request.");
  }

  const method = message.method;
  const hasId = typeof message.id === "string" || typeof message.id === "number";
  const id: JsonRpcId = hasId ? (message.id as string | number) : null;

  if (!hasId || method.startsWith("notifications/")) {
    return new Response(null, { status: 202, headers: corsHeaders() });
  }

  if (method === "initialize") {
    const params = isRecord(message.params) ? message.params : {};
    const requested = typeof params.protocolVersion === "string" ? params.protocolVersion : DEFAULT_PROTOCOL;
    const protocolVersion = PROTOCOL_VERSIONS.includes(requested) ? requested : DEFAULT_PROTOCOL;
    return jsonRpc(id, {
      protocolVersion,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "fact-or-fiction", version: "1.0.0" },
      instructions:
        "Fact or Fiction serves a fixed bank of sourced rounds. get_fact_or_fiction hides the answer unless reveal is true. reveal_answer returns the source and why the fake is wrong. list_topics lists topics. Nothing here calls a live model.",
    });
  }

  if (method === "ping") return jsonRpc(id, {});

  if (method === "tools/list") {
    return jsonRpc(id, { tools: TOOLS });
  }

  if (method === "tools/call") {
    const params = isRecord(message.params) ? message.params : {};
    const name = params.name;
    if (typeof name !== "string") return jsonRpcError(id, -32602, "tools/call requires a tool name.");
    const args = params.arguments === undefined ? {} : params.arguments;
    if (!isRecord(args)) return jsonRpcError(id, -32602, "Tool arguments must be an object.");
    const outcome = callTool(name, args, rng);
    if (outcome.error) return jsonRpcError(id, -32602, outcome.error);
    return jsonRpc(id, outcome.result);
  }

  return jsonRpcError(id, -32601, `Method not found: ${method}`);
}


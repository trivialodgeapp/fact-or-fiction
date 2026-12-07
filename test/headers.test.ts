import { describe, expect, it } from "vitest";
import { CONTENT_SECURITY_POLICY } from "../src/headers";
import worker from "../src/index";

const env = {} as Env;
const ctx = {
  waitUntil() {},
  passThroughOnException() {},
  props: {},
} as unknown as ExecutionContext;

function expectSecurityHeaders(response: Response) {
  expect(response.headers.get("content-security-policy")).toBe(CONTENT_SECURITY_POLICY);
  expect(response.headers.get("x-frame-options")).toBe("DENY");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
}

describe("security headers on Worker responses", () => {
  it("adds headers to API responses without changing the body", async () => {
    const response = await worker.fetch(new Request("http://game.test/api/health"), env, ctx);
    expect(response.status).toBe(200);
    expectSecurityHeaders(response);
    const body = (await response.json()) as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it("adds headers to MCP responses and keeps CORS", async () => {
    const response = await worker.fetch(
      new Request("http://game.test/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://client.example" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      }),
      env,
      ctx,
    );
    expect(response.status).toBe(200);
    expectSecurityHeaders(response);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
    const body = (await response.json()) as { result: { tools: { name: string }[] } };
    expect(body.result.tools.map((tool) => tool.name)).toEqual([
      "get_fact_or_fiction",
      "list_topics",
      "reveal_answer",
    ]);
  });

  it("keeps CORS on MCP preflight", async () => {
    const response = await worker.fetch(
      new Request("http://game.test/mcp", {
        method: "OPTIONS",
        headers: {
          origin: "https://client.example",
          "access-control-request-method": "POST",
        },
      }),
      env,
      ctx,
    );
    expect(response.status).toBe(204);
    expectSecurityHeaders(response);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });
});

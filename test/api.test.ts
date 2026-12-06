import { describe, expect, it } from "vitest";
import app from "../src/app";

describe("HTTP API", () => {
  it("reports a static bank on the health route", async () => {
    const response = await app.request("http://game.test/api/health");
    expect(response.status).toBe(200);
    const body = (await response.json()) as { ok: boolean; mode: string; rounds: number };
    expect(body.ok).toBe(true);
    expect(body.mode).toBe("static-bank");
    expect(body.rounds).toBeGreaterThanOrEqual(300);
  });

  it("deals two statements and withholds the source until the guess", async () => {
    const dealt = await app.request("http://game.test/api/round", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic: "space" }),
    });
    expect(dealt.status).toBe(200);
    const round = (await dealt.json()) as {
      topic: string;
      round_id: string;
      seed: string;
      statements: { text: string }[];
    };
    expect(round.topic).toBe("Space");
    expect(round.statements).toHaveLength(2);
    expect(JSON.stringify(round)).not.toContain("source_url");
    expect(JSON.stringify(round)).not.toContain("why_fake");

    const guess = await app.request("http://game.test/api/guess", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ round_id: round.round_id, seed: round.seed, choice_id: "a" }),
    });
    expect(guess.status).toBe(200);
    const reveal = (await guess.json()) as {
      correct: boolean;
      source_url: string;
      why_fake: string;
      true_text: string;
      fake_text: string;
    };
    expect(typeof reveal.correct).toBe("boolean");
    expect(reveal.source_url).toMatch(/^https:\/\//);
    expect(reveal.why_fake.length).toBeGreaterThan(20);
    expect([reveal.true_text, reveal.fake_text].sort()).toEqual(round.statements.map((item: { text: string }) => item.text).sort());
  });

  it("returns 400 for an unknown topic", async () => {
    const response = await app.request("http://game.test/api/round", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topic: "underwater basket weaving" }),
    });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: string };
    expect(body.error).toMatch(/Unknown topic/);
  });
});

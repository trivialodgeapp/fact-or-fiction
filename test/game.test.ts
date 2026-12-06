import { describe, expect, it } from "vitest";
import { getRound, listTopics } from "../src/bank";
import { dealRound, gradeGuess, pickRound, trueOnSideA } from "../src/game";

describe("dealing and grading", () => {
  it("puts the true statement on side A exactly when the seed says so", () => {
    const round = getRound("space-001");
    expect(round).toBeDefined();
    if (!round) return;
    const seed = "0123456789abcdef";
    const dealt = dealRound(round, seed);
    const trueIsA = dealt.statements[0].text === round.true_fact.text;
    expect(trueIsA).toBe(trueOnSideA(round.id, seed));
    expect(dealt.statements.map((statement) => statement.id)).toEqual(["a", "b"]);
    const texts = dealt.statements.map((statement) => statement.text).sort();
    expect(texts).toEqual([round.fake_fact.text, round.true_fact.text].sort());
  });

  it("uses the same side for the same seed and can land on either side", () => {
    const sides = new Set<boolean>();
    for (let i = 0; i < 40; i++) sides.add(trueOnSideA("space-001", `seed-${i}`));
    expect(sides.size).toBe(2);
    expect(trueOnSideA("space-001", "seed-1")).toBe(trueOnSideA("space-001", "seed-1"));
  });

  it("grades the card the seed assigned", () => {
    const round = getRound("history-001");
    expect(round).toBeDefined();
    if (!round) return;
    const seed = "abcdef0123456789";
    const trueId = trueOnSideA(round.id, seed) ? "a" : "b";
    const right = gradeGuess(round.id, seed, trueId);
    const wrong = gradeGuess(round.id, seed, trueId === "a" ? "b" : "a");
    expect(right.correct).toBe(true);
    expect(wrong.correct).toBe(false);
    expect(right.source_url).toBe(round.true_fact.source_url);
    expect(right.why_fake).toBe(round.fake_fact.why_fake);
    expect(right.true_statement_id).toBe(trueId);
  });

  it("rejects an unknown topic, a bad choice, and a missing round", () => {
    expect(() => pickRound({ topic: "not-a-topic" })).toThrow(/Unknown topic/);
    expect(() => gradeGuess("space-001", "abcdef0123456789", "c")).toThrow(/Choose statement/);
    expect(() => gradeGuess("nope-999", "abcdef0123456789", "a")).toThrow(/not in the bank/);
  });

  it("can avoid recently seen rounds and still deal one", () => {
    const topics = listTopics();
    expect(topics.length).toBeGreaterThanOrEqual(10);
    const space = getRound("space-001");
    expect(space).toBeDefined();
    const seen = new Set<string>();
    const rng = () => 0;
    for (let i = 0; i < 5; i++) {
      const round = pickRound({ topic: "space", exclude: [...seen], rng });
      expect(seen.has(round.id)).toBe(false);
      seen.add(round.id);
    }
  });

  it("treats a blank topic as random", () => {
    const round = pickRound({ topic: "  ", rng: () => 0.1 });
    expect(round.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/);
  });
});

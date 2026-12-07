import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateBank } from "../src/validate";

const bank: unknown = JSON.parse(readFileSync(new URL("../data/facts.json", import.meta.url), "utf8"));

describe("question bank", () => {
  it("matches the schema, uses unique ids, and has no duplicate statements", () => {
    const result = validateBank(bank);
    expect(result.errors).toEqual([]);
    expect(result.ok).toBe(true);
    expect(result.rounds).toBeGreaterThanOrEqual(300);
    expect(result.topics).toBeGreaterThanOrEqual(10);
  });

  it("rejects duplicate ids and duplicate statement text", () => {
    const result = validateBank([
      sample("space-001", "The Moon's average distance from Earth is about 384,400 kilometers."),
      sample("space-001", "Saturn would float in water because its density is lower than water."),
    ]);
    expect(result.ok).toBe(false);
    expect(result.errors.some((error) => error.includes("Duplicate id"))).toBe(true);
  });

  it("rejects a second copy of a statement even with a new id", () => {
    const text = "The Moon's average distance from Earth is about 384,400 kilometers.";
    const result = validateBank([
      sample("space-001", text),
      { ...sample("space-002", "Saturn's average density is lower than liquid water, about 0.69 grams per cubic centimeter."), fake_fact: { text, why_fake: "This repeats a true statement from another round, so it is not a distinct fake." } },
    ]);
    expect(result.errors.some((error) => error.startsWith("Duplicate statement"))).toBe(true);
  });

  it("does not ship the answer bank as a static asset", () => {
    const files = readdirSync(new URL("../public", import.meta.url));
    expect(files.join(" ").toLowerCase()).not.toContain("facts");
  });
});

function sample(id: string, text: string) {
  return {
    id,
    topic: "Space",
    topic_slug: "space",
    difficulty: "easy",
    true_fact: {
      text,
      source_url: "https://en.wikipedia.org/wiki/Moon",
      source_title: "Moon — Wikipedia",
    },
    fake_fact: {
      text: "The Moon orbits Earth at an average distance of about 38,400 kilometers, inside many satellite paths.",
      why_fake: "The average distance is about 384,400 kilometers, roughly ten times farther than that figure.",
    },
  };
}

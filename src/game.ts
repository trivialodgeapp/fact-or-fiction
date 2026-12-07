import { getRound, resolveTopic, roundsForTopic } from "./bank";
import type { DealtRound, Reveal, Round, Statement } from "./types";

export class GameError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GameError";
  }
}

export type Rng = () => number;

/** FNV-1a, 32-bit. Used only to place the true statement on side A or B. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * Which card is true for this deal.
 * The bank is public, so this is not a secret. It keeps the answer out of the
 * round response the page renders before the guess.
 */
export function trueOnSideA(roundId: string, seed: string): boolean {
  return (fnv1a(`${roundId}\n${seed}`) & 1) === 1;
}

export function randomSeed(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function defaultRng(): number {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  return bytes[0]! / 2 ** 32;
}

export function sample<T>(items: readonly T[], count: number, rng: Rng): T[] {
  const copy = items.slice();
  const take = Math.min(Math.max(count, 0), copy.length);
  for (let i = 0; i < take; i++) {
    const span = copy.length - i;
    const offset = Math.min(span - 1, Math.floor(rng() * span));
    const j = i + offset;
    const left = copy[i];
    const right = copy[j];
    if (left === undefined || right === undefined) break;
    copy[i] = right;
    copy[j] = left;
  }
  return copy.slice(0, take);
}

export function dealRound(round: Round, seed: string): DealtRound {
  const trueFirst = trueOnSideA(round.id, seed);
  const statements: [Statement, Statement] = trueFirst
    ? [
        { id: "a", text: round.true_fact.text },
        { id: "b", text: round.fake_fact.text },
      ]
    : [
        { id: "a", text: round.fake_fact.text },
        { id: "b", text: round.true_fact.text },
      ];
  return {
    round_id: round.id,
    seed,
    topic: round.topic,
    topic_slug: round.topic_slug,
    difficulty: round.difficulty,
    statements,
  };
}

export function pickRound(options: {
  topic?: string;
  exclude?: readonly string[];
  rng?: Rng;
}): Round {
  const rng = options.rng ?? defaultRng;
  const resolved = resolveTopic(options.topic);
  if (!resolved.ok) {
    throw new GameError("Unknown topic. Choose one from the list, or random.", 400);
  }
  const pool = roundsForTopic(resolved.slug);
  if (pool.length === 0) {
    throw new GameError("No rounds are available for that topic.", 404);
  }
  const exclude = new Set((options.exclude ?? []).filter((id) => typeof id === "string"));
  const fresh = pool.filter((round) => !exclude.has(round.id));
  const source = fresh.length > 0 ? fresh : pool;
  const picked = sample(source, 1, rng)[0];
  if (!picked) throw new GameError("No rounds are available.", 404);
  return picked;
}

export function gradeGuess(roundId: string, seed: string, choiceId: string): Reveal {
  if (!/^[0-9a-f]{8,32}$/.test(seed)) {
    throw new GameError("That round link is not valid. Deal a new one.", 400);
  }
  if (choiceId !== "a" && choiceId !== "b") {
    throw new GameError("Choose statement A or statement B.", 400);
  }
  const round = getRound(roundId);
  if (!round) throw new GameError("That round is not in the bank.", 404);
  const trueId = trueOnSideA(roundId, seed) ? "a" : "b";
  return {
    correct: choiceId === trueId,
    round_id: round.id,
    topic: round.topic,
    topic_slug: round.topic_slug,
    difficulty: round.difficulty,
    true_text: round.true_fact.text,
    fake_text: round.fake_fact.text,
    source_url: round.true_fact.source_url,
    source_title: round.true_fact.source_title,
    why_fake: round.fake_fact.why_fake,
    true_statement_id: trueId,
  };
}

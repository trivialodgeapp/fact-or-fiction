import rawRounds from "../data/facts.json";
import type { Round, TopicSummary } from "./types";

export const rounds = rawRounds as Round[];

const byId = new Map<string, Round>();
const bySlug = new Map<string, Round[]>();

for (const round of rounds) {
  byId.set(round.id, round);
  const list = bySlug.get(round.topic_slug);
  if (list) list.push(round);
  else bySlug.set(round.topic_slug, [round]);
}

const topics: TopicSummary[] = [...bySlug.entries()]
  .map(([slug, list]) => ({
    slug,
    label: list[0]?.topic ?? slug,
    count: list.length,
  }))
  .sort((a, b) => a.label.localeCompare(b.label));

const labelToSlug = new Map<string, string>();
for (const topic of topics) {
  labelToSlug.set(topic.label.toLowerCase(), topic.slug);
  labelToSlug.set(topic.slug, topic.slug);
}

export function getRound(id: string): Round | undefined {
  return byId.get(id);
}

export function listTopics(): TopicSummary[] {
  return topics.map((topic) => ({ ...topic }));
}

/** Match a slug, a display label, "random", or a blank value. */
export function resolveTopic(input: string | undefined): { ok: true; slug: string | null } | { ok: false } {
  if (input === undefined) return { ok: true, slug: null };
  const trimmed = input.trim();
  if (trimmed.length === 0 || trimmed.toLowerCase() === "random") return { ok: true, slug: null };
  const slug = labelToSlug.get(trimmed.toLowerCase());
  if (!slug) return { ok: false };
  return { ok: true, slug };
}

export function roundsForTopic(slug: string | null): Round[] {
  if (slug === null) return rounds;
  return bySlug.get(slug) ?? [];
}

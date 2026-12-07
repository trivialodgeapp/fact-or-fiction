import { DIFFICULTIES, type Round } from "./types";

const ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*-\d{3}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BLOCKED_HOSTS = new Set([
  "x.com",
  "twitter.com",
  "t.co",
  "bit.ly",
  "tinyurl.com",
  "goo.gl",
  "ow.ly",
]);

export type ValidationResult = {
  ok: boolean;
  errors: string[];
  rounds: number;
  topics: number;
};

function norm(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hostOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

/**
 * Schema, unique ids, and duplicate-statement checks for data/facts.json.
 * Source pages are not fetched here; scripts/verify-sources.mjs does that.
 */
export function validateBank(data: unknown): ValidationResult {
  const errors: string[] = [];
  if (!Array.isArray(data)) {
    return { ok: false, errors: ["Bank must be a JSON array."], rounds: 0, topics: 0 };
  }

  const ids = new Set<string>();
  const statements = new Set<string>();
  const topicLabels = new Map<string, string>();
  const difficulties = new Set<string>();

  data.forEach((entry, index) => {
    const where = `rounds[${index}]`;
    if (!isRecord(entry)) {
      errors.push(`${where} must be an object.`);
      return;
    }

    const id = entry.id;
    if (typeof id !== "string" || !ID_RE.test(id)) {
      errors.push(`${where}.id must look like "space-001".`);
    } else if (ids.has(id)) {
      errors.push(`Duplicate id ${id}.`);
    } else {
      ids.add(id);
    }

    const topic = entry.topic;
    const slug = entry.topic_slug;
    if (typeof topic !== "string" || topic.trim().length < 2 || topic.length > 40) {
      errors.push(`${where}.topic must be a 2–40 character label.`);
    }
    if (typeof slug !== "string" || !SLUG_RE.test(slug)) {
      errors.push(`${where}.topic_slug must be a lowercase slug.`);
    } else if (typeof topic === "string") {
      const previous = topicLabels.get(slug);
      if (previous && previous !== topic) {
        errors.push(`Topic slug ${slug} is labeled both "${previous}" and "${topic}".`);
      } else {
        topicLabels.set(slug, topic);
      }
    }

    const difficulty = entry.difficulty;
    if (typeof difficulty !== "string" || !DIFFICULTIES.includes(difficulty as Round["difficulty"])) {
      errors.push(`${where}.difficulty must be easy, medium, or hard.`);
    } else {
      difficulties.add(difficulty);
    }

    checkFactText(entry.true_fact, `${where}.true_fact`, errors, statements, true);
    checkFake(entry.fake_fact, `${where}.fake_fact`, errors, statements);
  });

  if (data.length < 300) {
    errors.push(`Bank has ${data.length} rounds; at least 300 are required.`);
  }
  if (topicLabels.size < 10) {
    errors.push(`Bank has ${topicLabels.size} topics; at least 10 are required.`);
  }
  for (const difficulty of DIFFICULTIES) {
    if (!difficulties.has(difficulty)) {
      errors.push(`Bank is missing difficulty "${difficulty}".`);
    }
  }

  const counts = new Map<string, number>();
  if (Array.isArray(data)) {
    for (const entry of data) {
      if (isRecord(entry) && typeof entry.topic_slug === "string") {
        counts.set(entry.topic_slug, (counts.get(entry.topic_slug) ?? 0) + 1);
      }
    }
  }
  for (const [slug, count] of counts) {
    if (count < 8) {
      errors.push(`Topic ${slug} has only ${count} rounds; at least 8 are required.`);
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    rounds: data.length,
    topics: topicLabels.size,
  };
}

function checkFactText(
  value: unknown,
  where: string,
  errors: string[],
  statements: Set<string>,
  withSource: boolean,
): void {
  if (!isRecord(value)) {
    errors.push(`${where} must be an object.`);
    return;
  }
  const text = value.text;
  if (typeof text !== "string" || text.length < 40 || text.length > 280) {
    errors.push(`${where}.text must be 40–280 characters.`);
  } else {
    const key = norm(text);
    if (statements.has(key)) {
      errors.push(`Duplicate statement: ${text.slice(0, 80)}`);
    } else {
      statements.add(key);
    }
  }

  if (!withSource) return;

  const url = value.source_url;
  if (typeof url !== "string") {
    errors.push(`${where}.source_url must be an https URL.`);
  } else {
    const host = hostOf(url);
    if (!host) {
      errors.push(`${where}.source_url must be an https URL with no password.`);
    } else if (BLOCKED_HOSTS.has(host) || host.endsWith(".twitter.com") || host.endsWith(".x.com")) {
      errors.push(`${where}.source_url uses a blocked host (${host}).`);
    }
  }

  const title = value.source_title;
  if (typeof title !== "string" || title.trim().length < 3 || title.length > 120) {
    errors.push(`${where}.source_title must be 3–120 characters.`);
  }
}

function checkFake(value: unknown, where: string, errors: string[], statements: Set<string>): void {
  if (!isRecord(value)) {
    errors.push(`${where} must be an object.`);
    return;
  }
  checkFactText(value, where, errors, statements, false);
  const why = value.why_fake;
  if (typeof why !== "string" || why.length < 40 || why.length > 400) {
    errors.push(`${where}.why_fake must be 40–400 characters.`);
    return;
  }
  const sentences = why
    .replace(/\b\d+\.\d+\b/g, "0")
    .split(/[.!?]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  if (sentences.length < 1 || sentences.length > 2) {
    errors.push(`${where}.why_fake must be one or two sentences.`);
  }
}

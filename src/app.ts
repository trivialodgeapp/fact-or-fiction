import { Hono } from "hono";
import { listTopics, rounds } from "./bank";
import { GameError, dealRound, gradeGuess, pickRound, randomSeed } from "./game";

const app = new Hono();

app.use("/api/*", async (c, next) => {
  c.header("cache-control", "no-store");
  await next();
});

app.onError((error, c) => {
  console.error(
    JSON.stringify({
      level: "error",
      event: "app_error",
      message: error.message,
    }),
  );
  return c.json({ error: "Something went wrong." }, 500);
});

app.notFound((c) => c.json({ error: "Not found." }, 404));

app.get("/api/health", (c) => {
  const topics = listTopics();
  return c.json({
    ok: true,
    mode: "static-bank",
    rounds: rounds.length,
    topics: topics.length,
  });
});

app.get("/api/topics", (c) => c.json({ topics: listTopics() }));

app.post("/api/round", async (c) => {
  try {
    const body = await readBody(c.req.raw);
    const topic = readTopic(body.topic);
    const exclude = readExclude(body.exclude);
    const round = pickRound({ topic, exclude });
    return c.json(dealRound(round, randomSeed()));
  } catch (error) {
    return asGameResponse(c, error);
  }
});

app.post("/api/guess", async (c) => {
  try {
    const body = await readBody(c.req.raw);
    const roundId = requiredString(body.round_id, "round_id");
    const seed = requiredString(body.seed, "seed");
    const choiceId = requiredString(body.choice_id, "choice_id");
    return c.json(gradeGuess(roundId, seed, choiceId));
  } catch (error) {
    return asGameResponse(c, error);
  }
});

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (raw.length > 8_000) throw new GameError("Request is too large.", 400);
  if (raw.trim().length === 0) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new GameError("Body must be a JSON object.", 400);
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof GameError) throw error;
    throw new GameError("Body must be JSON.", 400);
  }
}

function readTopic(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new GameError("Topic must be text.", 400);
  const topic = value.trim();
  if (topic.length > 80) throw new GameError("Topic must be 80 characters or fewer.", 400);
  if (/[\u0000-\u001f]/.test(topic)) throw new GameError("Pick a topic from the list, or random.", 400);
  return topic;
}

function readExclude(value: unknown): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new GameError("exclude must be a list of round ids.", 400);
  if (value.length > 80) throw new GameError("exclude is too long.", 400);
  return value.filter((item): item is string => typeof item === "string" && item.length <= 40);
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new GameError(`${name} is required.`, 400);
  }
  return value.trim();
}

function asGameResponse(c: { json: (body: unknown, status?: number) => Response }, error: unknown): Response {
  if (error instanceof GameError) return c.json({ error: error.message }, error.status);
  throw error;
}

export default app;

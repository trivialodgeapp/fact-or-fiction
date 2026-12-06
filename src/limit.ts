type RateLimitBinding = {
  limit(options: { key: string }): Promise<{ success: boolean }>;
};

type LimitEnv = {
  RATE_LIMITER?: RateLimitBinding;
};

/**
 * Per-IP speed bump using the Workers Rate Limiting binding.
 * Fails open if the binding is missing or throws, so a config problem
 * cannot take the static game offline.
 */
export async function enforceRateLimit(request: Request, env: LimitEnv): Promise<Response | null> {
  const limiter = env.RATE_LIMITER;
  if (!limiter) return null;
  const ip = request.headers.get("cf-connecting-ip")?.slice(0, 80) || "local";
  try {
    const { success } = await limiter.limit({ key: ip });
    if (success) return null;
    console.log(JSON.stringify({ level: "info", event: "rate_limited" }));
    return Response.json(
      { error: "Too many requests. Wait a minute and try again." },
      {
        status: 429,
        headers: {
          "retry-after": "60",
          "cache-control": "no-store",
        },
      },
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        level: "error",
        event: "rate_limit_failed",
        message: error instanceof Error ? error.message : "unknown",
      }),
    );
    return null;
  }
}

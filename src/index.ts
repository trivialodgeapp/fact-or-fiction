import app from "./app";
import { withSecurityHeaders } from "./headers";
import { enforceRateLimit } from "./limit";
import { handleMcp } from "./mcp";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);
    try {
      const limited = await enforceRateLimit(request, env);
      if (limited) return withSecurityHeaders(limited);
      if (url.pathname === "/mcp") return withSecurityHeaders(await handleMcp(request));
      return withSecurityHeaders(await app.fetch(request, env, ctx));
    } catch (error) {
      console.error(
        JSON.stringify({
          level: "error",
          event: "unhandled",
          message: error instanceof Error ? error.message : "unknown",
        }),
      );
      return withSecurityHeaders(
        Response.json({ error: "Something went wrong." }, { status: 500, headers: { "cache-control": "no-store" } }),
      );
    }
  },
} satisfies ExportedHandler<Env>;

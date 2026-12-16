import type { IncomingMessage, ServerResponse } from "node:http";
import * as z from "zod/v4";
import { NO_CONTROL_CHARS } from "./constants.js";
import { UpstreamError, searchLevels } from "./gd.js";
import { checkRateLimit, clientIp, rateLimitResponse } from "./rate-limit.js";

const QuerySchema = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .refine((value) => !NO_CONTROL_CHARS.test(value));

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  cacheControl = "no-store",
  head = false
): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff"
  });
  res.end(head ? undefined : payload);
}

export async function handleDemoRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const head = req.method === "HEAD";
  if (req.method !== "GET" && !head) {
    res.setHeader("Allow", "GET, HEAD");
    sendJson(res, 405, { error: "Use GET." });
    return;
  }
  const limit = checkRateLimit(`${clientIp(req)}:demo`, 30, 60_000);
  if (!limit.allowed) {
    rateLimitResponse(res, limit.retryAfterSeconds, head);
    return;
  }
  const url = new URL(req.url ?? "/", "http://localhost");
  const parsed = QuerySchema.safeParse(url.searchParams.get("q") ?? "");
  if (!parsed.success) {
    sendJson(res, 400, { error: "Enter a level name between 1 and 60 characters." }, "no-store", head);
    return;
  }
  try {
    const result = await searchLevels({
      query: parsed.data,
      searchType: "query",
      page: 0
    });
    const levels = result.levels.slice(0, 4).map((level) => ({
      id: level.id,
      name: level.name,
      author: level.author,
      difficulty: level.difficulty,
      length: level.length,
      stars: level.stars,
      downloads: level.downloads,
      likes: level.likes,
      featured: level.featured,
      feature_tier: level.feature_tier,
      song: level.song ? `${level.song.name} by ${level.song.artist}` : null
    }));
    sendJson(
      res,
      200,
      { query: parsed.data, levels },
      "public, s-maxage=60, stale-while-revalidate=120",
      head
    );
  } catch (error) {
    if (error instanceof UpstreamError) {
      sendJson(res, 502, { error: "Geometry Dash did not answer. Try again shortly." }, "no-store", head);
      return;
    }
    console.error("demo lookup failed", error instanceof Error ? error.name : "unknown");
    sendJson(res, 500, { error: "The lookup failed. Try again shortly." }, "no-store", head);
  }
}

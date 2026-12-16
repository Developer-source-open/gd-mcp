import type { IncomingMessage, ServerResponse } from "node:http";

interface Window {
  count: number;
  resetAt: number;
}

const windows = new Map<string, Window>();

export function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  const ip =
    first?.split(",")[0]?.trim() ||
    req.headers["x-real-ip"] ||
    req.socket.remoteAddress ||
    "unknown";
  return String(ip);
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  const current = windows.get(key);
  if (!current || current.resetAt <= now) {
    if (windows.size > 5000) {
      for (const [entryKey, entry] of windows) {
        if (entry.resetAt <= now) windows.delete(entryKey);
      }
    }
    windows.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  if (current.count >= limit) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000))
    };
  }
  current.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function rateLimitResponse(
  res: ServerResponse,
  retryAfterSeconds: number,
  head = false
): void {
  const payload = JSON.stringify({ error: "Too many requests. Try again shortly." });
  res.writeHead(429, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    "Retry-After": String(retryAfterSeconds),
    "X-Content-Type-Options": "nosniff"
  });
  res.end(head ? undefined : payload);
}

export function withRateLimit(
  listener: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
  limit: number,
  windowMs: number
): (req: IncomingMessage, res: ServerResponse) => void {
  return (req, res) => {
    const result = checkRateLimit(`${clientIp(req)}:${limit}:${windowMs}`, limit, windowMs);
    if (!result.allowed) {
      rateLimitResponse(res, result.retryAfterSeconds, req.method === "HEAD");
      return;
    }
    void Promise.resolve(listener(req, res)).catch(() => {
      if (!res.headersSent) {
        const payload = JSON.stringify({ error: "The request failed. Try again shortly." });
        res.writeHead(500, {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Length": Buffer.byteLength(payload),
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff"
        });
        res.end(req.method === "HEAD" ? undefined : payload);
      } else if (!res.writableEnded) {
        res.end();
      }
    });
  };
}

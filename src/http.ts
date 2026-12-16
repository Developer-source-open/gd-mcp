import { createRequestListener } from "@remix-run/node-fetch-server";
import express from "express";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SECURITY_HEADERS } from "./constants.js";
import { handleDemoRequest } from "./demo.js";
import { handler } from "./mcp.js";
import { withRateLimit } from "./rate-limit.js";

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, "..", "public");

export function createHttpApp(): express.Express {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
      res.setHeader(key, value);
    }
    next();
  });
  app.all("/mcp", withRateLimit(createRequestListener(handler), 120, 60_000));
  app.all("/api/demo", (req, res) => {
    void handleDemoRequest(req, res);
  });
  app.use(express.static(publicDir, { extensions: ["html"] }));
  app.use((_req, res) => {
    res.status(404).sendFile("404.html", { root: publicDir });
  });
  return app;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT ?? 3000);
  const host = process.env.HOST ?? "127.0.0.1";
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "::1") {
    console.error("HOST must be 127.0.0.1, localhost, or ::1. Game control only works over loopback.");
    process.exit(1);
  }
  createHttpApp().listen(port, host, () => {
    console.error(`geometry-dash-mcp listening on http://${host}:${port}`);
  });
}

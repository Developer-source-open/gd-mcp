import { createRequestListener } from "@remix-run/node-fetch-server";
import { handler } from "../src/mcp.js";
import { withRateLimit } from "../src/rate-limit.js";

export default withRateLimit(createRequestListener(handler), 120, 60_000);

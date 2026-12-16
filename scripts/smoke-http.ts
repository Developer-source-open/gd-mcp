import { strict as assert } from "node:assert";
import type { AddressInfo } from "node:net";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createHttpApp } from "../src/http.js";

const server = createHttpApp().listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", () => resolve()));
const port = (server.address() as AddressInfo).port;
const base = `http://127.0.0.1:${port}`;
const client = new Client({ name: "gd-mcp-http-smoke", version: "1.0.0" });
let connected = false;

try {
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`)));
  connected = true;

  const { tools } = await client.listTools();
  assert.equal(tools.length, 8);

  const daily = await client.callTool({
    name: "gd_get_daily_level",
    arguments: { kind: "daily", response_format: "json" }
  });
  assert.ok(!daily.isError, JSON.stringify(daily.content));
  const dailyData = daily.structuredContent as { level?: { name?: string } };
  assert.ok(dailyData.level?.name);

  const demo = await fetch(`${base}/api/demo?q=Bloodbath`);
  assert.equal(demo.status, 200);
  const demoData = (await demo.json()) as { levels?: unknown[] };
  assert.ok(Array.isArray(demoData.levels) && demoData.levels.length > 0);

  const empty = await fetch(`${base}/api/demo?q=`);
  assert.equal(empty.status, 400);

  const post = await fetch(`${base}/api/demo`, { method: "POST" });
  assert.equal(post.status, 405);

  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);

  console.error("http smoke test passed");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (connected) await client.close().catch(() => undefined);
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  );
}

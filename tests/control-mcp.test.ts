import { strict as assert } from "node:assert";
import { createServer, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const ACTIONS = [
  "press",
  "release",
  "tap",
  "release_all",
  "pause",
  "resume",
  "restart",
  "reset",
  "quit",
  "practice",
  "noclip",
  "speed",
  "timewarp",
  "teleport",
  "flip_gravity",
  "complete",
  "load_level",
  "level_info",
  "open_editor",
  "playtest",
  "stop_playtest",
  "undo",
  "redo",
  "save_level",
  "open_scene",
  "back",
  "key",
  "text",
  "click",
  "mouse_down",
  "mouse_move",
  "mouse_up"
] as const;

function argsFor(action: string): Record<string, unknown> {
  if (action === "press" || action === "release" || action === "tap") return { button: "jump" };
  if (action === "speed") return { speed: 1.5 };
  if (action === "timewarp") return { seconds: 1 };
  if (action === "teleport") return { x: 300, y: 120 };
  if (action === "load_level" || action === "level_info") return { level_id: 10565740 };
  if (action === "open_editor") return { new_level: true };
  if (action === "open_scene") return { scene: "menu" };
  if (action === "key") return { key: "space" };
  if (action === "text") return { text: "hello" };
  if (action === "click" || action === "mouse_down" || action === "mouse_move" || action === "mouse_up") {
    return { screen_x: 0.5, screen_y: 0.5 };
  }
  return {};
}

function send(response: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body)
  });
  response.end(body);
}

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  return result.content
    .filter((item): item is { type: "text"; text: string } => item.type === "text")
    .map((item) => item.text)
    .join("\n");
}

test("gd_control_game forwards every action and validates required fields", async () => {
  const calls: Array<Record<string, unknown>> = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    if (request.method === "GET" && request.url === "/status") {
      send(response, 200, { ok: true, mode: "menu" });
      return;
    }
    if (request.method === "POST" && request.url === "/command") {
      const body = JSON.parse(Buffer.concat(chunks).toString("utf8")) as Record<string, unknown>;
      calls.push(body);
      send(response, 200, { ok: true, action: body.action });
      return;
    }
    send(response, 404, { ok: false, error: "not found" });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  const client = new Client({ name: "gd-mcp-control-test", version: "1.0.0" });
  let connected = false;
  try {
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: ["--import", "tsx", "src/index.ts"],
        env: { ...getDefaultEnvironment(), GD_CONTROL_URL: `http://127.0.0.1:${port}` }
      })
    );
    connected = true;

    for (const action of ACTIONS) {
      const result = await client.callTool({
        name: "gd_control_game",
        arguments: { action, ...argsFor(action), response_format: "json" }
      });
      assert.ok(!result.isError, `${action}: ${textOf(result)}`);
      assert.equal(calls.at(-1)?.action, action);
      assert.equal((result.structuredContent as { action?: string }).action, action);
    }
    assert.equal(calls.length, ACTIONS.length);

    const invalidCases: Array<Record<string, unknown>> = [
      { action: "tap" },
      { action: "speed" },
      { action: "timewarp" },
      { action: "teleport", x: 300 },
      { action: "click", screen_x: 0.5 },
      { action: "open_scene" },
      { action: "open_editor", new_level: true, level_id: 10565740 },
      { action: "key" },
      { action: "text" },
      { action: "does_not_exist" }
    ];
    for (const args of invalidCases) {
      const result = await client.callTool({ name: "gd_control_game", arguments: args });
      assert.equal(result.isError, true, `expected validation error for ${JSON.stringify(args)}`);
    }
    assert.equal(calls.length, ACTIONS.length);
  } finally {
    if (connected) await client.close().catch(() => undefined);
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

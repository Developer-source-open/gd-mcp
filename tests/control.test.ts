import { strict as assert } from "node:assert";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { ControlError, getGameState, sendControlCommand } from "../src/control.js";

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  return Buffer.concat(chunks).toString("utf8");
}

function respond(response: ServerResponse, status: number, data: unknown): void {
  const body = JSON.stringify(data);
  response.writeHead(status, {
    "Content-Type": "application/json",
    "Content-Length": Buffer.byteLength(body)
  });
  response.end(body);
}

async function withBridge(
  handler: (request: IncomingMessage, response: ServerResponse, body: string) => void,
  run: (url: string) => Promise<void>
): Promise<void> {
  const server = createServer((request, response) => {
    void readBody(request).then((body) => handler(request, response, body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as AddressInfo).port;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

async function withControlUrl<T>(url: string, run: () => Promise<T>): Promise<T> {
  const previous = process.env.GD_CONTROL_URL;
  process.env.GD_CONTROL_URL = url;
  try {
    return await run();
  } finally {
    if (previous === undefined) delete process.env.GD_CONTROL_URL;
    else process.env.GD_CONTROL_URL = previous;
  }
}

test("getGameState reads the local bridge status", async () => {
  await withBridge(
    (request, response) => {
      if (request.method === "GET" && request.url === "/status") {
        respond(response, 200, {
          ok: true,
          mode: "playing",
          playing: { percent: 42.5, attempts: 3 },
          level: { id: 10565740, name: "Bloodbath" }
        });
        return;
      }
      respond(response, 404, { ok: false, error: "not found" });
    },
    async (url) => {
      const state = await withControlUrl(url, () => getGameState());
      assert.equal(state.mode, "playing");
      assert.deepEqual(state.level, { id: 10565740, name: "Bloodbath" });
    }
  );
});

test("sendControlCommand posts the action and returns bridge data", async () => {
  let received: Record<string, unknown> | null = null;
  await withBridge(
    (request, response, body) => {
      if (request.method === "POST" && request.url === "/command") {
        const contentType = request.headers["content-type"] ?? "";
        assert.ok(String(contentType).startsWith("application/json"));
        received = JSON.parse(body) as Record<string, unknown>;
        respond(response, 200, {
          ok: true,
          action: received.action,
          button: received.button,
          player: received.player
        });
        return;
      }
      respond(response, 404, { ok: false, error: "not found" });
    },
    async (url) => {
      const result = await withControlUrl(url, () =>
        sendControlCommand({ action: "tap", button: "jump", player: 1 })
      );
      assert.deepEqual(received, { action: "tap", button: "jump", player: 1 });
      assert.equal(result.ok, true);
      assert.equal(result.button, "jump");
    }
  );
});

test("sendControlCommand surfaces bridge errors", async () => {
  await withBridge(
    (_request, response) => {
      respond(response, 400, { ok: false, error: "No level is being played." });
    },
    async (url) => {
      await withControlUrl(url, async () => {
        await assert.rejects(
          () => sendControlCommand({ action: "tap", button: "jump", player: 1 }),
          (error: unknown) => error instanceof ControlError && error.message === "No level is being played."
        );
      });
    }
  );
});

test("control client rejects non-loopback bridge URLs", async () => {
  await withControlUrl("http://example.com:31337", async () => {
    await assert.rejects(
      () => getGameState(),
      (error: unknown) => error instanceof ControlError && error.message.includes("loopback")
    );
  });
});

test("control client explains when the bridge is unreachable", async () => {
  await withControlUrl("http://127.0.0.1:1", async () => {
    await assert.rejects(
      () => getGameState(),
      (error: unknown) =>
        error instanceof ControlError &&
        error.message.includes("Cannot reach the Geometry Dash control bridge") &&
        error.message.includes("hosted Vercel endpoint")
    );
  });
});

import { CONTROL_TIMEOUT_MS, DEFAULT_CONTROL_URL } from "./constants.js";

export type ControlResult = Record<string, unknown>;

export class ControlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ControlError";
  }
}

function controlBaseUrl(): URL {
  const raw = process.env.GD_CONTROL_URL?.trim() || DEFAULT_CONTROL_URL;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ControlError(`GD_CONTROL_URL is not a valid URL: ${raw}`);
  }
  if (url.protocol !== "http:") {
    throw new ControlError("GD_CONTROL_URL must use http://.");
  }
  const host = url.hostname.toLowerCase();
  if (host !== "127.0.0.1" && host !== "localhost" && host !== "[::1]" && host !== "::1") {
    throw new ControlError("GD_CONTROL_URL must point to loopback: 127.0.0.1, localhost, or ::1.");
  }
  if (url.username || url.password) {
    throw new ControlError("GD_CONTROL_URL must not include credentials.");
  }
  return url;
}

function endpointUrl(path: string): string {
  return new URL(path, controlBaseUrl()).toString();
}

async function parseControlResponse(response: Response): Promise<ControlResult> {
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new ControlError(`The Geometry Dash control bridge returned invalid JSON (HTTP ${response.status}).`);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new ControlError("The Geometry Dash control bridge returned an unexpected response.");
  }
  const record = data as ControlResult;
  if (!response.ok || record.ok === false) {
    const message =
      typeof record.error === "string" && record.error
        ? record.error
        : `The Geometry Dash control bridge returned HTTP ${response.status}.`;
    throw new ControlError(message);
  }
  return record;
}

async function controlFetch(path: string, init: RequestInit, signal?: AbortSignal): Promise<ControlResult> {
  const url = endpointUrl(path);
  const timeout = AbortSignal.timeout(CONTROL_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: combined,
      redirect: "error",
      headers: {
        Accept: "application/json",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers ?? {})
      }
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new ControlError(
        "The Geometry Dash control bridge did not answer in time. Make sure Geometry Dash is running and not frozen, and that the gd-control mod is loaded."
      );
    }
    throw new ControlError(
      `Cannot reach the Geometry Dash control bridge at ${url}. Control tools only work when the MCP server runs on the same computer as Geometry Dash with the gd-control Geode mod loaded. The hosted Vercel endpoint cannot control your local game; run the server locally.`
    );
  }
  return parseControlResponse(response);
}

export async function getGameState(signal?: AbortSignal): Promise<ControlResult> {
  return controlFetch("/status", { method: "GET" }, signal);
}

export async function sendControlCommand(
  command: Record<string, unknown>,
  signal?: AbortSignal
): Promise<ControlResult> {
  return controlFetch("/command", { method: "POST", body: JSON.stringify(command) }, signal);
}

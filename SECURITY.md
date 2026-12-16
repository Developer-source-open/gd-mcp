# Security

## Reporting a vulnerability

Use the private vulnerability reporting form on GitHub:

https://github.com/Developer-source-open/gd-mcp/security/advisories/new

Include the affected endpoint or file, steps to reproduce, and the impact you expect. Please do not open a public issue for a security report.

## Scope

This project has two parts:

- A remote and local MCP server that fetches public Geometry Dash data from RobTop's servers. It has no accounts, API keys, database, or uploads.
- An optional local control bridge, the gd-control Geode mod in `geode/`, that lets an agent read and change the state of Geometry Dash on the same computer.

Useful reports include:

- Server-side request forgery or ways to make the MCP server contact another host
- Ways for a web page or remote client to send commands to the local control bridge
- Injection into tool output, the demo API, the landing page, or the control bridge
- Denial of service through unbounded input, response size, request loops, or bridge requests that block the game
- Leaks of secrets, environment variables, or private user data
- Dependency or Geode mod vulnerabilities that affect the deployed server or a player's game

The control bridge can change local game state by design, including quitting a level, completing a level, toggling noclip, and teleporting. Reports that only note those actions are in scope only when they can be triggered by an untrusted party or bypass the loopback protections.

## Design notes

- Upstream data requests go to one fixed host, `https://www.boomlings.com/database`, with redirects disabled.
- Tool inputs are validated with strict Zod schemas. The demo API accepts one query string between 1 and 60 characters and rejects control characters.
- Upstream responses are capped at 12 MB and requests time out after 12 seconds.
- Tool output is capped at 25,000 characters. The landing page renders API data with DOM text nodes, not HTML injection.
- Both public endpoints apply a best-effort in-memory rate limit per client IP: 30 requests per minute for the demo API and 120 per minute for `/mcp`. Over-limit requests get HTTP 429 with `Retry-After`. The limit is per warm instance, so it slows abuse rather than stopping distributed traffic.
- Unknown paths return a 404 page, and `/mcp/` resolves to the same handler as `/mcp`.
- The server stores no user data. A small in-memory cache holds public upstream responses for 30 to 60 seconds per warm instance.
- The site sets a strict Content Security Policy and loads no third-party scripts, fonts, or analytics.
- No credentials are required to run or deploy the project.
- The control bridge binds only to `127.0.0.1` and does not send CORS headers. It rejects requests with an `Origin` header, requires `Host` to be a loopback address, requires `Content-Type: application/json` for commands, caps request bodies at 64 KiB, and uses socket timeouts.
- The MCP control client rejects any `GD_CONTROL_URL` that is not loopback (`127.0.0.1`, `localhost`, or `::1`) and accepts no credentials in that URL. `GD_CONTROL_URL` and `GD_MCP_PORT` are operator settings, not tool inputs.
- Control actions run on the game's main thread with a 5-second timeout. A timed-out request returns an error instead of blocking the HTTP listener.
- The hosted Vercel deployment cannot reach a local game. Control calls there fail with a message that explains how to run the server locally.

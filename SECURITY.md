# Security

## Reporting a vulnerability

Use the private vulnerability reporting form on GitHub:

https://github.com/Developer-source-open/gd-mcp/security/advisories/new

Include the affected endpoint or file, steps to reproduce, and the impact you expect. Please do not open a public issue for a security report.

## Scope

This project is a read-only MCP server that fetches public Geometry Dash data from RobTop's servers. It has no accounts, API keys, database, uploads, or write operations.

Useful reports include:

- Server-side request forgery or ways to make the server contact another host
- Injection into tool output, the demo API, or the landing page
- Denial of service through unbounded input, response size, or request loops
- Leaks of secrets, environment variables, or private user data
- Dependency vulnerabilities that affect the deployed server

## Design notes

- Upstream requests go to one fixed host, `https://www.boomlings.com/database`, with redirects disabled.
- Tool inputs are validated with strict Zod schemas. The demo API accepts one query string between 1 and 60 characters and rejects control characters.
- Upstream responses are capped at 12 MB and requests time out after 12 seconds.
- Tool output is capped at 25,000 characters. The landing page renders API data with DOM text nodes, not HTML injection.
- Both public endpoints apply a best-effort in-memory rate limit per client IP: 30 requests per minute for the demo API and 120 per minute for `/mcp`. Over-limit requests get HTTP 429 with `Retry-After`. The limit is per warm instance, so it slows abuse rather than stopping distributed traffic.
- Unknown paths return a 404 page, and `/mcp/` resolves to the same handler as `/mcp`.
- The server stores no user data. A small in-memory cache holds public upstream responses for 30 to 60 seconds per warm instance.
- The site sets a strict Content Security Policy and loads no third-party scripts, fonts, or analytics.
- No credentials are required to run or deploy the project.

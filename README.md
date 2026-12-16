# Geometry Dash MCP

A free, read-only MCP server for live Geometry Dash data. Connect any MCP client to search levels, inspect a level, look up players, read leaderboards, and get the current daily or weekly level.

- Remote endpoint: `https://gd-mcp.vercel.app/mcp`
- Transport: Streamable HTTP, stateless
- License: MIT
- No API keys, accounts, cookies, or analytics

## Tools

| Tool | What it does |
| --- | --- |
| `gd_search_levels` | Search by name or browse most downloaded, most liked, trending, recent, featured, awarded, hall of fame, and daily, weekly, or event history. Filter by difficulty, demon tier, length, rating, featured, epic, original, two-player, coins, and song. |
| `gd_get_level` | Get one level's public record by ID: author, difficulty, stars, downloads, likes, song, coins, objects, description, and dates. |
| `gd_find_user` | Find a player by username and return their public profile. |
| `gd_get_user` | Get a player's public profile by account ID. |
| `gd_get_leaderboard` | Read top player rankings by stars, moons, demons, or user coins, or the creator leaderboard. |
| `gd_get_daily_level` | Get the current daily or weekly level with its author, stats, and time remaining. |

Every tool accepts `response_format` set to `markdown` (default) or `json`. JSON responses also include structured content for clients that support it.

## Connect

Add the remote URL to an MCP client that supports Streamable HTTP:

```json
{
  "mcpServers": {
    "geometry-dash": {
      "url": "https://gd-mcp.vercel.app/mcp"
    }
  }
}
```

Claude Code:

```bash
claude mcp add --transport http geometry-dash https://gd-mcp.vercel.app/mcp
```

Clients that only support stdio can bridge the remote URL:

```bash
npx -y mcp-remote https://gd-mcp.vercel.app/mcp
```

## Run locally

You need Node.js 22 or newer.

```bash
git clone https://github.com/Developer-source-open/gd-mcp.git
cd gd-mcp
npm install
npm run build
```

Run over stdio:

```bash
node dist/index.js
```

Use it in a stdio MCP client:

```json
{
  "mcpServers": {
    "geometry-dash": {
      "command": "node",
      "args": ["/absolute/path/to/gd-mcp/dist/index.js"]
    }
  }
}
```

Run the local web server with the landing page, demo API, and `/mcp` endpoint:

```bash
npm run dev
```

The server listens on `http://127.0.0.1:3000` by default. Set `PORT` or `HOST` to change it.

## Example prompts

- What is today's daily level, and how many downloads does it have?
- Find the most-liked extreme demons.
- Compare RobTop's stats with the top player on the stars leaderboard.
- Look up level 10565740 and tell me its song, author, and difficulty.

## Limits

- The server reads public data from RobTop's servers at `https://www.boomlings.com/database`. It does not use the game client.
- It cannot play levels, log in, upload or rate levels, edit saves, or read private data.
- Upstream rate limits apply. Responses are cached in memory for 30 seconds (60 seconds for level details, profiles, and daily or weekly levels), with at most 200 entries per warm instance.
- The public endpoints apply a best-effort per-IP rate limit in memory: 30 requests per minute for the demo API and 120 per minute for `/mcp`.
- Event levels are not supported by `gd_get_daily_level`.
- The demo API returns up to 4 level matches per query.

## Development

```bash
npm run typecheck
npm test
npm run build
npm run smoke
```

`npm run smoke` runs a live stdio check and a live HTTP check against the local server. It needs network access to RobTop's servers.

Project layout:

```text
api/          Vercel function entrypoints for /mcp and /api/demo
public/       Static landing page, styles, script, fonts, and favicon
scripts/      Live smoke tests
src/          MCP server, Geometry Dash client, tools, demo API, local HTTP server
tests/        Parser unit tests
```

## Security

See [SECURITY.md](SECURITY.md) for the reporting process and design notes.

## License

MIT. See [LICENSE](LICENSE).

Geometry Dash is a trademark of RobTop Games. This project is not affiliated with RobTop Games.

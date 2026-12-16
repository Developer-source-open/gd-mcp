# Geometry Dash MCP

A free MCP server for live Geometry Dash data and local game control. Connect any MCP client to search levels, inspect a level, look up players, read leaderboards, and get the current daily or weekly level. Run the server on the same computer as Geometry Dash with the included Geode mod to let an agent play, navigate, and edit the real game.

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
| `gd_get_game_state` | Read the local game state through the gd-control bridge: mode, level, progress, attempts, clicks, player state, editor state, and pending downloads. |
| `gd_control_game` | Control the local game through the gd-control bridge: gameplay input, pause, restart, practice, noclip, speed, timewarp, teleport, gravity, level completion, loading levels, editor actions, scene navigation, keyboard, and mouse. |

Every tool accepts `response_format` set to `markdown` (default) or `json`. JSON responses also include structured content for clients that support it.

The six data tools work from the hosted endpoint or locally. `gd_get_game_state` and `gd_control_game` need the local gd-control Geode mod and a local server, because the hosted Vercel function cannot reach the computer running Geometry Dash.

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

The remote URL gives you the data tools. For game control, run the server locally as described below.

## Game control

The MCP server talks to a small Geode mod in `geode/` over a loopback HTTP bridge at `http://127.0.0.1:31337`. The bridge accepts commands only from loopback, requires JSON, rejects browser `Origin` headers, and runs game actions on the main thread.

1. Install Geode for Geometry Dash and start the game once.
2. Build and install the mod:

```bash
cd geode
GEODE_SDK=/path/to/geode-sdk geode build
geode package install build/gdmcp.control.geode
```

3. Restart Geometry Dash. The mod logs `GD MCP Control bridge listening on http://127.0.0.1:31337` when it is ready.
4. Run this MCP server locally over stdio or HTTP. Point your MCP client at the local server.

The mod currently builds for macOS (Geometry Dash 2.2091, Geode 6.1.0).

Control actions:

- Gameplay: `press`, `release`, `tap`, `release_all` with `button` set to `jump`, `left`, or `right`, and optional `player` 1 or 2.
- Run state: `pause`, `resume`, `restart`, `reset`, `quit`, `practice`, `noclip`, `speed`, `timewarp`, `teleport`, `flip_gravity`, `complete`.
- Levels and editor: `load_level`, `level_info`, `open_editor`, `playtest`, `stop_playtest`, `undo`, `redo`, `save_level`.
- Interface: `open_scene` with `menu`, `creator`, `levels`, `search`, `garage`, `gauntlets`, or `map`; `back`; `key`; `text`; and `click`, `mouse_down`, `mouse_move`, `mouse_up` with window positions from 0 to 1.

Online levels that are not cached yet download in the background. Poll `gd_get_game_state` until the level opens. Account, upload, rating, and message screens are not separate tools; drive them through the game's normal UI with `key`, `text`, and mouse input.

Environment variables:

- `GD_CONTROL_URL`: control bridge URL for the MCP server. Default `http://127.0.0.1:31337`. Only loopback hosts are accepted.
- `GD_MCP_PORT`: port the Geode mod listens on. Default `31337`.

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

Run the local web server with the landing page, demo API, `/mcp` endpoint, and control tools:

```bash
npm run dev
```

The server listens on `http://127.0.0.1:3000` by default. Set `PORT`, or `HOST` to another loopback address (`localhost` or `::1`); non-loopback hosts are refused because the server exposes local game control. For a client, use `http://127.0.0.1:3000/mcp`.

## Example prompts

- What is today's daily level, and how many downloads does it have?
- Find the most-liked extreme demons.
- Compare RobTop's stats with the top player on the stars leaderboard.
- Look up level 10565740 and tell me its song, author, and difficulty.
- Read the game state, load level 10565740, and tap jump when I tell you.
- Open the editor for a new level, place a few objects, playtest it, then save it.
- Turn on practice mode and noclip, restart, and tell me the current progress.

## Limits

- Data tools read public data from RobTop's servers at `https://www.boomlings.com/database`.
- Control tools change the local game only. They require the gd-control Geode mod loaded in Geometry Dash and an MCP server running on the same computer. The hosted Vercel endpoint cannot control a local game.
- The bridge has no dedicated account, upload, rating, or messaging actions. Those screens use the game's normal UI through `key`, `text`, and mouse input, with whatever account the game is already using.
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

`npm run smoke` runs a live stdio check and a live HTTP check against the local server. It needs network access to RobTop's servers. Control tools are tested against a local mock bridge in `npm test`.

Project layout:

```text
api/          Vercel function entrypoints for /mcp and /api/demo
geode/        Geode mod source for the local control bridge
public/       Static landing page, styles, script, fonts, and favicon
scripts/      Live smoke tests
src/          MCP server, Geometry Dash client, control client, tools, demo API, local HTTP server
tests/        Parser and control bridge unit tests
```

## Security

See [SECURITY.md](SECURITY.md) for the reporting process and design notes.

## License

MIT. See [LICENSE](LICENSE).

Geometry Dash is a trademark of RobTop Games. This project is not affiliated with RobTop Games.

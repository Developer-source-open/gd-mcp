import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { CHARACTER_LIMIT, NO_CONTROL_CHARS } from "./constants.js";
import { getGameState, sendControlCommand } from "./control.js";
import {
  OFFICIAL_SONG_MAX,
  findUser,
  getDailyLevel,
  getLeaderboard,
  getLevel,
  getUser,
  searchLevels,
  type LeaderboardEntry,
  type LevelSummary,
  type ResponseFormat,
  type UserProfile
} from "./gd.js";

const SEARCH_TYPES = [
  "query",
  "most_downloaded",
  "most_liked",
  "trending",
  "recent",
  "featured",
  "awarded",
  "hall_of_fame",
  "daily_history",
  "weekly_history",
  "event_history"
] as const;

const DIFFICULTIES = ["auto", "easy", "normal", "hard", "harder", "insane", "demon", "na"] as const;
const DEMON_DIFFICULTIES = ["easy", "medium", "hard", "insane", "extreme"] as const;
const LENGTHS = ["tiny", "short", "medium", "long", "xl", "platformer"] as const;
const RATED_FILTERS = ["any", "rated", "unrated"] as const;
const LEADERBOARD_BOARDS = ["top", "creators"] as const;
const LEADERBOARD_STATS = ["stars", "moons", "demons", "user_coins"] as const;
const TIMELY_KINDS = ["daily", "weekly"] as const;
const CONTROL_ACTIONS = [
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
const CONTROL_BUTTONS = ["jump", "left", "right"] as const;
const CONTROL_SCENES = ["menu", "creator", "levels", "search", "garage", "gauntlets", "map"] as const;
const CONTROL_KEY_MODES = ["tap", "down", "up"] as const;

const ResponseFormatSchema = z
  .enum(["markdown", "json"])
  .default("markdown")
  .describe("'markdown' for readable text, 'json' for structured data.");

const READ_ONLY = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: true
};

function respond(data: Record<string, unknown>, markdown: string, format: ResponseFormat) {
  if (format === "json") {
    return {
      content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }],
      structuredContent: data
    };
  }
  return { content: [{ type: "text" as const, text: markdown }] };
}

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function formatDuration(seconds: number): string {
  if (seconds <= 0) return "unknown";
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  return parts.length > 0 ? parts.join(" ") : `${seconds}s`;
}

function formatRole(role: string): string {
  return role.replaceAll("_", " ");
}

function formatSong(level: LevelSummary): string {
  if (level.song) return `${level.song.name} by ${level.song.artist} (ID ${level.song.id})`;
  if (level.song_id) {
    return `${level.song_type === "official" ? "Official" : "Custom"} song ID ${level.song_id}`;
  }
  return "Unknown";
}

function formatLevelMarkdown(level: LevelSummary, headingLevel: number): string {
  const lines = [
    `${"#".repeat(headingLevel)} ${level.name} (ID ${level.id})`,
    `- Author: ${level.author ?? "Unknown"}${level.author_id ? ` (user ID ${level.author_id})` : ""}`,
    `- Difficulty: ${level.difficulty}`,
    `- Length: ${level.length ?? "Unknown"}`,
    `- Stars: ${level.stars}`,
    `- Downloads: ${formatNumber(level.downloads)}`,
    `- Likes: ${formatNumber(level.likes)}`,
    `- Featured: ${level.featured ? (level.feature_tier ? `Yes (${level.feature_tier})` : "Yes") : "No"}`,
    `- Coins: ${level.coins}${level.verified_coins ? " (verified)" : ""}`,
    `- Two-player mode: ${level.two_player ? "Yes" : "No"}`,
    `- Game version: ${level.game_version ?? "Unknown"}`,
    `- Objects: ${level.objects !== null ? formatNumber(level.objects) : "Unknown"}`,
    `- Song: ${formatSong(level)}`,
    `- Description: ${level.description || "(none)"}`
  ];
  if (level.uploaded_at) lines.push(`- Uploaded: ${level.uploaded_at.slice(0, 10)}`);
  if (level.updated_at) lines.push(`- Updated: ${level.updated_at.slice(0, 10)}`);
  return lines.join("\n");
}

function formatUserMarkdown(user: UserProfile, headingLevel: number): string {
  const lines = [
    `${"#".repeat(headingLevel)} ${user.username}`,
    `- Account ID: ${user.account_id}`,
    `- User ID: ${user.user_id}`,
    `- Global rank: ${user.global_rank ? `#${formatNumber(user.global_rank)}` : "Unranked"}`,
    `- Stars: ${formatNumber(user.stars)}`,
    `- Moons: ${formatNumber(user.moons)}`,
    `- Diamonds: ${formatNumber(user.diamonds)}`,
    `- Secret coins: ${formatNumber(user.secret_coins)}`,
    `- User coins: ${formatNumber(user.user_coins)}`,
    `- Demons: ${formatNumber(user.demons)}`,
    `- Creator points: ${formatNumber(user.creator_points)}`,
    `- Role: ${formatRole(user.role)}`,
    `- Registered: ${user.registered ? "Yes" : "No"}`
  ];
  const socials: Array<[string, string | null]> = [
    ["YouTube", user.youtube],
    ["Twitter", user.twitter],
    ["Twitch", user.twitch],
    ["Discord", user.discord],
    ["Instagram", user.instagram],
    ["TikTok", user.tiktok]
  ];
  for (const [label, value] of socials) {
    if (value) lines.push(`- ${label}: ${value}`);
  }
  return lines.join("\n");
}

function formatLeaderboardMarkdown(
  board: "top" | "creators",
  stat: string,
  entries: LeaderboardEntry[],
  truncated = false
): string {
  const title =
    board === "creators" ? "Creator leaderboard" : `Top players by ${stat.replaceAll("_", " ")}`;
  const lines = [
    `# ${title}`,
    `Showing ${entries.length} ${entries.length === 1 ? "entry" : "entries"}.`,
    ""
  ];
  if (entries.length === 0) {
    lines.push("No entries were returned.");
    return lines.join("\n");
  }
  if (truncated) {
    lines.push("Output was trimmed to fit the size limit. Ask for a smaller count for the full list.", "");
  }
  for (const entry of entries) {
    if (board === "creators") {
      lines.push(
        `${entry.rank}. ${entry.username} (user ID ${entry.user_id}): ${formatNumber(entry.creator_points)} creator points, ${formatNumber(entry.stars)} stars, ${formatNumber(entry.demons)} demons`
      );
    } else {
      lines.push(
        `${entry.rank}. ${entry.username} (user ID ${entry.user_id}): ${formatNumber(entry.stars)} stars, ${formatNumber(entry.moons)} moons, ${formatNumber(entry.diamonds)} diamonds, ${formatNumber(entry.demons)} demons, ${formatNumber(entry.user_coins)} user coins`
      );
    }
  }
  return lines.join("\n");
}

function formatControlValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "unknown";
    return Number.isInteger(value) ? String(value) : value.toFixed(2).replace(/\.?0+$/, "");
  }
  if (typeof value === "string") return value;
  if (value === null || value === undefined) return "none";
  return JSON.stringify(value);
}

function formatControlLines(data: Record<string, unknown>, indent = ""): string[] {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(data)) {
    if (key === "ok" || value === null || value === undefined) continue;
    const label = key.replaceAll("_", " ");
    if (Array.isArray(value)) {
      lines.push(`${indent}- ${label}: ${value.length > 0 ? value.map(formatControlValue).join(", ") : "none"}`);
    } else if (typeof value === "object") {
      const nested = formatControlLines(value as Record<string, unknown>, `${indent}  `);
      if (nested.length > 0) {
        lines.push(`${indent}- ${label}:`);
        lines.push(...nested);
      }
    } else {
      lines.push(`${indent}- ${label}: ${formatControlValue(value)}`);
    }
  }
  return lines;
}

function formatControlMarkdown(title: string, data: Record<string, unknown>): string {
  return [`# ${title}`, ...formatControlLines(data)].join("\n");
}

function fitPage<T>(
  items: T[],
  render: (items: T[], truncated: boolean) => { text: string; data: Record<string, unknown> }
): { text: string; data: Record<string, unknown> } {
  let current = items;
  let truncated = false;
  let result = render(current, truncated);
  while (current.length > 1 && result.text.length > CHARACTER_LIMIT) {
    current = current.slice(0, Math.ceil(current.length / 2));
    truncated = true;
    result = render(current, truncated);
  }
  return result;
}

export function registerTools(server: McpServer): void {
  server.registerTool(
    "gd_search_levels",
    {
      title: "Search levels",
      description:
        "Search Geometry Dash levels by name or browse curated lists such as most liked, trending, featured, or daily history. Returns up to 10 levels per page with difficulty, stats, author, song, and description. Use gd_get_level when you already have a level ID. Examples: query='Bloodbath'; search_type='most_liked' with difficulty=['demon'] and demon_difficulty='extreme'.",
      inputSchema: z.strictObject({
        query: z
          .string()
          .trim()
          .min(1)
          .max(80)
          .refine((value) => !NO_CONTROL_CHARS.test(value), "Query must not contain control characters.")
          .optional()
          .describe("Level name or phrase to search for. Required when search_type is 'query'. Example: 'Bloodbath'."),
        search_type: z
          .enum(SEARCH_TYPES)
          .default("query")
          .describe("'query' searches names. Other values browse lists and ignore query."),
        difficulty: z
          .array(z.enum(DIFFICULTIES))
          .max(8)
          .default([])
          .describe("Filter by difficulty. Include 'demon' to use demon_difficulty. Example: ['demon']."),
        demon_difficulty: z
          .enum(DEMON_DIFFICULTIES)
          .optional()
          .describe("Demon difficulty filter. Requires difficulty to include 'demon'."),
        length: z.enum(LENGTHS).optional().describe("Filter by level length."),
        rated: z.enum(RATED_FILTERS).default("any").describe("Filter to rated or unrated levels."),
        featured: z.boolean().default(false).describe("Only return featured levels."),
        epic: z.boolean().default(false).describe("Only return epic or higher rated levels."),
        original: z.boolean().default(false).describe("Only return original levels."),
        two_player: z.boolean().default(false).describe("Only return two-player levels."),
        coins: z.boolean().default(false).describe("Only return levels with verified coins."),
        song_id: z
          .number()
          .int()
          .min(1)
          .max(200_000_000)
          .optional()
          .describe("Filter by song ID. Official songs use 1-22; custom songs use a Newgrounds ID."),
        custom_song: z.boolean().default(false).describe("Treat song_id as a Newgrounds custom song ID."),
        page: z.number().int().min(0).max(49).default(0).describe("Page number, starting at 0. Each page holds up to 10 levels."),
        limit: z.number().int().min(1).max(10).default(10).describe("Maximum levels to return from this page."),
        response_format: ResponseFormatSchema
      }),
      annotations: READ_ONLY
    },
    async (
      {
        query,
        search_type,
        difficulty,
        demon_difficulty,
        length,
        rated,
        featured,
        epic,
        original,
        two_player,
        coins,
        song_id,
        custom_song,
        page,
        limit,
        response_format
      },
      ctx
    ) => {
      if (search_type === "query" && !query) {
        throw new Error(
          "query is required when search_type is 'query'. Provide a level name or set search_type to a browse option."
        );
      }
      if (demon_difficulty && !difficulty.includes("demon")) {
        throw new Error("demon_difficulty requires difficulty to include 'demon'.");
      }
      if (custom_song && !song_id) {
        throw new Error("custom_song requires song_id.");
      }
      if (song_id && !custom_song && song_id > OFFICIAL_SONG_MAX) {
        throw new Error(
          `Official song IDs range from 1 to ${OFFICIAL_SONG_MAX}. Set custom_song=true for Newgrounds song IDs.`
        );
      }
      const effectiveQuery = search_type === "query" ? query : undefined;
      const result = await searchLevels(
        {
          query: effectiveQuery,
          searchType: search_type,
          difficulty,
          demonDifficulty: demon_difficulty,
          length,
          rated,
          featured,
          epic,
          original,
          twoPlayer: two_player,
          coins,
          songId: song_id,
          customSong: custom_song,
          page
        },
        ctx.mcpReq.signal
      );
      const rawCount = result.levels.length;
      const upstreamHasMore = result.hasMore;
      const render = (levels: LevelSummary[], truncated: boolean) => {
        const hasMore = upstreamHasMore || truncated || levels.length < rawCount;
        const nextPage = upstreamHasMore && !truncated && levels.length === rawCount ? page + 1 : null;
        const data: Record<string, unknown> = {
          search_type,
          query: effectiveQuery ?? null,
          page,
          count: levels.length,
          has_more: hasMore,
          next_page: nextPage,
          levels
        };
        if (response_format === "json") {
          return { data, text: JSON.stringify(data, null, 2) };
        }
        const title = effectiveQuery
          ? `Level search: "${effectiveQuery}"`
          : `Level search: ${search_type.replaceAll("_", " ")}`;
        const lines = [
          `# ${title}`,
          `Showing ${levels.length} ${levels.length === 1 ? "level" : "levels"} from page ${page}.`,
          ""
        ];
        if (levels.length === 0) {
          lines.push("No levels matched. Try a shorter query or remove a filter.");
        } else {
          lines.push(levels.map((level) => formatLevelMarkdown(level, 2)).join("\n\n"));
        }
        if (hasMore) {
          if (nextPage !== null) {
            lines.push("", `More results: call gd_search_levels again with page=${nextPage}.`);
          } else {
            lines.push("", "More levels are available. Call again with a larger limit or narrower filters.");
          }
        }
        return { data, text: lines.join("\n") };
      };
      const fitted = fitPage(result.levels.slice(0, limit), render);
      return respond(fitted.data, fitted.text, response_format);
    }
  );

  server.registerTool(
    "gd_get_level",
    {
      title: "Get level",
      description:
        "Get full public details for one Geometry Dash level by ID, including author, difficulty, stats, song, and description. Does not return raw level data or play the level. Use gd_search_levels to find an ID first. Example: level_id=10565740.",
      inputSchema: z.strictObject({
        level_id: z.number().int().min(1).max(200_000_000).describe("Geometry Dash level ID. Example: 10565740."),
        response_format: ResponseFormatSchema
      }),
      annotations: READ_ONLY
    },
    async ({ level_id, response_format }, ctx) => {
      const level = await getLevel(level_id, ctx.mcpReq.signal);
      return respond({ level }, formatLevelMarkdown(level, 1), response_format);
    }
  );

  server.registerTool(
    "gd_find_user",
    {
      title: "Find player",
      description:
        "Find a Geometry Dash player by username and return their public profile. Returns the closest username match. Use gd_get_user instead when you already have an account ID. Example: username='RobTop'.",
      inputSchema: z.strictObject({
        username: z
          .string()
          .trim()
          .min(1)
          .max(40)
          .refine((value) => !NO_CONTROL_CHARS.test(value), "Username must not contain control characters.")
          .describe("Geometry Dash username to look up. Example: 'RobTop'."),
        response_format: ResponseFormatSchema
      }),
      annotations: READ_ONLY
    },
    async ({ username, response_format }, ctx) => {
      const user = await findUser(username, ctx.mcpReq.signal);
      return respond({ user }, formatUserMarkdown(user, 1), response_format);
    }
  );

  server.registerTool(
    "gd_get_user",
    {
      title: "Get player",
      description:
        "Get a Geometry Dash player's public profile by account ID. Use gd_find_user to look up a player by username first. Example: account_id=71.",
      inputSchema: z.strictObject({
        account_id: z.number().int().min(1).max(200_000_000).describe("Geometry Dash account ID. Example: 71."),
        response_format: ResponseFormatSchema
      }),
      annotations: READ_ONLY
    },
    async ({ account_id, response_format }, ctx) => {
      const user = await getUser(account_id, ctx.mcpReq.signal);
      return respond({ user }, formatUserMarkdown(user, 1), response_format);
    }
  );

  server.registerTool(
    "gd_get_leaderboard",
    {
      title: "Get leaderboard",
      description:
        "Read a Geometry Dash leaderboard. Use board='top' with stat='stars', 'moons', 'demons', or 'user_coins' for player rankings, or board='creators' for creator points. Example: board='top', stat='stars', count=10.",
      inputSchema: z.strictObject({
        board: z.enum(LEADERBOARD_BOARDS).default("top").describe("'top' for player rankings, 'creators' for creator points."),
        stat: z
          .enum(LEADERBOARD_STATS)
          .default("stars")
          .describe("Ranking statistic for board='top'. Ignored for board='creators'."),
        count: z.number().int().min(1).max(100).default(10).describe("Number of entries to return, from 1 to 100."),
        response_format: ResponseFormatSchema
      }),
      annotations: READ_ONLY
    },
    async ({ board, stat, count, response_format }, ctx) => {
      const entries = await getLeaderboard(board, stat, count, ctx.mcpReq.signal);
      const render = (shown: LeaderboardEntry[], truncated: boolean) => {
        const data: Record<string, unknown> = {
          board,
          stat: board === "top" ? stat : null,
          count: shown.length,
          truncated,
          entries: shown
        };
        if (response_format === "json") {
          return { data, text: JSON.stringify(data, null, 2) };
        }
        return { data, text: formatLeaderboardMarkdown(board, stat, shown, truncated) };
      };
      const fitted = fitPage(entries, render);
      return respond(fitted.data, fitted.text, response_format);
    }
  );

  server.registerTool(
    "gd_get_daily_level",
    {
      title: "Get daily or weekly level",
      description:
        "Get the current Geometry Dash daily or weekly level with its author, difficulty, stats, and time remaining. Event levels are not supported. Example: kind='daily'.",
      inputSchema: z.strictObject({
        kind: z.enum(TIMELY_KINDS).default("daily").describe("'daily' or 'weekly'."),
        response_format: ResponseFormatSchema
      }),
      annotations: READ_ONLY
    },
    async ({ kind, response_format }, ctx) => {
      const result = await getDailyLevel(kind, ctx.mcpReq.signal);
      const data: Record<string, unknown> = {
        kind: result.kind,
        cycle_index: result.cycleIndex,
        time_left_seconds: result.timeLeftSeconds,
        level: result.level
      };
      const title = kind === "daily" ? "Daily level" : "Weekly level";
      const lines = [
        `# ${title}`,
        `- Cycle index: ${result.cycleIndex}`,
        `- Time left: ${formatDuration(result.timeLeftSeconds)}`,
        "",
        formatLevelMarkdown(result.level, 2)
      ];
      return respond(data, lines.join("\n"), response_format);
    }
  );

  server.registerTool(
    "gd_get_game_state",
    {
      title: "Get game state",
      description:
        "Read the current state of Geometry Dash on this computer through the local gd-control Geode mod bridge: mode, level and progress, attempts, clicks, practice and noclip flags, player position, vehicle, gravity and speed, editor undo counts, and any pending level download. Requires the MCP server and game on the same computer with the gd-control mod loaded. Example: no arguments.",
      inputSchema: z.strictObject({
        response_format: ResponseFormatSchema
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false
      }
    },
    async ({ response_format }, ctx) => {
      const state = await getGameState(ctx.mcpReq.signal);
      return respond(state, formatControlMarkdown("Geometry Dash state", state), response_format);
    }
  );

  server.registerTool(
    "gd_control_game",
    {
      title: "Control Geometry Dash",
      description:
        "Control Geometry Dash on this computer through the local gd-control Geode mod bridge. Gameplay: press, release, tap, and release_all buttons jump, left, or right for player 1 or 2. Run: pause, resume, restart, reset, quit, practice, noclip, speed, timewarp, teleport, flip_gravity, and complete. Levels: load_level by ID, level_info by ID, open_editor for the current, new, or saved level, playtest, stop_playtest, undo, redo, and save_level. UI: open_scene (menu, creator, levels, search, garage, gauntlets, map), back, key, text, click, mouse_down, mouse_move, and mouse_up. Requires the MCP server and game on the same computer with the gd-control mod loaded. Examples: action='tap', button='jump'; action='load_level', level_id=10565740; action='teleport', x=300, y=120; action='click', screen_x=0.5, screen_y=0.5.",
      inputSchema: z.strictObject({
        action: z.enum(CONTROL_ACTIONS).describe("Control action to run."),
        button: z.enum(CONTROL_BUTTONS).optional().describe("Gameplay button for press, release, or tap."),
        player: z.union([z.literal(1), z.literal(2)]).default(1).describe("Player to affect: 1 or 2. Default 1."),
        duration_ms: z
          .number()
          .int()
          .min(10)
          .max(2000)
          .optional()
          .describe("Hold time in milliseconds for tap or click. Default 50 for tap and 30 for click."),
        enabled: z.boolean().optional().describe("For practice or noclip: true enables, false disables, omit to toggle."),
        speed: z.number().min(0.1).max(5).optional().describe("Game speed multiplier for speed, from 0.1 to 5."),
        seconds: z.number().min(-10).max(10).optional().describe("Time warp in seconds for timewarp, from -10 to 10."),
        x: z.number().min(-1_000_000).max(1_000_000).optional().describe("Game x coordinate for teleport."),
        y: z.number().min(-1_000_000).max(1_000_000).optional().describe("Game y coordinate for teleport."),
        screen_x: z.number().min(0).max(1).optional().describe("Window x position from 0 (left) to 1 (right) for click, mouse_down, mouse_move, or mouse_up."),
        screen_y: z.number().min(0).max(1).optional().describe("Window y position from 0 (top) to 1 (bottom) for click, mouse_down, mouse_move, or mouse_up."),
        upside_down: z.boolean().optional().describe("For flip_gravity: true makes gravity upside down, false makes it normal, omit to toggle."),
        level_id: z.number().int().min(1).max(200_000_000).optional().describe("Geometry Dash level ID for load_level, level_info, or open_editor."),
        new_level: z.boolean().default(false).describe("For open_editor: true creates a new level in the editor."),
        scene: z.enum(CONTROL_SCENES).optional().describe("Scene to open for open_scene."),
        key: z.string().trim().min(1).max(32).optional().describe("Key name for key, such as space, enter, escape, up, a, or f1."),
        key_mode: z.enum(CONTROL_KEY_MODES).default("tap").describe("For key: tap presses and releases, down holds, up releases."),
        text: z
          .string()
          .min(1)
          .max(256)
          .refine(
            (value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value),
            "Text contains unsupported control characters."
          )
          .optional()
          .describe("Text to type with the game's keyboard dispatcher."),
        response_format: ResponseFormatSchema
      }),
      annotations: {
        readOnlyHint: false,
        destructiveHint: true,
        idempotentHint: false,
        openWorldHint: false
      }
    },
    async (
      {
        action,
        button,
        player,
        duration_ms,
        enabled,
        speed,
        seconds,
        x,
        y,
        screen_x,
        screen_y,
        upside_down,
        level_id,
        new_level,
        scene,
        key,
        key_mode,
        text,
        response_format
      },
      ctx
    ) => {
      if ((action === "press" || action === "release" || action === "tap") && !button) {
        throw new Error(`button is required for action '${action}'. Use 'jump', 'left', or 'right'.`);
      }
      if (action === "speed" && speed === undefined) {
        throw new Error("speed is required for action 'speed'. Use a value from 0.1 to 5.");
      }
      if (action === "timewarp" && seconds === undefined) {
        throw new Error("seconds is required for action 'timewarp'. Use a value from -10 to 10.");
      }
      if (action === "teleport" && (x === undefined || y === undefined)) {
        throw new Error("x and y are required for action 'teleport'.");
      }
      if (
        (action === "click" || action === "mouse_down" || action === "mouse_move" || action === "mouse_up") &&
        (screen_x === undefined || screen_y === undefined)
      ) {
        throw new Error(`screen_x and screen_y are required for action '${action}'. Use values from 0 to 1.`);
      }
      if ((action === "load_level" || action === "level_info") && level_id === undefined) {
        throw new Error(`level_id is required for action '${action}'.`);
      }
      if (action === "open_editor" && new_level && level_id !== undefined) {
        throw new Error("Use either level_id or new_level for 'open_editor', not both.");
      }
      if (action === "open_scene" && !scene) {
        throw new Error("scene is required for action 'open_scene'.");
      }
      if (action === "key" && !key) {
        throw new Error("key is required for action 'key'.");
      }
      if (action === "text" && !text) {
        throw new Error("text is required for action 'text'.");
      }
      const command: Record<string, unknown> = { action };
      const fields: Record<string, unknown> = {
        button,
        player,
        duration_ms,
        enabled,
        speed,
        seconds,
        x,
        y,
        screen_x,
        screen_y,
        upside_down,
        level_id,
        new_level,
        scene,
        key,
        key_mode,
        text
      };
      for (const [name, value] of Object.entries(fields)) {
        if (value !== undefined) command[name] = value;
      }
      const result = await sendControlCommand(command, ctx.mcpReq.signal);
      return respond(
        result,
        formatControlMarkdown(`Geometry Dash: ${action.replaceAll("_", " ")}`, result),
        response_format
      );
    }
  );
}

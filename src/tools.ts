import type { McpServer } from "@modelcontextprotocol/server";
import * as z from "zod/v4";
import { CHARACTER_LIMIT, NO_CONTROL_CHARS } from "./constants.js";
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
}

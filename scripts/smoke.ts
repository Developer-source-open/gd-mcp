import { strict as assert } from "node:assert";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";

const EXPECTED_TOOLS = [
  "gd_control_game",
  "gd_find_user",
  "gd_get_daily_level",
  "gd_get_game_state",
  "gd_get_leaderboard",
  "gd_get_level",
  "gd_get_user",
  "gd_search_levels"
];

function textOf(result: Awaited<ReturnType<Client["callTool"]>>): string {
  return result.content
    .filter((item): item is { type: "text"; text: string } => item.type === "text")
    .map((item) => item.text)
    .join("\n");
}

const client = new Client({ name: "gd-mcp-smoke", version: "1.0.0" });
let connected = false;

try {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["dist/index.js"],
      env: getDefaultEnvironment()
    })
  );
  connected = true;

  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name).sort(),
    EXPECTED_TOOLS,
    "unexpected tool list"
  );

  const search = await client.callTool({
    name: "gd_search_levels",
    arguments: { query: "Bloodbath", limit: 2, response_format: "json" }
  });
  assert.ok(!search.isError, textOf(search));
  const searchData = search.structuredContent as {
    levels: Array<{ id: number; name: string; difficulty: string }>;
  };
  assert.equal(searchData.levels.length, 2);
  assert.ok(searchData.levels[0]?.name.includes("Bloodbath"));
  assert.ok(searchData.levels[0]?.id > 0);
  assert.ok(searchData.levels[0]?.difficulty.length > 0);

  const level = await client.callTool({
    name: "gd_get_level",
    arguments: { level_id: 10565740, response_format: "json" }
  });
  assert.ok(!level.isError, textOf(level));
  const levelData = level.structuredContent as {
    level: { name: string; author: string | null; difficulty: string; song: { name: string } | null };
  };
  assert.equal(levelData.level.name, "Bloodbath");
  assert.equal(levelData.level.author, "Riot");
  assert.equal(levelData.level.difficulty, "Extreme Demon");
  assert.equal(levelData.level.song?.name, "At the Speed of Light");

  const found = await client.callTool({
    name: "gd_find_user",
    arguments: { username: "RobTop", response_format: "json" }
  });
  assert.ok(!found.isError, textOf(found));
  const foundData = found.structuredContent as { user: { username: string; account_id: number } };
  assert.equal(foundData.user.username, "RobTop");
  assert.equal(foundData.user.account_id, 71);

  const user = await client.callTool({
    name: "gd_get_user",
    arguments: { account_id: 71, response_format: "json" }
  });
  assert.ok(!user.isError, textOf(user));
  const userData = user.structuredContent as { user: { username: string } };
  assert.equal(userData.user.username, "RobTop");

  const board = await client.callTool({
    name: "gd_get_leaderboard",
    arguments: { board: "top", stat: "stars", count: 3, response_format: "json" }
  });
  assert.ok(!board.isError, textOf(board));
  const boardData = board.structuredContent as { entries: Array<{ rank: number; username: string }> };
  assert.equal(boardData.entries.length, 3);
  assert.equal(boardData.entries[0]?.rank, 1);

  const creators = await client.callTool({
    name: "gd_get_leaderboard",
    arguments: { board: "creators", count: 2, response_format: "json" }
  });
  assert.ok(!creators.isError, textOf(creators));
  const creatorsData = creators.structuredContent as { entries: Array<{ creator_points: number }> };
  assert.equal(creatorsData.entries.length, 2);
  assert.ok((creatorsData.entries[0]?.creator_points ?? 0) > 0);

  const daily = await client.callTool({
    name: "gd_get_daily_level",
    arguments: { kind: "daily", response_format: "json" }
  });
  assert.ok(!daily.isError, textOf(daily));
  const dailyData = daily.structuredContent as {
    kind: string;
    time_left_seconds: number;
    level: { name: string };
  };
  assert.equal(dailyData.kind, "daily");
  assert.ok(dailyData.level.name.length > 0);
  assert.ok(dailyData.time_left_seconds > 0);

  const dailyMarkdown = await client.callTool({
    name: "gd_get_daily_level",
    arguments: { kind: "weekly", response_format: "markdown" }
  });
  assert.ok(!dailyMarkdown.isError, textOf(dailyMarkdown));
  assert.ok(textOf(dailyMarkdown).includes("# Weekly level"));

  const missingQuery = await client.callTool({
    name: "gd_search_levels",
    arguments: { search_type: "query" }
  });
  assert.equal(missingQuery.isError, true, "query should be required for search_type=query");

  const badDemon = await client.callTool({
    name: "gd_search_levels",
    arguments: { search_type: "most_liked", demon_difficulty: "extreme" }
  });
  assert.equal(badDemon.isError, true, "demon_difficulty without demon should fail");
  assert.ok(textOf(badDemon).includes("demon"));

  const unknownArg = await client.callTool({
    name: "gd_search_levels",
    arguments: { query: "Bloodbath", extra: true }
  });
  assert.equal(unknownArg.isError, true, "unknown arguments should be rejected");

  const emptyQuery = await client.callTool({
    name: "gd_search_levels",
    arguments: { query: "" }
  });
  assert.equal(emptyQuery.isError, true, "empty query should be rejected");

  console.error("stdio smoke test passed");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (connected) await client.close().catch(() => undefined);
}

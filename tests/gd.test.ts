import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  buildSearchParams,
  cleanLine,
  cleanText,
  decodeBase64,
  formatGameVersion,
  parseCreators,
  parseLeaderboardEntry,
  parseLevel,
  parseSongs,
  parseUser
} from "../src/gd.js";

const bloodbath =
  "1:10565740:2:Bloodbath:5:3:6:503085:8:10:9:50:10:202292403:12:0:13:21:14:5721044:17:1:43:6:25::18:10:19:3206:42:0:45:24746:3:V2hvc2UgYmxvb2Qgd2lsbCBiZSBzcGlsdCBpbiB0aGUgQmxvb2RiYXRoPyBXaG8gd2lsbCB0aGUgdmljdG9ycz8gSG93IG1hbnkgd2lsbCBzdXJ2aXZlPyBHb29kIGx1Y2suLi4=:15:3:30:7679228:31:0:35:467339:37:0:38:0:46:1:47:2";

const firstLevel =
  "1:128:2:1st level:3::5:1:6:30144023:8:10:9:30:10:4841265:12:4:13:21:14:311719:17::43:0:25::18:0:19:0:42:0:45:208:15:2:30:128:31:0:35:0:37:0:38:0:39:2:62:1376365057:63:1488295294";

const prism =
  "1:153364211:2:P r i s m:3:RXBpbGVwc3kgV2FybmluZyB8IEVzdGUgc2Vyw6EgbWkgw7psdGltbyBuaXZlbCBkZWwgYcOxbywgbXVjaGFzIGdyYWNpYXMgcG9yIGFjb21wYcOxYXJtZSBlbiBlc3RlIGHDsW8gbGxlbm8gZGUgc29ycHJlc2Fz:5:4:6:85904143:8:10:9:40:10:388828:12:0:13:22:14:15933:17::43:5:25::18:7:19:49896:42:1:45:30224:15:3:30:0:31:0:35:892764:37:3:38:1:39:7:46:188464:47:0:62:1796212979:63:1797103773";

const jingleJumps =
  "1:130504089:2:jingle jumps:3:TWVycnkgQ2hyaXN0bWFzIGFuZCBhIGhhcHB5IG5ldyB5ZWFyISA6KQ==:5:1:6:228312528:8:10:9:10:10:123456:12:0:13:22:14:2000:17:1:43:3:25::18:10:19:500:42:0:45:1000:15:3:30:0:31:0:35:559131:37:0:38:0:62:1796212979:63:1797103773";

const robTop =
  "1:RobTop:2:16:13:20:17:356:10:35:11:3:51:3:3:4856:52:1793:46:13373:4:9:8:1:18:1:19:1:50:0:62:2:63:2:20:UCz_yk8mDSAnxJq0ar66L4sw:21:368:22:55:23:91:24:132:25:71:26:31:28:0:43:62:48:1:53:13:54:3:16:71:31:0:44:RobTopGames:45:RobTopGames:59::60::58::61::49:2:55:4,2,1,0,0,2,0,0,0,0,0,0:56:72,49,106,420,207,34,126,9:57:17,44,58,134,94,32,0:67:429182:29:1:30:163716";

test("parseLevel reads a rated demon with creator and song metadata", () => {
  const songs = parseSongs(
    "1~|~467339~|~2~|~At the Speed of Light~|~3~|~52~|~4~|~Dimrain47~|~5~|~9.56~|~6~|~~|~10~|~https%3A%2F%2Fexample.com%2Fsong.mp3~|~8~|~1"
  );
  const level = parseLevel(bloodbath, { creator: "Riot", songs });
  assert.equal(level.id, 10565740);
  assert.equal(level.name, "Bloodbath");
  assert.equal(level.author, "Riot");
  assert.equal(level.author_id, 503085);
  assert.equal(level.difficulty, "Extreme Demon");
  assert.equal(level.demon_difficulty, "Extreme");
  assert.equal(level.length, "Long");
  assert.equal(level.stars, 10);
  assert.equal(level.downloads, 202292403);
  assert.equal(level.likes, 5721044);
  assert.equal(level.featured, true);
  assert.equal(level.feature_tier, null);
  assert.equal(level.game_version, "2.1");
  assert.equal(level.song_id, 467339);
  assert.equal(level.song_type, "custom");
  assert.deepEqual(level.song, { id: 467339, name: "At the Speed of Light", artist: "Dimrain47" });
  assert.equal(level.copied_from_id, 7679228);
  assert.equal(level.description.startsWith("Whose blood"), true);
});

test("parseLevel treats an unrated level as N/A and keeps its official song ID", () => {
  const level = parseLevel(firstLevel, { creator: "real storm" });
  assert.equal(level.id, 128);
  assert.equal(level.name, "1st level");
  assert.equal(level.author, "real storm");
  assert.equal(level.difficulty, "N/A");
  assert.equal(level.demon_difficulty, null);
  assert.equal(level.length, "Medium");
  assert.equal(level.stars, 0);
  assert.equal(level.featured, false);
  assert.equal(level.song_id, 4);
  assert.equal(level.song_type, "official");
  assert.equal(level.song, null);
  assert.equal(level.uploaded_at, "2013-08-13T03:37:37.000Z");
  assert.equal(level.updated_at, "2017-02-28T15:21:34.000Z");
});

test("parseLevel reads non-demon difficulty and epic tiers", () => {
  const songs = parseSongs(
    "1~|~892764~|~2~|~Sharks & modus - Prism~|~3~|~49155~|~4~|~Sharks~|~5~|~10.16~|~10~|~https%3A%2F%2Faudio.ngfiles.com%2F892764.mp3"
  );
  const level = parseLevel(prism, { creator: "IIErickGDII", songs });
  assert.equal(level.difficulty, "Harder");
  assert.equal(level.demon_difficulty, null);
  assert.equal(level.stars, 7);
  assert.equal(level.featured, true);
  assert.equal(level.feature_tier, "epic");
  assert.equal(level.coins, 3);
  assert.equal(level.verified_coins, true);
  assert.equal(level.song?.name, "Sharks & modus - Prism");
  assert.equal(level.song?.artist, "Sharks");
});

test("parseLevel reads an easy demon from the weekly level", () => {
  const level = parseLevel(jingleJumps, { creator: "2Marley2" });
  assert.equal(level.difficulty, "Easy Demon");
  assert.equal(level.demon_difficulty, "Easy");
  assert.equal(level.stars, 10);
  assert.equal(level.length, "Long");
});

test("parseUser reads stats, role, socials, and demon breakdown", () => {
  const user = parseUser(robTop);
  assert.equal(user.username, "RobTop");
  assert.equal(user.user_id, 16);
  assert.equal(user.account_id, 71);
  assert.equal(user.stars, 4856);
  assert.equal(user.moons, 1793);
  assert.equal(user.diamonds, 13373);
  assert.equal(user.secret_coins, 20);
  assert.equal(user.user_coins, 356);
  assert.equal(user.demons, 9);
  assert.equal(user.creator_points, 1);
  assert.equal(user.global_rank, 163716);
  assert.equal(user.registered, true);
  assert.equal(user.role, "elder_moderator");
  assert.equal(user.youtube, "UCz_yk8mDSAnxJq0ar66L4sw");
  assert.equal(user.twitter, "RobTopGames");
  assert.equal(user.twitch, "RobTopGames");
  assert.deepEqual(user.demon_breakdown, {
    easy: 4,
    medium: 2,
    hard: 1,
    insane: 0,
    extreme: 0,
    platformer_easy: 2,
    platformer_medium: 0,
    platformer_hard: 0,
    platformer_insane: 0,
    platformer_extreme: 0,
    weekly: 0,
    gauntlet: 0
  });
});

test("parseLeaderboardEntry keeps rank and stats", () => {
  const entry = parseLeaderboardEntry(
    "1:MrSpaghetti:2:2989276:13:164:17:48393:6:1:9:459:10:9:11:20:51:12:14:0:15:2:16:1711800:3:392759:52:13427:8:112:46:371515:4:10052",
    4
  );
  assert.equal(entry.rank, 1);
  assert.equal(entry.username, "MrSpaghetti");
  assert.equal(entry.user_id, 2989276);
  assert.equal(entry.account_id, 1711800);
  assert.equal(entry.stars, 392759);
  assert.equal(entry.moons, 13427);
  assert.equal(entry.diamonds, 371515);
  assert.equal(entry.demons, 10052);
  assert.equal(entry.creator_points, 112);
  assert.equal(entry.user_coins, 48393);
});

test("parseCreators maps user IDs to cleaned names", () => {
  const creators = parseCreators("503085:Riot:37415|3277407:Zyzyx:88354|123:Name:With:Colon:456");
  assert.equal(creators.get("503085"), "Riot");
  assert.equal(creators.get("3277407"), "Zyzyx");
  assert.equal(creators.get("123"), "Name:With:Colon");
});

test("parseSongs handles multiple songs and ignores malformed entries", () => {
  const songs = parseSongs(
    "1~|~467339~|~2~|~At the Speed of Light~|~4~|~Dimrain47~:~1~|~223469~|~2~|~HyperioxX~|~4~|~ParagonX9~:~broken"
  );
  assert.equal(songs.size, 2);
  assert.deepEqual(songs.get(223469), { id: 223469, name: "HyperioxX", artist: "ParagonX9" });
});

test("cleanText removes control and bidi characters and truncates safely", () => {
  const raw = "  hello\u0000\u202E\u200Bworld\nnext  ";
  assert.equal(cleanText(raw, 100), "helloworld\nnext");
  assert.equal(cleanLine("  a\n\t b   c  ", 100), "a b c");
  assert.equal(cleanText("abcdef", 4), "abc…");
  assert.equal(cleanText("😀😀😀", 2), "😀…");
});

test("decodeBase64 handles URL-safe values and invalid input", () => {
  assert.equal(decodeBase64("SGVsbG8gR2VvbWV0cnkgRGFzaA=="), "Hello Geometry Dash");
  assert.equal(decodeBase64("not base64!"), "");
  assert.equal(decodeBase64(""), "");
});

test("formatGameVersion maps legacy and modern version codes", () => {
  assert.equal(formatGameVersion(1), "1.0");
  assert.equal(formatGameVersion(7), "1.6");
  assert.equal(formatGameVersion(10), "1.7");
  assert.equal(formatGameVersion(20), "2.0");
  assert.equal(formatGameVersion(21), "2.1");
  assert.equal(formatGameVersion(22), "2.2");
  assert.equal(formatGameVersion(0), null);
});

test("parseLevel ignores prototype keys in upstream data", () => {
  const level = parseLevel(
    "1:1:2:Test:9:__proto__:15:constructor:42:toString:43:__proto__:17::25::18:0"
  );
  assert.equal(level.difficulty, "N/A");
  assert.equal(level.length, null);
  assert.equal(level.feature_tier, null);
  assert.equal(parseUser("1:Test:2:1:16:2:49:__proto__").role, "player");
});

test("parseLevel keeps untrusted description text inert", () => {
  const payload = Buffer.from("<img src=x onerror=alert(1)>\u0000").toString("base64");
  const level = parseLevel(`1:1:2:Test:3:${payload}:6:2:9:10:18:1:17::25::15:0`);
  assert.equal(level.description, "<img src=x onerror=alert(1)>");
  assert.equal(level.name, "Test");
});

test("buildSearchParams maps official songs one above the documented ID", () => {
  const official = buildSearchParams({ searchType: "query", query: "Dash", songId: 1, page: 0 });
  assert.equal(official.song, 2);
  assert.equal(official.customSong, undefined);
  const lastOfficial = buildSearchParams({ searchType: "query", query: "Dash", songId: 22, page: 0 });
  assert.equal(lastOfficial.song, 23);
  const custom = buildSearchParams({
    searchType: "query",
    query: "Dash",
    songId: 467339,
    customSong: true,
    page: 0
  });
  assert.equal(custom.song, 467339);
  assert.equal(custom.customSong, 1);
});

test("buildSearchParams ignores query text for browse searches", () => {
  const params = buildSearchParams({ searchType: "most_liked", query: "ignored", page: 0 });
  assert.equal(params.str, "");
  assert.equal(params.type, 2);
});

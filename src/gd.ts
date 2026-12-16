import {
  CACHE_MAX_ENTRIES,
  CACHE_TTL_MS,
  GD_BASE_URL,
  GD_BINARY_VERSION,
  GD_COMMON_SECRET,
  GD_GAME_VERSION,
  REQUEST_TIMEOUT_MS
} from "./constants.js";

export type ResponseFormat = "markdown" | "json";
export type DifficultyFilter = "auto" | "easy" | "normal" | "hard" | "harder" | "insane" | "demon" | "na";
export type DemonDifficulty = "easy" | "medium" | "hard" | "insane" | "extreme";
export type LevelLength = "tiny" | "short" | "medium" | "long" | "xl" | "platformer";
export type RatedFilter = "any" | "rated" | "unrated";
export type SearchType =
  | "query"
  | "most_downloaded"
  | "most_liked"
  | "trending"
  | "recent"
  | "featured"
  | "awarded"
  | "hall_of_fame"
  | "daily_history"
  | "weekly_history"
  | "event_history";
export type LeaderboardBoard = "top" | "creators";
export type LeaderboardStat = "stars" | "moons" | "demons" | "user_coins";
export type TimelyKind = "daily" | "weekly";

export interface Song {
  id: number;
  name: string;
  artist: string;
}

export interface LevelSummary {
  id: number;
  name: string;
  author: string | null;
  author_id: number | null;
  description: string;
  difficulty: string;
  demon_difficulty: string | null;
  length: string | null;
  stars: number;
  downloads: number;
  likes: number;
  featured: boolean;
  feature_tier: string | null;
  coins: number;
  verified_coins: boolean;
  two_player: boolean;
  objects: number | null;
  game_version: string | null;
  song_id: number | null;
  song_type: string | null;
  song: Song | null;
  copied_from_id: number | null;
  uploaded_at: string | null;
  updated_at: string | null;
}

export interface DemonBreakdown {
  easy: number;
  medium: number;
  hard: number;
  insane: number;
  extreme: number;
  platformer_easy: number;
  platformer_medium: number;
  platformer_hard: number;
  platformer_insane: number;
  platformer_extreme: number;
  weekly: number;
  gauntlet: number;
}

export interface UserProfile {
  username: string;
  user_id: number;
  account_id: number;
  stars: number;
  moons: number;
  diamonds: number;
  secret_coins: number;
  user_coins: number;
  demons: number;
  creator_points: number;
  global_rank: number | null;
  registered: boolean;
  role: string;
  youtube: string | null;
  twitter: string | null;
  twitch: string | null;
  discord: string | null;
  instagram: string | null;
  tiktok: string | null;
  demon_breakdown: DemonBreakdown | null;
}

export interface LeaderboardEntry {
  rank: number;
  username: string;
  user_id: number;
  account_id: number;
  stars: number;
  moons: number;
  diamonds: number;
  demons: number;
  creator_points: number;
  secret_coins: number;
  user_coins: number;
}

export interface SearchLevelsOptions {
  query?: string;
  searchType: SearchType;
  difficulty?: DifficultyFilter[];
  demonDifficulty?: DemonDifficulty;
  length?: LevelLength;
  rated?: RatedFilter;
  featured?: boolean;
  epic?: boolean;
  original?: boolean;
  twoPlayer?: boolean;
  coins?: boolean;
  songId?: number;
  customSong?: boolean;
  page: number;
}

export interface SearchLevelsResult {
  levels: LevelSummary[];
  hasMore: boolean;
  page: number;
}

export interface DailyLevelResult {
  kind: TimelyKind;
  cycleIndex: number;
  timeLeftSeconds: number;
  level: LevelSummary;
}

const SEARCH_TYPE_CODES: Record<SearchType, number> = {
  query: 0,
  most_downloaded: 1,
  most_liked: 2,
  trending: 3,
  recent: 4,
  featured: 6,
  awarded: 11,
  hall_of_fame: 16,
  daily_history: 21,
  weekly_history: 22,
  event_history: 23
};

const DIFFICULTY_CODES: Record<DifficultyFilter, number> = {
  na: -1,
  demon: -2,
  auto: -3,
  easy: 1,
  normal: 2,
  hard: 3,
  harder: 4,
  insane: 5
};

const DEMON_DIFFICULTY_CODES: Record<DemonDifficulty, number> = {
  easy: 1,
  medium: 2,
  hard: 3,
  insane: 4,
  extreme: 5
};

const DEMON_DIFFICULTY_NAMES: Record<string, string> = {
  "3": "Easy",
  "4": "Medium",
  "0": "Hard",
  "5": "Insane",
  "6": "Extreme"
};

const RATED_DIFFICULTY_NAMES: Record<string, string> = {
  "10": "Easy",
  "20": "Normal",
  "30": "Hard",
  "40": "Harder",
  "50": "Insane"
};

const LENGTH_CODES: Record<LevelLength, number> = {
  tiny: 0,
  short: 1,
  medium: 2,
  long: 3,
  xl: 4,
  platformer: 5
};

const LENGTH_NAMES: Record<string, string> = {
  "0": "Tiny",
  "1": "Short",
  "2": "Medium",
  "3": "Long",
  "4": "XL",
  "5": "Platformer"
};

const FEATURE_TIERS: Record<string, string> = {
  "1": "epic",
  "2": "legendary",
  "3": "mythic"
};

const STAT_CODES: Record<LeaderboardStat, number> = {
  stars: 0,
  moons: 1,
  demons: 2,
  user_coins: 3
};

const ROLE_NAMES: Record<string, string> = {
  "0": "player",
  "1": "moderator",
  "2": "elder_moderator",
  "3": "leaderboard_moderator"
};

type GdEndpoint =
  | "getGJLevels21.php"
  | "downloadGJLevel22.php"
  | "getGJUserInfo20.php"
  | "getGJUsers20.php"
  | "getGJScores20.php"
  | "getGJDailyLevel.php";

interface CacheEntry {
  expiresAt: number;
  body: string;
}

const responseCache = new Map<string, CacheEntry>();

export class UpstreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UpstreamError";
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

function toInt(value: string | undefined): number {
  if (!value) return 0;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIsoDate(seconds: number): string | null {
  if (seconds <= 0) return null;
  const date = new Date(seconds * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function stripUnsafe(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, "")
    .trim();
}

function truncate(value: string, maxLength: number): string {
  const chars = Array.from(value);
  if (chars.length <= maxLength) return value;
  return `${chars.slice(0, Math.max(0, maxLength - 1)).join("")}…`;
}

export function cleanText(value: string, maxLength: number): string {
  return truncate(stripUnsafe(value), maxLength);
}

export function cleanLine(value: string, maxLength: number): string {
  return truncate(stripUnsafe(value).replace(/\s+/g, " "), maxLength);
}

function cleanOptional(value: string | undefined, maxLength: number): string | null {
  if (!value) return null;
  const cleaned = cleanLine(value, maxLength);
  return cleaned.length > 0 ? cleaned : null;
}

export function decodeBase64(value: string): string {
  if (!value) return "";
  const compact = value.replace(/\s+/g, "");
  if (compact.length % 4 === 1 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(compact)) return "";
  try {
    const normalized = compact.replace(/-/g, "+").replace(/_/g, "/");
    return Buffer.from(normalized, "base64").toString("utf8");
  } catch {
    return "";
  }
}

export function formatGameVersion(version: number): string | null {
  if (version >= 1 && version <= 7) return `1.${version - 1}`;
  if (version === 10) return "1.7";
  if (version >= 11) return `${Math.floor(version / 10)}.${version % 10}`;
  return null;
}

function parsePairs(raw: string): Record<string, string> {
  const parts = raw.split(":");
  const keys: Record<string, string> = Object.create(null);
  for (let index = 0; index + 1 < parts.length; index += 2) {
    const key = parts[index] ?? "";
    if (key) keys[key] = parts[index + 1] ?? "";
  }
  return keys;
}

function lookupName(map: Record<string, string>, key: string | undefined): string | null {
  if (!key || !Object.hasOwn(map, key)) return null;
  return map[key] ?? null;
}

export function parseCreators(raw: string): Map<string, string> {
  const creators = new Map<string, string>();
  for (const entry of raw.split("|")) {
    if (!entry) continue;
    const parts = entry.split(":");
    if (parts.length < 3) continue;
    const userId = parts[0] ?? "";
    const username = parts.slice(1, -1).join(":");
    if (userId) creators.set(userId, cleanLine(username, 80));
  }
  return creators;
}

export function parseSongs(raw: string): Map<number, Song> {
  const songs = new Map<number, Song>();
  if (!raw.trim()) return songs;
  const entries = raw.includes("~:~") ? raw.split("~:~") : [raw];
  for (const entry of entries) {
    if (!entry.includes("~|~")) continue;
    const parts = entry.split("~|~");
    const keys: Record<string, string> = Object.create(null);
    for (let index = 0; index + 1 < parts.length; index += 2) {
      const key = parts[index] ?? "";
      if (key) keys[key] = parts[index + 1] ?? "";
    }
    const id = toInt(keys["1"]);
    if (id <= 0) continue;
    songs.set(id, {
      id,
      name: cleanLine(keys["2"] ?? "Unknown song", 120),
      artist: cleanLine(keys["4"] ?? "Unknown artist", 80)
    });
  }
  return songs;
}

function parseUserSegment(raw: string): { userId: string; username: string; accountId: string } | null {
  if (!raw) return null;
  const parts = raw.split(":");
  if (parts.length < 3) return null;
  const username = parts.slice(1, -1).join(":");
  if (!username) return null;
  return {
    userId: parts[0] ?? "",
    username: cleanLine(username, 80),
    accountId: parts[parts.length - 1] ?? ""
  };
}

export function parseLevel(
  raw: string,
  options: { creator?: string | null; songs?: Map<number, Song> } = {}
): LevelSummary {
  const keys = parsePairs(raw);
  const id = toInt(keys["1"]);
  const stars = toInt(keys["18"]);
  const isDemon = keys["17"] === "1";
  const isAuto = keys["25"] === "1";
  const demonName = lookupName(DEMON_DIFFICULTY_NAMES, keys["43"]);
  let difficulty = "N/A";
  let demonDifficulty: string | null = null;
  if (isDemon) {
    difficulty = demonName ? `${demonName} Demon` : "Demon";
    demonDifficulty = demonName;
  } else if (isAuto) {
    difficulty = "Auto";
  } else {
    const rated = lookupName(RATED_DIFFICULTY_NAMES, keys["9"]);
    if (rated && stars > 0) difficulty = rated;
  }
  const customSongId = toInt(keys["35"]);
  const officialSongId = toInt(keys["12"]);
  const songId = customSongId > 0 ? customSongId : officialSongId > 0 ? officialSongId : null;
  const songType = customSongId > 0 ? "custom" : officialSongId > 0 ? "official" : null;
  const song = customSongId > 0 ? options.songs?.get(customSongId) ?? null : null;
  const featureTier = lookupName(FEATURE_TIERS, keys["42"]);
  const featureScore = toInt(keys["19"]);
  const copiedId = toInt(keys["30"]);
  const objectsRaw = keys["45"];
  const objects = objectsRaw !== undefined && objectsRaw !== "" ? toInt(objectsRaw) : null;
  return {
    id,
    name: cleanLine(keys["2"] ?? "Unnamed level", 120),
    author: options.creator ? cleanLine(options.creator, 80) : null,
    author_id: toInt(keys["6"]) || null,
    description: cleanText(decodeBase64(keys["3"] ?? ""), 1200),
    difficulty,
    demon_difficulty: demonDifficulty,
    length: lookupName(LENGTH_NAMES, keys["15"]),
    stars,
    downloads: toInt(keys["10"]),
    likes: toInt(keys["14"]),
    featured: featureScore > 0 || featureTier !== null,
    feature_tier: featureTier,
    coins: toInt(keys["37"]),
    verified_coins: keys["38"] === "1",
    two_player: keys["31"] === "1",
    objects,
    game_version: formatGameVersion(toInt(keys["13"])),
    song_id: songId,
    song_type: songType,
    song,
    copied_from_id: copiedId > 0 && copiedId !== id ? copiedId : null,
    uploaded_at: toIsoDate(toInt(keys["62"])),
    updated_at: toIsoDate(toInt(keys["63"]))
  };
}

function parseDemonBreakdown(raw: string | undefined): DemonBreakdown | null {
  if (!raw) return null;
  const values = raw.split(",").map((value) => toInt(value));
  if (values.length < 12) return null;
  return {
    easy: values[0] ?? 0,
    medium: values[1] ?? 0,
    hard: values[2] ?? 0,
    insane: values[3] ?? 0,
    extreme: values[4] ?? 0,
    platformer_easy: values[5] ?? 0,
    platformer_medium: values[6] ?? 0,
    platformer_hard: values[7] ?? 0,
    platformer_insane: values[8] ?? 0,
    platformer_extreme: values[9] ?? 0,
    weekly: values[10] ?? 0,
    gauntlet: values[11] ?? 0
  };
}

export function parseUser(raw: string): UserProfile {
  const keys = parsePairs(raw);
  const rank = toInt(keys["30"]);
  return {
    username: cleanLine(keys["1"] ?? "Unknown player", 80),
    user_id: toInt(keys["2"]),
    account_id: toInt(keys["16"]),
    stars: toInt(keys["3"]),
    moons: toInt(keys["52"]),
    diamonds: toInt(keys["46"]),
    secret_coins: toInt(keys["13"]),
    user_coins: toInt(keys["17"]),
    demons: toInt(keys["4"]),
    creator_points: toInt(keys["8"]),
    global_rank: rank > 0 ? rank : null,
    registered: keys["29"] === "1",
    role: lookupName(ROLE_NAMES, keys["49"] ?? "0") ?? "player",
    youtube: cleanOptional(keys["20"], 120),
    twitter: cleanOptional(keys["44"], 80),
    twitch: cleanOptional(keys["45"], 80),
    discord: cleanOptional(keys["58"], 80),
    instagram: cleanOptional(keys["59"], 80),
    tiktok: cleanOptional(keys["60"], 80),
    demon_breakdown: parseDemonBreakdown(keys["55"])
  };
}

export function parseLeaderboardEntry(raw: string, index: number): LeaderboardEntry {
  const keys = parsePairs(raw);
  const rank = toInt(keys["6"]);
  return {
    rank: rank > 0 ? rank : index + 1,
    username: cleanLine(keys["1"] ?? "Unknown player", 80),
    user_id: toInt(keys["2"]),
    account_id: toInt(keys["16"]),
    stars: toInt(keys["3"]),
    moons: toInt(keys["52"]),
    diamonds: toInt(keys["46"]),
    demons: toInt(keys["4"]),
    creator_points: toInt(keys["8"]),
    secret_coins: toInt(keys["13"]),
    user_coins: toInt(keys["17"])
  };
}

async function readTextLimited(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        throw new UpstreamError("The level data is too large to inspect.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(merged);
}

async function gdRequest(
  endpoint: GdEndpoint,
  params: Record<string, string | number>,
  signal: AbortSignal | undefined,
  ttlMs = CACHE_TTL_MS
): Promise<string> {
  const payload = new URLSearchParams({
    secret: GD_COMMON_SECRET,
    gameVersion: GD_GAME_VERSION,
    binaryVersion: GD_BINARY_VERSION
  });
  for (const [key, value] of Object.entries(params)) payload.set(key, String(value));
  const cacheKey = `${endpoint}?${payload.toString()}`;
  const cached = responseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    responseCache.delete(cacheKey);
    responseCache.set(cacheKey, cached);
    return cached.body;
  }
  if (cached) responseCache.delete(cacheKey);
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const combined = signal ? AbortSignal.any([signal, timeout]) : timeout;
  let response: Response;
  try {
    response = await fetch(`${GD_BASE_URL}/${endpoint}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "",
        Accept: "text/plain"
      },
      body: payload.toString(),
      signal: combined,
      redirect: "error"
    });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new UpstreamError("Geometry Dash servers took too long to respond. Try again shortly.");
    }
    throw new UpstreamError("Could not reach Geometry Dash servers. Try again shortly.");
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new UpstreamError(`Geometry Dash servers returned HTTP ${response.status}. Try again shortly.`);
  }
  let body: string;
  try {
    body = await readTextLimited(response, 12_000_000);
  } catch (error) {
    if (error instanceof UpstreamError) throw error;
    if (error instanceof Error && error.name === "AbortError") throw error;
    if (error instanceof Error && error.name === "TimeoutError") {
      throw new UpstreamError("Geometry Dash servers took too long to respond. Try again shortly.");
    }
    throw new UpstreamError("Could not read the response from Geometry Dash servers. Try again shortly.");
  }
  if (body.trimStart().startsWith("<")) {
    throw new UpstreamError("Geometry Dash servers returned an unexpected response. Try again shortly.");
  }
  if (responseCache.size >= CACHE_MAX_ENTRIES) {
    const oldest = responseCache.keys().next().value;
    if (oldest !== undefined) responseCache.delete(oldest);
  }
  responseCache.set(cacheKey, { expiresAt: Date.now() + ttlMs, body });
  return body;
}

export const OFFICIAL_SONG_MAX = 22;

export function buildSearchParams(options: SearchLevelsOptions): Record<string, string | number> {
  const params: Record<string, string | number> = {
    type: SEARCH_TYPE_CODES[options.searchType],
    page: options.page,
    total: 0,
    str: options.searchType === "query" ? options.query ?? "" : ""
  };
  if (options.difficulty && options.difficulty.length > 0) {
    params.diff = options.difficulty.map((value) => DIFFICULTY_CODES[value]).join(",");
    if (options.demonDifficulty) params.demonFilter = DEMON_DIFFICULTY_CODES[options.demonDifficulty];
  }
  if (options.length) params.len = LENGTH_CODES[options.length];
  if (options.rated === "rated") params.star = 1;
  if (options.rated === "unrated") params.noStar = 1;
  if (options.featured) params.featured = 1;
  if (options.epic) params.epic = 1;
  if (options.original) params.original = 1;
  if (options.twoPlayer) params.twoPlayer = 1;
  if (options.coins) params.coins = 1;
  if (options.songId) {
    params.song = options.customSong ? options.songId : options.songId + 1;
    if (options.customSong) params.customSong = 1;
  }
  return params;
}

export async function searchLevels(
  options: SearchLevelsOptions,
  signal?: AbortSignal
): Promise<SearchLevelsResult> {
  const params = buildSearchParams(options);
  const raw = await gdRequest("getGJLevels21.php", params, signal);
  if (!raw || raw === "-1") return { levels: [], hasMore: false, page: options.page };
  const segments = raw.split("#");
  const creators = parseCreators(segments[1] ?? "");
  const songs = parseSongs(segments[2] ?? "");
  const levels = (segments[0] ?? "")
    .split("|")
    .filter(Boolean)
    .map((entry) => {
      const keys = parsePairs(entry);
      return parseLevel(entry, { creator: creators.get(keys["6"] ?? "") ?? null, songs });
    });
  const pageInfo = (segments[3] ?? "").split(":").map((part) => toInt(part));
  const total = pageInfo[0] ?? 0;
  const offset = pageInfo[1] ?? options.page * 10;
  const rawCount = levels.length;
  const totalKnown = total > 0 && total < 9999;
  const hasMore = options.page < 49 && (totalKnown ? offset + rawCount < total : rawCount >= 10);
  return { levels, hasMore, page: options.page };
}

export async function getLevel(levelId: number, signal?: AbortSignal): Promise<LevelSummary> {
  const downloadPromise = gdRequest("downloadGJLevel22.php", { levelID: levelId }, signal, 60_000);
  const searchPromise = gdRequest(
    "getGJLevels21.php",
    { type: 0, str: levelId, page: 0, total: 0 },
    signal
  ).catch(() => null);
  const [downloadResult, searchResult] = await Promise.allSettled([downloadPromise, searchPromise]);
  if (downloadResult.status === "rejected") throw downloadResult.reason;
  const raw = downloadResult.value;
  if (!raw || raw === "-1") {
    throw new NotFoundError(`Level ${levelId} was not found. Check the ID and try again.`);
  }
  const segments = raw.split("#");
  const user = parseUserSegment(segments[3] ?? "");
  const downloadSongs = parseSongs(segments[4] ?? "");
  let metaLevel: LevelSummary | null = null;
  let metaSongs = new Map<number, Song>();
  if (searchResult.status === "fulfilled" && searchResult.value && searchResult.value !== "-1") {
    const searchSegments = searchResult.value.split("#");
    const creators = parseCreators(searchSegments[1] ?? "");
    metaSongs = parseSongs(searchSegments[2] ?? "");
    const first = (searchSegments[0] ?? "").split("|").filter(Boolean)[0];
    if (first) {
      const keys = parsePairs(first);
      if (toInt(keys["1"]) === levelId) {
        metaLevel = parseLevel(first, {
          creator: creators.get(keys["6"] ?? "") ?? null,
          songs: metaSongs
        });
      }
    }
  }
  const songs = new Map<number, Song>([...metaSongs, ...downloadSongs]);
  const base = parseLevel(segments[0] ?? "", { creator: user?.username ?? null, songs });
  if (!metaLevel) return base;
  return {
    ...base,
    author: base.author ?? metaLevel.author,
    author_id: base.author_id ?? metaLevel.author_id,
    description: base.description || metaLevel.description,
    difficulty: base.difficulty !== "N/A" ? base.difficulty : metaLevel.difficulty,
    demon_difficulty: base.demon_difficulty ?? metaLevel.demon_difficulty,
    length: base.length ?? metaLevel.length,
    featured: base.featured || metaLevel.featured,
    feature_tier: base.feature_tier ?? metaLevel.feature_tier,
    song_id: base.song_id ?? metaLevel.song_id,
    song_type: base.song_type ?? metaLevel.song_type,
    song: base.song ?? metaLevel.song,
    copied_from_id: base.copied_from_id ?? metaLevel.copied_from_id
  };
}

export async function getDailyLevel(kind: TimelyKind, signal?: AbortSignal): Promise<DailyLevelResult> {
  const metaRaw = await gdRequest(
    "getGJDailyLevel.php",
    { type: kind === "daily" ? 0 : 1 },
    signal,
    60_000
  );
  const [cycleRaw, timeRaw] = metaRaw.split("|");
  const cycleIndex = toInt(cycleRaw);
  const timeLeftSeconds = toInt(timeRaw);
  if (cycleIndex <= 0) {
    throw new UpstreamError(`Geometry Dash did not return a current ${kind} level. Try again shortly.`);
  }
  const raw = await gdRequest(
    "downloadGJLevel22.php",
    { levelID: kind === "daily" ? -1 : -2 },
    signal,
    60_000
  );
  if (!raw || raw === "-1") {
    throw new UpstreamError(`Geometry Dash did not return the current ${kind} level. Try again shortly.`);
  }
  const segments = raw.split("#");
  const user = parseUserSegment(segments[3] ?? "");
  const songs = parseSongs(segments[4] ?? "");
  const level = parseLevel(segments[0] ?? "", { creator: user?.username ?? null, songs });
  return { kind, cycleIndex, timeLeftSeconds, level };
}

export async function getUser(accountId: number, signal?: AbortSignal): Promise<UserProfile> {
  const raw = await gdRequest("getGJUserInfo20.php", { targetAccountID: accountId }, signal, 60_000);
  if (!raw || raw === "-1") {
    throw new NotFoundError(`No player was found with account ID ${accountId}. Check the ID and try again.`);
  }
  return parseUser(raw);
}

export async function findUser(username: string, signal?: AbortSignal): Promise<UserProfile> {
  const raw = await gdRequest(
    "getGJUsers20.php",
    { str: username, page: 0, total: 0 },
    signal,
    60_000
  );
  if (!raw || raw === "-1") {
    throw new NotFoundError(`No player was found with username "${username}". Try a different spelling.`);
  }
  const first = raw.split("#")[0] ?? "";
  if (!first) {
    throw new NotFoundError(`No player was found with username "${username}". Try a different spelling.`);
  }
  const searchProfile = parseUser(first);
  if (searchProfile.account_id > 0) {
    try {
      return await getUser(searchProfile.account_id, signal);
    } catch (error) {
      if (signal?.aborted) throw error;
      return searchProfile;
    }
  }
  return searchProfile;
}

export async function getLeaderboard(
  board: LeaderboardBoard,
  stat: LeaderboardStat,
  count: number,
  signal?: AbortSignal
): Promise<LeaderboardEntry[]> {
  const params: Record<string, string | number> = { type: board, count };
  if (board === "top") params.stat = STAT_CODES[stat];
  const raw = await gdRequest("getGJScores20.php", params, signal);
  if (raw === "-1") {
    throw new UpstreamError("Geometry Dash did not return leaderboard data. Try again shortly.");
  }
  if (!raw) return [];
  return raw
    .split("|")
    .filter(Boolean)
    .slice(0, count)
    .map((entry, index) => parseLeaderboardEntry(entry, index));
}

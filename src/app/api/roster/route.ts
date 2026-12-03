import { NextResponse } from "next/server";
import { revalidateTag, unstable_cache } from "next/cache";
import {
  characterSlug,
  getBlizzardToken,
  inferRole,
  mapWithConcurrency,
} from "@/lib/blizzard";

export const runtime = "nodejs";
export const maxDuration = 60;

const CACHE_TTL_SECONDS = 60 * 60;
const ROSTER_CACHE_TAG = "wow-roster";

interface BlizzardCharacter {
  name?: string;
  surname?: string;
  slug?: string;
  level?: number | string;
  playable_class?: { id?: number; name?: string };
  playable_race?: { id?: number; name?: string };
  faction?: { type?: string };
}

interface BlizzardRosterEntry {
  rank?: number | string;
  character?: BlizzardCharacter;
}

interface BlizzardGuild {
  name?: string;
  faction?: { type?: string };
  ruleset?: { id?: number; name?: string };
}

interface RosterMember {
  name: string;
  slug: string | null;
  level: number | null;
  classId: number | null;
  className: string | null;
  raceId: number | null;
  raceName: string | null;
  faction: string | null;
  rank: number;
  found: boolean;
  render: string | null;
  lastLogin: number | null;
  avgIlvl: number | null;
  gearScore: number | null;
  specName: string | null;
  talentSplit: string | null;
  role: string | null;
  professions: Array<{ name: string; skill: number | null }>;
}

interface RosterPayload {
  guild: string;
  guildSlug: string;
  faction: string | null;
  region: string;
  ruleset: string | null;
  rulesetId: number | null;
  sourceMode: "blizzard_forever_auto";
  updatedAt: string;
  fromCache: boolean;
  total: number;
  members: RosterMember[];
}

class IncompleteRosterError extends Error {
  constructor(public readonly payload: RosterPayload, failures: number) {
    super(`${failures} consultas de personagens falharam.`);
  }
}

const rosterRequests = new Map<string, Promise<RosterPayload>>();
let incompleteCache: { key: string; expiresAt: number; payload: RosterPayload } | null = null;

function guildSlugFromName(name: string) {
  return name
    .normalize("NFC")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/['’]/g, "")
    .replace(/\s+/g, "-");
}

function finiteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Repete em 429/5xx/erro de rede; 404 (sem dados) retorna null sem repetir.
async function getOptionalBlizzardJson<T>(
  url: string,
  token: string,
  stats: { failed: number }
): Promise<T | null> {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const response = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (response.ok) return (await response.json()) as T;
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        if (response.status !== 404) {
          stats.failed++;
          console.error(`Falha ao consultar dados do personagem (HTTP ${response.status}).`);
        }
        return null;
      }
      if (attempt === 3) break;
      const retryAfter = Number(response.headers.get("retry-after"));
      await sleep(
        Number.isFinite(retryAfter) && retryAfter > 0
          ? Math.min(retryAfter * 1000, 3000)
          : 400 * 2 ** attempt
      );
    } catch (error) {
      if (attempt === 3) {
        console.error("Falha ao consultar dados do personagem:", error);
        break;
      }
      await sleep(400 * 2 ** attempt);
    }
  }
  stats.failed++;
  return null;
}

// Busca render, talentos e item level para que os cards já cheguem completos.
async function enrichMember(
  member: RosterMember,
  region: string,
  namespace: string,
  token: string,
  stats: { failed: number }
): Promise<RosterMember> {
  if (!member.found) return member;

  const base = `https://${region}.api.blizzard.com/profile/wow/character/${characterSlug(member.name)}`;
  const query = `namespace=${namespace}&locale=pt_BR`;
  const [profile, specs, media, professionData] = await Promise.all([
    getOptionalBlizzardJson<{
      last_login_timestamp?: number;
      equipped_item_level?: number;
      average_item_level?: number;
    }>(`${base}?${query}`, token, stats),
    getOptionalBlizzardJson<{
      specialization_groups?: Array<{
        is_active?: boolean;
        specializations?: Array<{
          specialization_name?: string;
          specialization?: { name?: string };
          spent_points?: number;
        }>;
      }>;
    }>(`${base}/specializations?${query}`, token, stats),
    getOptionalBlizzardJson<{ assets?: Array<{ key?: string; value?: string }> }>(
      `${base}/character-media?${query}`,
      token,
      stats
    ),
    getOptionalBlizzardJson<{
      primaries?: Array<{
        profession?: { name?: string };
        skill_points?: number;
        tiers?: Array<{ skill_points?: number }>;
      }>;
    }>(`${base}/professions?${query}`, token, stats),
  ]);

  const professions = (professionData?.primaries || [])
    .map((entry) => ({
      name: entry.profession?.name || "",
      skill: finiteNumber(
        entry.skill_points ?? entry.tiers?.[0]?.skill_points
      ),
    }))
    .filter((profession) => profession.name)
    .slice(0, 2);

  const groups = specs?.specialization_groups || [];
  const trees = (
    (groups.find((group) => group.is_active) || groups[0])?.specializations || []
  ).map((tree) => ({
    name: tree.specialization_name || tree.specialization?.name || "",
    points: tree.spent_points || 0,
  }));
  const mainTree = [...trees].sort((a, b) => b.points - a.points)[0];

  return {
    ...member,
    render:
      media?.assets?.find((asset) => asset.key === "main-raw")?.value ||
      media?.assets?.find((asset) => asset.key === "main")?.value ||
      media?.assets?.find((asset) => asset.key === "inset")?.value ||
      null,
    lastLogin: finiteNumber(profile?.last_login_timestamp),
    avgIlvl: finiteNumber(
      profile?.equipped_item_level ?? profile?.average_item_level
    ),
    specName: mainTree?.points ? mainTree.name || null : null,
    talentSplit: trees.length ? trees.map((tree) => tree.points).join("/") : null,
    role: mainTree?.points ? inferRole(mainTree.name || null) : null,
    professions,
  };
}

async function getBlizzardJson<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 250);
    throw new Error(`Falha ao consultar a guilda na Blizzard (HTTP ${response.status}). ${detail}`);
  }

  return (await response.json()) as T;
}

async function loadRoster(region: string, guildName: string, guildSlug: string) {
  const namespace = `profile-forever-${region}`;

    const token = await getBlizzardToken();
    const guildUrl = `https://${region}.api.blizzard.com/data/wow/guild/${encodeURIComponent(guildSlug)}`;
    const query = `namespace=${namespace}&locale=pt_BR`;
    const [guild, rosterData] = await Promise.all([
      getBlizzardJson<BlizzardGuild>(`${guildUrl}?${query}`, token),
      getBlizzardJson<{ members?: BlizzardRosterEntry[] }>(
        `${guildUrl}/roster?${query}`,
        token
      ),
    ]);

    const rawMembers = Array.isArray(rosterData.members)
      ? rosterData.members
      : [];
    const baseMembers = rawMembers.map(({ character = {}, rank }) => {
      const level = finiteNumber(character.level);
      const fullName = [character.name, character.surname]
        .filter(Boolean)
        .join(" ")
        .trim();

      return {
        name: fullName || character.slug || "Personagem sem nome",
        slug: character.slug || null,
        level,
        classId: finiteNumber(character.playable_class?.id),
        className: character.playable_class?.name || null,
        raceId: finiteNumber(character.playable_race?.id),
        raceName: character.playable_race?.name || null,
        faction: character.faction?.type || guild.faction?.type || null,
        rank: finiteNumber(rank) ?? 99,
        found: level !== null && level >= 10,
        render: null,
        lastLogin: null,
        avgIlvl: null,
        gearScore: null,
        specName: null,
        talentSplit: null,
        role: null,
        professions: [],
      } satisfies RosterMember;
    });

    const stats = { failed: 0 };
    const members = await mapWithConcurrency(baseMembers, 5, (member) =>
      enrichMember(member, region, namespace, token, stats)
    );

    members.sort(
      (a, b) =>
        a.rank - b.rank ||
        (b.level ?? 0) - (a.level ?? 0) ||
        a.name.localeCompare(b.name, "pt-BR")
    );

    const payload: RosterPayload = {
      guild: guild.name || guildName,
      guildSlug,
      faction: guild.faction?.type || null,
      region,
      ruleset: guild.ruleset?.name || null,
      rulesetId: finiteNumber(guild.ruleset?.id),
      sourceMode: "blizzard_forever_auto",
      updatedAt: new Date().toISOString(),
      fromCache: false,
      total: members.length,
      members,
    };

    if (stats.failed) throw new IncompleteRosterError(payload, stats.failed);
    return payload;
}

function loadRosterOnce(region: string, guildName: string, guildSlug: string) {
  const key = JSON.stringify([region, guildName, guildSlug]);
  const existing = rosterRequests.get(key);
  if (existing) return existing;

  const request = loadRoster(region, guildName, guildSlug).finally(() => {
    rosterRequests.delete(key);
  });
  rosterRequests.set(key, request);
  return request;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const region = (process.env.WOW_REGION || "us").toLowerCase();
  const guildName = process.env.WOW_GUILD_NAME || "Capivaros Templários";
  const guildSlug = process.env.WOW_GUILD_SLUG || guildSlugFromName(guildName);
  const cacheKey = JSON.stringify([region, guildName, guildSlug]);

  try {
    if (searchParams.get("refresh") === "1") {
      incompleteCache = null;
      revalidateTag(ROSTER_CACHE_TAG, { expire: 0 });
      revalidateTag("wow-character", { expire: 0 });
      return NextResponse.redirect(new URL("/api/roster", request.url), 303);
    }

    if (incompleteCache?.key === cacheKey && incompleteCache.expiresAt > Date.now()) {
      return NextResponse.json({ ...incompleteCache.payload, fromCache: true });
    }

    let fetchedPayload: RosterPayload | undefined;
    const getCachedRoster = unstable_cache(
      async (cacheRegion: string, cacheGuildName: string, cacheGuildSlug: string) => {
        fetchedPayload = await loadRosterOnce(cacheRegion, cacheGuildName, cacheGuildSlug);
        return fetchedPayload;
      },
      ["wow-roster-v1"],
      { revalidate: CACHE_TTL_SECONDS, tags: [ROSTER_CACHE_TAG] }
    );
    const payload = await getCachedRoster(region, guildName, guildSlug);
    incompleteCache = null;
    return NextResponse.json({ ...payload, fromCache: fetchedPayload !== payload });
  } catch (error: unknown) {
    if (error instanceof IncompleteRosterError) {
      console.error("Roster incompleto:", error.message);
      incompleteCache = {
        key: cacheKey,
        expiresAt: Date.now() + 20_000,
        payload: error.payload,
      };
      return NextResponse.json(error.payload);
    }
    const message =
      error instanceof Error ? error.message : "Erro desconhecido na API da Blizzard.";

    return NextResponse.json({ error: message }, { status: 502 });
  }
}

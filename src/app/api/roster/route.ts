import { NextResponse } from "next/server";

export const runtime = "nodejs";

const CACHE_TTL_MS = 5 * 60 * 1000;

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

let memoryCache: { timestamp: number; payload: RosterPayload } | null = null;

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

async function getBlizzardToken() {
  const clientId = process.env.BLIZZARD_CLIENT_ID;
  const clientSecret = process.env.BLIZZARD_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Configure BLIZZARD_CLIENT_ID e BLIZZARD_CLIENT_SECRET para carregar a guilda."
    );
  }

  const response = await fetch("https://oauth.battle.net/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`Falha ao autenticar na Blizzard (HTTP ${response.status}).`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("A Blizzard não retornou um token de acesso.");
  }

  return data.access_token;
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

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const forceRefresh = searchParams.get("refresh") === "1";

  if (
    !forceRefresh &&
    memoryCache &&
    Date.now() - memoryCache.timestamp < CACHE_TTL_MS
  ) {
    return NextResponse.json({
      ...memoryCache.payload,
      fromCache: true,
    });
  }

  const region = (process.env.WOW_REGION || "us").toLowerCase();
  const guildName = process.env.WOW_GUILD_NAME || "Capivaros Templários";
  const guildSlug =
    process.env.WOW_GUILD_SLUG || guildSlugFromName(guildName);
  const namespace = `profile-forever-${region}`;

  try {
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
    const members = rawMembers.map(({ character = {}, rank }) => {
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
      } satisfies RosterMember;
    });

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

    memoryCache = { timestamp: Date.now(), payload };
    return NextResponse.json(payload);
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Erro desconhecido na API da Blizzard.";

    return NextResponse.json({ error: message }, { status: 502 });
  }
}

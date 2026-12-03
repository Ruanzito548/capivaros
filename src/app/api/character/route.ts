import { NextResponse } from "next/server";

export const runtime = "nodejs";

interface BlizzardCharacterProfile {
  name?: string;
  surname?: string;
  level?: number;
  character_class?: { id?: number };
  race?: { id?: number };
  gender?: { type?: string };
  faction?: { type?: string };
  last_login_timestamp?: number;
  ruleset?: { name?: string };
  equipped_item_level?: number;
  average_item_level?: number;
}

interface BlizzardEquipmentItem {
  slot?: { type?: string; name?: string };
  item?: { id?: number };
  id?: number;
  name?: string;
  quality?: { type?: string };
  level?: { value?: number } | number;
  media?: {
    assets?: Array<{ key?: string; value?: string }>;
    key?: { href?: string };
  };
}

interface BlizzardSpecialization {
  specialization_name?: string;
  specialization?: { name?: string };
  spent_points?: number;
  talents?: Array<{
    talent_rank?: number;
    name?: string;
    spell?: { id?: number; name?: string };
    spell_tooltip?: {
      description?: string;
      spell?: { id?: number; name?: string };
    };
  }>;
}

interface BlizzardStats {
  health?: unknown;
  power?: unknown;
  power_type?: { name?: string };
  strength?: unknown;
  agility?: unknown;
  stamina?: unknown;
  intellect?: unknown;
  spirit?: unknown;
  armor?: unknown;
  defense?: unknown;
  dodge?: unknown;
  parry?: unknown;
  block?: unknown;
  attack_power?: unknown;
  melee_crit?: unknown;
  ranged_crit?: unknown;
  spell_power?: unknown;
  spell_crit?: unknown;
  mana_regen?: unknown;
}

function characterSlug(name: string) {
  return encodeURIComponent(
    name.normalize("NFC").trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, "-")
  );
}

function numericValue(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "object" && value !== null) {
    const record = value as { effective?: unknown; value?: unknown };
    if (typeof record.effective === "number") return record.effective;
    if (typeof record.value === "number") return record.value;
  }

  return null;
}

function inferRole(specName: string | null) {
  const spec = (specName || "").toLocaleLowerCase("pt-BR");
  if (/protection|guardian|tank|proteção|guardião/.test(spec)) return "TANK";
  if (/restoration|holy|discipline|restauração|sagrado|disciplina/.test(spec)) {
    return "HEALER";
  }
  return specName ? "DPS" : null;
}

async function getBlizzardToken() {
  const clientId = process.env.BLIZZARD_CLIENT_ID;
  const clientSecret = process.env.BLIZZARD_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Configure BLIZZARD_CLIENT_ID e BLIZZARD_CLIENT_SECRET para consultar personagens."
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

async function getOptionalJson<T>(
  url: string,
  token: string,
  label: string,
  warnings: string[]
): Promise<T | null> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });

  if (!response.ok) {
    const warning = `${label} indisponíveis (HTTP ${response.status}).`;
    if (!warnings.includes(warning)) warnings.push(warning);
    return null;
  }

  return (await response.json()) as T;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const name = searchParams.get("name")?.trim();

  if (!name) {
    return NextResponse.json(
      { error: "Nome completo do personagem é obrigatório." },
      { status: 400 }
    );
  }

  const region = (process.env.WOW_REGION || "us").toLowerCase();
  const namespace = `profile-forever-${region}`;
  const base = `https://${region}.api.blizzard.com/profile/wow/character/${characterSlug(name)}`;
  const query = `namespace=${namespace}&locale=pt_BR`;

  try {
    const token = await getBlizzardToken();
    const profileResponse = await fetch(`${base}?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    if (profileResponse.status === 404) {
      return NextResponse.json(
        {
          error:
            "Perfil indisponível. Personagens abaixo do nível 10, que ainda não deslogaram após atingir esse nível ou que desativaram a exibição pública podem não ter perfil acessível.",
        },
        { status: 404 }
      );
    }

    if (!profileResponse.ok) {
      const detail = (await profileResponse.text()).slice(0, 250);
      throw new Error(
        `Falha ao consultar personagem (HTTP ${profileResponse.status}). ${detail}`
      );
    }

    const profile = (await profileResponse.json()) as BlizzardCharacterProfile;
    const warnings: string[] = [];
    const [equipmentData, specializationData, statsData, mediaData] =
      await Promise.all([
        getOptionalJson<{ equipped_items?: BlizzardEquipmentItem[] }>(
          `${base}/equipment?${query}`,
          token,
          "Equipamentos",
          warnings
        ),
        getOptionalJson<{
          specialization_groups?: Array<{
            is_active?: boolean;
            specializations?: BlizzardSpecialization[];
          }>;
        }>(
          `${base}/specializations?${query}`,
          token,
          "Talentos",
          warnings
        ),
        getOptionalJson<BlizzardStats>(
          `${base}/statistics?${query}`,
          token,
          "Atributos",
          warnings
        ),
        getOptionalJson<{
          assets?: Array<{ key?: string; value?: string }>;
        }>(`${base}/character-media?${query}`, token, "Imagem", warnings),
      ]);

    const equipment = await Promise.all(
      (equipmentData?.equipped_items || []).map(async (item) => {
        let icon =
          item.media?.assets?.find((asset) => asset.key === "icon")?.value || null;
        const mediaHref = item.media?.key?.href;

        if (!icon && mediaHref) {
          const itemMedia = await getOptionalJson<{
            assets?: Array<{ key?: string; value?: string }>;
          }>(mediaHref, token, "Ícones dos equipamentos", warnings);
          icon =
            itemMedia?.assets?.find((asset) => asset.key === "icon")?.value ||
            null;
        }

        return {
          slot: item.slot?.type || "",
          slotName: item.slot?.name || "",
          itemId: item.item?.id ?? item.id ?? null,
          name: item.name || "Item",
          quality: item.quality?.type || "COMMON",
          level:
            typeof item.level === "number"
              ? item.level
              : item.level?.value ?? null,
          icon,
        };
      })
    );

    const groups = specializationData?.specialization_groups || [];
    const activeGroup = groups.find((group) => group.is_active) || groups[0];
    const specializations = (activeGroup?.specializations || []).map((tree) => ({
      name:
        tree.specialization_name ||
        tree.specialization?.name ||
        "Árvore de talentos",
      spentPoints: tree.spent_points || 0,
      talents: (tree.talents || []).map((talent) => ({
        rank: talent.talent_rank || 1,
        spellId: talent.spell_tooltip?.spell?.id || talent.spell?.id || null,
        name:
          talent.spell_tooltip?.spell?.name ||
          talent.spell?.name ||
          talent.name ||
          "Talento",
        description: talent.spell_tooltip?.description || "",
      })),
    }));

    const stats = statsData
      ? {
          health: numericValue(statsData.health),
          power: numericValue(statsData.power),
          powerType: statsData.power_type?.name || "Mana",
          strength: numericValue(statsData.strength),
          agility: numericValue(statsData.agility),
          stamina: numericValue(statsData.stamina),
          intellect: numericValue(statsData.intellect),
          spirit: numericValue(statsData.spirit),
          armor: numericValue(statsData.armor),
          defense: numericValue(statsData.defense),
          dodge: numericValue(statsData.dodge),
          parry: numericValue(statsData.parry),
          block: numericValue(statsData.block),
          attackPower: numericValue(statsData.attack_power),
          meleeCrit: numericValue(statsData.melee_crit),
          rangedCrit: numericValue(statsData.ranged_crit),
          spellPower: numericValue(statsData.spell_power),
          spellCrit: numericValue(statsData.spell_crit),
          manaRegen: numericValue(statsData.mana_regen),
        }
      : null;

    const mainTree = [...specializations].sort(
      (a, b) => b.spentPoints - a.spentPoints
    )[0];
    const fullName =
      [profile.name, profile.surname].filter(Boolean).join(" ") || name;

    return NextResponse.json({
      name: fullName,
      level: profile.level ?? null,
      classId: profile.character_class?.id ?? null,
      raceId: profile.race?.id ?? null,
      gender: profile.gender?.type || "MALE",
      faction: profile.faction?.type || null,
      lastLogin: profile.last_login_timestamp ?? null,
      ruleset: profile.ruleset?.name || null,
      render:
        mediaData?.assets?.find((asset) => asset.key === "main-raw")?.value ||
        mediaData?.assets?.find((asset) => asset.key === "main")?.value ||
        mediaData?.assets?.find((asset) => asset.key === "inset")?.value ||
        null,
      equipment,
      specializations,
      stats,
      specName: mainTree?.name || null,
      talentSplit: specializations.length
        ? specializations.map((tree) => tree.spentPoints).join("/")
        : null,
      role: inferRole(mainTree?.name || null),
      avgIlvl:
        profile.equipped_item_level ?? profile.average_item_level ?? null,
      gearScore: null,
      warnings,
      fetchedAt: new Date().toISOString(),
    });
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Erro desconhecido na API da Blizzard.";

    return NextResponse.json({ error: message }, { status: 502 });
  }
}

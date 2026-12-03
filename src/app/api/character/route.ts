import { NextResponse } from "next/server";
import { unstable_cache } from "next/cache";
import { characterSlug, getBlizzardToken, inferRole } from "@/lib/blizzard";
import { getTalentLayouts } from "@/lib/blizzard-talents";
import { matchTalentTrees } from "@/lib/talent-tree";

export const runtime = "nodejs";
export const maxDuration = 60;

class CharacterNotFoundError extends Error {}

class IncompleteCharacterError extends Error {
  constructor(public readonly data: unknown, warnings: string[]) {
    super(warnings.join(" "));
  }
}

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
  armor?: { value?: number; display?: { display_string?: string } };
  stats?: Array<{
    value?: number;
    type?: { name?: string };
    display?: { display_string?: string };
  }>;
  weapon?: {
    damage?: { display_string?: string };
    attack_speed?: { display_string?: string };
    dps?: { display_string?: string };
  };
  enchantments?: Array<{ display_string?: string }>;
  spells?: Array<{ description?: string }>;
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
    talent?: { id?: number; name?: string };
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

async function loadCharacter(name: string, region: string) {
  const namespace = `profile-forever-${region}`;
  const base = `https://${region}.api.blizzard.com/profile/wow/character/${characterSlug(name)}`;
  const query = `namespace=${namespace}&locale=pt_BR`;

    const token = await getBlizzardToken();
    const profileResponse = await fetch(`${base}?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    if (profileResponse.status === 404) {
      throw new CharacterNotFoundError(
        "Perfil indisponível. Personagens abaixo do nível 10, que ainda não deslogaram após atingir esse nível ou que desativaram a exibição pública podem não ter perfil acessível."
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
          attributes: [
            item.weapon?.damage?.display_string,
            item.weapon?.attack_speed?.display_string,
            item.weapon?.dps?.display_string,
            item.armor?.display?.display_string ??
              (item.armor?.value != null ? `${item.armor.value} Armadura` : undefined),
            ...(item.stats ?? []).map((stat) =>
              stat.display?.display_string ??
              (stat.value != null && stat.type?.name
                ? `${stat.value >= 0 ? "+" : ""}${stat.value} ${stat.type.name}`
                : undefined)
            ),
            ...(item.enchantments ?? []).map((enchantment) => enchantment.display_string),
            ...(item.spells ?? []).map((spell) => spell.description),
          ].filter((line): line is string => typeof line === "string" && line.trim().length > 0),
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
        talentId: talent.talent?.id ?? null,
        rank: talent.talent_rank ?? 0,
        spellId: talent.spell_tooltip?.spell?.id || talent.spell?.id || null,
        name:
          talent.spell_tooltip?.spell?.name ||
          talent.spell?.name ||
          talent.talent?.name ||
          talent.name ||
          "Talento",
        description: talent.spell_tooltip?.description || "",
      })),
    }));

    let talentTrees: ReturnType<typeof matchTalentTrees> = null;
    const hasCompleteSpecializations =
      Array.isArray(activeGroup?.specializations) &&
      activeGroup.specializations.every(
        (tree) => Array.isArray(tree.talents) && Number.isInteger(tree.spent_points)
      );
    if (activeGroup && hasCompleteSpecializations && profile.character_class?.id) {
      try {
        const layouts = await getTalentLayouts(region, profile.character_class.id);
        talentTrees = matchTalentTrees(layouts, specializations);
        if (!talentTrees) {
          warnings.push("Não foi possível relacionar todos os talentos à árvore.");
        }
      } catch (error) {
        console.error("Erro ao consultar árvores de talentos:", error);
        warnings.push("Árvore de talentos indisponível.");
      }
    } else if (activeGroup && !profile.character_class?.id) {
      warnings.push("Classe indisponível para montar a árvore de talentos.");
    } else if (activeGroup && !hasCompleteSpecializations) {
      warnings.push("Dados de talentos incompletos para montar a árvore.");
    }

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

    const data = {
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
      talentTrees,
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
    };
    if (warnings.length) throw new IncompleteCharacterError(data, warnings);
    return data;
}

const getCachedCharacter = unstable_cache(loadCharacter, ["wow-character-v3"], {
  revalidate: 60 * 60,
  tags: ["wow-character"],
});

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
  try {
    return NextResponse.json(await getCachedCharacter(name, region));
  } catch (error: unknown) {
    if (error instanceof CharacterNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof IncompleteCharacterError) {
      console.error("Personagem incompleto:", error.message);
      return NextResponse.json(error.data);
    }
    const message =
      error instanceof Error ? error.message : "Erro desconhecido na API da Blizzard.";

    return NextResponse.json({ error: message }, { status: 502 });
  }
}

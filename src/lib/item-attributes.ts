interface BlizzardColor {
  r: number;
  g: number;
  b: number;
}

export interface BlizzardItemAttributes {
  armor?: { value?: number; display?: { display_string?: string } };
  stats?: Array<{
    value?: number;
    type?: { name?: string | null };
    is_equip_bonus?: boolean;
    display?: { display_string?: string; color?: BlizzardColor };
  }>;
  weapon?: {
    damage?: { display_string?: string };
    attack_speed?: { display_string?: string };
    dps?: { display_string?: string };
  };
  enchantments?: Array<{ display_string?: string | null }>;
  spells?: Array<{ description?: string; display_color?: BlizzardColor }>;
}

function displayColor(color: BlizzardColor | undefined): string | null {
  if (!color || ![color.r, color.g, color.b].every(
    (value) => Number.isInteger(value) && value >= 0 && value <= 255
  )) return null;
  return `rgb(${color.r}, ${color.g}, ${color.b})`;
}

export function itemAttributes(item: BlizzardItemAttributes) {
  const lines: Array<{ text: string | null | undefined; color: string | null }> = [
    { text: item.weapon?.damage?.display_string, color: null },
    { text: item.weapon?.attack_speed?.display_string, color: null },
    { text: item.weapon?.dps?.display_string, color: null },
    {
      text: item.armor?.display?.display_string ??
        (item.armor?.value != null ? `${item.armor.value} Armadura` : undefined),
      color: null,
    },
    ...(item.stats ?? []).map((stat) => ({
      text: stat.display?.display_string ??
        (stat.value != null && stat.type?.name
          ? `${stat.value >= 0 ? "+" : ""}${stat.value} ${stat.type.name}`
          : undefined),
      color: displayColor(stat.display?.color) ?? (stat.is_equip_bonus ? "#1eff00" : null),
    })),
    ...(item.enchantments ?? []).map((enchantment) => ({
      text: enchantment.display_string,
      color: "#1eff00",
    })),
    ...(item.spells ?? []).map((spell) => ({
      text: spell.description,
      color: displayColor(spell.display_color) ?? "#1eff00",
    })),
  ];
  const visible = lines.filter(
    (line): line is { text: string; color: string | null } =>
      typeof line.text === "string" && line.text.trim().length > 0
  );
  return {
    attributes: visible.map((line) => line.text),
    attributeColors: visible.map((line) => line.color),
  };
}

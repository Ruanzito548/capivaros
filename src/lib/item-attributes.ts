interface BlizzardColor {
  r: number;
  g: number;
  b: number;
}

export interface BlizzardItemSet {
  display_string?: string;
  item_set?: { id?: number; name?: string | null };
  items?: Array<{ is_equipped?: boolean; item?: { id?: number; name?: string | null } }>;
  effects?: Array<{ display_string?: string; is_active?: boolean }>;
}

export interface BlizzardItemAttributes {
  binding?: { name?: string | null };
  inventory_type?: { name?: string | null };
  item_subclass?: { name?: string | null };
  is_subclass_hidden?: boolean;
  unique_equipped?: string;
  limit_category?: string;
  description?: string;
  transmog?: { display_string?: string; item?: { name?: string | null }; second_item?: { name?: string | null } };
  durability?: { display_string?: string };
  requirements?: {
    level?: { display_string?: string };
    playable_classes?: { display_string?: string };
    skill?: { display_string?: string };
  };
  sell_price?: { display_strings?: { header?: string; gold?: string; silver?: string; copper?: string } };
  set?: BlizzardItemSet;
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
  sockets?: Array<{ display_string?: string; display_color?: BlizzardColor }>;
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
    ...(item.sockets ?? []).map((socket) => ({
      text: socket.display_string,
      color: displayColor(socket.display_color),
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

export function itemTooltipDetails(item: BlizzardItemAttributes, equippedSet?: BlizzardItemSet) {
  const set = equippedSet ?? item.set;
  const appearance = item.transmog?.display_string;
  return {
    appearance: appearance ? {
      label: appearance,
      names: [item.transmog?.item?.name, item.transmog?.second_item?.name].filter(
        (name): name is string => !!name && !appearance.includes(name)
      ),
    } : null,
    binding: item.binding?.name ?? null,
    inventoryType: item.inventory_type?.name ?? null,
    subclass: item.is_subclass_hidden ? null : item.item_subclass?.name ?? null,
    uniqueEquipped: item.unique_equipped ?? null,
    limitCategory: item.limit_category ?? null,
    description: item.description ?? null,
    set: set ? {
      name: set.display_string || set.item_set?.name || null,
      items: (set.items ?? []).flatMap((entry) => entry.item?.name ? [{
        name: entry.item.name,
        equipped: entry.is_equipped ?? null,
      }] : []),
      effects: (set.effects ?? []).flatMap((effect) => effect.display_string ? [{
        text: effect.display_string,
        active: effect.is_active ?? null,
      }] : []),
    } : null,
    durability: item.durability?.display_string ?? null,
    requirements: [
      item.requirements?.level?.display_string,
      item.requirements?.playable_classes?.display_string,
      item.requirements?.skill?.display_string,
    ].filter((line): line is string => !!line),
    sellPrice: item.sell_price?.display_strings ?? null,
  };
}

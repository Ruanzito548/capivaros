import { unstable_cache } from "next/cache";
import { getBlizzardToken, mapWithConcurrency } from "@/lib/blizzard";
import type { TalentTreeLayout, TalentTreeNode } from "@/lib/talent-tree";

interface TreeLink {
  name?: string | null;
  key?: { href?: string };
}

interface BlizzardTreeNode {
  id: number;
  display_row: number;
  display_col: number;
  locked_by?: number[];
  ranks: Array<{
    rank: number;
    tooltip?: {
      talent?: { id?: number; name?: string };
      spell_tooltip?: {
        spell?: { id?: number; name?: string };
        description?: string | null;
      };
    };
    choice_of_tooltips?: Array<{
      talent?: { id?: number; name?: string };
      spell_tooltip?: {
        spell?: { id?: number; name?: string };
        description?: string | null;
      };
    }>;
  }>;
}

async function fetchJson<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`Blizzard retornou HTTP ${response.status} ao consultar a árvore de talentos.`);
  return (await response.json()) as T;
}

function treePath(link: TreeLink, specialization: boolean): string {
  if (!link.key?.href) throw new Error("Link da árvore de talentos ausente.");
  const path = new URL(link.key.href).pathname;
  const pattern = specialization
    ? /^\/data\/wow\/talent-tree\/\d+\/playable-specialization\/\d+\/?$/
    : /^\/data\/wow\/talent-tree\/\d+\/?$/;
  if (!pattern.test(path)) throw new Error("Link da árvore de talentos inválido.");
  return path;
}

async function loadTalentLayouts(region: string, classId: number): Promise<TalentTreeLayout[]> {
  if (!/^(us|eu|kr|tw)$/.test(region) || !Number.isInteger(classId) || classId <= 0) {
    throw new Error("Região ou classe inválida para consultar talentos.");
  }

  const base = `https://${region}.api.blizzard.com`;
  const query = `namespace=static-forever-${region}&locale=pt_BR`;
  const token = await getBlizzardToken();
  const [classData, index] = await Promise.all([
    fetchJson<{ name?: string }>(`${base}/data/wow/playable-class/${classId}?${query}`, token),
    fetchJson<{ class_talent_trees?: TreeLink[] }>(`${base}/data/wow/talent-tree/index?${query}`, token),
  ]);
  if (!classData.name) throw new Error("Classe indisponível na API de talentos.");
  const classLinks = (index.class_talent_trees ?? []).filter(
    (link) => link.name?.toLocaleLowerCase("pt-BR") === classData.name?.toLocaleLowerCase("pt-BR")
  );
  if (classLinks.length !== 1) throw new Error("Árvore da classe não encontrada na Blizzard.");

  const classTree = await fetchJson<{ spec_talent_trees?: TreeLink[] }>(
    `${base}${treePath(classLinks[0], false)}?${query}`,
    token
  );
  if (classTree.spec_talent_trees?.length !== 3) {
    throw new Error("A Blizzard não retornou as três árvores da classe.");
  }
  const trees = await Promise.all(classTree.spec_talent_trees.map(async (link) => {
    const tree = await fetchJson<{ name?: string; spec_talent_nodes?: BlizzardTreeNode[] }>(
      `${base}${treePath(link, true)}?${query}`,
      token
    );
    if (!Array.isArray(tree.spec_talent_nodes) || tree.spec_talent_nodes.length === 0) {
      throw new Error("Posições dos talentos indisponíveis na Blizzard.");
    }

    const coordinates = new Set<string>();
    const minRow = Math.min(...tree.spec_talent_nodes.map((node) => node.display_row));
    const minColumn = Math.min(...tree.spec_talent_nodes.map((node) => node.display_col));
    const nodeIds = new Set<number>();
    const nodes: Array<Omit<TalentTreeNode, "spellIcons"> & { spellIds: number[] }> = tree.spec_talent_nodes.map((node) => {
      const row = node.display_row - minRow;
      const column = node.display_col - minColumn;
      const ranks = node.ranks ?? [];
      const tooltips = ranks.flatMap((rank) => [
        ...(rank.tooltip ? [rank.tooltip] : []),
        ...(rank.choice_of_tooltips ?? []),
      ]);
      const first = tooltips[0];
      const talentIds = [...new Set(tooltips.map((tip) => tip.talent?.id).filter(
        (id): id is number => typeof id === "number"
      ))];
      const spellIds = [...new Set(tooltips.map((tip) => tip.spell_tooltip?.spell?.id).filter(
        (id): id is number => typeof id === "number"
      ))];
      const maxRank = Math.max(0, ...ranks.map((rank) => rank.rank));
      const coordinate = `${row}:${column}`;
      if (
        !Number.isInteger(row) || !Number.isInteger(column) ||
        row < 0 || row > 20 || column < 0 || column > 7 ||
        coordinates.has(coordinate) || !Number.isInteger(node.id) || nodeIds.has(node.id) ||
        talentIds.length === 0 || !Number.isInteger(maxRank) || maxRank < 1 ||
        (node.locked_by !== undefined && (!Array.isArray(node.locked_by) || node.locked_by.some((id) => !Number.isInteger(id))))
      ) throw new Error("Dados de posição ou identificação dos talentos inválidos.");
      coordinates.add(coordinate);
      nodeIds.add(node.id);
      return {
        id: node.id,
        row,
        column,
        talentIds,
        lockedBy: node.locked_by ?? [],
        name: first?.talent?.name || first?.spell_tooltip?.spell?.name || "Talento",
        description: first?.spell_tooltip?.description || "",
        maxRank,
        spellId: first?.spell_tooltip?.spell?.id ?? null,
        spellIds,
        icon: null,
      };
    });
    return { name: tree.name || link.name || "Árvore de talentos", nodes };
  }));

  const spellIds = [...new Set(trees.flatMap((tree) => tree.nodes.flatMap(
    (node) => node.spellIds
  )))];
  const icons = await mapWithConcurrency(spellIds, 8, async (id) => {
    const response = await fetch(`${base}/data/wow/media/spell/${id}?${query}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(`Blizzard retornou HTTP ${response.status} ao consultar ícones de talentos.`);
    const media = (await response.json()) as { assets?: Array<{ key?: string; value?: string }> };
    return media.assets?.find((asset) => asset.key === "icon")?.value ?? null;
  });
  const iconBySpell = new Map(spellIds.map((id, index) => [id, icons[index]]));
  return trees.map((tree) => ({
    ...tree,
    nodes: tree.nodes.map(({ spellIds: nodeSpellIds, ...node }) => ({
      ...node,
      icon: node.spellId === null ? null : iconBySpell.get(node.spellId) ?? null,
      spellIcons: Object.fromEntries(nodeSpellIds.map((id) => [id, iconBySpell.get(id) ?? null])),
    })),
  }));
}

export const getTalentLayouts = unstable_cache(loadTalentLayouts, ["wow-talent-layouts-v1"], {
  revalidate: 60 * 60,
});

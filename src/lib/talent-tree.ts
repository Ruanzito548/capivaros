export interface SelectedTalent {
  talentId: number | null;
  rank: number;
  spellId: number | null;
  name: string;
  description: string;
}

export interface SelectedSpecialization {
  name: string;
  spentPoints: number;
  talents: SelectedTalent[];
}

export interface TalentTreeNode {
  id: number;
  row: number;
  column: number;
  talentIds: number[];
  lockedBy: number[];
  name: string;
  description: string;
  maxRank: number;
  spellId: number | null;
  icon: string | null;
  spellIcons: Record<number, string | null>;
}

export interface TalentTreeLayout {
  name: string;
  nodes: TalentTreeNode[];
}

export function matchTalentTrees(
  layouts: TalentTreeLayout[],
  specializations: SelectedSpecialization[]
) {
  const selected = specializations.flatMap((tree) => tree.talents);
  if (
    selected.some((talent) => talent.talentId === null || !Number.isInteger(talent.rank) || talent.rank < 1) ||
    specializations.some((tree) => tree.talents.reduce((total, talent) => total + talent.rank, 0) !== tree.spentPoints)
  ) {
    return null;
  }

  const selectedById = new Map(selected.map((talent) => [talent.talentId, talent]));
  if (selectedById.size !== selected.length) return null;

  const matchedIds = new Set<number>();
  let duplicateMatch = false;
  const trees = layouts.map((tree) => ({
    ...tree,
    nodes: tree.nodes.map((node) => {
      const matches = node.talentIds
        .map((id) => selectedById.get(id))
        .filter((talent): talent is SelectedTalent => talent !== undefined);
      if (matches.length > 1) return null;
      const talent = matches[0];
      if (talent?.talentId !== null && talent?.talentId !== undefined) {
        if (matchedIds.has(talent.talentId)) duplicateMatch = true;
        matchedIds.add(talent.talentId);
      }
      if (talent && talent.rank > node.maxRank) return null;
      const { spellIcons, ...displayNode } = node;
      return {
        ...displayNode,
        rank: talent?.rank ?? 0,
        name: talent?.name || node.name,
        description: talent?.description || node.description,
        spellId: talent?.spellId ?? node.spellId,
        icon: talent?.spellId ? spellIcons[talent.spellId] ?? null : node.icon,
      };
    }),
  }));
  if (
    duplicateMatch || matchedIds.size !== selected.length ||
    trees.some((tree) => tree.nodes.some((node) => node === null))
  ) return null;

  return trees.map((tree) => {
    const nodes = tree.nodes.filter((node) => node !== null);
    return {
      name: tree.name,
      spentPoints: nodes.reduce((total, node) => total + node.rank, 0),
      nodes,
    };
  });
}

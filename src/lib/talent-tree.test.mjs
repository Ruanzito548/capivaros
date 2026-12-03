import { test } from "node:test";
import assert from "node:assert/strict";
import { matchTalentTrees } from "./talent-tree.ts";

const node = (id, talentIds, maxRank = 5) => ({
  id,
  row: id - 1,
  column: 0,
  talentIds,
  lockedBy: [],
  name: `Talento ${id}`,
  description: "Descrição padrão",
  maxRank,
  spellId: 100,
  icon: "primeiro",
  spellIcons: { 100: "primeiro", 101: "alternativo" },
});
const layouts = [
  { name: "Primeira", nodes: [node(1, [10, 11]), node(2, [20])] },
  { name: "Segunda", nodes: [node(3, [30])] },
  { name: "Terceira", nodes: [node(4, [40])] },
];
const talent = (talentId, rank, spellId = 100) => ({
  talentId,
  rank,
  spellId,
  name: "Selecionado",
  description: "Descrição selecionada",
});
const spec = (talents, spentPoints = talents.reduce((sum, item) => sum + item.rank, 0)) => ({
  name: "Especialização",
  spentPoints,
  talents,
});

test("distribui pontos nas árvores e usa o ícone da escolha selecionada", () => {
  const trees = matchTalentTrees(layouts, [spec([talent(11, 3, 101), talent(30, 2)])]);
  assert.ok(trees);
  assert.deepEqual(trees.map((tree) => tree.spentPoints), [3, 2, 0]);
  assert.equal(trees[0].nodes[0].rank, 3);
  assert.equal(trees[0].nodes[0].icon, "alternativo");
  assert.equal(trees[0].nodes[0].description, "Descrição selecionada");
  assert.equal(trees[0].nodes[1].rank, 0);
});

test("aceita uma distribuição sem pontos", () => {
  const trees = matchTalentTrees(layouts, [spec([])]);
  assert.ok(trees);
  assert.deepEqual(trees.map((tree) => tree.spentPoints), [0, 0, 0]);
});

test("não apresenta uma distribuição quando os dados são inconsistentes", () => {
  for (const invalid of [
    [spec([talent(null, 1)])],
    [spec([talent(999, 1)])],
    [spec([talent(10, 1), talent(10, 1)])],
    [spec([talent(10, 1), talent(11, 1)])],
    [spec([talent(10, 0)])],
    [spec([talent(10, 6)])],
    [spec([talent(10, 1)], 2)],
  ]) {
    assert.equal(matchTalentTrees(layouts, invalid), null);
  }
  assert.equal(matchTalentTrees([...layouts, { name: "Duplicada", nodes: [node(5, [10])] }], [spec([talent(10, 1)])]), null);
});

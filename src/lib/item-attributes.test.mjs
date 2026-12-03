import { test } from "node:test";
import assert from "node:assert/strict";
import { itemAttributes, itemTooltipDetails } from "./item-attributes.ts";

test("preserva atributos e distingue bônus e efeitos por suas cores", () => {
  const result = itemAttributes({
    armor: { value: 2256 },
    stats: [
      { value: 10, type: { name: "Resistência" } },
      { display: { display_string: "Equipado: +5 acerto" }, is_equip_bonus: true },
      { display: { display_string: "Bônus da Blizzard", color: { r: 0, g: 255, b: 0 } } },
    ],
    enchantments: [{ display_string: "Encantado: espigão" }],
    spells: [
      { description: "Equipado: causa dano" },
      { description: "Requer nível maior", display_color: { r: 255, g: 32, b: 32 } },
    ],
  });
  assert.deepEqual(result.attributes, [
    "2256 Armadura", "+10 Resistência", "Equipado: +5 acerto",
    "Bônus da Blizzard", "Encantado: espigão", "Equipado: causa dano", "Requer nível maior",
  ]);
  assert.deepEqual(result.attributeColors, [
    null, null, "#1eff00", "rgb(0, 255, 0)", "#1eff00", "#1eff00", "rgb(255, 32, 32)",
  ]);
});

test("mantém as cores alinhadas após descartar linhas vazias", () => {
  const result = itemAttributes({
    enchantments: [{ display_string: null }, { display_string: "  " }, { display_string: "Encantado" }],
    spells: [{ description: "Efeito", display_color: { r: 999, g: 0, b: 0 } }],
  });
  assert.deepEqual(result.attributes, ["Encantado", "Efeito"]);
  assert.deepEqual(result.attributeColors, ["#1eff00", "#1eff00"]);
});

test("preserva informações de aparência, conjunto e requisitos da Blizzard", () => {
  const details = itemTooltipDetails({
    transmog: { display_string: "Transmogrificado para:", item: { name: "Botas da aparência" } },
    binding: { name: "Vincula-se ao ser recolhido" },
    inventory_type: { name: "Pés" },
    item_subclass: { name: "Placas" },
    durability: { display_string: "Durabilidade 75 / 75" },
    requirements: {
      playable_classes: { display_string: "Classes: Guerreiro" },
      level: { display_string: "Requer nível 60" },
    },
    sell_price: { display_strings: { header: "Preço de Venda:", gold: "3", silver: "44", copper: "96" } },
    set: { display_string: "Conjunto básico" },
  }, {
    display_string: "Equipamento do Heroísmo (1/2)",
    items: [
      { item: { name: "Escarpes" }, is_equipped: true },
      { item: { name: "Elmo" }, is_equipped: false },
      { item: { name: "Luvas" } },
    ],
    effects: [
      { display_string: "Conjunto: bônus ativo", is_active: true },
      { display_string: "Conjunto: bônus inativo", is_active: false },
      { display_string: "Conjunto: estado desconhecido" },
    ],
  });
  assert.deepEqual(details.appearance, { label: "Transmogrificado para:", names: ["Botas da aparência"] });
  assert.equal(details.binding, "Vincula-se ao ser recolhido");
  assert.equal(details.subclass, "Placas");
  assert.equal(details.set.name, "Equipamento do Heroísmo (1/2)");
  assert.deepEqual(details.set.items.map((item) => item.equipped), [true, false, null]);
  assert.deepEqual(details.set.effects.map((effect) => effect.active), [true, false, null]);
  assert.deepEqual(details.requirements, ["Requer nível 60", "Classes: Guerreiro"]);
  assert.equal(details.sellPrice.copper, "96");
});

test("não repete a aparência nem inventa informações ausentes", () => {
  const details = itemTooltipDetails({
    transmog: { display_string: "Transmogrificado para: Botas", item: { name: "Botas" } },
    is_subclass_hidden: true,
    item_subclass: { name: "Placas" },
  });
  assert.deepEqual(details.appearance.names, []);
  assert.equal(details.subclass, null);
  assert.equal(details.set, null);
  assert.deepEqual(details.requirements, []);
  assert.equal(details.sellPrice, null);
});

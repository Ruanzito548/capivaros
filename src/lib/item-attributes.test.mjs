import { test } from "node:test";
import assert from "node:assert/strict";
import { itemAttributes } from "./item-attributes.ts";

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

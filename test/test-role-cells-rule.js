// Preistoria: chi ha una mansione sta solo sulle caselle di quella mansione; e gli oggetti del West e dell'era glaciale.
import { roleAllowsCell, ROLE_RULES } from "../src/model/roles.js";
import { OBJECT_TYPES, isObjectTypeOccupiable } from "../src/model/icons.js";
import { assert, assertEqual } from "./assert.js";

const puzzle = {
  grid: { zones: [], cells: [[{ roleCell: "fisher" }, {}]] },
  roles: { everyone: false, defs: [{ id: "fisher", name: "Pescatore", rule: "onRoleCell" }], counts: {} },
};

export const tests = [
  {
    name: "ruoli: con «solo sulle sue caselle» la persona non sta altrove",
    fn() {
      assert(ROLE_RULES.includes("onRoleCell"), "la regola esiste");
      assertEqual(roleAllowsCell(puzzle, "fisher", 0, 0), true);
      assertEqual(roleAllowsCell(puzzle, "fisher", 0, 1), false);
      assertEqual(roleAllowsCell(puzzle, null, 0, 0), false);
      assertEqual(roleAllowsCell(puzzle, null, 0, 1), true);
    },
  },
  {
    name: "oggetti di West ed era glaciale: ci sono e riempiono la casella",
    fn() {
      for (const id of [
        "sack",
        "dynamite",
        "cactus",
        "bush",
        "mammoth",
        "loom",
        "water_wheel",
        "hay_bale",
        "piano",
        "counter",
        "safe",
        "cash_register",
        "coal",
        "time_machine",
      ]) {
        assert(OBJECT_TYPES[id]?.icon, id);
        assert(!isObjectTypeOccupiable(id), `${id} non è occupabile`);
      }
    },
  },
];

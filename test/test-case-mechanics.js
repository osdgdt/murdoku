import { createGrid } from "../src/model/grid.js";
import { caseMechanics } from "../src/player/caseMechanics.js";
import { assert, assertEqual } from "./assert.js";

export const tests = [
  {
    name: "glossario del caso: le regole speciali compaiono solo quando la mappa le usa",
    fn: () => {
      const grid = createGrid(3, 3);
      assertEqual(caseMechanics({ grid }).length, 0);
      grid.cells[0][0].seal = "anubis";
      const [seals] = caseMechanics({ grid });
      assertEqual(seals.id, "seals");
      assert(seals.lines.some((l) => l.includes("Anubi")) && !seals.lines.some((l) => l.includes("Ra:")), seals.lines.join(" "));
      grid.objects.push({ row: 0, col: 0, corner: true, typeId: "cat" });
      assertEqual(
        caseMechanics({ grid })
          .map((m) => m.id)
          .join(),
        "seals,crossing"
      );
    },
  },
];

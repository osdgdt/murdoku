// The families of the clue pickers: every clue type that is not internal is in exactly one family, and the lists have no unknown type.
import { CLUE_TYPES } from "../src/model/clueTypes.js";
import { CLUE_FAMILIES, familiesFor, familyIdOf } from "../src/model/clueFamilies.js";
import { assert, assertEqual } from "./assert.js";

const visible = () => Object.keys(CLUE_TYPES).filter((id) => !CLUE_TYPES[id].internal);

export const tests = [
  {
    name: "famiglie degli indizi: ogni tipo non interno è in una sola famiglia, e nessuna famiglia nomina tipi inesistenti",
    fn: () => {
      const seen = new Map();
      for (const family of CLUE_FAMILIES) {
        for (const id of family.types) {
          assert(CLUE_TYPES[id], `${family.id}: tipo sconosciuto ${id}`);
          assert(!seen.has(id), `${id} è in due famiglie (${seen.get(id)} e ${family.id})`);
          seen.set(id, family.id);
        }
      }
      for (const id of visible()) assert(seen.has(id), `il tipo ${id} non è in nessuna famiglia (aggiungilo a src/model/clueFamilies.js)`);
    },
  },
  {
    name: "famiglie degli indizi: familiesFor tiene solo i tipi chiesti, senza perderne",
    fn: () => {
      const ids = visible();
      const grouped = familiesFor(ids);
      assertEqual(JSON.stringify(grouped.flatMap((f) => f.ids).sort()), JSON.stringify([...ids].sort()));
      for (const family of grouped) for (const id of family.ids) assertEqual(familyIdOf(id), family.id);
      assertEqual(
        familiesFor(["adjacent"])
          .map((f) => f.id)
          .join(),
        "relative"
      );
    },
  },
];

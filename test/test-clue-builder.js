// Il costruttore a frase (src/model/clueBuilder.js): una lente sui tipi di indizio. Ogni tipo non interno ha una forma (o una forma
// per ogni valore del parametro che lo divide), e leggere un indizio nel costruttore e riscriverlo non cambia niente.
import { CLUE_TYPES } from "../src/model/clueTypes.js";
import { currentClue, INTERNAL_FORMS } from "../src/model/clueUpgrade.js";
import {
  BUILDER_FORMS,
  SUBJECTS,
  GROUPS,
  toBuilder,
  fromBuilder,
  builderFormOf,
  builderMenu,
  formLabel,
  builderSentence,
} from "../src/model/clueBuilder.js";
import { createPuzzle, addCharacter } from "../src/model/puzzle.js";
import { addZone, resizeGrid, placeObject } from "../src/model/grid.js";
import { setLanguageForSession } from "../src/i18n/i18n.js";
import { assert, assertEqual } from "./assert.js";
import { rng, randomClueSpec, contextOf, randomPuzzle } from "./helpers/random-puzzle.js";

// Italian left inside an English sentence, and a present-tense verb left in a past one (the same checks as test-i18n / test-tense).
const ITALIAN_LEAK =
  /\b(che|nella|nello|della|delle|con|una|uno|il|lo|la|le|gli|è|si trova|stanza|stanze|persona|nessuno|qualcuno|accanto|oppure|riga|colonna|sola|vittima|esattamente)\b|[àèéìòù]/i;
const ITALIAN_PRESENT = /(^|[^\p{L}])(è|sono|hanno|condivide|verifica|si trova|si trovano|c'è)(?![\p{L}])/iu;

function sampleParams(def, ids) {
  const params = {};
  for (const p of def.params || []) {
    if (p.kind === "characterOrObject" || p.kind === "character") params[p.name] = ids.other;
    else if (p.kind === "characterOrObjectMulti") params[p.name] = [ids.other, ids.obj];
    else if (p.kind === "zone") params[p.name] = ids.zone;
    else if (p.kind === "number") params[p.name] = 2;
    else if (p.kind === "enum") params[p.name] = p.values.find((v) => v !== "") ?? "";
    else if (p.kind === "clueRef") params[p.name] = { type: "inCorner", params: {} };
  }
  return params;
}

function samplePuzzle() {
  const puzzle = createPuzzle("Sample");
  puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
  const a = addCharacter(puzzle, "Anna", "person1", true);
  const b = addCharacter(puzzle, "Bruno", "person2");
  const zone = addZone(puzzle.grid, "Kitchen", "#fff");
  const obj = placeObject(puzzle.grid, "chair", 0, 0);
  return { puzzle, ids: { owner: a.id, other: b.id, zone: zone.id, obj: obj.id } };
}

const ordinary = () => Object.keys(CLUE_TYPES).filter((id) => !CLUE_TYPES[id].internal);

// the params a clue means, with the parameters it does not write filled with their defaults (what the solver reads)
const meaning = (type, params) => {
  const out = { ...(params || {}) };
  for (const p of CLUE_TYPES[type].params || []) if (out[p.name] === undefined && p.default !== undefined) out[p.name] = p.default;
  return JSON.stringify(Object.fromEntries(Object.entries(out).sort()));
};

export const tests = [
  {
    name: "costruttore: ogni tipo di indizio non interno ha almeno una forma, e ogni forma ha un soggetto e un gruppo che esistono",
    fn: () => {
      const covered = new Set(BUILDER_FORMS.map((f) => f.type));
      for (const id of ordinary())
        assert(covered.has(id), `il tipo ${id} non ha una forma (aggiungilo a WHERE in src/model/clueBuilder.js)`);
      for (const form of BUILDER_FORMS) {
        assert(CLUE_TYPES[form.type], `forma ${form.id}: tipo sconosciuto`);
        assert(
          SUBJECTS.some((s) => s.id === form.subject),
          `forma ${form.id}: soggetto ${form.subject} sconosciuto`
        );
        assert(
          GROUPS.some((g) => g.id === form.group),
          `forma ${form.id}: gruppo ${form.group} sconosciuto`
        );
        assert(typeof formLabel(form) === "string", `forma ${form.id}: senza etichetta`);
      }
      assertEqual(new Set(BUILDER_FORMS.map((f) => f.id)).size, BUILDER_FORMS.length, "id doppi");
    },
  },
  {
    name: "costruttore: ogni forma, scritta e riletta, è la stessa forma (e un indizio casuale di ogni forma torna uguale)",
    fn: () => {
      const puzzle = randomPuzzle(1);
      const ctx = contextOf(puzzle);
      const random = rng(7);
      for (const form of BUILDER_FORMS) {
        for (let k = 0; k < 4; k++) {
          const spec = randomClueSpec(random, ctx, form.type);
          const clue = {
            id: "x",
            type: form.type,
            characterId: spec.owner,
            params: { ...spec.params, ...(form.when || {}) },
            negate: spec.negate,
          };
          const built = toBuilder(clue);
          assertEqual(built.form, form.id, `${form.id}: la forma riletta`);
          const back = fromBuilder(built);
          assertEqual(back.type, clue.type, `${form.id}: tipo`);
          assertEqual(meaning(back.type, back.params), meaning(clue.type, clue.params), `${form.id}: parametri`);
          assertEqual(!!back.negate, !!clue.negate, `${form.id}: negazione`);
        }
      }
    },
  },
  {
    name: "costruttore: le forme interne dei tipi fusi (aloneInRoom, peopleIn…) si leggono come la forma del tipo che le ha fuse",
    fn: () => {
      const clue = { id: "x", type: "aloneInRoom", characterId: "c", params: {} };
      assert(INTERNAL_FORMS.has("aloneInRoom"));
      assertEqual(builderFormOf(clue)?.id, "inOwnRoom:nobody");
      assertEqual(
        builderFormOf({ id: "y", type: "peopleIn", characterId: null, params: { axis: "row", index: 2, count: 1 } })?.id,
        "peopleCount:row"
      );
      assertEqual(currentClue(clue).type, "inOwnRoom");
    },
  },
  {
    name: "costruttore: il menu ha soggetti, gruppi e forme senza perderne, e sa restringersi ai tipi ammessi",
    fn: () => {
      const all = builderMenu();
      const listed = all.flatMap((s) => s.groups.flatMap((g) => g.forms.map((f) => f.id)));
      assertEqual(new Set(listed).size, BUILDER_FORMS.length, "tutte le forme, una volta");
      const some = builderMenu(["adjacent", "inRoom"]);
      assertEqual(
        some
          .flatMap((s) => s.groups.flatMap((g) => g.forms.map((f) => f.type)))
          .sort()
          .join(),
        "adjacent,inRoom"
      );
    },
  },
  {
    name: "costruttore: ogni forma dice una frase completa, diversa se negata, e cambia al passato (italiano) e in inglese senza frammenti italiani",
    fn: async () => {
      const { puzzle, ids } = samplePuzzle();
      const bad = { incomplete: [], negation: [], past: [], english: [] };
      for (const form of BUILDER_FORMS) {
        const def = CLUE_TYPES[form.type];
        const owner = def.scope === "generic" ? null : ids.owner;
        const spec = { form: form.id, params: sampleParams(def, ids), negate: false };
        const say = (extra = {}, tense = undefined) =>
          builderSentence({ ...spec, ...extra }, tense ? { ...puzzle, tense } : puzzle, { owner });
        const present = say();
        if (!present || /incompleto|sconosciuto/i.test(present)) {
          bad.incomplete.push(form.id);
          continue;
        }
        if (say({ negate: true }) === present) bad.negation.push(form.id);
        const past = say({}, "past");
        if (!def.combinator && (past === present || ITALIAN_PRESENT.test(past))) bad.past.push(form.id + ": " + past);
      }
      await setLanguageForSession("en");
      try {
        for (const form of BUILDER_FORMS) {
          const def = CLUE_TYPES[form.type];
          const owner = def.scope === "generic" ? null : ids.owner;
          const sentence = builderSentence({ form: form.id, params: sampleParams(def, ids), negate: false }, puzzle, { owner });
          if (ITALIAN_LEAK.test(sentence)) bad.english.push(form.id + ": " + sentence);
        }
      } finally {
        await setLanguageForSession("it");
      }
      for (const [kind, list] of Object.entries(bad)) assertEqual(list.length, 0, kind + ": " + list.join(" | "));
    },
  },
];

import {
  describeNestedClue,
  upperFirst,
  targetLabel,
  joinOr,
  describeProperty,
  SINGLE_PERSON_PROPERTIES,
  PERSON_PROPERTY_LABELS,
  propertyParams,
} from "./shared.js";
import { t } from "../../i18n/i18n.js";

// "A, oppure B" / "A, e inoltre B": the same sentence for the clues of a character and for the general ones.
// A part that is itself a combination is put in brackets, so "(A, e inoltre B), oppure C" does not read as "A, e inoltre B, oppure C".
const partText = (spec, puzzle, first) => {
  if (!spec?.type) return "?";
  const text = describeNestedClue(spec, puzzle) ?? "?";
  const nested = CLUE_TYPES_COMBINATORS.has(spec.type) ? `(${text})` : text;
  return first ? upperFirst(nested) : nested;
};
const CLUE_TYPES_COMBINATORS = new Set(["orClue", "orGeneral"]);
// How the two parts are joined: "or" (the default, also when absent) or "and".
const isAnd = (params) => params?.joiner === "and";
const JOINER_PARAM = {
  name: "joiner",
  kind: "enum",
  values: ["or", "and"],
  labels: { or: t("oppure"), and: t("e inoltre") },
  label: t("Le due parti sono unite da"),
  default: "or",
};
const orSentence = (params, puzzle) => {
  if (isAnd(params)) return andSentence(params, puzzle);
  const descA = partText(params.a, puzzle, true);
  const descB = partText(params.b, puzzle, false);
  return t("{descA}, oppure {descB}.", { descA, descB });
};
const notOrSentence = (params, puzzle) => {
  if (isAnd(params)) return notAndSentence(params, puzzle);
  const descA = partText(params.a, puzzle, false);
  const descB = partText(params.b, puzzle, false);
  return t("Non è vero che {descA}, oppure {descB}.", { descA, descB });
};
const andSentence = (params, puzzle) => {
  const descA = partText(params.a, puzzle, true);
  const descB = partText(params.b, puzzle, false);
  return t("{descA}, e inoltre {descB}.", { descA, descB });
};
const notAndSentence = (params, puzzle) => {
  const descA = partText(params.a, puzzle, false);
  const descB = partText(params.b, puzzle, false);
  return t("Non è vero che {descA}, e inoltre {descB}.", { descA, descB });
};

// «Uno fra Anna, Bruno o Carla è nella stanza X»: the names of the set, and the sentence of the clue they all would satisfy.
const setNames = (params, puzzle) => {
  const names = (params.personIds || []).map((id) => targetLabel(puzzle, id));
  return names.length ? joinOr(names) : "?";
};
const setCondition = (params, puzzle) => describeNestedClue(params.customClue, puzzle) ?? "?";

export const LOGIC_CLUES = {
  // One condition of «più condizioni» (the property family, see shared.js): «è una donna», «è accanto a un tavolo», «è seduto»…
  // Never offered on its own (the same facts have their own clues): it is what a condition of the list is, so the editor, the
  // solver and the sentences treat it as any other clue about a person.
  hasProperty: {
    internal: true,
    label: t("Ha una caratteristica"),
    params: [
      { name: "property", kind: "enum", values: SINGLE_PERSON_PROPERTIES, labels: PERSON_PROPERTY_LABELS, label: t("Condizione") },
      ...propertyParams.slice(1, 5), // targetId, objectTypeId, personIds, customClue
    ],
    describe: (params, puzzle) =>
      params.property === "custom"
        ? upperFirst(describeNestedClue(params.customClue, puzzle) ?? "?") + "."
        : t("È {property}.", { property: describeProperty(params, puzzle) }),
    negatedDescribe: (params, puzzle) =>
      params.property === "custom"
        ? t("Non è vero che {text}.", { text: describeNestedClue(params.customClue, puzzle) ?? "?" })
        : t("Non è {property}.", { property: describeProperty(params, puzzle) }),
  },
  // A clue about a SET of people instead of one: it holds when at least one of them satisfies the (person) clue inside it, and with
  // «no» when none does. It is the way to give ANY clue of a person to a set of people.
  someoneOfSet: {
    scope: "generic",
    label: t("Qualcuno di un insieme di persone soddisfa un indizio"),
    params: [
      {
        name: "personIds",
        kind: "characterOrObjectMulti",
        onlyCharacters: true,
        label: t("Persone (Ctrl/Cmd-click per sceglierne più di una)"),
      },
      { name: "customClue", kind: "clueRef", label: t("L'indizio che soddisfa (come se fosse su ciascuna di loro)") },
    ],
    describe: (params, puzzle) =>
      t("Uno fra {names} {condition}.", { names: setNames(params, puzzle), condition: setCondition(params, puzzle) }),
    negatedDescribe: (params, puzzle) =>
      t("Nessuno fra {names} {condition}.", { names: setNames(params, puzzle), condition: setCondition(params, puzzle) }),
  },
  // The same two combinators over general clues (the sides are general clues, about nobody in particular).
  orGeneral: {
    scope: "generic",
    combinator: true,
    label: t("Due indizi uniti da «oppure» o «e inoltre» (indizio composto)"), // as orClue: the same thing, without an owner
    params: [JOINER_PARAM],
    describe: orSentence,
    negatedDescribe: notOrSentence,
  },
  orClue: {
    // A general "A or B" combinator over two whole sub-clues (each its own
    // type + params), instead of a dedicated "eitherX" type for every pair
    // of clue kinds that might need combining — e.g. "was on the rug OR next
    // to the plant" mixes onObjectType with adjacent, which no single fixed
    // pair-type could cover. `params.a`/`params.b` hold the sub-clue specs
    // ({type, params}); clueBuilder.js renders each as a nested mini clue
    // row instead of the normal flat param list (see `combinator: true`).
    combinator: true,
    label: t("Due indizi uniti da «oppure» o «e inoltre» (indizio composto)"),
    params: [JOINER_PARAM],
    describe: orSentence,
    // "Not (A or B)" is "neither A nor B": a plain "Non ..." in front of the sentence would only
    // deny A, so it is said as a whole.
    negatedDescribe: notOrSentence,
  },
};

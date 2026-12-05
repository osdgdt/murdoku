// The schema of a case, as data, for the network that generates cases (the separate project `murdoku-gen`): every public clue
// type with its parameters (kinds, values, ranges, when a parameter counts), the object types with their flags, the reasoning
// levels. The network's vocabulary and its constrained decoding are built from this file, so a clue type added to the app reaches
// the network by exporting the schema again, with no second list to keep in step.
//
// Only data: the functions of the definitions (sentences, labels in other languages) are left out. `version` changes whenever the
// shape of this output changes.
const { CLUE_TYPES, characterClueTypeIds, genericClueTypeIds } = await import("../../src/model/clueTypes.js");
const { CLUE_FAMILIES, familyIdOf } = await import("../../src/model/clueFamilies.js");
const { OBJECT_TYPES, EDGE_SIDES } = await import("../../src/model/icons.js");
const { LEVELS, TECHNIQUES } = await import("../../src/solver/techniques/catalog.js");
const { CURRENT_SCHEMA_VERSION } = await import("../../src/model/migrations.js");
const { PROPERTY_PARAM } = await import("../../src/editor/clueDraft.js");

export const SCHEMA_FORMAT_VERSION = 1;

// The fields of a parameter that say what it may hold (labels and sentences stay in the app).
const PARAM_FIELDS = [
  "name",
  "kind",
  "values",
  "min",
  "max",
  "suggestMax",
  "default",
  "optional",
  "set",
  "minIds",
  "multi",
  "onlyZones",
  "onlyCharacters",
  "showIf",
  "floorValues",
  "laterValues",
  "dynamic",
  "noSuggest",
];

function paramData(param) {
  const out = {};
  for (const field of PARAM_FIELDS) if (param[field] !== undefined && typeof param[field] !== "function") out[field] = param[field];
  return JSON.parse(JSON.stringify(out));
}

function typeData(id, scope) {
  const def = CLUE_TYPES[id];
  return {
    id,
    scope,
    family: familyIdOf(id) ?? null,
    ...(def.combinator ? { combinator: true } : {}),
    params: (def.params || []).map(paramData),
  };
}

// The object flags that matter to a map: can a person stand there, is it a seat, a rug (other furniture may stand on it), a mount,
// a piece of a wall (door, window), an animal, half of a car.
const OBJECT_FLAGS = ["occupiable", "seat", "floor", "mount", "edge", "category", "car", "group"];

export function clueSchema() {
  const types = [
    ...characterClueTypeIds().map((id) => typeData(id, "character")),
    ...genericClueTypeIds().map((id) => typeData(id, "generic")),
  ];
  const objects = Object.entries(OBJECT_TYPES).map(([id, def]) => {
    const flags = {};
    for (const flag of OBJECT_FLAGS) if (def[flag] !== undefined && typeof def[flag] !== "function") flags[flag] = def[flag];
    return { id, ...flags };
  });
  return {
    version: SCHEMA_FORMAT_VERSION,
    caseSchemaVersion: CURRENT_SCHEMA_VERSION,
    clueTypes: types,
    // a condition of «più condizioni» (parameter `conditions`) is made of the parameters of this internal type
    condition: typeData("hasProperty", "condition"),
    // in a type with a `property` parameter, these parameters count only for one value of it (`targetId` only for «accanto a»…)
    propertyParams: PROPERTY_PARAM,
    families: CLUE_FAMILIES.map((f) => ({ id: f.id, types: f.types })),
    objectTypes: objects,
    edgeSides: EDGE_SIDES,
    levels: LEVELS,
    techniques: TECHNIQUES.map((t) => ({ id: t.id, level: t.level })),
  };
}

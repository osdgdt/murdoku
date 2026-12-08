// `node tools/ml-catalog.mjs > catalogo.json` — i tipi di indizio dell'app con i loro parametri, per il menu «crea l'indizio» della pagina di
// correzione (ml/reader/review.py). Li legge dallo stesso elenco che usa l'editor (src/model/clueTypes.js), così non c'è una seconda lista da tenere
// allineata. Ogni tipo porta `scope`: "character" (l'indizio di una scheda) o "generic" (un fatto sulla scena, senza personaggio).
// Sono lasciati fuori i tipi che non si fanno con un menu semplice: i composti (O), quelli dei piani (la bozza non ha piani) e quelli i cui valori
// vengono dal caso (i luoghi da identificare). I ruoli sì: la bozza ha i suoi (`roles`, anche i pezzi degli scacchi) e i tipi che li nominano
// portano `roles: true` (parametro `dynamic: "roles"`, i valori sono i nomi dei ruoli della bozza) o `pieces: true` (solo se un ruolo è un pezzo),
// così la pagina di correzione li offre solo quando servono. Delle proprietà di una persona (accanto a…, uomo, donna, seduto…, un'altra condizione) c'è
// tutto: «un'altra condizione» porta dentro un indizio intero (parametro `customClue`, kind "clueRef"), che il menu compone con lo stesso catalogo.
globalThis.__MURDOKU_LANG__ = "it";
const { CLUE_TYPES, characterClueTypeIds, genericClueTypeIds } = await import("../src/model/clueTypes.js");
const { BUILDER_FORMS, SUBJECTS, GROUPS, formLabel } = await import("../src/model/clueBuilder.js");

// Il menu è il costruttore a frase dell'app (src/model/clueBuilder.js): prima il riquadro («Lui / lei · Dov'è»), poi la forma dell'indizio. Una forma è un
// tipo, oppure un valore del parametro che divide un tipo («condivide la riga / la colonna / la stanza…»): `when` dice quale, e il menu non lo chiede più.
const familyOf = (id) => {
  // (le forme che parlano di piani non ci sono: la bozza non ha piani)
  const onFloors = (f) =>
    f.when && (CLUE_TYPES[id].params || []).some((p) => f.when[p.name] !== undefined && (p.floorValues || []).includes(f.when[p.name]));
  const forms = BUILDER_FORMS.filter((f) => f.type === id && !onFloors(f)).map((f) => ({
    id: f.id,
    label: formLabel(f),
    ...(f.when ? { when: f.when } : {}),
    tile: f.subject + "-" + f.group,
    tileTitle: SUBJECTS.find((s) => s.id === f.subject).label() + " · " + GROUPS.find((g) => g.id === f.group).label(),
  }));
  return { family: forms[0] ? forms[0].tile : "other", familyTitle: forms[0] ? forms[0].tileTitle : "Altri indizi", forms };
};

const SIMPLE_KINDS = new Set(["character", "characterOrObject", "zone", "enum", "number", "flag"]);
// gli indizi dentro un altro che il menu sa comporre: la condizione di «un'altra condizione» e le due parti di un composto (O / E)
const isNestedCondition = (p) => p.kind === "clueRef" && p.name === "customClue";
// «più condizioni»: una lista di condizioni, ognuna fatta come la proprietà di una persona (il tipo interno `hasProperty`); il catalogo
// porta i parametri di una condizione dentro il parametro stesso (`condition`), così il menu compone ogni condizione con gli stessi controlli
const isConditionList = (p) => p.kind === "conditionList";
// i luoghi da identificare dipendono dal caso (la bozza non li ha)
const HIDDEN_PARAMS = new Set(["placeName"]);
// un parametro i cui valori sono i ruoli della bozza: la lista non sta nel catalogo, la pagina di correzione la prende dalla bozza
const isRoleParam = (p) => p.kind === "enum" && p.dynamic === "roles";
// dei parametri di una proprietà conta solo quello che la proprietà scelta usa (come nell'editor: clueDraft.js, PROPERTY_PARAM)
const PROPERTY_PARAM = {
  targetId: "adjacentTo",
  objectTypeId: "sittingOn",
  personIds: "oneOf",
  customClue: "custom",
  conditions: "several",
  conditionJoiner: "several",
};

// le stanze da scegliere in più (un insieme di stanze, «è l'unica persona in A, B o C») si fanno con una lista a scelta multipla
// («si trova nella stanza» vale per una stanza o per più: ha preso il posto di «in un insieme di stanze», che era una lista)
const isRoomSet = (p, def) =>
  (p.kind === "characterOrObjectMulti" && p.onlyZones) ||
  (p.kind === "zone" && p.set) ||
  (def === CLUE_TYPES.inRoom && p.name === "zoneId");
// un insieme di persone (le sole che possono stare nella stessa stanza di qualcuno) si fa come un insieme di stanze
const isPersonSet = (p) => p.kind === "characterOrObjectMulti" && p.onlyCharacters;

function describeParam(def, p) {
  const isProperty = (def.params || []).some((q) => q.name === "property");
  let values = p.kind === "enum" ? (p.values || []).filter((v) => !(p.floorValues || []).includes(v)) : null;
  const optional = !!p.optional || (values !== null && values.includes(""));
  if (values) values = values.filter((v) => v !== "");
  return {
    name: p.name,
    kind: isRoomSet(p, def) ? "zoneMulti" : isPersonSet(p) ? "personMulti" : p.kind,
    label: p.label || p.name,
    ...(optional ? { optional: true } : {}),
    ...(isProperty && PROPERTY_PARAM[p.name] ? { showIf: { property: PROPERTY_PARAM[p.name] } } : {}),
    // un parametro che conta solo per certi valori di un altro (`showIf: { axis: ["row", "col"] }`)
    ...(p.showIf ? { showIf: p.showIf } : {}),
    ...(p.default != null ? { default: p.default } : {}),
    ...(p.multi ? { multi: true } : {}),
    ...(p.noZone ? { noZone: true } : {}), // un bersaglio che non può essere una stanza
    ...(isRoleParam(p) ? { dynamic: "roles" } : {}),
    ...(values ? { values: values.map((v) => ({ value: v, label: (p.labels && p.labels[v]) || String(v) })) } : {}),
    ...(p.kind === "number" ? { min: p.min ?? null, max: p.max ?? null } : {}),
    // i parametri di una condizione di «più condizioni»
    ...(isConditionList(p) ? { condition: CLUE_TYPES.hasProperty.params.map((q) => describeParam(CLUE_TYPES.hasProperty, q)) } : {}),
  };
}

const types = [];
for (const [scope, ids] of [
  ["character", characterClueTypeIds()],
  ["generic", genericClueTypeIds()],
]) {
  for (const id of ids) {
    const def = CLUE_TYPES[id];
    // «O»/«E» fra due indizi interi: il menu li compone con due sotto-menu (parti `a` e `b`, dello stesso ambito del composto)
    if (def.combinator && !def.internal) {
      types.push({
        id,
        scope,
        ...familyOf(id),
        label: def.label,
        combinator: true,
        params: (def.params || []).map((p) => describeParam(def, p)),
      });
      continue;
    }
    const params = def.params || [];
    if (
      def.combinator ||
      def.internal ||
      def.floors ||
      params.some(
        (p) =>
          (!SIMPLE_KINDS.has(p.kind) && !isNestedCondition(p) && !isRoomSet(p, def) && !isPersonSet(p) && !isConditionList(p)) ||
          (p.kind === "enum" && !(p.values || []).length && !isRoleParam(p)) ||
          HIDDEN_PARAMS.has(p.name)
      )
    )
      continue;
    types.push({
      id,
      scope,
      ...familyOf(id),
      label: def.label,
      ...(params.some(isRoleParam) ? { roles: true } : {}),
      ...(def.pieces ? { pieces: true } : {}),
      params: params.map((p) => describeParam(def, p)),
    });
  }
}
process.stdout.write(JSON.stringify({ types }));

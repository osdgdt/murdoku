import { idsOf } from "../model/targetSets.js";
import { CLUE_TYPES } from "../model/clueTypes.js";
import { lineTracker, localRow, floorBox } from "../model/sectors.js";
import { isObjectTypeSeat } from "../model/icons.js";
import { isUsable, isOccupiable, sealedCells } from "../model/grid.js";
import { resolveTargetPositions, buildPredicates } from "./predicates/index.js";
import { objectPositions, isRoomCorner } from "./predicates/helpers.js";
import { isSeaZone, isShipZone } from "../model/terrain.js";
import { withDeclaredRoles, rolePiece, roleFacing, hasRoles, withRoles, roleAllowsCell } from "../model/roles.js";
import { seenCells } from "../model/sight.js";
import { hasHiddenNames } from "../model/placeNames.js";
import { currentClue, narrowClue } from "../model/clueUpgrade.js";

// Resolves the "proprietà" (property) family shared by several clue types
// (someoneInRoomWithProperty, aloneWithPersonProperty, someoneAtDirectionDistance,
// extremeInDirection, noOneWithProperty — see clueTypes.js's propertyParams/
// optionalPropertyParams) to concrete cells, mirroring the exact same
// params.property branching describeProperty() already uses for text — same
// source of truth, never duplicated in a way that could drift.
function resolvePropertyTargets(params, puzzle, placementMap) {
  switch (params.property) {
    case "adjacentTo":
      return resolveTargetPositions(placementMap, puzzle, params.targetId) || [];
    case "sittingOn":
      return puzzle.grid.objects
        .filter((o) => !o.corner && idsOf(params.objectTypeId).includes(o.typeId))
        .map((o) => ({ row: o.row, col: o.col }));
    // "seduto/a (su una sedia, uno sgabello, o simili)" — vale per qualunque
    // seduta, non un tipo specifico (vedi PERSON_PROPERTY_LABELS.seated in
    // clues/shared.js; un tappeto non è una seduta) — quindi l'unione di tutte
    // le sedute sulla mappa, non un singolo typeId da filtrare.
    case "seated":
      return puzzle.grid.objects.filter((o) => isObjectTypeSeat(o.typeId)).map((o) => ({ row: o.row, col: o.col }));
    case "oneOf":
      // «una fra queste persone»: dove sono (quelle già piazzate)
      return (Array.isArray(params.personIds) ? params.personIds : []).flatMap(
        (id) => resolveTargetPositions(placementMap, puzzle, id) || []
      );
    case "custom":
      return params.customClue?.type ? resolveClueHoverCells(params.customClue, puzzle, placementMap) : [];
    case "several":
      // «più condizioni»: ciò a cui punta ciascuna condizione
      return (Array.isArray(params.conditions) ? params.conditions : []).flatMap((c) =>
        c?.params ? resolvePropertyTargets(c.params, puzzle, placementMap) : []
      );
    default:
      // "male"/"female"/non impostato — nessun bersaglio fisso da evidenziare.
      return [];
  }
}

const PROPERTY_FAMILY_PARAM_NAMES = new Set([
  "property",
  "targetId",
  "objectTypeId",
  "personIds",
  "customClue",
  "conditions",
  "conditionJoiner",
]);

// Risolve un indizio nelle celle della mappa a cui fa riferimento, per
// l'evidenziazione al passaggio del mouse (src/player/gameScreen.js). Cammina
// sulla struttura dichiarativa `CLUE_TYPES[type].params: [{name, kind}]` già
// usata da clueBuilder.js per il rendering dei controlli, invece di
// riscrivere un caso per ognuno dei ~44 tipi di indizio. Tipi puramente
// geometrici/relativi senza bersaglio esterno (inRowOrCol, inCorner,
// someoneAtDirectionDistance senza property, roomsWithStateCount...) risolvono
// naturalmente a un array vuoto: nessun parametro dichiarato è del genere
// giusto, quindi nessuna cella viene aggiunta — comportamento corretto, non
// un caso da gestire a parte.
export function resolveClueHoverCells(clue, puzzle, placementMap) {
  try {
    return resolveClueHoverCellsUnsafe(clue, puzzle, placementMap);
  } catch {
    // Stesso principio tollerante di describeClue() in clueTypes.js: un
    // indizio incompleto o dalla forma inattesa non deve mai far esplodere
    // l'evidenziazione, solo non mostrare nulla.
    return [];
  }
}

function resolveClueHoverCellsUnsafe(original, puzzle, placementMap) {
  const clue = currentClue(original);
  const narrow = narrowClue(clue).type; // «seduto/a», «riga pari»…: the case of a merged type
  const type = CLUE_TYPES[clue.type];
  if (!type) return [];
  const cells = [];
  const isPropertyBased = (type.params || []).some((p) => p.name === "property");

  for (const paramDef of type.params || []) {
    if (isPropertyBased && PROPERTY_FAMILY_PARAM_NAMES.has(paramDef.name)) continue; // gestiti sotto da resolvePropertyTargets
    // un parametro che conta solo per alcune scelte (`showIf`): un valore rimasto da un'altra scelta non si evidenzia
    if (paramDef.showIf && !Object.entries(paramDef.showIf).every(([k, v]) => [].concat(v).includes(clue.params?.[k]))) continue;
    const value = clue.params?.[paramDef.name];
    if (value == null) continue;
    if (paramDef.kind === "character" || paramDef.kind === "characterOrObject" || paramDef.kind === "zone") {
      const resolved = resolveTargetPositions(placementMap, puzzle, value);
      if (resolved) cells.push(...resolved);
    } else if (paramDef.kind === "characterOrObjectMulti") {
      for (const id of value) {
        const resolved = resolveTargetPositions(placementMap, puzzle, id);
        if (resolved) cells.push(...resolved);
      }
    } else if (paramDef.kind === "clueRef" && value?.type) {
      // «uno fra queste persone …»: ciò a cui punta l'indizio che esse soddisfano
      cells.push(...resolveClueHoverCells(value, puzzle, placementMap));
    } else if (paramDef.name === "objectTypeId") {
      // kind è "enum" (renderizzato come <select>), ma il valore referenzia
      // comunque oggetti reali sulla mappa — es. onObjectType, fuori dalla
      // famiglia "proprietà" (quella versione è gestita da resolvePropertyTargets).
      cells.push(
        ...puzzle.grid.objects.filter((o) => !o.corner && idsOf(value).includes(o.typeId)).map((o) => ({ row: o.row, col: o.col }))
      );
    }
    // altri kind (enum non-objectTypeId, number) non referenziano celle.
  }

  if (isPropertyBased) cells.push(...resolvePropertyTargets(clue.params || {}, puzzle, placementMap));

  // inFrontOfWindow: nessun parametro dichiarato, ma il bersaglio sono le
  // caselle davanti a ogni finestra (le due che la finestra separa, o la sola
  // casella se la finestra è sul bordo della mappa).
  if (clue.type === "inFrontOfWindow") {
    for (const o of puzzle.grid.objects) {
      if (o.typeId === "window") cells.push(...objectPositions(puzzle, o));
    }
  }

  // peopleIn (riga o colonna): axis+index individuano geometricamente un'intera riga o
  // colonna (index è 1-based, come le etichette R1/C1... — stessa convenzione
  // -1 già usata dal predicato di inRowOrCol), ma nessun kind dichiarato
  // corrisponde a un ramo del cammino generico sopra. Rispecchia l'esclusione
  // delle sole celle bloccate già usata da positionsInZone (predicates.js) —
  // non la più severa isOccupiable — per coerenza con l'evidenziazione di
  // peopleIn (stanza, nessuno) basata su zona, il suo fratello strutturale.
  if (
    (clue.type === "peopleIn" || clue.type === "peopleCount") &&
    (clue.params?.axis === "row" || clue.params?.axis === "col") &&
    clue.params?.index != null
  ) {
    const idx = clue.params.index - 1;
    const { rows, cols } = puzzle.grid.size;
    if (clue.params.axis === "row") {
      // (the row of each floor, on a skyscraper)
      for (let r = 0; r < rows; r++) {
        if (localRow(puzzle.grid, r) !== idx) continue;
        for (let c = 0; c < cols; c++) if (isUsable(puzzle.grid, r, c)) cells.push({ row: r, col: c });
      }
    } else {
      for (let r = 0; r < rows; r++) if (isUsable(puzzle.grid, r, idx)) cells.push({ row: r, col: idx });
    }
  }

  // inRowOrCol: stessa geometria di peopleIn (riga o colonna) sopra (stessa forma di
  // parametri/convenzione 1-based), solo posseduto da un personaggio invece
  // che generico — il bersaglio dell'indizio È la riga/colonna stessa. Stesso
  // gap di "nessun kind dichiarato corrisponde a un ramo del cammino
  // generico" già visto per peopleIn (riga o colonna): senza questo blocco, hoverare
  // questo indizio non evidenziava mai nulla.
  if (clue.type === "inRowOrCol" && narrow === "inRowOrCol" && clue.params?.axis) {
    const { parity, index, from, to, axis } = clue.params;
    const [first, last] = parity === "range" ? [Math.min(from, to), Math.max(from, to)] : [index, index];
    const said = (i) => i + 1 >= first && i + 1 <= last; // (never, while a number is still missing)
    const { rows, cols } = puzzle.grid.size;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        // (the row of each floor, on a skyscraper)
        if (said(axis === "row" ? localRow(puzzle.grid, r) : c) && isUsable(puzzle.grid, r, c)) cells.push({ row: r, col: c });
      }
    }
  }

  // rowOrColParity: il bersaglio è OGNI riga/colonna della parità scelta, non
  // solo una — rispecchia esattamente il predicato reale (predicates.js:
  // value = indice 1-based, isOdd = value%2===1, soddisfatto quando
  // isOdd===wantOdd) così l'evidenziazione mostra precisamente le
  // righe/colonne che il predicato considera valide. Stesso gap di kind non
  // risolvibile del blocco sopra.
  if (narrow === "rowOrColParity" && clue.params?.axis && clue.params?.parity) {
    const { rows, cols } = puzzle.grid.size;
    const wantOdd = clue.params.parity === "odd";
    if (clue.params.axis === "row") {
      for (let r = 0; r < rows; r++) {
        if (((localRow(puzzle.grid, r) + 1) % 2 === 1) !== wantOdd) continue;
        for (let c = 0; c < cols; c++) if (isUsable(puzzle.grid, r, c)) cells.push({ row: r, col: c });
      }
    } else {
      for (let c = 0; c < cols; c++) {
        if (((c + 1) % 2 === 1) !== wantOdd) continue;
        for (let r = 0; r < rows; r++) if (isUsable(puzzle.grid, r, c)) cells.push({ row: r, col: c });
      }
    }
  }

  // "seated" è anche un tipo di indizio a sé (params: [], vedi clueTypes.js),
  // distinto dal valore property "seated" già gestito sopra — stessa unione
  // di ogni seduta sulla mappa.
  if (narrow === "seated") {
    cells.push(...puzzle.grid.objects.filter((o) => isObjectTypeSeat(o.typeId)).map((o) => ({ row: o.row, col: o.col })));
  }

  // onSeal: the cells with the seal it names (any seal when it names none).
  if (clue.type === "onSeal") {
    const kind = clue.params?.sealKind;
    for (const s of sealedCells(puzzle.grid)) if (!kind || kind === "any" || kind === s.seal) cells.push({ row: s.row, col: s.col });
  }

  // inSea / onShip: every cell of the rooms that are at sea (a ship or the Water) or only of the ships.
  if (clue.type === "inSea" || clue.type === "onShip") {
    const wanted = clue.type === "inSea" ? isSeaZone : isShipZone;
    const ids = new Set(puzzle.grid.zones.filter(wanted).map((z) => z.id));
    for (let r = 0; r < puzzle.grid.size.rows; r++) {
      for (let c = 0; c < puzzle.grid.size.cols; c++) {
        const cell = puzzle.grid.cells[r][c];
        if (!cell.blocked && cell.zoneId && ids.has(cell.zoneId)) cells.push({ row: r, col: c });
      }
    }
  }

  // seesCount: the cells the piece sees from where it stands (the roles of the author's solution tell which piece it is: a
  // player's board does not know them, and then nothing is shown).
  if (clue.type === "seesCount" && clue.characterId) {
    const view = withDeclaredRoles(puzzle);
    const role = view.roleOf?.get(clue.characterId);
    const piece = rolePiece(view, role);
    const from = placementMap?.get(clue.characterId);
    if (piece && from) cells.push(...seenCells(view, placementMap, clue.characterId, piece, roleFacing(view, role), from));
  }

  // orClue: due sotto-indizi annidati in params.a/params.b, mai dichiarati
  // nell'array `params` del tipo (clueBuilder.js li renderizza a parte) —
  // unione di entrambi i bersagli.
  if (["orClue", "orGeneral"].includes(clue.type)) {
    if (clue.params?.a?.type) cells.push(...resolveClueHoverCellsUnsafe(clue.params.a, puzzle, placementMap));
    if (clue.params?.b?.type) cells.push(...resolveClueHoverCellsUnsafe(clue.params.b, puzzle, placementMap));
  }

  const seen = new Set();
  return cells.filter(({ row, col }) => {
    const k = `${row},${col}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Unione deduplicata dei bersagli di TUTTI gli indizi PROPRI di characterId
// (stanze intere, tutte le istanze di un tipo di oggetto, righe/colonne…),
// usata per l'evidenziazione stabile al click su un personaggio
// (src/player/gameScreen.js). Diversa da resolveCharacterHoverDomain (hover),
// che è l'INTERSEZIONE delle celle compatibili con tutti gli indizi insieme.
// Gli indizi generici (characterId null) e quelli di altri personaggi non
// contano; un bersaglio-personaggio non ancora piazzato non aggiunge celle.
export function resolveCharacterTargetCells(puzzle, characterId, placementMap) {
  const seen = new Set();
  const cells = [];
  for (const clue of puzzle.clues) {
    if (clue.characterId !== characterId) continue;
    for (const { row, col } of resolveClueHoverCells(clue, puzzle, placementMap)) {
      const k = `${row},${col}`;
      if (seen.has(k)) continue;
      seen.add(k);
      cells.push({ row, col });
    }
  }
  return cells;
}

// Dominio di celle compatibili con TUTTI gli indizi PROPRI di characterId
// contemporaneamente (src/player/gameScreen.js's showCharacterHover) —
// deliberatamente NON un'unione dei "bersagli" di ciascun indizio
// (resolveClueHoverCells resta quello, invariato, per l'hover-su-singolo-
// indizio) e deliberatamente NON un round di propagate() (che valuta OGNI
// indizio del puzzle, inclusi quelli generici e degli altri personaggi — una
// domanda più stretta e diversa da "cosa permettono le sue SOLE
// informazioni").
//
// Riusa lo stesso contratto sonoro su cui si basa già propagate(): per una
// cella candidata, costruisce una mappa di piazzamento tentativa (ogni ALTRO
// personaggio alla sua posizione ATTUALE sulla board + questo personaggio in
// quella cella) e valuta un predicato con un `isComplete` onesto. Un
// predicato restituisce `false` solo quando nessun completamento di
// quell'assegnazione parziale può soddisfarlo — proprietà del predicato
// stesso, indipendente da QUALI ALTRI predicati vengono valutati insieme.
// Restringere il set valutato ai soli indizi propri del personaggio (le
// coppie con clue.characterId === characterId — esclude per costruzione ogni
// indizio generico e la regola-base sintetica della vittima, che ha sempre
// characterId: null anche quando characterId QUI è proprio quello della
// vittima) può solo rendere il risultato più permissivo, mai fabbricare un
// falso "non compatibile": è esattamente la semantica voluta ("compatibile
// con TUTTI i SUOI indizi", non con l'intero puzzle).
//
// A differenza di propagate(), characterId può essere già confermato sulla
// board (il chip in toolbar resta hoverabile anche da piazzato) — `confirmed`
// esclude sempre la posizione attuale di characterId, così non si autoesclude
// mai dalla propria riga/colonna.
// `notes` are the player's own marks: a crossed cell, and a cell reserved for somebody else, are left out too (never the cell
// where this person already stands).
function ownDomain(puzzle, characterId, currentPlacements, notes) {
  // In a case with roles this person may be any of them (or none): a cell stays when SOME role may stand there and keeps every
  // one of their clues true. What the author declared is never looked at.
  const roles = !hasRoles(puzzle) ? [undefined] : [...(puzzle.roles.everyone ? [] : [null]), ...puzzle.roles.defs.map((d) => d.id)];
  const readings = roles.map((role) => {
    const seen = role === undefined ? puzzle : withRoles(puzzle, new Map([[characterId, role]]));
    return { role, predicates: buildPredicates(seen).filter(({ clue }) => clue.characterId === characterId) };
  });

  const confirmed = new Map(currentPlacements);
  confirmed.delete(characterId);

  const taken = lineTracker(puzzle.grid, confirmed.values());
  const isComplete = confirmed.size === puzzle.characters.length - 1;

  const { rows, cols } = puzzle.grid.size;
  const cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (taken.has(r, c)) continue;
      if (!isOccupiable(puzzle.grid, r, c)) continue;
      if (isRuledOut(notes, characterId, currentPlacements, r, c)) continue;
      const tentative = new Map(confirmed);
      tentative.set(characterId, { row: r, col: c });
      const possible = readings.some(
        ({ role, predicates }) =>
          (role === undefined || roleAllowsCell(puzzle, role, r, c)) &&
          predicates.every(({ predicate }) => predicate(tentative, isComplete) !== false)
      );
      if (possible) cells.push({ row: r, col: c });
    }
  }
  return cells;
}

function isRuledOut({ xMarks, reservations, roomReservations }, characterId, placements, row, col) {
  const here = placements.get(characterId);
  if (here && here.row === row && here.col === col) return false;
  const key = `${row},${col}`;
  const owner = reservations?.get(key);
  // a room reserved for a group is closed to everybody else
  for (const room of roomReservations?.values() ?? []) if (room.cells.has(key) && !room.members.has(characterId)) return true;
  return !!xMarks?.has(key) || (!!owner && owner !== characterId);
}

// The cells a person can still be in, as the board stands, from three things only: THEIR OWN clues (ownDomain), who is
// placed, and the notes of everybody. The clues of the others are not used (the page would be solving the case). A cell stays
// only if every other person still has somewhere to go with this one there: not on the same row or column, within their notes
// (anywhere free, without notes) and without contradicting the clues of this person.
export function resolveCharacterHoverDomain(puzzle, characterId, currentPlacements, notes = {}) {
  const cells = ownDomain(puzzle, characterId, currentPlacements, notes);
  const placed = new Map(currentPlacements);
  placed.delete(characterId);
  const taken = lineTracker(puzzle.grid, placed.values());
  const others = new Map(); // who is not placed -> where their notes (or, with none, the free cells) let them be
  for (const { id } of puzzle.characters) {
    if (id === characterId || placed.has(id)) continue;
    const domain = notedOrFree(puzzle, id, placed, taken, notes);
    if (domain.length) others.set(id, domain);
  }
  // clues that need the roles or the hidden names cannot be judged here: only rows and columns then
  const judge = !hasRoles(puzzle) && !hasHiddenNames(puzzle);
  const own = judge ? buildPredicates(puzzle).filter(({ clue }) => clue.characterId === characterId) : [];
  const complete = (map) => map.size === puzzle.characters.length;
  // what the board already contradicts (a wrong placement) is not held against every cell
  const sound = own.filter(({ predicate }) => predicate(placed, complete(placed)) !== false);
  return cells.filter(({ row, col }) => {
    const here = new Map(placed).set(characterId, { row, col });
    const line = lineTracker(puzzle.grid, [{ row, col }]);
    for (const [id, domain] of others) {
      const fits = (d) => {
        if (line.has(d.row, d.col)) return false;
        const both = new Map(here).set(id, d);
        return sound.every(({ predicate }) => predicate(both, complete(both)) !== false);
      };
      if (!domain.some(fits)) return false;
    }
    return true;
  });
}

// Where somebody else can be: their notes that can still be seen; without any, every cell still free for them.
function notedOrFree(puzzle, id, placed, taken, notes) {
  const free = [];
  const { rows, cols } = puzzle.grid.size;
  for (let row = 0; row < rows; row++)
    for (let col = 0; col < cols; col++)
      if (!taken.has(row, col) && isOccupiable(puzzle.grid, row, col) && !isRuledOut(notes, id, placed, row, col)) free.push({ row, col });
  const noted = free.filter(({ row, col }) => notes.candidates?.get(`${row},${col}`)?.has(id));
  return noted.length ? noted : free;
}

// What a clue line lights up: the cells its person can still be in (all of their clues together). A clue of nobody (a general one)
// has no person to narrow down, and shows what it talks about.
export function resolveClueSpotCells(clue, puzzle, placements, notes) {
  return clue.characterId
    ? resolveCharacterHoverDomain(puzzle, clue.characterId, placements, notes)
    : resolveClueHoverCells(clue, puzzle, placements);
}

// Every corner of the kind this person's clues ask for («in un angolo» of the map or of a room), also inside an «either … or».
export function resolveCornerCells(puzzle, characterId) {
  const scopes = new Set();
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (node.type === "inRoomCorner") scopes.add("room");
    else if (node.type === "inCorner") scopes.add(node.params?.scope === "room" ? "room" : "map");
    Object.values(node).forEach(walk);
  };
  puzzle.clues.filter((clue) => clue.characterId === characterId).forEach(walk);
  const cells = [];
  if (!scopes.size) return cells;
  const { grid } = puzzle;
  for (let row = 0; row < grid.size.rows; row++) {
    const { top, bottom, right } = floorBox(grid, row);
    for (let col = 0; col < grid.size.cols; col++) {
      const cell = grid.cells[row][col];
      if (cell.blocked) continue;
      const onMap = (row === top || row === bottom) && (col === 0 || col === right);
      if ((scopes.has("map") && onMap) || (scopes.has("room") && cell.zoneId && isRoomCorner(grid, { row, col }, cell.zoneId)))
        cells.push({ row, col });
    }
  }
  return cells;
}

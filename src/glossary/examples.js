// Content of the clue glossary (glossary.html): for every clue type, a plain
// explanation plus a tiny worked example. The examples are NOT hand-drawn
// pictures: each one is a real little puzzle (map, objects, characters) built
// with the game's own model, and the cells shown as "valid" are computed by
// running the clue through the game's own solver predicates — so the glossary
// can never disagree with how the game actually judges a clue.
//
// This module is pure (no DOM): glossaryPage.js draws it, test-glossary.js
// checks it.
import { t } from "../i18n/i18n.js";
import { createGrid, placeObject, addZone, paintCellZone, isOccupiable, setSeal } from "../model/grid.js";
import { createPuzzle, addCharacter } from "../model/puzzle.js";
import { describeClue } from "../model/clueTypes.js";
import { buildPredicate } from "../solver/predicates/index.js";
import { resolveClueHoverCells } from "../solver/hoverTargets.js";
import { objectTypeTargetId } from "../model/icons.js";
import { addRole, setZoneNoble, setEveryoneHasRole, setRoleCount } from "../model/roles.js";
import { withDeclared } from "../model/declared.js";
import { setZoneNameHidden } from "../model/placeNames.js";
import { setZoneTerrain } from "../model/terrain.js";
import { setSectors, lineTracker } from "../model/sectors.js";
import { placeCar } from "../model/cars.js";
import { placeElevator, placeStairs } from "../model/floors.js";
import { PIECE_ENTRIES } from "./examplesPieces.js";

// --- the little worlds ---------------------------------------------------------

// Map letters: a room each ('.' = no room, '#' = blocked cell).
const OPEN = [".....", ".....", ".....", ".....", "....."];
const TWO_ROOMS = ["AAABB", "AAABB", "AAABB", "AAABB", "AAABB"];
const ONE_ROOM = ["AAAAA", "AAAAA", "AAAAA", "AAAAA", "AAAAA"];
const FOUR_ROOMS = ["AAABB", "AAABB", "CCCDD", "CCCDD", "CCCDD"];
export const ROOM_NAMES = () => ({ A: t("Cucina"), B: t("Salotto"), C: t("Studio"), D: t("Bagno") });
// A skyscraper of three floors of two rows each (the highest first); the map is the 6 rows of the three floors one under the other.
const THREE_FLOORS = ["...", "...", "...", "...", "...", "..."];
const FLOOR_NAMES = () => [t("Attico"), t("Primo piano"), t("Terra")];
// A train of two wagons of three columns (the map is 4 rows by 6 columns, the wagons side by side).
const TWO_WAGONS = ["......", "......", "......", "......"];
const WAGON_NAMES = () => [t("Merci"), t("Passeggeri")];
// The map of the sea clues: the Water, a ship, a beach and another ship.
const SEA_NAMES = () => ({ A: t("Acqua"), B: t("Sloop"), C: t("Spiaggia"), D: t("Galeone") });
// Four islands whose names are to be deduced (they show as «???» on the board).
const ISLAND_NAMES = () => ({ A: t("Cocco"), B: t("Deserta"), C: t("Pietà"), D: t("Sussurri") });

// The stock cast: Anna is the one the clue is about ("owner"); the others are
// there to make the board look like a real case.
// The names are Italian source text: they go through t() when a case is built
// (and in castName), so the English page shows English names (see en/tutorial.js
// and en/glossary.js).
const CAST = {
  a: { name: "Anna", icon: "detective" },
  b: { name: "Bruno", icon: "butler" },
  c: { name: "Carla", icon: "chef" },
  d: { name: "Dario", icon: "gardener" },
};

// The name of a stock character in the current language.
export function castName(key) {
  return t(CAST[key].name);
}

export const FAMILIES = [
  { id: "concepts", title: () => t("Per cominciare"), blurb: () => t("Le idee che servono per leggere qualsiasi indizio.") },
  {
    id: "near",
    title: () => t("Accanto, tra, di fronte"),
    blurb: () => t("Dove sta un personaggio rispetto a oggetti e ad altre persone."),
  },
  { id: "direction", title: () => t("Direzioni"), blurb: () => t("Nord, sud, est, ovest: a quale distanza e rispetto a chi.") },
  { id: "lines", title: () => t("Righe e colonne"), blurb: () => t("Indizi che parlano delle righe (R1, R2…) e delle colonne (C1, C2…).") },
  { id: "rooms", title: () => t("Stanze"), blurb: () => t("In quale stanza si trova un personaggio e con chi la condivide.") },
  {
    id: "scene",
    title: () => t("Fatti sulla scena"),
    blurb: () => t("Indizi generali: non riguardano un personaggio solo, ma tutta la scena."),
  },
  {
    id: "roles",
    title: () => t("Ruoli nascosti"),
    blurb: () => t("Nobili, villici, cavalieri, fuorilegge, mansioni: ruoli che nessuno dichiara e che si deducono."),
  },
  {
    id: "pieces",
    title: () => t("Pezzi degli scacchi"),
    blurb: () => t("Pedone, cavallo, alfiere, torre, regina, re: che pezzo è e che cosa vede (persone, oggetti, stanze, celle)."),
  },
  {
    id: "sea",
    title: () => t("Mare e navi"),
    blurb: () => t("Pirati: chi è in mare (su una nave o nell'Acqua) e chi è a terra."),
  },
  {
    id: "floors",
    title: () => t("Treno e grattacielo"),
    blurb: () =>
      t(
        "Casi con più mappe in una: vagoni affiancati (treno) o piani impilati (grattacielo). Ogni piano si guarda da solo, e due persone sono vicine fra piani diversi solo per scale e ascensore."
      ),
  },
  { id: "logic", title: () => t("Combinare gli indizi"), blurb: () => t("Come unire due indizi in uno.") },
];

// Each entry: { id, type, family, owner, params, negate, explain, tip, world, labels, falseCast }
//  - params refer to things in the world by short refs: "@c:b" (character b),
//    "@o:0" (the first object listed), "@z:C" (room C), "@t:plant" (any plant).
//  - `owner: "a"` for a clue about Anna; `owner: null` for a general clue,
//    which is shown twice, as a TRUE and a FALSE arrangement (`world.cast`
//    gives the true one, `falseCast` the changed positions of the false one).
//  - `labels: true` shows the R1…/C1… labels (row/column clues).
export const ENTRIES = [
  // ===================================================================== concepts
  {
    id: "base-rule",
    family: "concepts",
    title: () => t("La regola di base"),
    owner: "a",
    type: null,
    params: {},
    explain: () =>
      t(
        "In ogni caso c'è una sola persona per riga e una sola per colonna. Appena un personaggio è collocato, le altre caselle della sua riga e della sua colonna sono escluse per tutti (le segna la ×). La vittima, inoltre, si trova sempre in una stanza con una sola altra persona: l'assassino."
      ),
    tip: () => t("Gli indizi servono a stringere ulteriormente: qui sotto, ogni esempio mostra in verde le caselle che restano possibili."),
    world: { map: OPEN, cast: { b: { at: [1, 3] }, c: { at: [3, 1] } } },
    sentence: () =>
      t("{a}, {b} e {c}: tre persone, tre righe e tre colonne diverse.", { a: castName("a"), b: castName("b"), c: castName("c") }),
  },
  {
    id: "targets",
    family: "concepts",
    title: () => t("Il bersaglio di un indizio"),
    owner: "a",
    type: "adjacent",
    params: { targetId: "@o:0" },
    explain: () =>
      t(
        "Molti indizi parlano di un «bersaglio»: può essere un personaggio, un singolo oggetto (una pianta precisa), una stanza, oppure «qualsiasi» oggetto di un tipo (una qualunque pianta, una qualunque porta). Con «qualsiasi» basta che l'indizio sia vero per uno qualunque di quegli oggetti. Con «Più di uno (basta uno qualunque)» si può scegliere anche un insieme di bersagli (due persone, due stanze, due tipi di oggetto…): basta che l'indizio sia vero per uno qualunque di essi."
      ),
    tip: () => t("Una persona collocata e un oggetto contano come bersagli allo stesso modo: l'indizio guarda dove si trovano."),
    world: {
      map: OPEN,
      objects: [
        { type: "plant", at: [1, 1] },
        { type: "plant", at: [3, 3] },
      ],
    },
    paramsOverride: { targetId: "@t:plant" },
  },
  {
    id: "negation",
    family: "concepts",
    title: () => t("Il riquadro «no»"),
    owner: "a",
    type: "adjacent",
    negate: true,
    params: { targetId: "@o:0" },
    explain: () =>
      t(
        "Accanto a ogni indizio c'è una casella «no»: la spunti e l'indizio si legge al contrario. «È accanto a una pianta» diventa «Non è accanto a una pianta». Vale per qualsiasi tipo di indizio, per questo non esiste un tipo separato per ogni negazione."
      ),
    world: { map: TWO_ROOMS, rooms: ROOM_NAMES, objects: [{ type: "plant", at: [2, 2] }] },
  },
  {
    id: "tense",
    family: "concepts",
    title: () => t("Il tempo verbale"),
    owner: "a",
    type: null,
    params: {},
    board: false,
    explain: () =>
      t(
        "Tutti gli indizi di un caso sono scritti nello stesso tempo: al presente, al passato o al futuro. Lo sceglie chi crea il caso con un solo menu nell'editor, e cambia le parole ma non il significato. «Vicino» non si usa mai: si dice sempre «accanto»."
      ),
    sentence: () => t("«È accanto a una pianta» · «Era accanto a una pianta» · «Sarà accanto a una pianta»"),
    world: { map: OPEN },
  },
  {
    id: "room-target",
    family: "concepts",
    title: () => t("Una stanza come bersaglio"),
    owner: "a",
    type: "adjacent",
    params: { targetId: "@z:A" },
    explain: () =>
      t(
        "Se il bersaglio è una stanza, «accanto» vuol dire accanto a un suo muro, ma da fuori: si sta in una casella che tocca la stanza senza farne parte. Chi si trova dentro la stanza non vale."
      ),
    tip: () =>
      t(
        "Qui «accanto alla Cucina» significa le caselle del Salotto e dello Studio che confinano con la Cucina, non quelle della Cucina stessa."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES },
  },

  // ===================================================================== near
  {
    id: "adjacent",
    type: "adjacent",
    family: "near",
    owner: "a",
    params: { targetId: "@o:0" },
    explain: () =>
      t(
        "Il personaggio sta in una casella confinante (sopra, sotto, a destra o a sinistra) con il bersaglio. Le diagonali non contano. Una porta o una finestra è un pezzo di muro tra due caselle: vale chi sta in una di quelle due caselle, anche se sono in stanze diverse. Con «da che lato» si può volere solo sopra o sotto («direttamente a nord o a sud») o solo a destra o a sinistra («direttamente a est o a ovest»)."
      ),
    tip: () => t("Conta solo la stanza del bersaglio: la casella a destra della pianta, oltre il muro, è nel Salotto e non vale."),
    world: { map: TWO_ROOMS, rooms: ROOM_NAMES, objects: [{ type: "plant", at: [2, 2] }] },
  },
  {
    id: "diagonal",
    type: "diagonal",
    family: "near",
    owner: "a",
    params: { targetId: "@c:b" },
    explain: () =>
      t(
        "Il personaggio sta in una delle quattro caselle in diagonale rispetto al bersaglio. A differenza di «accanto», le stanze qui non contano."
      ),
    world: { map: TWO_ROOMS, rooms: ROOM_NAMES, cast: { b: { at: [2, 2] } } },
  },
  {
    id: "sameDiagonal",
    type: "diagonal",
    family: "near",
    owner: "a",
    params: { targetId: "@c:b", reach: "any" },
    explain: () =>
      t(
        "Il personaggio sta sulla stessa diagonale del bersaglio, a qualunque distanza (anche nella casella in diagonale subito accanto). Le stanze non contano e nulla la interrompe."
      ),
    world: { map: TWO_ROOMS, rooms: ROOM_NAMES, cast: { b: { at: [2, 2] } } },
  },
  {
    id: "onObjectType",
    type: "onObjectType",
    family: "near",
    owner: "a",
    params: { objectTypeId: "carpet" },
    explain: () =>
      t(
        "Il personaggio sta proprio sopra un oggetto di quel tipo. Si può stare solo su ciò che è basso e piatto: tappeti, sedie, sgabelli, letti, panche, troni, pozze di fango e cavalli (di un cavallo si dice «in sella a»). Non su uno scaffale o un tavolo. Un oggetto può stare sopra un tappeto: chi è su una sedia che sta su un tappeto è su entrambi."
      ),
    world: {
      map: OPEN,
      objects: [
        { type: "carpet", at: [1, 1] },
        { type: "carpet", at: [3, 3] },
        { type: "chair", at: [2, 4] },
        { type: "table", at: [0, 3] },
      ],
    },
  },
  {
    id: "nextToWall",
    type: "nextToWall",
    family: "rooms",
    owner: "a",
    params: {},
    explain: () =>
      t(
        "Il personaggio sta in una casella con un muro su almeno un lato: la parete fra due stanze, quella fra una stanza e l'esterno (o una casella vuota) o il bordo della mappa. Le caselle in mezzo a una stanza o a un'area aperta non lo sono."
      ),
    world: { map: ONE_ROOM, rooms: ROOM_NAMES, cast: { b: { at: [0, 3] }, c: { at: [4, 1] } } },
  },
  {
    id: "edgeLine",
    type: "edgeLine",
    family: "rooms",
    owner: "a",
    params: { side: "south", of: "ownRoom" },
    explain: () =>
      t(
        "Il personaggio sta nella riga più a sud della sua stanza (o in quella più a nord, o nella colonna più a est o più a ovest). Si può dire anche di una stanza scelta, e allora è in quella stanza, o di tutta la mappa."
      ),
    tip: () => t("Qui la Cucina occupa le righe 1 e 2: la sua riga in fondo è la 2."),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [1, 0] }, b: { at: [2, 4] }, c: { at: [3, 1] } } },
    falseCast: { a: [0, 2] },
  },
  {
    id: "objectInRoom",
    type: "sharesWith",
    family: "rooms",
    owner: "a",
    params: { relation: "same", axis: "room", targetId: "@t:table" },
    explain: () =>
      t(
        "Nella stanza dove sta il personaggio c'è almeno un oggetto di quel tipo, anche se non è accanto a lui. Una porta o una finestra sta nel muro fra due caselle e vale per le stanze di tutte e due."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      objects: [
        { type: "table", at: [3, 1] },
        { type: "chair", at: [0, 4] },
      ],
      cast: { b: { at: [0, 1] }, c: { at: [2, 3] } },
    },
  },
  {
    id: "onSeal",
    type: "onSeal",
    family: "near",
    owner: "a",
    params: { sealKind: "anubis" },
    explain: () =>
      t(
        "Il personaggio sta su una casella con un sigillo. Il sigillo di Anubi vuole chi ci sta da solo nella sua stanza, quello di Ra vuole chi ci sta in compagnia: l'indizio dice solo su quale dei due sta (o su uno qualsiasi)."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      seals: [
        { kind: "anubis", at: [0, 1] },
        { kind: "anubis", at: [3, 2] },
        { kind: "ra", at: [1, 0] },
      ],
      cast: { b: { at: [2, 3] }, c: { at: [4, 4] } },
    },
  },
  {
    id: "onlyOneWithProperty",
    type: "onlyOneWithProperty",
    family: "near",
    owner: "a",
    params: { property: "sittingOn", objectTypeId: "chair" },
    explain: () =>
      t(
        "Il personaggio ha una certa caratteristica (è seduto su una sedia, è un uomo, è accanto a un oggetto…) e nessun altro, in tutta la mappa, ce l'ha. Se anche una sola altra persona è su una sedia, l'indizio è falso."
      ),
    tip: () =>
      t("Con «no» diventa «non è l'unica persona…»: o il personaggio non ha quella caratteristica, o ce l'ha anche qualcun altro."),
    world: {
      map: OPEN,
      objects: [
        { type: "chair", at: [1, 1] },
        { type: "chair", at: [3, 3] },
      ],
      cast: { b: { at: [2, 2] }, c: { at: [0, 3] } },
    },
  },
  {
    id: "countAndSelf",
    type: "countAndSelf",
    family: "near",
    owner: "a",
    params: { count: 2, property: "sittingOn", objectTypeId: "chair", self: "out" },
    explain: () =>
      t(
        "Su tutta la mappa le persone con quella caratteristica sono esattamente quel numero, e il personaggio è (o non è) una di loro. Qui due persone sono sedute su una sedia, e il personaggio no."
      ),
    world: {
      map: OPEN,
      objects: [
        { type: "chair", at: [1, 1] },
        { type: "chair", at: [3, 3] },
      ],
      cast: { a: { at: [0, 4] }, b: { at: [1, 1] }, c: { at: [3, 3] } },
    },
    falseCast: { a: [1, 1], b: [2, 0] },
  },
  {
    id: "seated",
    type: "onObjectType",
    family: "near",
    owner: "a",
    params: { objectTypeId: "anySeat" },
    explain: () =>
      t(
        "Il personaggio è seduto: su una sedia, uno sgabello, o su qualunque altra seduta. Con «una seduta qualsiasi» non serve dire quale. Un tappeto non è una seduta: ci si sta sopra in piedi, non ci si siede."
      ),
    world: {
      map: OPEN,
      objects: [
        { type: "chair", at: [0, 1] },
        { type: "stool", at: [2, 3] },
        { type: "carpet", at: [4, 0] },
        { type: "table", at: [1, 3] },
      ],
    },
  },
  {
    id: "inFrontOfWindow",
    type: "inFrontOfWindow",
    family: "near",
    owner: "a",
    params: {},
    explain: () =>
      t(
        "Una finestra è un pezzo di muro e separa due caselle: il personaggio è in una delle due, anche se sono in stanze diverse. Se è sul bordo della mappa (o dall'altra parte c'è una casella bloccata), vale solo la casella utilizzabile."
      ),
    tip: () =>
      t(
        "La finestra nel muro tra Cucina e Salotto vale per le due caselle ai suoi lati; quella sul bordo in alto vale solo per la sua casella."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      objects: [
        { type: "window", at: [2, 2], side: "E" },
        { type: "window", at: [0, 0], side: "N" },
      ],
    },
  },
  {
    id: "between",
    type: "between",
    family: "near",
    owner: "a",
    params: { targetAId: "@o:0", targetBId: "@o:1" },
    explain: () =>
      t(
        "Il personaggio sta sulla stessa riga (o colonna) dei due bersagli, in una casella strettamente compresa tra loro. Non basta essere «da qualche parte in mezzo»: serve la linea retta. Se un bersaglio è una stanza, il personaggio sta tra quella stanza e l'altro bersaglio, mai dentro la stanza."
      ),
    world: {
      map: OPEN,
      objects: [
        { type: "lamp", at: [2, 0] },
        { type: "plant", at: [2, 4] },
      ],
    },
  },
  {
    id: "closerTo",
    type: "closerTo",
    family: "near",
    owner: "a",
    params: { targetAId: "@o:0", targetBId: "@o:1" },
    explain: () =>
      t(
        "Il personaggio è più vicino al primo bersaglio che al secondo. La distanza si conta in passi orizzontali e verticali (niente diagonali). A pari distanza l'indizio è falso."
      ),
    tip: () => t("La linea di confine passa nel mezzo: le caselle equidistanti non valgono."),
    world: {
      map: OPEN,
      objects: [
        { type: "lamp", at: [0, 0] },
        { type: "plant", at: [4, 4] },
      ],
    },
  },
  {
    id: "facing",
    type: "facing",
    family: "near",
    owner: "a",
    params: { targetId: "@o:0" },
    explain: () =>
      t("Il personaggio sta sulla stessa riga o sulla stessa colonna del bersaglio, a qualunque distanza: si «guardano» in linea retta."),
    tip: () =>
      t(
        "Con un altro personaggio come bersaglio non può mai valere: due persone non possono condividere riga o colonna. Si usa con gli oggetti."
      ),
    world: { map: OPEN, objects: [{ type: "window", at: [0, 3] }] },
  },
  {
    id: "onlyPersonNear",
    type: "onlyPersonNear",
    family: "near",
    owner: "a",
    params: { targetId: "@o:0" },
    explain: () =>
      t(
        "Il personaggio è accanto al bersaglio e nessun altro lo è: se un'altra persona fosse accanto alla lampada, l'indizio sarebbe falso."
      ),
    world: { map: OPEN, objects: [{ type: "lamp", at: [2, 2] }], cast: { b: { at: [3, 3] } } },
  },

  // ===================================================================== direction
  {
    id: "directionDistance",
    type: "directionDistance",
    family: "direction",
    owner: "a",
    params: { direction: "east", distance: 2, targetId: "@o:0" },
    explain: () =>
      t(
        "Il personaggio sta a una certa direzione rispetto al bersaglio. Con una distanza («2 colonne a est») conta solo quella colonna (o riga), qualunque sia l'altra coordinata. Senza distanza, basta stare da quella parte, a qualunque distanza."
      ),
    world: { map: OPEN, labels: true, objects: [{ type: "lamp", at: [1, 1] }] },
  },
  {
    id: "directionOfOnlyOne",
    type: "directionOfOnlyOne",
    family: "direction",
    owner: "a",
    params: { direction: "west", distance: 2, property: "sittingOn", objectTypeId: "bed" },
    explain: () =>
      t(
        "Fra tutti c'è una sola persona con quella caratteristica, e il personaggio sta da quella parte di lei, alla distanza data (contando solo quella colonna o riga, come «a 2 colonne a ovest di»). Se le persone con la caratteristica fossero due o nessuna, l'indizio sarebbe falso. Qui Bruno è l'unico su un letto: Anna è due colonne a ovest di lui."
      ),
    world: {
      map: OPEN,
      labels: true,
      objects: [
        { type: "bed", at: [1, 3] },
        { type: "bed", at: [3, 0] },
      ],
      cast: { b: { at: [1, 3] }, c: { at: [4, 4] } },
    },
    falseCast: { a: [0, 0] },
  },
  {
    id: "directionOfAll",
    type: "directionOfAll",
    family: "direction",
    owner: "a",
    params: { direction: "north", property: "male" },
    explain: () =>
      t(
        "Il personaggio sta da quella parte di ognuna delle altre persone con la caratteristica (qui: di tutti gli uomini), e ce n'è almeno una. Basta una sola che non sia dalla parte giusta perché l'indizio sia falso. Qui Anna è più a nord di Bruno e di Dario."
      ),
    world: {
      map: OPEN,
      labels: true,
      cast: {
        a: { gender: "female" },
        b: { at: [2, 0], gender: "male" },
        c: { at: [1, 4], gender: "female" },
        d: { at: [4, 3], gender: "male" },
      },
    },
    falseCast: { a: [3, 1] },
  },
  {
    id: "directionOfRoomPerson",
    type: "directionOfRoomPerson",
    family: "direction",
    owner: "a",
    params: { direction: "west", distance: 4, zoneId: "@z:B" },
    explain: () =>
      t(
        "Nella stanza indicata c'è una sola persona, e il personaggio sta da quella parte di lei, alla distanza data (contando solo quella colonna o riga). Se nella stanza ci fossero due persone o nessuna, l'indizio sarebbe falso. Qui nel Salotto c'è solo Carla: Anna è quattro colonne a ovest di lei."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      labels: true,
      cast: { b: { at: [3, 2] }, c: { at: [1, 4] } },
    },
    falseCast: { a: [2, 1] },
  },
  {
    id: "someoneAtDirectionDistance",
    type: "someoneAtOffset",
    family: "direction",
    owner: "a",
    params: { rowDirection: "north", rows: 1, colDirection: "", cols: null },
    explain: () =>
      t(
        "Non dice chi: dice che c'è qualcuno, a quella direzione e distanza dal personaggio. Si può restringere a chi ha una certa caratteristica (un uomo, una donna, chi è accanto a un oggetto…)."
      ),
    world: { map: OPEN, labels: true, cast: { b: { at: [1, 3] } } },
  },
  {
    id: "allInOwnRoom",
    type: "inOwnRoom",
    family: "rooms",
    owner: "a",
    params: { who: "all", property: "female", includeSelf: true },
    explain: () =>
      t(
        "Tutte le persone nella stanza del personaggio hanno la caratteristica indicata (per esempio sono donne, o sono sedute). Con la spunta «Compreso lui/lei» vale anche per il personaggio stesso; senza, vale solo per gli altri."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      cast: { a: { gender: "female" }, b: { at: [0, 0], gender: "female" }, c: { at: [3, 3], gender: "male" } },
    },
  },
  {
    id: "someoneAtOffset",
    type: "someoneAtOffset",
    family: "direction",
    owner: "a",
    params: { colDirection: "west", cols: 1, rowDirection: "north", rows: 2, property: "female" },
    explain: () =>
      t(
        "C'è qualcuno in un punto preciso rispetto al personaggio: tante colonne a est o a ovest e tante righe a nord o a sud insieme (per esempio «una donna 1 colonna a ovest e 2 righe a nord di lui»). Ogni asse è flessibile: si può dare solo il lato («a ovest»), solo la distanza («a 2 righe, da una parte o dall'altra») o tutti e due, e restringere a chi ha una certa caratteristica."
      ),
    world: { map: OPEN, labels: true, cast: { b: { at: [1, 1], gender: "female" } } },
  },
  {
    id: "extremeInDirection",
    type: "extremeInDirection",
    family: "direction",
    owner: "a",
    params: { direction: "north", scope: "map" },
    explain: () =>
      t(
        "Il personaggio è quello più a nord (o sud, est, ovest) di tutti, oppure della sua stanza. Può valere solo tra chi ha una certa caratteristica (un uomo, una donna, chi è in piedi o seduto…). Una persona a pari altezza con lui lo rende falso."
      ),
    world: { map: OPEN, labels: true, cast: { b: { at: [2, 1] }, c: { at: [3, 3] }, d: { at: [4, 0] } } },
  },

  // ===================================================================== lines
  {
    id: "lineAtOffsetEmpty",
    type: "lineAtOffset",
    family: "lines",
    owner: "a",
    params: { direction: "south", distance: 1, what: "empty" },
    explain: () =>
      t(
        "La riga (o la colonna) a quella distanza dal personaggio, da quella parte, non ha nessuno. Con distanza 1 è quella subito accanto. Se la riga non esiste (il personaggio è all'ultima riga) l'indizio è falso. Qui la riga sotto quella di Anna è vuota."
      ),
    world: { map: OPEN, labels: true, cast: { b: { at: [0, 3] }, c: { at: [3, 4] } } },
    falseCast: { b: [2, 3] },
  },
  {
    id: "lineAtOffsetSomeone",
    type: "lineAtOffset",
    family: "lines",
    owner: "a",
    params: { direction: "east", distance: 3, what: "someone", property: "male" },
    explain: () =>
      t(
        "La riga (o la colonna) a quella distanza dal personaggio ha qualcuno, anche con una caratteristica (un uomo, una donna, chi è seduto…). Qui la terza colonna a est di quella di Anna ha un uomo: Bruno."
      ),
    world: {
      map: OPEN,
      labels: true,
      cast: { a: { gender: "female" }, b: { at: [3, 3], gender: "male" }, c: { at: [0, 2], gender: "female" } },
    },
    falseCast: { b: [3, 4] },
  },
  {
    id: "sharesWithOtherRoom",
    type: "sharesWith",
    family: "lines",
    owner: "a",
    params: { axis: "col", targetId: "@t:rock", where: "otherRoom" },
    explain: () =>
      t(
        "Con «che si trova in un'altra stanza» contano solo i bersagli che stanno in una stanza diversa da quella del personaggio: qui il masso è nel Bagno, e Anna sta nella sua stessa colonna ma fuori dal Bagno."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      labels: true,
      objects: [{ type: "rock", at: [3, 3] }],
      cast: { b: { at: [2, 0] }, c: { at: [4, 4] } },
    },
  },
  {
    id: "onlyLineWith",
    type: "onlyLineWith",
    family: "lines",
    owner: "a",
    params: { axis: "col", targetId: "@t:barrel" },
    explain: () =>
      t(
        "Il personaggio sta in una delle colonne (o righe) dove c'è il bersaglio, e in tutte le altre colonne dove c'è il bersaglio non c'è nessuno. Qui le botti sono in due colonne: Anna sta in una, e l'altra è vuota."
      ),
    world: {
      map: OPEN,
      labels: true,
      objects: [
        { type: "barrel", at: [1, 1] },
        { type: "barrel", at: [3, 3] },
      ],
      cast: { b: { at: [2, 0] }, c: { at: [4, 2] } },
    },
    falseCast: { c: [4, 3] },
  },
  {
    id: "inRowOrCol",
    type: "inRowOrCol",
    family: "lines",
    owner: "a",
    params: { axis: "row", index: 3 },
    explain: () => t("Il personaggio sta nella riga o nella colonna indicata. Si conta da 1, come le etichette ai bordi della griglia."),
    world: { map: OPEN, labels: true },
  },
  {
    id: "rowOrColParity",
    type: "inRowOrCol",
    family: "lines",
    owner: "a",
    params: { axis: "col", parity: "even" },
    explain: () =>
      t("La riga o la colonna del personaggio ha un numero pari (o dispari), contando da 1 come le etichette R1, R2… e C1, C2…"),
    world: { map: OPEN, labels: true },
  },
  {
    id: "rowOrColAdjacentTo",
    type: "rowOrColAdjacentTo",
    family: "lines",
    owner: "a",
    params: { axis: "row", targetId: "@o:0" },
    explain: () => t("Il personaggio sta nella riga (o colonna) subito accanto a quella del bersaglio: né la stessa, né più lontana."),
    world: { map: OPEN, labels: true, objects: [{ type: "table", at: [2, 2] }] },
  },
  {
    id: "inCorner",
    type: "inCorner",
    family: "lines",
    owner: "a",
    params: {},
    explain: () => t("Il personaggio sta in uno dei quattro angoli della mappa."),
    world: { map: OPEN },
  },

  // ===================================================================== rooms
  {
    id: "inRoom",
    type: "inRoom",
    family: "rooms",
    owner: "a",
    params: { zoneId: "@z:C" },
    explain: () => t("Il personaggio si trova nella stanza indicata, in una qualsiasi delle sue caselle."),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES },
  },
  {
    id: "zoneAdjacentTo",
    type: "zoneAdjacentTo",
    family: "rooms",
    owner: "a",
    params: { zoneId: "@z:A" },
    explain: () =>
      t(
        "La stanza del personaggio confina (condivide un lato) con quella indicata. Il personaggio non può trovarsi nella stanza stessa, né in una stanza che la tocca solo di punta."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES },
  },
  {
    id: "nextToEmptyRoom",
    type: "nextToEmptyRoom",
    family: "rooms",
    owner: "a",
    params: {},
    explain: () =>
      t(
        "Una casella accanto a quella del personaggio, dall'altra parte del muro, è di una stanza in cui non c'è nessuno. Conta la sua casella, non la sua stanza: se la stanza vuota confina con la sua ma lontano da lui, l'indizio non vale."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [1, 2] }, b: { at: [3, 0] }, c: { at: [4, 4] } } },
    falseCast: { a: [0, 1] },
  },
  {
    id: "nextToEmptyCar",
    type: "nextToEmptyCar",
    family: "rooms",
    owner: "a",
    params: {},
    explain: () => t("Il personaggio è accanto a un'auto (a una delle sue due metà) e su quell'auto non c'è nessuno."),
    world: {
      map: ONE_ROOM,
      cars: [
        [
          [0, 3],
          [0, 4],
        ],
      ],
      cast: { a: { at: [1, 3] }, b: { at: [3, 0] }, c: { at: [4, 4] } },
    },
    falseCast: { a: [2, 2] },
  },
  {
    id: "inRoomCorner",
    type: "inCorner",
    family: "rooms",
    owner: "a",
    params: { scope: "room" },
    explain: () =>
      t(
        "Il personaggio sta in un angolo della sua stanza: una casella dove il perimetro della stanza gira ad angolo retto. Diverso da «in un angolo» della mappa, che riguarda solo le quattro caselle d'angolo della griglia."
      ),
    world: { map: ["AAABB", "AAABB", "AAABB", "CCCBB", "CCCBB"], rooms: () => ({ A: t("Cucina"), B: t("Salotto"), C: t("Studio") }) },
  },
  {
    id: "sharesWith",
    type: "sharesWith",
    family: "lines",
    owner: "a",
    params: { axis: "col", targetId: "@t:table", where: "ownRoom" },
    explain: () =>
      t(
        "Il personaggio sta nella stessa riga, colonna o stanza di un bersaglio (una persona, un oggetto, «qualsiasi oggetto di un tipo»). Con «che si trova nella sua stanza» contano solo i bersagli che stanno nella sua stessa stanza: qui il tavolo dell'altra stanza non c'entra. Basta che valga per uno dei bersagli possibili. Con «non condivide» il senso cambia: deve esserci almeno un bersaglio possibile che NON è nella sua riga, colonna o stanza. Non è il contrario preciso di «condivide» (quello è la casella «no»): se i tavoli della stanza sono due, basta che uno solo non sia nella sua colonna."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      labels: true,
      objects: [
        { type: "table", at: [3, 1] },
        { type: "table", at: [1, 4] },
      ],
    },
  },
  {
    id: "inRooms",
    type: "inRoom",
    family: "rooms",
    owner: "a",
    params: { zoneId: ["@z:A", "@z:B"], count: 1 },
    explain: () =>
      t(
        "Il personaggio sta in una delle stanze scelte. Se si indica quante persone c'erano in quelle stanze (lui compreso) il numero deve essere esatto: con 1 vuol dire che c'è solo lui."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { b: { at: [2, 0] }, c: { at: [3, 3] } } },
  },
  {
    id: "aloneInRoom",
    type: "inOwnRoom",
    family: "rooms",
    owner: "a",
    params: { who: "nobody" },
    explain: () => t("Il personaggio è solo nella sua stanza: nessun altro la occupa. Si può indicare anche una stanza precisa."),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { b: { at: [0, 3] }, c: { at: [3, 0] } } },
  },
  {
    id: "aloneWithPerson",
    type: "inOwnRoom",
    family: "rooms",
    owner: "a",
    params: { who: "only", property: "oneOf", personIds: ["@c:b"] },
    explain: () => t("Il personaggio è nella stessa stanza di quella persona e con nessun altro: stanno in due, soli."),
    tip: () => t("Se anche {name} fosse in Cucina, l'indizio sarebbe falso.", { name: castName("c") }),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { b: { at: [1, 1] }, c: { at: [3, 4] } } },
  },
  {
    id: "aloneWithPersonProperty",
    type: "inOwnRoom",
    family: "rooms",
    owner: "a",
    params: { who: "only", property: "male" },
    explain: () =>
      t(
        "Il personaggio è nella stanza con una sola altra persona, e quella persona ha una certa caratteristica (è un uomo, una donna, è seduta, accanto a un oggetto…), senza dire chi sia."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { b: { at: [1, 1], gender: "male" }, c: { at: [3, 4], gender: "female" } } },
  },
  {
    id: "inOwnRoom",
    type: "inOwnRoom",
    family: "rooms",
    owner: "a",
    params: { who: "someone", property: "male" },
    explain: () =>
      t(
        "Dice chi c'è nella stanza del personaggio: nessun altro, almeno un'altra persona, esattamente N persone (lui compreso), una sola altra persona, oppure che tutti hanno una caratteristica. Qui: nella sua stanza c'è almeno un'altra persona con quella caratteristica; a differenza di «solo con…», può esserci anche altra gente."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      cast: { b: { at: [1, 1], gender: "male" }, c: { at: [3, 3], gender: "female" }, d: { at: [4, 0], gender: "male" } },
    },
  },
  {
    id: "peopleInOwnRoom",
    type: "inOwnRoom",
    family: "rooms",
    owner: "a",
    params: {
      who: "count",
      count: 2,
      property: "several",
      conditionJoiner: "and",
      conditions: [
        { type: "hasProperty", params: { property: "male" } },
        { type: "hasProperty", params: { property: "adjacentTo", targetId: "@o:0" } },
      ],
    },
    explain: () =>
      t(
        "Nella stanza del personaggio ci sono esattamente quelle persone (lui compreso) che hanno la caratteristica indicata: per esempio due uomini accanto a uno scaffale. Si può dire solo il genere («due uomini»), solo la caratteristica («due persone sedute») o tutte e due, con «più condizioni»."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      objects: [{ type: "shelf", at: [1, 0] }],
      cast: {
        a: { gender: "male" },
        b: { at: [0, 0], gender: "male" },
        c: { at: [3, 3], gender: "female" },
        d: { at: [4, 4], gender: "male" },
      },
    },
  },

  // ===================================================================== hidden roles
  {
    id: "hasRole",
    type: "hasRole",
    family: "roles",
    owner: "a",
    params: { roleId: "@r:noble" },
    board: false,
    explain: () =>
      t(
        "Il personaggio ha un certo ruolo (nobile, villico, cavaliere, fuorilegge, una mansione…). Nessuno dice i ruoli apertamente: si deducono dagli indizi, e un ruolo decide dove si può stare (le aree nobili ♛, le caselle riservate). Si può anche dire solo «ha un ruolo»."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      roles: {
        defs: { noble: ["Nobile", "inNoble"], villager: ["Villico", "notInNoble"], knight: ["Cavaliere", "none"] },
        noble: ["A"],
        everyone: true,
        who: { a: "noble", b: "villager", c: "knight" },
      },
      cast: { b: { at: [1, 3] }, c: { at: [3, 2] } },
    },
  },
  {
    id: "roleDirection",
    type: "roleDirection",
    family: "roles",
    owner: "a",
    params: { direction: "north", roleId: "@r:knight" },
    explain: () =>
      t(
        "Il personaggio sta da quella parte (a nord, a sud, a est o a ovest) di tutte le altre persone con un certo ruolo: ognuna, senza eccezioni, e ce ne dev'essere almeno una."
      ),
    world: {
      map: OPEN,
      labels: true,
      roles: {
        defs: { knight: ["Cavaliere", "none"] },
        who: { a: null, b: "knight", c: "knight", d: null },
      },
      cast: { b: { at: [3, 1] }, c: { at: [4, 3] }, d: { at: [0, 4] } },
    },
  },

  {
    id: "roleOnObjectType",
    type: "roleOnObjectType",
    family: "roles",
    owner: null,
    params: { roleId: "@r:knight", objectTypeId: "carpet", quantifier: "some" },
    explain: () => t("Almeno una persona con quel ruolo sta sopra un oggetto di quel tipo (o, con «tutte», lo fanno tutte)."),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: null, b: "knight", c: "knight" } },
      objects: [{ type: "carpet", at: [2, 0] }],
      cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [3, 2] } },
    },
    falseCast: { b: [2, 3] },
  },

  {
    id: "roleSatisfies",
    type: "roleSatisfies",
    family: "roles",
    owner: null,
    params: { roleId: "@r:knight", quantifier: "some", customClue: { type: "adjacent", params: { targetId: "@o:0" } } },
    explain: () =>
      t(
        "Dice di chi ha un certo ruolo una cosa qualsiasi, scelta fra tutti gli indizi su una persona (accanto a un oggetto, in una stanza, a nord di qualcuno…). Basta che la soddisfi almeno una persona con quel ruolo, oppure, con «tutte», devono soddisfarla tutte."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: null, b: "knight", c: "knight" } },
      objects: [{ type: "lamp", at: [2, 1] }],
      cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [4, 3] } },
    },
    falseCast: { b: [3, 4] },
  },
  {
    id: "onlyOfOwnRole",
    type: "onlyOfOwnRole",
    family: "roles",
    owner: "a",
    params: { property: "sittingOn", objectTypeId: "chair" },
    explain: () =>
      t(
        "Il personaggio ha una certa caratteristica (qui: è seduto su una sedia) e nessun altro con il suo stesso ruolo ce l'ha. Chi ha un altro ruolo può averla."
      ),
    world: {
      map: ONE_ROOM,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: "knight", b: "knight", c: null } },
      objects: [
        { type: "chair", at: [1, 1] },
        { type: "chair", at: [2, 2] },
      ],
      cast: { a: { at: [1, 1] }, b: { at: [3, 0] }, c: { at: [4, 4] } },
    },
    falseCast: { b: [2, 2] },
  },
  {
    id: "roleAllInRoom",
    type: "roleAllInRoom",
    family: "roles",
    owner: null,
    params: { roleId: "@r:knight", zoneId: "@z:C" },
    explain: () => t("Tutte le persone con un certo ruolo, senza eccezioni, si trovano in quella stanza."),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      roles: { defs: { knight: ["Cavaliere", "none"] }, who: { a: null, b: "knight", c: "knight" } },
      cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [3, 2] } },
    },
    falseCast: { c: [1, 4] },
  },

  // ===================================================================== sea and land
  {
    id: "inSea",
    type: "inSea",
    family: "sea",
    owner: "a",
    params: {},
    explain: () =>
      t(
        "Il personaggio è in mare: su una nave oppure nell'Acqua. Ogni nave è una stanza a sé e l'Acqua è una stanza sola, anche quando le navi la interrompono. «A terra» è il contrario: qualsiasi altro posto."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: SEA_NAMES,
      terrain: { A: "water", B: "ship", D: "ship" },
      objects: [
        { type: "shark", at: [0, 1] },
        { type: "rock", at: [3, 3] },
      ],
      cast: { b: { at: [3, 1] }, c: { at: [4, 4] } },
    },
  },
  {
    id: "onShip",
    type: "onShip",
    family: "sea",
    owner: "a",
    params: {},
    negate: true,
    explain: () =>
      t(
        "Il personaggio non sta su una nave: può essere nell'Acqua o a terra. Detto in positivo, «è su una nave» vale per qualsiasi nave, senza dire quale."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: SEA_NAMES,
      terrain: { A: "water", B: "ship", D: "ship" },
      objects: [
        { type: "raft", at: [1, 1] },
        { type: "crate", at: [4, 3] },
      ],
      cast: { b: { at: [1, 4] }, c: { at: [4, 0] } },
    },
  },

  {
    id: "inPlaceNamed",
    type: "inPlaceNamed",
    family: "sea",
    owner: "a",
    params: { placeName: "@n:A" },
    explain: () =>
      t(
        "Il personaggio sta nel luogo che ha quel nome. Sulla mappa quel luogo compare come «???»: il suo nome si deduce, e il caso si risolve con tutte le assegnazioni dei nomi che gli indizi permettono. Il personaggio sta sempre in un solo luogo: per nominarne un altro serve un altro indizio."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ISLAND_NAMES,
      hiddenNames: ["A", "B", "C", "D"],
      cast: { b: { at: [3, 4] }, c: { at: [4, 1] } },
    },
  },

  // ===================================================================== scene (general clues)
  {
    id: "peopleCount",
    type: "peopleCount",
    family: "scene",
    owner: null,
    params: { count: 1, axis: "room", zoneId: "@z:C" },
    explain: () =>
      t(
        "In tutta la mappa, in una stanza, riga o colonna ci sono esattamente quelle persone: con 0 nessuno, con 1 una persona sola, né nessuna né due o più. Si possono contare solo le persone con una caratteristica (uomini, sedute, accanto a un oggetto…)."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [1, 4] } } },
    falseCast: { c: [3, 2] },
  },
  {
    id: "peopleAmong",
    type: "peopleAmong",
    family: "scene",
    owner: null,
    params: { personIds: ["@c:a", "@c:b", "@c:c"], axis: "row", lineNumbers: ["1", "3", "5"] },
    explain: () =>
      t(
        "Queste persone stanno in queste righe, colonne o stanze, ma non si sa chi sta dove: ognuna è in uno dei posti e in ogni posto c'è una di loro. Qui Anna, Bruno e Carla occupano le righe 1, 3 e 5."
      ),
    world: { map: OPEN, labels: true, cast: { a: { at: [0, 1] }, b: { at: [2, 3] }, c: { at: [4, 0] } } },
    falseCast: { b: [1, 3] },
  },
  {
    id: "peopleNear",
    type: "peopleNear",
    family: "scene",
    owner: null,
    params: { count: 2, targetId: "@o:0", together: "any" },
    explain: () =>
      t(
        "Esattamente quelle persone stanno accanto al bersaglio (0 = nessuno, 1 = una sola): né meno, né di più. Se il bersaglio è un tipo di oggetto (un tavolo) vale uno qualsiasi, oppure lo stesso per tutte se lo scegli."
      ),
    world: {
      map: OPEN,
      objects: [{ type: "table", at: [2, 2] }],
      cast: { a: { at: [1, 2] }, b: { at: [2, 3] }, c: { at: [4, 4] } },
    },
    falseCast: { b: [0, 0] },
  },
  {
    id: "everyObjectTypeNear",
    type: "everyObjectTypeNear",
    family: "scene",
    owner: null,
    params: {},
    explain: () =>
      t(
        "Per ogni tipo di oggetto che c'è sulla mappa (un tavolo, una pianta, un animale…) almeno una persona sta accanto a uno di quel tipo. Porte e finestre non contano."
      ),
    world: {
      map: OPEN,
      objects: [
        { type: "table", at: [2, 2] },
        { type: "plant", at: [0, 4] },
      ],
      cast: { a: { at: [2, 3] }, b: { at: [1, 4] }, c: { at: [4, 0] } },
    },
    falseCast: { b: [0, 1] },
  },
  {
    id: "sameRoomTogether",
    type: "sameRoomTogether",
    family: "scene",
    owner: null,
    params: { targetAId: "@c:a", targetBId: "@c:b" },
    explain: () => t("Due persone precise si trovano nella stessa stanza (il resto della scena non importa)."),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [0, 1] }, b: { at: [1, 0] }, c: { at: [3, 3] } } },
    falseCast: { b: [2, 2] },
  },
  {
    id: "onlyTheseInRoom",
    type: "inOwnRoom",
    family: "rooms",
    owner: "a",
    params: { who: "all", includeSelf: false, property: "oneOf", personIds: ["@c:b"] },
    explain: () =>
      t(
        "Nella stanza del personaggio può esserci solo chi è nell'insieme scelto: chiunque altro è in un'altra stanza. Non dice che quelle persone ci siano davvero."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [2, 0] }, b: { at: [3, 1] }, c: { at: [0, 3] } } },
    falseCast: { c: [4, 2] },
  },
  {
    id: "roomsWithStateCount",
    type: "roomsWithStateCount",
    family: "scene",
    owner: null,
    params: { count: 1, state: "empty" },
    explain: () =>
      t(
        "Un certo numero di stanze sono vuote (oppure occupate): si contano le stanze, non le persone. Si può contare solo fra alcune stanze scelte (per esempio «esattamente due delle stanze A, B e C sono vuote»)."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [1, 4] } } },
    falseCast: { b: [1, 0], c: [3, 3] },
  },
  {
    id: "differentPeopleCounts",
    type: "differentPeopleCounts",
    family: "scene",
    owner: null,
    params: { zoneId: ["@z:A", "@z:B", "@z:C"] },
    explain: () =>
      t(
        "Nelle stanze scelte non ce ne sono due con lo stesso numero di persone: per esempio una ne ha 2, una 1 e una nessuna. Una sola di loro può essere vuota."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [0, 0] }, b: { at: [1, 2] }, c: { at: [3, 1] } } },
    falseCast: { c: [2, 3] },
  },
  {
    id: "peoplePerRoom",
    type: "peoplePerRoom",
    family: "scene",
    owner: null,
    params: { count: 1, property: "sittingOn", objectTypeId: "chair" },
    explain: () =>
      t(
        "Ogni stanza (o ognuna delle stanze scelte) ha esattamente quel numero di persone, contando solo chi ha la caratteristica, se ce n'è una. Qui in ognuna delle due stanze c'è una sola persona seduta su una sedia; gli altri possono stare dove vogliono."
      ),
    world: {
      map: TWO_ROOMS,
      rooms: ROOM_NAMES,
      objects: [
        { type: "chair", at: [1, 1] },
        { type: "chair", at: [3, 1] },
        { type: "chair", at: [2, 4] },
      ],
      cast: { a: { at: [1, 1] }, b: { at: [2, 4] }, c: { at: [4, 0] } },
    },
    falseCast: { a: [0, 2] },
  },
  {
    id: "emptyRoomsSameSize",
    type: "emptyRoomsSameSize",
    family: "scene",
    owner: null,
    params: { count: 2 },
    explain: () => t("Le stanze vuote sono esattamente quel numero, e hanno tutte lo stesso numero di caselle."),
    tip: () => t("Qui Cucina e Bagno hanno 6 caselle ciascuna; Salotto ne ha 4 e Studio 9."),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [0, 3] }, b: { at: [2, 1] }, c: { at: [3, 0] } } },
    falseCast: { a: [0, 1], b: [3, 3], c: [4, 4] },
  },
  {
    id: "sameRoomSizeAs",
    type: "sameRoomSizeAs",
    family: "scene",
    owner: null,
    params: { targetAId: "@c:a", targetBId: "@c:b" },
    explain: () => t("Le stanze in cui si trovano due persone hanno lo stesso numero di caselle (possono anche essere la stessa stanza)."),
    tip: () => t("Cucina e Bagno hanno 6 caselle; Salotto ne ha 4."),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [0, 1] }, b: { at: [3, 3] }, c: { at: [2, 0] } } },
    falseCast: { b: [1, 4] },
  },
  {
    id: "noOneWithProperty",
    type: "peopleCount",
    family: "scene",
    owner: null,
    params: {
      count: 0,
      axis: "room",
      zoneId: "@z:A",
      property: "several",
      conditionJoiner: "and",
      conditions: [
        { type: "hasProperty", params: { property: "female" } },
        { type: "hasProperty", params: { property: "sittingOn", objectTypeId: "chair" } },
      ],
    },
    explain: () =>
      t(
        "Nessuno, in tutta la mappa o in una stanza precisa, ha quella caratteristica (seduto, accanto a un oggetto…). Con «più condizioni» si può restringere a uomini o a donne."
      ),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      objects: [{ type: "chair", at: [0, 1] }],
      cast: { a: { at: [2, 0], gender: "female" }, b: { at: [0, 1], gender: "male" }, c: { at: [1, 4], gender: "female" } },
    },
    falseCast: { a: [0, 1], b: [2, 0] },
  },
  {
    id: "exactlyNWithProperty",
    type: "peopleCount",
    family: "scene",
    owner: null,
    params: { count: 2, axis: "anywhere", property: "sittingOn", objectTypeId: "chair" },
    explain: () =>
      t(
        "In tutta la mappa ci sono esattamente tante persone con una certa caratteristica (sedute su una sedia, uomini, donne, accanto a un oggetto…). Né una di più né una di meno."
      ),
    tip: () => t("Con «no» diventa «non è vero che sono esattamente N»: possono essere di più o di meno."),
    world: {
      map: FOUR_ROOMS,
      rooms: ROOM_NAMES,
      objects: [
        { type: "chair", at: [0, 1] },
        { type: "chair", at: [2, 0] },
        { type: "chair", at: [3, 3] },
      ],
      cast: { a: { at: [0, 1] }, b: { at: [2, 0] }, c: { at: [1, 4] } },
    },
    falseCast: { c: [3, 3] },
  },

  // ===================================================================== trains and skyscrapers
  {
    id: "wagons-rule",
    family: "floors",
    title: () => t("Il treno: vagoni affiancati"),
    owner: "a",
    type: null,
    params: {},
    explain: () =>
      t(
        "In un caso a treno la mappa è divisa in vagoni, uno accanto all'altro. Le colonne sono numerate da un vagone all'altro (C1…C6) e ognuna ha una sola persona; le righe si ripetono in ogni vagone (R1…R4) e in ciascun vagone c'è al massimo una persona per riga."
      ),
    tip: () =>
      t(
        "La riga R3 del primo vagone resta libera anche se un'altra persona sta nella R3 del secondo: sono due righe diverse. Un ruolo può valere «uno solo per vagone o piano»."
      ),
    world: { map: TWO_WAGONS, labels: true, wagons: { names: WAGON_NAMES, sizes: [3, 3] }, cast: { b: { at: [0, 1] }, c: { at: [2, 4] } } },
  },
  {
    id: "floors-rule",
    family: "floors",
    title: () => t("Il grattacielo: piani impilati"),
    owner: "a",
    type: null,
    params: {},
    explain: () =>
      t(
        "Ogni piano è una mappa con le sue righe e colonne (R1, R2… e C1, C2… in ciascun piano). Le persone si dispongono come in un cubo: al massimo una per riga, una per colonna di ogni piano e una per «pilastro», cioè la stessa casella (stessa riga e colonna) su tutti i piani."
      ),
    tip: () => t("Le caselle sopra e sotto una persona, nella stessa posizione degli altri piani, sono escluse per tutti."),
    world: { map: THREE_FLOORS, floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] }, cast: { b: { at: [0, 1] }, c: { at: [3, 2] } } },
  },
  {
    id: "sameFloor",
    type: "sharesWith",
    family: "floors",
    owner: "a",
    params: { relation: "same", axis: "floor", targetId: "@c:b" },
    explain: () =>
      t(
        "Il caso è un grattacielo: più piani impilati. Questo indizio dice che le due persone sono sullo stesso piano (dove, in quel piano, non importa)."
      ),
    tip: () =>
      t("In un grattacielo c'è al massimo una persona per riga, per colonna e anche in verticale: stessa casella di piani diversi."),
    world: { map: THREE_FLOORS, floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] }, cast: { b: { at: [0, 1] } } },
  },
  {
    id: "floorOrder",
    type: "floorOrder",
    family: "floors",
    owner: "a",
    params: { relation: "higher", targetId: "@c:b" },
    explain: () =>
      t(
        "Confronta il piano di due persone: più in alto, più in basso, oppure subito sopra o subito sotto (il piano vicino). Il piano più in alto è il primo della lista."
      ),
    world: { map: THREE_FLOORS, floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] }, cast: { b: { at: [2, 1] } } },
  },
  {
    id: "onFloor",
    type: "onFloor",
    family: "floors",
    owner: "a",
    params: { floorId: "@f:2" },
    explain: () => t("La persona è in un piano preciso, scelto per nome."),
    world: { map: THREE_FLOORS, floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] }, cast: { b: { at: [0, 0] }, c: { at: [3, 2] } } },
  },
  {
    id: "floors-lift",
    type: "adjacent",
    family: "floors",
    title: () => t("Accanto all'ascensore"),
    owner: "a",
    params: { targetId: "@t:elevator" },
    explain: () =>
      t(
        "L'ascensore è un pozzo che attraversa tutti i piani, sempre nella stessa casella (stessa riga e stessa colonna di ciascun piano). Chi sta sull'ascensore di un piano è accanto all'ascensore di tutti gli altri piani; su ogni piano è accanto all'ascensore anche chi sta in una casella vicina."
      ),
    tip: () => t("In un pozzo c'è al massimo una persona, e fra piani diversi non si è mai vicini senza ascensore o scale."),
    world: { map: THREE_FLOORS, floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] }, ways: { lift: [1, 2] }, cast: { b: { at: [0, 0] } } },
  },
  {
    id: "floors-stairs",
    type: "adjacent",
    family: "floors",
    title: () => t("Accanto alle scale"),
    owner: "a",
    params: { targetId: "@t:stairs" },
    explain: () =>
      t(
        "Le scale collegano una casella di un piano a una casella del piano sopra o sotto. Chi sta su un'estremità è accanto all'altra estremità; in ogni piano è accanto alle scale anche chi sta in una casella vicina."
      ),
    world: {
      map: THREE_FLOORS,
      floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] },
      ways: {
        stairs: [
          [1, 0],
          [2, 2],
        ],
      },
      cast: { b: { at: [4, 1] } },
    },
  },
  {
    id: "floors-extreme-all",
    type: "extremeInDirection",
    family: "floors",
    title: () => t("Il più a nord di tutti i piani"),
    owner: "a",
    params: { direction: "north", scope: "map" },
    explain: () =>
      t(
        "Con «su tutta la mappa» si confrontano tutti i piani: la riga di ciascun piano (la prima è la più a nord) e le colonne. Chi ha la stessa riga in un altro piano è pari: l'indizio è falso. Lo stesso confronto vale per «a nord di tutti i…» di un ruolo."
      ),
    world: {
      map: THREE_FLOORS,
      labels: true,
      floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] },
      cast: { b: { at: [3, 1] }, c: { at: [5, 0] } },
    },
  },
  {
    id: "floors-extreme-own",
    type: "extremeInDirection",
    family: "floors",
    title: () => t("Il più a nord del suo piano"),
    owner: "a",
    params: { direction: "north", scope: "floor" },
    explain: () => t("Con «nel suo piano» si guardano solo le persone dello stesso piano: negli altri piani nessuno conta."),
    world: {
      map: THREE_FLOORS,
      labels: true,
      floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] },
      cast: { b: { at: [3, 1] }, c: { at: [4, 0] } },
    },
  },
  {
    id: "floors-row",
    type: "inRowOrCol",
    family: "floors",
    title: () => t("Riga e colonna in ogni piano"),
    owner: "a",
    params: { axis: "row", index: 2 },
    explain: () =>
      t(
        "In un grattacielo ogni piano ha le sue righe e colonne: «riga 2» è la seconda riga di ciascun piano, «colonna 3» la terza colonna di ciascun piano. Lo stesso vale per pari e dispari."
      ),
    world: { map: THREE_FLOORS, labels: true, floors: { names: FLOOR_NAMES, sizes: [2, 2, 2] }, cast: { b: { at: [0, 0] } } },
  },

  // ===================================================================== logic
  {
    id: "orClue",
    type: "orClue",
    family: "logic",
    owner: "a",
    params: { a: { type: "adjacent", params: { targetId: "@o:0" } }, b: { type: "inRoom", params: { zoneId: "@z:C" } } },
    explain: () =>
      t(
        "Due indizi qualsiasi uniti da un «oppure»: basta che sia vero uno dei due (o entrambi). Si sceglie il tipo e i parametri di ciascuno, come per un indizio normale. Con «e inoltre» devono essere veri tutti e due: da solo equivale a scrivere due indizi, serve quando l'insieme dev'essere una parte di un «oppure» o va negato tutto insieme."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, objects: [{ type: "plant", at: [0, 1] }] },
  },
  {
    id: "orGeneral",
    type: "orGeneral",
    family: "logic",
    owner: null,
    params: {
      a: { type: "peopleCount", params: { count: 0, axis: "room", zoneId: "@z:A" } },
      b: { type: "peopleCount", params: { count: 0, axis: "room", zoneId: "@z:C" } },
    },
    explain: () =>
      t(
        "Due fatti generali (non su una persona sola) uniti da un «oppure»: basta che sia vero uno dei due, o tutti e due. Per esempio «nessuno è in cucina, oppure nessuno è nel bagno». Con «e inoltre» devono essere veri tutti e due; negato, basta che uno dei due sia falso."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [0, 1] }, b: { at: [2, 3] }, c: { at: [4, 4] } } },
    falseCast: { b: [3, 0] },
  },
  {
    id: "someoneOfSet",
    type: "someoneOfSet",
    family: "logic",
    owner: null,
    params: { personIds: ["@c:b", "@c:c"], customClue: { type: "inRoom", params: { zoneId: "@z:A" } } },
    explain: () =>
      t(
        "Un indizio su un gruppo di persone: basta che UNA di quelle scelte soddisfi l'indizio che indichi (qualunque indizio su una persona: una stanza, accanto a un oggetto, su un tappeto…), senza dire quale. Negato, vale per nessuna di loro."
      ),
    world: { map: FOUR_ROOMS, rooms: ROOM_NAMES, cast: { a: { at: [4, 4] }, b: { at: [0, 1] }, c: { at: [2, 3] } } },
    falseCast: { b: [3, 0] },
  },
  ...PIECE_ENTRIES,
];

// --- building a world and judging a clue -------------------------------------------

export function resolveRefs(value, ctx) {
  if (Array.isArray(value)) return value.map((v) => resolveRefs(v, ctx));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolveRefs(v, ctx)]));
  if (typeof value !== "string" || value[0] !== "@") return value;
  const [kind, id] = value.slice(1).split(":");
  if (kind === "c") return ctx.characters[id].id;
  if (kind === "o") return ctx.objects[Number(id)].id;
  if (kind === "z") return ctx.zones[id].id;
  if (kind === "t") return objectTypeTargetId(id);
  if (kind === "r") return ctx.roles[id].id;
  if (kind === "f") return ctx.grid.sectors[Number(id)].id; // a floor of a skyscraper, by its place in the list (the highest first)
  if (kind === "n") return ctx.zones[id].name; // the real name of a room whose name is hidden
  throw new Error(`riferimento sconosciuto ${value}`);
}

// A world ({ map, rooms, objects, cast }) as a real little puzzle: the grid with its rooms and objects, and the characters of
// the cast (the owner first, if any). Pure: no DOM. Used by the clue examples (buildExample) and by the reasoning examples
// (reasoning.js).
export function buildWorld(world, ownerKey = null) {
  const rows = world.map.length;
  const cols = world.map[0].length;
  const puzzle = createPuzzle("Glossario");
  puzzle.grid = createGrid(rows, cols);
  const grid = puzzle.grid;

  const zones = {};
  const names = world.rooms ? world.rooms() : {};
  for (const letter of new Set(world.map.join("").replace(/[.#]/g, ""))) {
    zones[letter] = addZone(grid, names[letter] || letter, "#f4c2c2");
  }
  world.map.forEach((line, r) => {
    [...line].forEach((ch, c) => {
      if (ch === "#") grid.cells[r][c].blocked = true;
      else if (zones[ch]) paintCellZone(grid, r, c, zones[ch].id);
    });
  });
  // Distinct, readable room colors (the board paints them as sheets of paper).
  const palette = ["#f4c2c2", "#c2e0f4", "#c9f4c2", "#f4ecc2", "#e0c2f4", "#f4d3c2"];
  Object.values(zones).forEach((z, i) => {
    z.color = palette[i % palette.length];
  });

  // A skyscraper: { sizes: [2, 2, 2], names: () => [...] } cuts the grid into floors (see model/sectors.js).
  if (world.floors) setSectors(grid, world.floors.sizes, world.floors.names(), "row");
  // A train: { sizes: [3, 3], names } cuts the grid into wagons side by side.
  if (world.wagons) setSectors(grid, world.wagons.sizes, world.wagons.names(), "col");
  // The ways of a skyscraper: { lift: [row, col] } (a shaft through every floor), { stairs: [[row, col], [row, col]] }.
  if (world.ways?.lift) placeElevator(grid, ...world.ways.lift);
  if (world.ways?.stairs) {
    const [from, to] = world.ways.stairs;
    placeStairs(grid, { row: from[0], col: from[1] }, { row: to[0], col: to[1] });
  }

  const objects = (world.objects || []).map((o) => placeObject(grid, o.type, o.at[0], o.at[1], o.side));
  // Cars: [[frontRow, frontCol], [backRow, backCol]] each.
  for (const car of world.cars || []) placeCar(grid, { row: car[0][0], col: car[0][1] }, { row: car[1][0], col: car[1][1] });
  for (const seal of world.seals || []) setSeal(grid, seal.at[0], seal.at[1], seal.kind);

  // Characters: the owner first (if any), then the rest of the cast in key order.
  const characters = {};
  const cast = world.cast || {};
  const keys = [...(ownerKey ? [ownerKey] : []), ...Object.keys(cast).filter((k) => k !== ownerKey)];
  for (const key of keys) {
    const base = CAST[key];
    const character = addCharacter(puzzle, t(base.name), base.icon, !!cast[key]?.victim);
    if (cast[key]?.gender) character.gender = cast[key].gender;
    characters[key] = character;
  }
  // Places whose name is to be deduced: ["A", "D"] by room letter.
  for (const letter of world.hiddenNames || []) setZoneNameHidden(grid, zones[letter].id, true);
  // Sea and land: { A: "water", B: "ship" } by room letter.
  for (const [letter, kind] of Object.entries(world.terrain || {})) setZoneTerrain(grid, zones[letter].id, kind);
  // Hidden roles: { defs: { key: [name, rule, piece?, facing?] }, noble: ["A"] (rooms), who: { a: "key" } (the cast's roles), everyone, counts: { key: n } }
  const roles = {};
  if (world.roles) {
    for (const [key, [name, rule, piece, facing]] of Object.entries(world.roles.defs))
      roles[key] = addRole(puzzle, t(name), rule, piece, facing);
    for (const letter of world.roles.noble || []) setZoneNoble(grid, zones[letter].id, true);
    if (world.roles.everyone) setEveryoneHasRole(puzzle, true);
    for (const [key, n] of Object.entries(world.roles.counts || {})) setRoleCount(puzzle, roles[key].id, n);
    puzzle.solution.roles = {};
    for (const [castKey, roleKey] of Object.entries(world.roles.who || {})) {
      if (characters[castKey]) puzzle.solution.roles[characters[castKey].id] = roleKey ? roles[roleKey].id : null;
    }
  }
  return { puzzle, grid, zones, objects, characters, cast, roles };
}

// Turns an entry into { puzzle, clue, owner, fixed, layouts… }. Pure: no DOM.
export function buildExample(entry) {
  const built0 = buildWorld(entry.world, entry.owner);
  const { puzzle, grid, zones, objects, characters, cast } = built0;

  const ctx = { characters, objects, zones, roles: built0.roles, grid };
  const params = resolveRefs(entry.paramsOverride ? { ...entry.params, ...entry.paramsOverride } : entry.params, ctx);
  const clue = entry.type
    ? { id: "glossary", characterId: entry.owner ? characters[entry.owner].id : null, type: entry.type, params, negate: !!entry.negate }
    : null;

  const positions = (castSpec) => {
    const map = new Map();
    for (const [key, spec] of Object.entries(castSpec)) {
      const at = Array.isArray(spec) ? spec : spec?.at;
      if (at && characters[key]) map.set(characters[key].id, { row: at[0], col: at[1] });
    }
    return map;
  };
  const trueFixed = positions(cast);
  const falseSpec = { ...cast };
  for (const [key, at] of Object.entries(entry.falseCast || {})) falseSpec[key] = { ...(cast[key] || {}), at };
  const falseFixed = positions(falseSpec);

  return {
    entry,
    puzzle,
    grid,
    clue,
    characters,
    objects,
    zones,
    trueFixed,
    falseFixed,
    ownerId: entry.owner ? characters[entry.owner].id : null,
  };
}

// For a clue about Anna: every cell classified as "ok" (the clue holds if she
// stands there), "rule" (ruled out by the one-per-row/column rule because of
// the people already placed), or "no" (the clue fails there).
export function evaluateCells(built) {
  const { puzzle, grid, clue, ownerId, trueFixed } = built;
  const predicate = clue ? buildPredicate(clue, withDeclared(puzzle)) : () => true;
  const taken = lineTracker(grid, [...trueFixed.values()]);
  const out = [];
  for (let r = 0; r < grid.size.rows; r++) {
    for (let c = 0; c < grid.size.cols; c++) {
      if (!isOccupiable(grid, r, c)) {
        out.push({ row: r, col: c, status: "none" });
        continue;
      }
      if (taken.has(r, c)) {
        out.push({ row: r, col: c, status: "rule" });
        continue;
      }
      const pm = new Map(trueFixed);
      pm.set(ownerId, { row: r, col: c });
      out.push({ row: r, col: c, status: predicate(pm, true) === true ? "ok" : "no" });
    }
  }
  return out;
}

// For a general clue: does it hold in the true arrangement, and in the false one?
export function evaluateGeneral(built) {
  const predicate = buildPredicate(built.clue, withDeclared(built.puzzle));
  return { trueHolds: predicate(built.trueFixed, true), falseHolds: predicate(built.falseFixed, true) };
}

// The cells a clue "points at" (its bersagli), for the dashed marker.
export function targetCells(built, placements = built.trueFixed) {
  if (!built.clue) return [];
  try {
    return resolveClueHoverCells(built.clue, built.puzzle, placements);
  } catch {
    return [];
  }
}

// «Anna: È accanto a una pianta.»
export function exampleSentence(built) {
  if (!built.clue) return null;
  const text = describeClue(built.clue, built.puzzle);
  const owner = built.ownerId ? built.puzzle.characters.find((c) => c.id === built.ownerId) : null;
  return owner ? `${owner.name}: ${text}` : text;
}

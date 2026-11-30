import {
  createPuzzle,
  addCharacter,
  addClue,
  removeCharacter,
  setSolutionPlacement,
  validatePuzzleShape,
  duplicatePuzzle,
  renameCharacter,
  characterNameTaken,
  cleanCharacterName,
  removeSolutionPlacement,
  MAX_CHARACTER_NAME,
  pruneDanglingClueReferences,
  pruneDanglingSolutionPlacements,
  genericClues,
  cluesForCharacter,
  difficultyLabel,
  estimateDifficulty,
  addManualHintStep,
  updateManualHintStep,
  removeManualHintStep,
  reorderManualHintSteps,
} from "../src/model/puzzle.js";
import {
  addZone,
  removeZone,
  renameZone,
  setZoneColor,
  MAX_ZONE_NAME,
  removeObject,
  resizeGrid,
  setBlocked,
  isUsable,
  isOccupiable,
  paintCellZone,
  placeObject,
  edgeObjectsAt,
  edgeCells,
  edgeObjectOnSide,
  misplacedEdgeObjects,
} from "../src/model/grid.js";
import { objectTypeTargetId, isEdgeObjectType } from "../src/model/icons.js";
import { describeClue } from "../src/model/clueTypes.js";
import { ROOM_PALETTE } from "../src/model/roomColors.js";
import { isSafeColor } from "../src/util/safe.js";
import { roomColor } from "../src/skin/paper/rooms.js";
import * as store from "../src/storage/puzzleStore.js";
import { assert, assertEqual } from "./assert.js";

function buildValidPuzzle() {
  const puzzle = createPuzzle("Test");
  puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
  const a = addCharacter(puzzle, "Anna", "person1", true);
  const b = addCharacter(puzzle, "Bruno", "person2", false);
  setSolutionPlacement(puzzle, a.id, 0, 0);
  setSolutionPlacement(puzzle, b.id, 1, 1);
  return puzzle;
}

export const tests = [
  {
    name: "un puzzle valido passa la validazione di forma",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const { valid, errors } = validatePuzzleShape(puzzle);
      assert(valid, "atteso valido: " + errors.join(", "));
    },
  },
  {
    name: "due vittime vengono rifiutate",
    fn: () => {
      const puzzle = buildValidPuzzle();
      puzzle.characters[1].isVictim = true;
      const { valid, errors } = validatePuzzleShape(puzzle);
      assert(!valid, "atteso non valido");
      assert(
        errors.some((e) => e.includes("vittima")),
        "errore atteso sulla vittima"
      );
    },
  },
  {
    name: "id personaggio duplicato viene rifiutato",
    fn: () => {
      const puzzle = buildValidPuzzle();
      puzzle.characters.push({ ...puzzle.characters[0] });
      const { valid, errors } = validatePuzzleShape(puzzle);
      assert(!valid, "atteso non valido");
      assert(
        errors.some((e) => e.includes("duplicato")),
        "errore atteso su id duplicato"
      );
    },
  },
  {
    name: "una griglia fuori dai limiti 3-16 viene rifiutata (17×17 e 2×2), 16×16 e 3×3 sono valide",
    fn: () => {
      for (const size of [17, 2]) {
        const puzzle = buildValidPuzzle();
        puzzle.grid = resizeGrid(puzzle.grid, size, size);
        const { valid, errors } = validatePuzzleShape(puzzle);
        assert(!valid, `atteso non valido a ${size}×${size}`);
        assert(
          errors.some((e) => e.includes("dimensioni della griglia")),
          "errore atteso sulle dimensioni della griglia"
        );
      }
      const big = buildValidPuzzle();
      big.grid = resizeGrid(big.grid, 16, 16);
      const { valid, errors } = validatePuzzleShape(big);
      assert(valid, "una griglia 16×16 è valida: " + errors.join(", "));
    },
  },
  {
    name: "16 personaggi stanno in una griglia 16×16 (uno per riga e colonna), il 17° no; 10 personaggi non stanno in una 9×9",
    fn: () => {
      const make = (size, count) => {
        const puzzle = createPuzzle("Grande");
        puzzle.grid = resizeGrid(puzzle.grid, size, size);
        for (let i = 0; i < count; i++) addCharacter(puzzle, `P${i}`, "person1", i === 0);
        return puzzle;
      };
      assert(validatePuzzleShape(make(16, 16)).valid, "16 personaggi su 16×16");
      const tooMany = validatePuzzleShape(make(16, 17));
      assert(!tooMany.valid && tooMany.errors.some((e) => e.includes("Troppi personaggi")), "17 su 16×16");
      assert(!validatePuzzleShape(make(9, 10)).valid, "10 su 9×9");
    },
  },
  {
    name: "più personaggi delle righe/colonne disponibili vengono rifiutati (nessuna soluzione può esistere)",
    fn: () => {
      const puzzle = buildValidPuzzle(); // griglia 3x3
      addCharacter(puzzle, "Carla", "person1");
      addCharacter(puzzle, "Dario", "person2"); // 4 personaggi, griglia 3x3
      const { valid, errors } = validatePuzzleShape(puzzle);
      assert(!valid, "atteso non valido");
      assert(
        errors.some((e) => e.includes("Troppi personaggi")),
        "errore atteso sul numero di personaggi"
      );
    },
  },
  {
    name: "piazzamento fuori dai limiti della griglia viene rifiutato",
    fn: () => {
      const puzzle = buildValidPuzzle();
      puzzle.solution.placements[0].row = 99;
      const { valid, errors } = validatePuzzleShape(puzzle);
      assert(!valid, "atteso non valido");
      assert(
        errors.some((e) => e.includes("fuori griglia")),
        "errore atteso su fuori griglia"
      );
    },
  },
  {
    name: "addZone aggiunge una zona alla griglia",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const zone = addZone(puzzle.grid, "Cucina", "#fff");
      assertEqual(puzzle.grid.zones.length, 1);
      assertEqual(zone.name, "Cucina");
    },
  },
  {
    name: "setBlocked marca la cella come non utilizzabile e la ripulisce",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const zone = addZone(puzzle.grid, "Cucina", "#fff");
      paintCellZone(puzzle.grid, 2, 2, zone.id);
      placeObject(puzzle.grid, "chair", 2, 2);
      setBlocked(puzzle.grid, 2, 2, true);
      assert(!isUsable(puzzle.grid, 2, 2), "la cella bloccata non deve essere utilizzabile");
      assertEqual(puzzle.grid.cells[2][2].zoneId, null, "il blocco deve rimuovere la zona");
      assertEqual(puzzle.grid.cells[2][2].objectId, null, "il blocco deve rimuovere l'oggetto");
    },
  },
  {
    name: "una cella bloccata rifiuta pittura di zone e piazzamento oggetti",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const zone = addZone(puzzle.grid, "Cucina", "#fff");
      setBlocked(puzzle.grid, 0, 2, true);
      paintCellZone(puzzle.grid, 0, 2, zone.id);
      const obj = placeObject(puzzle.grid, "chair", 0, 2);
      assertEqual(puzzle.grid.cells[0][2].zoneId, null, "non deve accettare la zona");
      assertEqual(obj, null, "non deve accettare l'oggetto");
    },
  },
  {
    name: "un piazzamento su una cella bloccata viene rifiutato dalla validazione",
    fn: () => {
      const puzzle = buildValidPuzzle();
      setBlocked(puzzle.grid, 1, 1, true);
      const { valid, errors } = validatePuzzleShape(puzzle);
      assert(!valid, "atteso non valido");
      assert(
        errors.some((e) => e.includes("bloccata")),
        "errore atteso su cella bloccata"
      );
    },
  },
  {
    name: "un piazzamento su una cella con un oggetto viene rifiutato dalla validazione",
    fn: () => {
      const puzzle = buildValidPuzzle();
      placeObject(puzzle.grid, "shelf", 1, 1);
      const { valid, errors } = validatePuzzleShape(puzzle);
      assert(!valid, "atteso non valido");
      assert(
        errors.some((e) => e.includes("oggetto")),
        "errore atteso su cella con oggetto"
      );
    },
  },
  {
    name: "removeCharacter ripulisce anche gli indizi 'between' che lo referenziano come targetA/targetB",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna, bruno] = puzzle.characters;
      const terzo = addCharacter(puzzle, "Carlo", "person1", false);
      addClue(puzzle, anna.id, "between", { targetAId: bruno.id, targetBId: terzo.id });
      removeCharacter(puzzle, bruno.id);
      assertEqual(puzzle.clues.length, 0, "l'indizio 'between' agganciato a Bruno deve sparire");
    },
  },
  {
    name: "createPuzzle inizializza briefing e resolutionNote come stringhe vuote",
    fn: () => {
      const puzzle = createPuzzle("Test dossier");
      assertEqual(puzzle.briefing, "");
      assertEqual(puzzle.resolutionNote, "");
    },
  },
  {
    name: "addCharacter inizializza bio come stringa vuota",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const character = addCharacter(puzzle, "Carlo", "person1", false);
      assertEqual(character.bio, "");
    },
  },
  {
    name: "addCharacter inizializza gender come non specificato (null)",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const character = addCharacter(puzzle, "Carlo", "person1", false);
      assertEqual(character.gender, null);
    },
  },
  {
    name: "duplicatePuzzle produce un nuovo id, azzera i timestamp, e clona in modo indipendente",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const copy = duplicatePuzzle(puzzle);
      assert(copy.id !== puzzle.id, "il duplicato deve avere un id diverso");
      assertEqual(copy.title, `${puzzle.title} (copia)`);
      copy.characters[0].name = "Modificato";
      assertEqual(puzzle.characters[0].name, "Anna", "modificare la copia non deve toccare l'originale");
    },
  },
  {
    name: "pruneDanglingClueReferences rimuove un indizio che referenzia una zona cancellata",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna] = puzzle.characters;
      const zone = addZone(puzzle.grid, "Cucina", "#fff");
      addClue(puzzle, anna.id, "inRoom", { zoneId: zone.id });
      removeZone(puzzle.grid, zone.id);
      pruneDanglingClueReferences(puzzle);
      assertEqual(puzzle.clues.length, 0, "l'indizio agganciato alla zona cancellata deve sparire");
    },
  },
  {
    name: "pruneDanglingClueReferences rimuove un indizio che referenzia un oggetto cancellato",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna] = puzzle.characters;
      const obj = placeObject(puzzle.grid, "door", 2, 2, "S");
      addClue(puzzle, anna.id, "adjacent", { targetId: obj.id });
      removeObject(puzzle.grid, obj.id);
      pruneDanglingClueReferences(puzzle);
      assertEqual(puzzle.clues.length, 0, "l'indizio agganciato all'oggetto cancellato deve sparire");
    },
  },
  {
    name: "pruneDanglingClueReferences non tocca gli indizi con bersaglio generico objtype: anche senza istanze",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna] = puzzle.characters;
      addClue(puzzle, anna.id, "adjacent", { targetId: objectTypeTargetId("door") });
      pruneDanglingClueReferences(puzzle);
      assertEqual(puzzle.clues.length, 1, "un riferimento generico non è mai 'pendente', anche a zero istanze");
    },
  },
  {
    name: "pruneDanglingSolutionPlacements rimuove un piazzamento finito fuori griglia dopo un restringimento",
    fn: () => {
      const puzzle = createPuzzle("Test");
      puzzle.grid = resizeGrid(puzzle.grid, 4, 4);
      const a = addCharacter(puzzle, "Anna", "person1", true);
      const b = addCharacter(puzzle, "Bruno", "person2", false);
      setSolutionPlacement(puzzle, a.id, 0, 0);
      setSolutionPlacement(puzzle, b.id, 1, 3);
      puzzle.grid = resizeGrid(puzzle.grid, 4, 3);
      pruneDanglingSolutionPlacements(puzzle);
      assertEqual(puzzle.solution.placements.length, 1, "il piazzamento di Bruno deve sparire");
      assertEqual(puzzle.solution.placements[0].characterId, a.id);
    },
  },
  {
    name: "genericClues() restituisce solo gli indizi senza personaggio proprietario",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna] = puzzle.characters;
      addClue(puzzle, anna.id, "adjacent", { targetId: anna.id });
      addClue(puzzle, null, "peopleIn", { axis: "room", zoneId: "irrilevante", count: 0 });
      assertEqual(genericClues(puzzle).length, 1);
      assertEqual(cluesForCharacter(puzzle, anna.id).length, 1);
    },
  },
  {
    name: "removeCharacter ripulisce anche un indizio generico che lo referenzia come targetA/targetB",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna, bruno] = puzzle.characters;
      addClue(puzzle, null, "sameRoomTogether", { targetAId: anna.id, targetBId: bruno.id });
      removeCharacter(puzzle, bruno.id);
      assertEqual(puzzle.clues.length, 0, "l'indizio generico agganciato a Bruno deve sparire anche se non ha proprietario");
    },
  },
  {
    name: "createPuzzle inizializza difficulty e completed",
    fn: () => {
      const puzzle = createPuzzle("Test difficoltà");
      assertEqual(puzzle.difficulty, "");
      assertEqual(puzzle.completed, false);
      assertEqual(puzzle.bestTimeSeconds, null);
    },
  },
  {
    name: "estimateDifficulty parte da quanti personaggi si deducono subito (come i livelli della libreria); i nodi possono solo alzare il livello",
    fn: () => {
      // tutto dedotto: «molto facile» se il cast è piccolo, «facile» altrimenti
      assertEqual(estimateDifficulty({ forced: 4, total: 4, nodes: 7 }), "very-easy");
      assertEqual(estimateDifficulty({ forced: 5, total: 5, nodes: 5 }), "very-easy");
      assertEqual(estimateDifficulty({ forced: 8, total: 8, nodes: 12 }), "easy");
      // almeno metà: media; qualcuno: difficile; nessuno: esperto
      assertEqual(estimateDifficulty({ forced: 4, total: 8, nodes: 10 }), "medium");
      assertEqual(estimateDifficulty({ forced: 7, total: 8, nodes: 10 }), "medium");
      assertEqual(estimateDifficulty({ forced: 3, total: 8, nodes: 10 }), "hard");
      assertEqual(estimateDifficulty({ forced: 1, total: 7, nodes: 9 }), "hard");
      assertEqual(estimateDifficulty({ forced: 0, total: 7, nodes: 9 }), "expert");
      // una ricerca pesante alza il livello, mai lo abbassa
      assertEqual(estimateDifficulty({ forced: 8, total: 8, nodes: 800 }), "hard");
      assertEqual(estimateDifficulty({ forced: 8, total: 8, nodes: 4000 }), "expert");
      assertEqual(estimateDifficulty({ forced: 0, total: 8, nodes: 800 }), "expert");
      assertEqual(estimateDifficulty({ forced: 0, total: 0 }), "very-easy", "caso vuoto: nessun errore");
    },
  },
  {
    name: "difficultyLabel traduce il valore in un'etichetta leggibile, con una ricaduta sicura per valori sconosciuti",
    fn: () => {
      assertEqual(difficultyLabel("easy"), "Facile");
      assertEqual(difficultyLabel("expert"), "Esperto");
      assertEqual(difficultyLabel(""), "Non specificata");
      assertEqual(difficultyLabel("qualcosa-che-non-esiste"), "Non specificata");
    },
  },
  {
    name: "puzzleStore.save() include difficulty e completed nella voce d'indice",
    fn: () => {
      const puzzle = buildValidPuzzle();
      puzzle.difficulty = "medium";
      puzzle.completed = true;
      store.save(puzzle);
      try {
        const entry = store.list().find((p) => p.id === puzzle.id);
        assert(entry, "la voce deve comparire nell'indice");
        assertEqual(entry.difficulty, "medium");
        assertEqual(entry.completed, true);
      } finally {
        store.remove(puzzle.id);
      }
    },
  },
  {
    name: "puzzleStore.save() include bestTimeSeconds nella voce d'indice, null se mai risolto",
    fn: () => {
      const puzzle = buildValidPuzzle();
      store.save(puzzle);
      try {
        let entry = store.list().find((p) => p.id === puzzle.id);
        assertEqual(entry.bestTimeSeconds, null, "un puzzle mai risolto non ha un miglior tempo");
        puzzle.bestTimeSeconds = 42;
        store.save(puzzle);
        entry = store.list().find((p) => p.id === puzzle.id);
        assertEqual(entry.bestTimeSeconds, 42);
      } finally {
        store.remove(puzzle.id);
      }
    },
  },
  {
    name: "isOccupiable è falso su una cella con un oggetto, vero altrove",
    fn: () => {
      const puzzle = buildValidPuzzle();
      placeObject(puzzle.grid, "shelf", 2, 2);
      assert(!isOccupiable(puzzle.grid, 2, 2), "una cella con un oggetto non è occupabile");
      assert(isOccupiable(puzzle.grid, 2, 0), "una cella libera resta occupabile");
      setBlocked(puzzle.grid, 2, 0, true);
      assert(!isOccupiable(puzzle.grid, 2, 0), "una cella bloccata non è occupabile");
    },
  },
  {
    name: "isOccupiable è vero su sedie, tappeti, porte e finestre (bordo), falso sul resto dei mobili",
    fn: () => {
      const puzzle = buildValidPuzzle();
      placeObject(puzzle.grid, "chair", 1, 0);
      placeObject(puzzle.grid, "carpet", 1, 1);
      placeObject(puzzle.grid, "table", 1, 2);
      assert(placeObject(puzzle.grid, "door", 2, 0, "S"), "porta sul bordo della mappa");
      assert(placeObject(puzzle.grid, "window", 2, 1, "S"), "finestra sul bordo della mappa");
      placeObject(puzzle.grid, "lamp", 2, 2);
      assert(isOccupiable(puzzle.grid, 1, 0), "una sedia si può occupare");
      assert(isOccupiable(puzzle.grid, 1, 1), "un tappeto si può occupare");
      assert(!isOccupiable(puzzle.grid, 1, 2), "un tavolo non si può occupare");
      assert(isOccupiable(puzzle.grid, 2, 0), "una porta sta sul bordo: la cella resta occupabile");
      assert(isOccupiable(puzzle.grid, 2, 1), "una finestra sta sul bordo: la cella resta occupabile");
      assert(!isOccupiable(puzzle.grid, 2, 2), "una lampada non si può occupare");
    },
  },
  {
    name: "porte e finestre: un pezzo di muro condiviso dalle due caselle, scritto da un lato o dall'altro è lo stesso segmento",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const g = puzzle.grid;
      const kitchen = addZone(g, "Cucina", "#f4c2c2");
      const hall = addZone(g, "Sala", "#c2e0f4");
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) paintCellZone(g, r, c, c < 2 ? kitchen.id : hall.id);
      // il muro tra le colonne 1 e 2
      const door = placeObject(g, "door", 1, 1, "E");
      assertEqual(door.side, "E");
      assertEqual(g.cells[1][1].objectId, null, "un elemento di bordo non imposta cell.objectId");
      assert(isOccupiable(g, 1, 1) && isOccupiable(g, 1, 2), "le due caselle restano occupabili");
      assertEqual(edgeObjectsAt(g, 1, 1).length, 1);
      assertEqual(edgeObjectsAt(g, 1, 2).length, 1, "lo vede anche la casella dall'altra parte");
      assertEqual(edgeObjectsAt(g, 0, 1).length, 0);
      assertEqual(
        edgeCells(g, door)
          .map((c) => `${c.row},${c.col}`)
          .join(" "),
        "1,1 1,2"
      );
      // dall'altro lato è lo stesso segmento: sostituisce, non duplica
      const win = placeObject(g, "window", 1, 2, "W");
      assertEqual(g.objects.filter((o) => isEdgeObjectType(o.typeId)).length, 1, "un solo pezzo per segmento");
      assert(!g.objects.find((o) => o.id === door.id), "la vecchia porta non c'è più");
      assertEqual(edgeObjectOnSide(g, 1, 1, "E").id, win.id);
      assertEqual(edgeObjectOnSide(g, 1, 2, "W").id, win.id, "stesso pezzo visto dall'altra casella");
      assertEqual(`${win.row},${win.col},${win.side}`, "1,1,E", "si salva sempre come E/S della casella prima");
      // sul bordo della mappa: una sola casella
      const border = placeObject(g, "door", 0, 0, "N");
      assertEqual(edgeCells(g, border).length, 1);
      assertEqual(`${border.row},${border.col},${border.side}`, "0,0,N");
      // due pezzi su lati diversi della stessa casella
      assertEqual(edgeObjectsAt(g, 0, 0).length, 1);
      placeObject(g, "window", 0, 0, "W");
      assertEqual(edgeObjectsAt(g, 0, 0).length, 2, "più pezzi nella stessa casella, su lati diversi");
    },
  },
  {
    name: "porte e finestre: si possono mettere solo su un muro (tra due stanze, stanza e fuori, bordo della mappa)",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const g = puzzle.grid;
      const room = addZone(g, "Stanza", "#f4c2c2");
      paintCellZone(g, 0, 0, room.id);
      paintCellZone(g, 0, 1, room.id);
      assertEqual(placeObject(g, "door", 0, 0, "E"), null, "dentro la stanza non c'è muro");
      assert(placeObject(g, "door", 0, 1, "E"), "tra la stanza e una casella fuori");
      assert(placeObject(g, "window", 0, 0, "S"), "tra la stanza e una casella fuori, sotto");
      assert(placeObject(g, "door", 0, 0, "W"), "sul bordo della mappa");
      assertEqual(placeObject(g, "door", 2, 0, "E"), null, "tra due caselle fuori da ogni stanza: spazio aperto, nessun muro");
      assertEqual(placeObject(g, "door", 5, 5, "N"), null, "fuori dalla mappa");
      setBlocked(g, 2, 0, true);
      assertEqual(placeObject(g, "window", 2, 0, "S"), null, "una casella bloccata sul bordo non è utilizzabile");
      assertEqual(g.objects.length, 3);
      assertEqual(misplacedEdgeObjects(g).length, 0);
      // le stanze si ridisegnano attorno a una porta: il pezzo resta, ma l'editor lo segnala
      paintCellZone(g, 0, 2, room.id);
      assertEqual(misplacedEdgeObjects(g).length, 1, "la porta tra (0,1) e (0,2) ora sta dentro la stanza");
    },
  },
  {
    name: "placeObject (porta) non sostituisce un mobile a tutta cella, e un mobile non sostituisce la porta",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const g = puzzle.grid;
      placeObject(g, "table", 0, 2);
      placeObject(g, "door", 0, 2, "N");
      assert(g.cells[0][2].objectId, "il tavolo resta nella cella");
      placeObject(g, "shelf", 0, 2);
      assertEqual(edgeObjectsAt(g, 0, 2).length, 1, "la porta sopravvive alla sostituzione del mobile");
    },
  },
  {
    name: "setBlocked toglie le porte/finestre che restano senza nessuna casella utilizzabile, ma non quelle sul muro esterno di una stanza",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const g = puzzle.grid;
      const room = addZone(g, "Stanza", "#f4c2c2");
      paintCellZone(g, 1, 1, room.id);
      paintCellZone(g, 1, 2, room.id);
      placeObject(g, "window", 2, 2, "S"); // sul bordo: una sola casella, (2,2)
      placeObject(g, "window", 1, 1, "S"); // tra la stanza e (2,1)
      assertEqual(g.objects.length, 2);
      setBlocked(g, 2, 1, true);
      assertEqual(g.objects.length, 2, "la finestra della stanza verso la casella bloccata resta: ora è sul suo muro esterno");
      setBlocked(g, 2, 2, true);
      assertEqual(g.objects.length, 1, "quella sul bordo che resta senza casella utilizzabile se ne va");
      assertEqual(g.objects[0].typeId, "window");
    },
  },
  {
    name: "createPuzzle inizializza manualHints come array vuoto",
    fn: () => {
      const puzzle = createPuzzle("Test");
      assertEqual(puzzle.manualHints.length, 0);
    },
  },
  {
    name: "addManualHintStep/updateManualHintStep/removeManualHintStep/reorderManualHintSteps gestiscono la lista dei passi",
    fn: () => {
      const puzzle = createPuzzle("Test");
      const s1 = addManualHintStep(puzzle, "Primo passo");
      const s2 = addManualHintStep(puzzle, "Secondo passo");
      assertEqual(puzzle.manualHints.length, 2);
      updateManualHintStep(puzzle, s1.id, { characterId: "char_x", row: 1, col: 2 });
      assertEqual(puzzle.manualHints[0].row, 1);
      reorderManualHintSteps(puzzle, 0, 1);
      assertEqual(puzzle.manualHints[0].id, s2.id, "il riordino deve spostare il secondo passo per primo");
      removeManualHintStep(puzzle, s1.id);
      assertEqual(puzzle.manualHints.length, 1);
      assertEqual(puzzle.manualHints[0].id, s2.id);
    },
  },
  {
    name: "removeCharacter azzera solo l'evidenziazione (characterId/row/col) di un passo manuale, mantenendo il testo",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [, bruno] = puzzle.characters;
      const step = addManualHintStep(puzzle, "Bruno è nella cucina.");
      updateManualHintStep(puzzle, step.id, { characterId: bruno.id, row: 0, col: 0 });
      removeCharacter(puzzle, bruno.id);
      assertEqual(puzzle.manualHints.length, 1, "il passo non deve sparire");
      assertEqual(puzzle.manualHints[0].message, "Bruno è nella cucina.", "il testo deve restare");
      assertEqual(puzzle.manualHints[0].characterId, null);
      assertEqual(puzzle.manualHints[0].row, null);
      assertEqual(puzzle.manualHints[0].col, null);
    },
  },
  {
    name: "renameZone: cambia solo il nome (id, colore, pavimento e celle dipinte restano)",
    fn: () => {
      const puzzle = createPuzzle("T");
      puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
      const zone = addZone(puzzle.grid, "Stanza 1", "#c2e0f4", "stone");
      paintCellZone(puzzle.grid, 0, 0, zone.id);
      const { id, color, textureId } = zone;
      assertEqual(renameZone(puzzle.grid, zone.id, "  Sala del trono  "), true);
      assertEqual(zone.name, "Sala del trono", "i bordi vengono tolti");
      assertEqual(zone.id, id);
      assertEqual(zone.color, color);
      assertEqual(zone.textureId, textureId);
      assertEqual(puzzle.grid.cells[0][0].zoneId, id, "la cella resta dipinta con la stessa stanza");
    },
  },
  {
    name: "renameZone: un nome vuoto, solo spazi o una stanza sconosciuta non cambia nulla; un nome troppo lungo viene tagliato",
    fn: () => {
      const grid = createPuzzle("T").grid;
      const zone = addZone(grid, "Cripta", "#eee");
      assertEqual(renameZone(grid, zone.id, ""), false);
      assertEqual(renameZone(grid, zone.id, "   "), false);
      assertEqual(renameZone(grid, zone.id, undefined), false);
      assertEqual(renameZone(grid, "zone_che_non_esiste", "Altro"), false);
      assertEqual(zone.name, "Cripta");
      renameZone(grid, zone.id, "x".repeat(MAX_ZONE_NAME + 25));
      assertEqual(zone.name.length, MAX_ZONE_NAME);
    },
  },
  {
    name: "renameZone: gli indizi che nominano la stanza mostrano subito il nome nuovo, senza essere riscritti",
    fn: () => {
      const puzzle = createPuzzle("T");
      puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
      const anna = addCharacter(puzzle, "Anna", "detective");
      const zone = addZone(puzzle.grid, "Cucina", "#f4c2c2");
      const clue = addClue(puzzle, anna.id, "inRoom", { zoneId: zone.id });
      assert(describeClue(clue, puzzle).includes("Cucina"), "prima del cambio");
      renameZone(puzzle.grid, zone.id, "Scriptorium");
      const after = describeClue(clue, puzzle);
      assert(after.includes("Scriptorium") && !after.includes("Cucina"), `dopo il cambio: ${after}`);
    },
  },
  {
    name: "setZoneColor: cambia solo il colore (id, nome, pavimento e celle restano); minuscole; scarta i colori non validi e le stanze sconosciute",
    fn: () => {
      const puzzle = createPuzzle("T");
      puzzle.grid = resizeGrid(puzzle.grid, 3, 3);
      const zone = addZone(puzzle.grid, "Cripta", "#f4c2c2", "stone");
      paintCellZone(puzzle.grid, 1, 1, zone.id);
      const { id, name, textureId } = zone;
      assertEqual(setZoneColor(puzzle.grid, zone.id, "#B8C2F4"), true);
      assertEqual(zone.color, "#b8c2f4", "salvato in minuscolo");
      assertEqual(zone.id, id);
      assertEqual(zone.name, name);
      assertEqual(zone.textureId, textureId);
      assertEqual(puzzle.grid.cells[1][1].zoneId, id);
      for (const bad of ["", "rosso", "#12", "#12345", "red", "url(x)", "#gggggg", undefined, null, 5]) {
        assertEqual(setZoneColor(puzzle.grid, zone.id, bad), false, `rifiutato: ${String(bad)}`);
      }
      assertEqual(setZoneColor(puzzle.grid, "zone_che_non_esiste", "#aabbcc"), false);
      assertEqual(zone.color, "#b8c2f4", "i rifiuti non cambiano nulla");
    },
  },
  {
    name: "tavolozza delle stanze: colori esadecimali validi e tutti diversi, con un nome ciascuno; contiene gli otto predefiniti delle stanze nuove; ognuno si vede davvero diverso sulla carta",
    fn: () => {
      assertEqual(ROOM_PALETTE.length, 16);
      assertEqual(new Set(ROOM_PALETTE.map((c) => c.color)).size, ROOM_PALETTE.length, "nessun colore ripetuto");
      for (const { color, name } of ROOM_PALETTE) {
        assert(name && /^#[0-9a-f]{6}$/.test(color) && isSafeColor(color), `${name}: ${color}`);
      }
      const defaults = ["#f4c2c2", "#c2e0f4", "#c9f4c2", "#f4ecc2", "#e0c2f4", "#f4d3c2", "#c2f4e8", "#e8e8e8"];
      assertEqual(
        ROOM_PALETTE.slice(0, 8)
          .map((c) => c.color)
          .join(","),
        defaults.join(","),
        "i primi otto sono i predefiniti, nello stesso ordine"
      );
      const shown = ROOM_PALETTE.map((c) => roomColor(c.color));
      assertEqual(new Set(shown).size, shown.length, "anche sulla carta i 16 colori sono diversi");
    },
  },
  {
    name: "renameCharacter: cambia solo il nome (id, colore, icona, ruolo e indizi restano), con trim e tetto di lunghezza",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna, bruno] = puzzle.characters;
      addClue(puzzle, anna.id, "adjacent", { targetId: bruno.id });
      const before = { id: anna.id, color: anna.color, iconId: anna.iconId, isVictim: anna.isVictim };
      assertEqual(renameCharacter(puzzle, anna.id, "  Annabella  "), "ok");
      assertEqual(anna.name, "Annabella");
      assertEqual(JSON.stringify({ id: anna.id, color: anna.color, iconId: anna.iconId, isVictim: anna.isVictim }), JSON.stringify(before));
      assertEqual(puzzle.clues.length, 1, "gli indizi restano (puntano a un id)");
      assert(describeClue(puzzle.clues[0], puzzle).includes("Bruno"), "la frase usa il nome attuale");
      renameCharacter(puzzle, bruno.id, "Brunone");
      assert(describeClue(puzzle.clues[0], puzzle).includes("Brunone"), "e segue la rinomina del bersaglio");
      renameCharacter(puzzle, anna.id, "x".repeat(MAX_CHARACTER_NAME + 20));
      assertEqual(anna.name.length, MAX_CHARACTER_NAME, "nome troppo lungo: tagliato");
      assertEqual(cleanCharacterName("  ciao  "), "ciao");
    },
  },
  {
    name: "renameCharacter: un nome vuoto, uno già usato (senza distinzione di maiuscole) o un personaggio inesistente non cambiano nulla",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna, bruno] = puzzle.characters;
      assertEqual(renameCharacter(puzzle, anna.id, "   "), "blank");
      assertEqual(renameCharacter(puzzle, anna.id, ""), "blank");
      assertEqual(renameCharacter(puzzle, anna.id, "bruno"), "duplicate");
      assertEqual(renameCharacter(puzzle, anna.id, "  BRUNO "), "duplicate");
      assertEqual(renameCharacter(puzzle, "non-esiste", "Carla"), "unknown");
      assertEqual(anna.name, "Anna");
      assertEqual(renameCharacter(puzzle, anna.id, "ANNA"), "ok", "il proprio nome (anche cambiando le maiuscole) è consentito");
      assertEqual(anna.name, "ANNA");
      assert(characterNameTaken(puzzle, "bruno"));
      assert(!characterNameTaken(puzzle, "bruno", bruno.id), "il proprio nome non conta");
      assert(!characterNameTaken(puzzle, "Carla"));
    },
  },
  {
    name: "removeSolutionPlacement: toglie un personaggio dalla soluzione dichiarata e dice se c'era; gli altri restano",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const [anna, bruno] = puzzle.characters;
      assertEqual(puzzle.solution.placements.length, 2);
      assertEqual(removeSolutionPlacement(puzzle, anna.id), true);
      assertEqual(puzzle.solution.placements.length, 1);
      assertEqual(puzzle.solution.placements[0].characterId, bruno.id);
      assertEqual(removeSolutionPlacement(puzzle, anna.id), false, "già tolto");
      assertEqual(removeSolutionPlacement(puzzle, "non-esiste"), false);
      assert(validatePuzzleShape(puzzle).valid, "una soluzione incompleta è una forma valida (si ricava dagli indizi)");
    },
  },
  {
    name: "un oggetto messo su un tappeto lo lascia sotto; il tappeto messo su un oggetto va sotto; cancellando si scopre il tappeto",
    fn: () => {
      const puzzle = buildValidPuzzle();
      const grid = puzzle.grid;
      const typeAt = (id) => grid.objects.find((o) => o.id === id)?.typeId ?? null;
      const rug = placeObject(grid, "carpet", 2, 2);
      const table = placeObject(grid, "table", 2, 2);
      assertEqual(typeAt(grid.cells[2][2].objectId), "table", "il tavolo è in cima");
      assertEqual(grid.cells[2][2].rugId, rug.id, "il tappeto resta sotto");
      assert(!isOccupiable(grid, 2, 2), "su un tavolo non ci si sta, anche se sotto c'è un tappeto");
      assertEqual(grid.objects.length, 2);
      // un altro mobile prende il posto del primo, non quello del tappeto
      const chair = placeObject(grid, "chair", 2, 2);
      assertEqual(grid.cells[2][2].objectId, chair.id);
      assertEqual(grid.cells[2][2].rugId, rug.id);
      assert(!grid.objects.some((o) => o.id === table.id), "il tavolo è stato sostituito");
      assert(isOccupiable(grid, 2, 2), "sulla sedia ci si sta");
      // un altro tappeto prende il posto del primo
      const rug2 = placeObject(grid, "carpet", 2, 2);
      assertEqual(grid.cells[2][2].rugId, rug2.id);
      assertEqual(grid.cells[2][2].objectId, chair.id);
      assert(!grid.objects.some((o) => o.id === rug.id), "il vecchio tappeto è stato sostituito");
      // cancellando la sedia si scopre il tappeto
      removeObject(grid, chair.id);
      assertEqual(grid.cells[2][2].objectId, rug2.id);
      assertEqual(grid.cells[2][2].rugId, undefined);
      // un tappeto su un mobile va sotto
      const shelf = placeObject(grid, "shelf", 0, 0);
      const under = placeObject(grid, "carpet", 0, 0);
      assertEqual(grid.cells[0][0].objectId, shelf.id);
      assertEqual(grid.cells[0][0].rugId, under.id);
      // un tappeto sopra un tappeto lo sostituisce
      const again = placeObject(grid, "carpet", 2, 2);
      assertEqual(grid.cells[2][2].objectId, again.id);
      assertEqual(grid.cells[2][2].rugId, undefined);
      assert(!grid.objects.some((o) => o.id === rug2.id), "il tappeto sotto è stato sostituito");
    },
  },
  {
    name: "bloccare una cella toglie anche il tappeto sotto; ridimensionare toglie i tappeti fuori dalla griglia",
    fn: () => {
      const puzzle = buildValidPuzzle();
      puzzle.grid = resizeGrid(puzzle.grid, 5, 5);
      const grid = puzzle.grid;
      placeObject(grid, "carpet", 1, 1);
      placeObject(grid, "plant", 1, 1);
      placeObject(grid, "carpet", 4, 4);
      placeObject(grid, "plant", 4, 4);
      const smaller = resizeGrid(grid, 3, 3);
      assertEqual(smaller.cells[1][1].rugId !== undefined, true, "dentro la griglia resta");
      assertEqual(smaller.objects.length, 2, "i due oggetti fuori sono spariti");
      setBlocked(smaller, 1, 1, true);
      assertEqual(smaller.objects.length, 0, "bloccando la cella sparisce anche il tappeto");
      assertEqual(smaller.cells[1][1].rugId, undefined);
      assertEqual(smaller.cells[1][1].objectId, null);
    },
  },
];

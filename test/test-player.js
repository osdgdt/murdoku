import { createGrid, placeObject } from "../src/model/grid.js";
import {
  lineSummaries,
  fillNotes,
  freeCounts,
  toggleRoomReservation,
  roomSummaries,
  createBoardState,
  handleCellTap,
  handleCellHold,
  handleCellDrag,
  handleLineTap,
  handleLineHold,
  reservedFor,
  undo,
  clearAll,
  serializeBoardState,
  deserializeBoardState,
} from "../src/player/board.js";
import { genderCounts } from "../src/player/roomPanel.js";
import { assert, assertEqual } from "./assert.js";

function grid3x3() {
  return createGrid(3, 3);
}

export const tests = [
  {
    name: "un tap su una cella segna un candidato senza confermare il piazzamento",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      const result = handleCellTap(state, grid, 0, 0);
      assert(result.ok, "il segno del candidato deve riuscire");
      assertEqual(state.placements.size, 0, "non deve esserci un piazzamento confermato");
      assert(state.candidates.get("0,0").has("anna"), "anna deve essere candidata in (0,0)");
    },
  },
  {
    name: "un secondo tap sullo stesso personaggio rimuove il candidato",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0);
      handleCellTap(state, grid, 0, 0);
      assert(!state.candidates.has("0,0"), "il candidato deve essere stato rimosso");
    },
  },
  {
    name: "i candidati permettono più personaggi nella stessa cella (a differenza del piazzamento confermato)",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 1, 1);
      state.selectedTool = { kind: "character", id: "bruno" };
      handleCellTap(state, grid, 1, 1);
      const set = state.candidates.get("1,1");
      assertEqual(set.size, 2, "entrambi i candidati devono coesistere nella stessa cella");
    },
  },
  {
    name: "confermare un piazzamento (hold) ripulisce i candidati della cella di destinazione",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0);
      handleCellHold(state, grid, 0, 0);
      assert(!state.candidates.has("0,0"), "i candidati devono sparire quando la cella viene confermata");
      assertEqual(state.placements.get("anna").row, 0);
    },
  },
  {
    name: "non si possono segnare candidati su una cella già confermata",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 0, 0); // conferma Anna in (0,0)
      state.selectedTool = { kind: "character", id: "bruno" };
      const result = handleCellTap(state, grid, 0, 0);
      assert(!result.ok, "non deve essere possibile segnare un candidato su una cella occupata");
    },
  },
  {
    name: "undo annulla il segno di un candidato",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0);
      undo(state);
      assert(!state.candidates.has("0,0"), "il candidato deve essere annullato");
    },
  },
  {
    name: "la gomma su una cella con candidati li rimuove tutti, e undo li ripristina",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0);
      state.selectedTool = { kind: "character", id: "bruno" };
      handleCellTap(state, grid, 0, 0);
      state.selectedTool = { kind: "erase" };
      const result = handleCellTap(state, grid, 0, 0);
      assert(result.ok, "la gomma deve ripulire la cella");
      assert(!state.candidates.has("0,0"), "i candidati devono essere spariti");
      undo(state);
      assertEqual(state.candidates.get("0,0").size, 2, "undo deve ripristinare entrambi i candidati");
    },
  },
  {
    name: "clearAll svuota anche i candidati",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0);
      clearAll(state);
      assertEqual(state.candidates.size, 0, "i candidati devono essere azzerati");
    },
  },
  {
    name: "una cella bloccata rifiuta anche i candidati",
    fn: () => {
      const grid = grid3x3();
      grid.cells[0][0].blocked = true;
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      const result = handleCellTap(state, grid, 0, 0);
      assert(!result.ok, "una cella bloccata non deve accettare candidati");
    },
  },
  {
    name: "una cella con un oggetto rifiuta personaggi, segni X e candidati",
    fn: () => {
      const grid = grid3x3();
      placeObject(grid, "shelf", 0, 0);
      const state = createBoardState();

      state.selectedTool = { kind: "character", id: "anna" };
      assert(!handleCellHold(state, grid, 0, 0).ok, "non deve accettare un personaggio sopra lo scaffale");

      state.selectedTool = { kind: "x" };
      assert(!handleCellTap(state, grid, 0, 0).ok, "non deve accettare un segno X sopra lo scaffale");

      state.selectedTool = { kind: "character", id: "bruno" };
      assert(!handleCellTap(state, grid, 0, 0).ok, "non deve accettare un candidato sopra lo scaffale");
    },
  },
  {
    name: "confermare un personaggio (hold) segna automaticamente X sul resto della riga e colonna",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      assert(state.xMarks.has("1,0"), "resto della riga 1 deve avere una X");
      assert(state.xMarks.has("1,2"), "resto della riga 1 deve avere una X");
      assert(state.xMarks.has("0,1"), "resto della colonna 1 deve avere una X");
      assert(state.xMarks.has("2,1"), "resto della colonna 1 deve avere una X");
      assertEqual(state.xMarks.size, 4, "solo riga e colonna del piazzamento, non l'intera griglia");
    },
  },
  {
    name: "l'auto-X non sovrascrive celle occupate, già segnate, o non occupabili",
    fn: () => {
      const grid = grid3x3();
      placeObject(grid, "shelf", 1, 0); // sulla riga di Anna, non deve ricevere una X
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "bruno" };
      handleCellHold(state, grid, 0, 2); // Bruno già piazzato, occupa (0,2)
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      assert(!state.xMarks.has("1,0"), "la cella con lo scaffale non deve ricevere una X");
      assert(state.placements.has("bruno"), "Bruno deve restare piazzato");
      assertEqual(state.placements.get("bruno").row, 0, "il piazzamento di Bruno non va toccato dall'auto-X");
    },
  },
  {
    name: "undo di un piazzamento rimuove anche le X aggiunte automaticamente insieme ad esso",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      assertEqual(state.xMarks.size, 4);
      undo(state);
      assertEqual(state.xMarks.size, 0, "le X automatiche devono sparire insieme al piazzamento annullato");
      assertEqual(state.placements.size, 0);
    },
  },
  {
    name: "tenere premuto di nuovo sulla cella del proprio personaggio lo rimuove",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      assert(state.placements.has("anna"), "anna deve essere piazzata");
      const result = handleCellHold(state, grid, 1, 1);
      assert(result.ok, "il secondo hold sulla stessa cella deve riuscire");
      assert(!state.placements.has("anna"), "anna deve essere stata rimossa");
    },
  },
  {
    name: "rimuovere un personaggio (hold sulla propria cella) ritira anche le sue X automatiche",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      assertEqual(state.xMarks.size, 4);
      handleCellHold(state, grid, 1, 1); // ri-hold = rimuovi
      assertEqual(state.xMarks.size, 0, "le X automatiche devono sparire insieme al personaggio rimosso");
    },
  },
  {
    name: "la gomma su un personaggio piazzato ritira anche le sue X automatiche",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      state.selectedTool = { kind: "erase" };
      handleCellTap(state, grid, 1, 1);
      assert(!state.placements.has("anna"), "anna deve essere stata rimossa dalla gomma");
      assertEqual(state.xMarks.size, 0, "le X automatiche devono sparire insieme al personaggio cancellato");
    },
  },
  {
    name: "undo della rimozione di un personaggio lo ripristina insieme alle sue X",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      handleCellHold(state, grid, 1, 1); // rimuove
      undo(state);
      assertEqual(state.placements.get("anna").row, 1, "anna deve essere ripiazzata in (1,1)");
      assertEqual(state.xMarks.size, 4, "le X automatiche devono essere ripristinate");
    },
  },
  {
    name: "spostare un personaggio già piazzato (hold su una nuova cella) ritira le X della vecchia cella e ne aggiunge di nuove",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1); // X su (1,0) (1,2) (0,1) (2,1)
      handleCellHold(state, grid, 0, 0); // anna si sposta in (0,0)
      assert(!state.xMarks.has("1,2"), "una X della vecchia riga, non più valida, deve sparire");
      assert(!state.xMarks.has("2,1"), "una X della vecchia colonna, non più valida, deve sparire");
      assert(
        state.xMarks.has("0,1") && state.xMarks.has("0,2") && state.xMarks.has("1,0") && state.xMarks.has("2,0"),
        "la nuova riga/colonna di anna deve avere le sue X"
      );
      assertEqual(state.placements.get("anna").row, 0);
      assertEqual(state.xMarks.size, 4, "solo le X della nuova riga/colonna di anna restano");
    },
  },
  {
    name: "undo dello spostamento riporta il personaggio e le X alla cella precedente",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1);
      handleCellHold(state, grid, 0, 0);
      undo(state);
      assertEqual(state.placements.get("anna").row, 1, "anna deve tornare in (1,1)");
      assert(
        state.xMarks.has("1,0") && state.xMarks.has("1,2") && state.xMarks.has("0,1") && state.xMarks.has("2,1"),
        "le X originali devono essere ripristinate"
      );
      assertEqual(state.xMarks.size, 4);
    },
  },
  {
    name: "una sedia e un tappeto sono occupabili da un personaggio, a differenza degli altri oggetti",
    fn: () => {
      const grid = grid3x3();
      placeObject(grid, "chair", 0, 0);
      placeObject(grid, "carpet", 1, 1);
      placeObject(grid, "table", 2, 2);
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      assert(handleCellHold(state, grid, 0, 0).ok, "deve poter piazzare un personaggio sulla sedia");
      state.selectedTool = { kind: "character", id: "bruno" };
      assert(handleCellHold(state, grid, 1, 1).ok, "deve poter piazzare un personaggio sul tappeto");
      state.selectedTool = { kind: "character", id: "carlo" };
      assert(!handleCellHold(state, grid, 2, 2).ok, "non deve poter piazzare un personaggio sul tavolo");
    },
  },
  {
    name: "handleCellHold cancella TUTTE le note del personaggio su tutta la griglia, non solo sulla cella di destinazione",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0); // nota altrove
      handleCellTap(state, grid, 2, 2); // altra nota altrove ancora
      state.selectedTool = { kind: "character", id: "bruno" };
      handleCellTap(state, grid, 2, 2); // nota di un altro personaggio nella stessa cella — non deve sparire
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1); // conferma anna altrove
      assert(!state.candidates.has("0,0"), "la nota di anna in (0,0) deve essere sparita");
      assert(state.candidates.get("2,2").has("bruno"), "la nota di bruno in (2,2) non deve essere toccata");
      assert(!state.candidates.get("2,2").has("anna"), "la nota di anna in (2,2) deve essere sparita, non solo quella in (1,1)");
    },
  },
  {
    name: "undo dopo un handleCellHold ripristina esattamente le note cancellate",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0);
      handleCellTap(state, grid, 2, 2);
      handleCellHold(state, grid, 1, 1);
      undo(state);
      assert(!state.placements.has("anna"), "il piazzamento deve essere annullato");
      assert(state.candidates.get("0,0").has("anna"), "la nota in (0,0) deve essere ripristinata");
      assert(state.candidates.get("2,2").has("anna"), "la nota in (2,2) deve essere ripristinata");
    },
  },
  {
    name: "handleCellDrag sul personaggio non richiede più alcuna modalità attiva: è sempre una nota",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellDrag(state, grid, 0, 0);
      handleCellDrag(state, grid, 0, 1);
      assert(state.candidates.get("0,0").has("anna"), "il trascinamento deve segnare una nota");
      assert(state.candidates.get("0,1").has("anna"), "il trascinamento deve segnare note su più celle");
      assertEqual(state.placements.size, 0, "il trascinamento non deve mai confermare un piazzamento");
    },
  },
  {
    name: "handleCellDrag non toglie mai una nota già segnata (dipinge, non alterna)",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellDrag(state, grid, 0, 0);
      handleCellDrag(state, grid, 0, 0); // di nuovo sulla stessa cella durante lo stesso trascinamento
      assert(state.candidates.get("0,0").has("anna"), "la nota deve restare, non deve essere tolta");
    },
  },
  {
    name: "handleCellHold su strumento X o gomma produce lo stesso risultato di handleCellTap",
    fn: () => {
      const grid = grid3x3();
      const stateX = createBoardState();
      stateX.selectedTool = { kind: "x" };
      handleCellHold(stateX, grid, 0, 0);
      assert(stateX.xMarks.has("0,0"), "hold con lo strumento X deve segnare una X, come un tap");

      const stateErase = createBoardState();
      stateErase.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(stateErase, grid, 0, 0);
      stateErase.selectedTool = { kind: "erase" };
      const result = handleCellHold(stateErase, grid, 0, 0);
      assert(result.ok, "hold con la gomma deve ripulire la cella, come un tap");
      assert(!stateErase.candidates.has("0,0"), "la nota deve essere sparita");
    },
  },
  {
    name: "serializeBoardState/deserializeBoardState fanno un round-trip fedele attraverso JSON (persistenza tra sessioni)",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 1, 1); // piazzamento confermato + auto-X
      state.selectedTool = { kind: "character", id: "bruno" };
      handleCellTap(state, grid, 0, 0); // candidato

      // Il round-trip passa da JSON per verificare davvero cosa sopravvive a
      // un giro per localStorage, non solo la forma in memoria.
      const restored = deserializeBoardState(JSON.parse(JSON.stringify(serializeBoardState(state))));

      assertEqual(restored.placements.get("anna").row, 1, "il piazzamento confermato deve sopravvivere");
      assertEqual(restored.placements.get("anna").col, 1);
      assert(restored.xMarks.has("1,0"), "le X automatiche devono sopravvivere");
      assertEqual(restored.xMarks.size, 4);
      assert(restored.candidates.get("0,0").has("bruno"), "il candidato deve sopravvivere");
      assertEqual(restored.undoStack.length, 0, "lo stack di undo è deliberatamente non persistito");
      assertEqual(restored.selectedTool, null, "lo strumento selezionato è deliberatamente non persistito");
    },
  },
  {
    name: "deserializeBoardState su un valore assente o malformato restituisce uno stato vuoto invece di lanciare un errore",
    fn: () => {
      assertEqual(deserializeBoardState(null).placements.size, 0);
      assertEqual(deserializeBoardState(undefined).placements.size, 0);
      assertEqual(
        deserializeBoardState({ placements: 42 }).placements.size,
        0,
        "un valore non iterabile deve ricadere su uno stato vuoto, non lanciare"
      );
    },
  },
  {
    name: "hintsUsed sopravvive al round-trip serialize/deserialize",
    fn: () => {
      const state = createBoardState();
      state.hintsUsed = 3;
      const restored = deserializeBoardState(JSON.parse(JSON.stringify(serializeBoardState(state))));
      assertEqual(restored.hintsUsed, 3);
    },
  },
  {
    name: "deserializeBoardState su hintsUsed mancante o malformato ricade su 0",
    fn: () => {
      assertEqual(deserializeBoardState({}).hintsUsed, 0, "progresso salvato prima di questa funzionalità");
      assertEqual(deserializeBoardState({ hintsUsed: -1 }).hintsUsed, 0);
      assertEqual(deserializeBoardState({ hintsUsed: "3" }).hintsUsed, 0, "una stringa non è un numero valido");
    },
  },
  {
    name: "note su righe/colonne: un tap su un'etichetta segna/toglie una nota del personaggio, l'annulla la ripristina",
    fn: () => {
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      assert(handleLineTap(state, "row", 1).ok);
      assert(state.lineNotes.get("row:1").has("anna"));
      handleLineTap(state, "col", 2);
      assert(state.lineNotes.get("col:2").has("anna"));
      handleLineTap(state, "row", 1); // secondo tap: la toglie
      assert(!state.lineNotes.has("row:1"));
      undo(state);
      assert(state.lineNotes.get("row:1").has("anna"), "annullare il toggle rimette la nota");
      undo(state);
      undo(state);
      assertEqual(state.lineNotes.size, 0);
    },
  },
  {
    name: "note su righe/colonne: la gomma cancella le note di una linea (annullabile); X e nessuno strumento non fanno nulla",
    fn: () => {
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleLineTap(state, "col", 0);
      state.selectedTool = { kind: "character", id: "bruno" };
      handleLineTap(state, "col", 0);
      state.selectedTool = { kind: "x" };
      assertEqual(handleLineTap(state, "col", 0).ok, false);
      state.selectedTool = null;
      assertEqual(handleLineTap(state, "col", 0).ok, false);
      state.selectedTool = { kind: "erase" };
      assert(handleLineTap(state, "col", 0).ok);
      assert(!state.lineNotes.has("col:0"));
      undo(state);
      assertEqual(state.lineNotes.get("col:0").size, 2, "annullare la gomma rimette entrambe le note");
      state.selectedTool = { kind: "erase" };
      assertEqual(handleLineTap(state, "row", 5).ok, false, "niente da cancellare su una linea vuota");
    },
  },
  {
    name: "note su righe/colonne: confermare un personaggio cancella le sue note di linea (annullabile); si salvano e si ricaricano; pulisci tutto le toglie",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleLineTap(state, "row", 0);
      handleLineTap(state, "col", 1);
      state.selectedTool = { kind: "character", id: "bruno" };
      handleLineTap(state, "row", 0);
      const reloaded = deserializeBoardState(JSON.parse(JSON.stringify(serializeBoardState(state))));
      assert(reloaded.lineNotes.get("row:0").has("anna") && reloaded.lineNotes.get("row:0").has("bruno"));
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellHold(state, grid, 2, 2);
      assert(!state.lineNotes.get("row:0").has("anna") && state.lineNotes.get("row:0").has("bruno"), "solo le note di anna");
      assert(!state.lineNotes.has("col:1"));
      undo(state);
      assert(state.lineNotes.get("row:0").has("anna") && state.lineNotes.get("col:1").has("anna"), "l'annulla le ripristina");
      clearAll(state);
      assertEqual(state.lineNotes.size, 0);
      assertEqual(deserializeBoardState({}).lineNotes.size, 0, "salvataggi vecchi senza note di linea");
    },
  },

  // ---- reservations ----------------------------------------------------------------------------------------------------
  {
    name: "riserva: una cella riservata toglie le note degli altri e mette quella del titolare",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "bruno" };
      handleCellTap(state, grid, 1, 1);
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 1, 1);
      state.penMode = "reserve";
      const result = handleCellTap(state, grid, 1, 1);
      assert(result.ok, "la riserva deve riuscire");
      assertEqual(reservedFor(state, 1, 1), "anna");
      assertEqual([...state.candidates.get("1,1")].join(), "anna", "restano solo le note di anna");
      undo(state);
      assertEqual(reservedFor(state, 1, 1), null, "annullare toglie la riserva");
      assertEqual([...state.candidates.get("1,1")].sort().join(), "anna,bruno", "e rimette le note degli altri");
    },
  },
  {
    name: "riserva: note e piazzamento di un altro su una cella riservata sono rifiutati con il nome del titolare; la X no",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.penMode = "reserve";
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 0, 0);
      state.penMode = "note";
      state.selectedTool = { kind: "character", id: "bruno" };
      const note = handleCellTap(state, grid, 0, 0);
      assertEqual(note.reason, "reserved");
      assertEqual(note.by, "anna");
      assert(!state.candidates.get("0,0").has("bruno"), "nessuna nota di bruno");
      assertEqual(handleCellHold(state, grid, 0, 0).reason, "reserved", "nemmeno il piazzamento");
      assertEqual(handleCellDrag(state, grid, 0, 0).reason, "reserved", "né il trascinamento");
      state.selectedTool = { kind: "x" };
      assert(handleCellTap(state, grid, 0, 0).ok, "la X invece si mette");
      handleCellTap(state, grid, 0, 0); // e si toglie
      state.selectedTool = { kind: "character", id: "anna" };
      assert(handleCellHold(state, grid, 0, 0).ok, "il titolare può piazzarsi");
      assertEqual(state.placements.get("anna").row, 0);
    },
  },
  {
    name: "riserva: la gomma toglie la riserva di una cella vuota; un tocco del titolare in modalità Riserva la toglie",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.penMode = "reserve";
      state.selectedTool = { kind: "character", id: "anna" };
      handleCellTap(state, grid, 2, 2);
      handleCellTap(state, grid, 2, 2);
      assertEqual(reservedFor(state, 2, 2), null, "il secondo tocco libera la cella");
      handleCellTap(state, grid, 2, 2);
      state.selectedTool = { kind: "erase" };
      handleCellTap(state, grid, 2, 2);
      assertEqual(reservedFor(state, 2, 2), null, "la gomma libera la cella");
      assert(state.candidates.get("2,2").has("anna"), "la nota resta");
      undo(state);
      assertEqual(reservedFor(state, 2, 2), "anna", "annullare rimette la riserva");
    },
  },
  {
    name: "riserva: un trascinamento riserva tutte le celle toccate ed è un solo passo di annullamento",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.penMode = "reserve";
      state.selectedTool = { kind: "character", id: "anna" };
      state.stroke = {};
      handleCellDrag(state, grid, 0, 0);
      handleCellDrag(state, grid, 0, 1);
      handleCellDrag(state, grid, 0, 2);
      assertEqual(state.reservations.size, 3);
      assertEqual(state.undoStack.length, 1, "un solo passo");
      undo(state);
      assertEqual(state.reservations.size, 0);
      assertEqual(state.candidates.size, 0, "le note messe dalla riserva spariscono");
    },
  },
  {
    name: "riserva: una riga intera (pressione lunga sull'etichetta) e di nuovo per toglierla; una riga con celle d'altri è rifiutata",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      assert(handleLineHold(state, grid, "row", 1).ok);
      assertEqual(state.reservations.size, 3);
      assertEqual(state.reservedLines.get("row:1"), "anna");
      state.selectedTool = { kind: "character", id: "bruno" };
      assertEqual(handleLineHold(state, grid, "row", 1).reason, "reserved");
      assertEqual(handleLineHold(state, grid, "col", 0).reason, "reserved", "la colonna incrocia una cella di anna");
      state.selectedTool = { kind: "character", id: "anna" };
      assert(handleLineHold(state, grid, "row", 1).ok, "di nuovo: tolta");
      assertEqual(state.reservations.size, 0);
      assertEqual(state.reservedLines.size, 0);
      undo(state);
      assertEqual(state.reservations.size, 3, "annullare rimette tutta la riga");
      undo(state);
      assertEqual(state.reservations.size, 0);
      assertEqual(state.reservedLines.size, 0);
    },
  },
  {
    name: "riserva: una riga non riserva le celle con la X o con un altro personaggio",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.xMarks.add("1,0");
      state.placements.set("bruno", { row: 1, col: 2 });
      state.selectedTool = { kind: "character", id: "anna" };
      handleLineHold(state, grid, "row", 1);
      assertEqual([...state.reservations.keys()].join(), "1,1");
    },
  },
  {
    name: "riserva: si salva e si rilegge; Pulisci tutto la azzera; uno stato vecchio non ne ha",
    fn: () => {
      const grid = grid3x3();
      const state = createBoardState();
      state.selectedTool = { kind: "character", id: "anna" };
      handleLineHold(state, grid, "col", 2);
      const copy = deserializeBoardState(JSON.parse(JSON.stringify(serializeBoardState(state))));
      assertEqual(copy.reservations.size, 3);
      assertEqual(copy.reservedLines.get("col:2"), "anna");
      assertEqual(deserializeBoardState({ placements: [] }).reservations.size, 0);
      clearAll(state);
      assertEqual(state.reservations.size, 0);
      assertEqual(state.reservedLines.size, 0);
    },
  },
  {
    name: "riepilogo di righe e colonne: certo se tutte le note stanno lì, possibile altrimenti, chi è piazzato non c'è",
    fn: () => {
      const state = createBoardState();
      state.candidates.set("0,0", new Set(["a", "b"]));
      state.candidates.set("0,2", new Set(["a"]));
      state.candidates.set("1,0", new Set(["b", "c"]));
      state.placements.set("c", { row: 3, col: 3 });
      const lines = lineSummaries(state);
      const of = (k) =>
        (lines.get(k) ?? [])
          .map((e) => `${e.characterId}:${e.certain}`)
          .sort()
          .join();
      assertEqual(of("row:0"), "a:true,b:false"); // a è di certo nella riga 1, b no
      assertEqual(of("col:0"), "a:false,b:true"); // b è di certo nella colonna 1
      assertEqual(of("row:1"), "b:false");
      assertEqual(of("col:2"), "a:false");
      assert(![...lines.values()].some((list) => list.some((e) => e.characterId === "c")), "chi è piazzato non compare");
    },
  },
  {
    name: "riepilogo: le note sotto una X o sotto una persona piazzata non contano, e si aggiorna se la X si toglie",
    fn: () => {
      const state = createBoardState();
      state.candidates.set("0,0", new Set(["a"]));
      state.candidates.set("1,1", new Set(["a"]));
      const rows = () =>
        [...lineSummaries(state)]
          .filter(([k]) => k.startsWith("row"))
          .map(([k, v]) => `${k}:${v[0].certain}`)
          .sort()
          .join();
      assertEqual(rows(), "row:0:false,row:1:false");
      state.xMarks.add("1,1");
      assertEqual(rows(), "row:0:true");
      state.xMarks.delete("1,1");
      assertEqual(rows(), "row:0:false,row:1:false");
      state.placements.set("b", { row: 0, col: 0 });
      assertEqual(rows(), "row:1:true");
    },
  },
  {
    name: "X su una casella riservata: si mette e si toglie senza perdere la riserva, e la gomma toglie prima la X",
    fn: () => {
      const grid = createGrid(3, 3);
      const state = createBoardState();
      state.reservations.set("0,0", "a");
      state.selectedTool = { kind: "x" };
      assert(handleCellTap(state, grid, 0, 0).ok, "la X si mette sulla casella riservata");
      assert(state.xMarks.has("0,0") && state.reservations.get("0,0") === "a", "restano X e riserva");
      handleCellTap(state, grid, 0, 0);
      assert(!state.xMarks.has("0,0") && state.reservations.has("0,0"), "un secondo tocco toglie solo la X");
      handleCellDrag(state, grid, 0, 0);
      assert(state.xMarks.has("0,0"), "anche trascinando");
      state.selectedTool = { kind: "erase" };
      handleCellTap(state, grid, 0, 0);
      assert(!state.xMarks.has("0,0") && state.reservations.has("0,0"), "la gomma toglie prima la X");
      handleCellTap(state, grid, 0, 0);
      assert(!state.reservations.has("0,0"), "poi la riserva");
    },
  },
  {
    name: "tutte le note: salta chi è piazzato o ha già note, rispetta X, occupate e riserve altrui, un annulla solo",
    fn: () => {
      const state = createBoardState();
      state.placements.set("c", { row: 2, col: 2 });
      state.candidates.set("0,0", new Set(["b"]));
      state.xMarks.add("0,1");
      state.reservations.set("1,0", "b");
      const cells = [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
        { row: 1, col: 0 },
        { row: 1, col: 1 },
        { row: 2, col: 2 },
      ];
      const result = fillNotes(
        state,
        ["a", "b", "c"].map((characterId) => ({ characterId, cells }))
      );
      assertEqual(result.people, 1);
      const of = (id) =>
        [...state.candidates]
          .filter(([, set]) => set.has(id))
          .map(([k]) => k)
          .sort()
          .join(" ");
      assertEqual(of("a"), "0,0 1,1");
      assertEqual(of("b"), "0,0");
      assertEqual(of("c"), "");
      undo(state);
      assertEqual(of("a"), "");
      assertEqual(of("b"), "0,0");
      assertEqual(state.undoStack.length, 0);
    },
  },
  {
    name: "tutte le note: le note nascoste sotto una X non contano, e senza niente da aggiungere non c'è un passo da annullare",
    fn: () => {
      const state = createBoardState();
      state.candidates.set("0,0", new Set(["a"]));
      state.xMarks.add("0,0");
      assertEqual(fillNotes(state, [{ characterId: "a", cells: [{ row: 1, col: 1 }] }]).people, 1);
      assertEqual(fillNotes(state, [{ characterId: "a", cells: [{ row: 2, col: 2 }] }]).people, 0);
      assertEqual(state.undoStack.length, 1);
    },
  },
  {
    name: "caselle libere: via le X, chi è piazzato, le sue linee; una linea presa non ha numero",
    fn: () => {
      const grid = createGrid(3, 3);
      const state = createBoardState();
      assertEqual(freeCounts(state, grid).get("row:0"), 3);
      state.placements.set("a", { row: 0, col: 0 });
      state.xMarks.add("1,1");
      const counts = freeCounts(state, grid);
      assertEqual(counts.has("row:0"), false);
      assertEqual(counts.has("col:0"), false);
      assertEqual(counts.get("row:1"), 1);
      assertEqual(counts.get("row:2"), 2);
      assertEqual(counts.get("col:2"), 2);
    },
  },
  {
    name: "caselle libere con un personaggio scelto: contano solo le sue, e può essere zero",
    fn: () => {
      const grid = createGrid(3, 3);
      const state = createBoardState();
      const counts = freeCounts(state, grid, new Set(["1,0", "1,2"]));
      assertEqual(counts.get("row:1"), 2);
      assertEqual(counts.get("row:0"), 0);
      assertEqual(counts.get("col:0"), 1);
    },
  },
  {
    name: "stanza riservata a un gruppo: note a ogni membro, gli estranei fuori, un annulla solo",
    fn: () => {
      const grid = createGrid(3, 3);
      grid.zones.push({ id: "z", name: "Studio", color: "#ccc" });
      for (const cell of grid.cells[0]) cell.zoneId = "z";
      const state = createBoardState();
      state.candidates.set("0,0", new Set(["x"]));
      state.xMarks.add("0,2");
      const as = (id) => ({ kind: "character", id });
      assert(toggleRoomReservation(state, grid, "z", as("a")).ok, "la crea");
      assert(toggleRoomReservation(state, grid, "z", as("b")).ok, "si aggiunge");
      assertEqual([...state.candidates.get("0,0")].join(), "a,b");
      assert(!state.candidates.has("0,2"), "niente note sulla X");
      assertEqual(handleCellTap(state, grid, 0, 1, as("x")).reason, "room-reserved");
      assertEqual(handleCellHold(state, grid, 0, 1, as("x")).reason, "room-reserved");
      assertEqual(handleLineTap(state, "room", "z", as("x")).reason, "room-reserved");
      undo(state);
      assertEqual([...state.candidates.get("0,0")].join(), "a");
      undo(state);
      assertEqual([...state.candidates.get("0,0")].join(), "x");
      assertEqual(state.roomReservations.size, 0);
    },
  },
  {
    name: "stanza riservata: uscire toglie le proprie note, quelle a mano restano se la stanza torna libera",
    fn: () => {
      const grid = createGrid(3, 3);
      grid.zones.push({ id: "z", name: "Studio", color: "#ccc" });
      for (const cell of grid.cells[0]) cell.zoneId = "z";
      const state = createBoardState();
      const as = (id) => ({ kind: "character", id });
      state.candidates.set("0,1", new Set(["a"]));
      toggleRoomReservation(state, grid, "z", as("a"));
      toggleRoomReservation(state, grid, "z", as("b"));
      toggleRoomReservation(state, grid, "z", as("b"));
      assertEqual([...state.candidates.get("0,0")].join(), "a");
      toggleRoomReservation(state, grid, "z", as("a"));
      assertEqual(state.roomReservations.size, 0);
      assert(!state.candidates.has("0,0"), "la nota messa dalla riserva va via");
      assert(state.candidates.get("0,1").has("a"), "quella di prima resta");
    },
  },
  {
    name: "stanza riservata: rifiutata con un estraneo dentro o per chi è già altrove; si salva e si rilegge",
    fn: () => {
      const grid = createGrid(3, 3);
      grid.zones.push({ id: "z", name: "Studio", color: "#ccc" });
      for (const cell of grid.cells[0]) cell.zoneId = "z";
      const state = createBoardState();
      const as = (id) => ({ kind: "character", id });
      state.placements.set("x", { row: 0, col: 0 });
      assertEqual(toggleRoomReservation(state, grid, "z", as("a")).reason, "room-occupied");
      state.placements.set("x", { row: 2, col: 2 });
      assertEqual(toggleRoomReservation(state, grid, "z", as("x")).reason, "placed-elsewhere");
      state.reservations.set("0,1", "y");
      assertEqual(toggleRoomReservation(state, grid, "z", as("a")).reason, "reserved");
      state.reservations.clear();
      toggleRoomReservation(state, grid, "z", as("a"));
      const again = deserializeBoardState(JSON.parse(JSON.stringify(serializeBoardState(state))));
      assert(again.roomReservations.get("z").members.has("a"), "i membri");
      assert(again.roomReservations.get("z").cells.has("0,1"), "le caselle");
    },
  },
  {
    name: "pannello stanze: libere, chi c'è di certo o forse, chi è piazzato, uomini e donne",
    fn: () => {
      const grid = createGrid(3, 3);
      grid.zones.push({ id: "z", name: "A", color: "#ccc" }, { id: "w", name: "B", color: "#ddd" });
      grid.cells.forEach((row, r) => row.forEach((cell) => (cell.zoneId = r === 0 ? "z" : "w")));
      const state = createBoardState();
      state.candidates.set("0,0", new Set(["a", "b"]));
      state.candidates.set("1,0", new Set(["b"]));
      state.placements.set("c", { row: 2, col: 2 });
      const rooms = roomSummaries(state, grid);
      assertEqual(rooms.get("z").free, 2);
      const of = (zone) =>
        rooms
          .get(zone)
          .people.map((p) => `${p.characterId}:${p.status}`)
          .sort()
          .join(" ");
      assertEqual(of("z"), "a:certain b:possible");
      assertEqual(of("w"), "b:possible c:placed");
      const people = [
        { id: "a", gender: "female" },
        { id: "b", gender: "male" },
        { id: "c", gender: "male" },
      ];
      assertEqual(JSON.stringify(genderCounts(people, rooms.get("w").people).male), '{"certain":1,"possible":1}');
    },
  },
];

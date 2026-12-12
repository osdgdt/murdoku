import { culpritLine } from "./storyWords.js";
import { lightsFinale } from "./lightsView.js";
import { el, clear, qs, attachHoldToConfirm } from "../util/dom.js";
import { renderRoomPanel } from "./roomPanel.js";
import { walkthroughSteps } from "./walkthrough.js";
import {
  handleCellTap,
  handleCellHold,
  handleCellDrag,
  handleLineTap,
  handleLineHold,
  fillNotes,
  undo,
  clearAll,
  key,
  roomCells,
  toggleRoomReservation,
} from "./board.js";
import { renderPlayerBoard } from "./boardView.js";
import { renderClueCards, renderSelectedClue } from "./clueCards.js";
import { renderToolbar as renderToolbarChips } from "./toolbar.js";
import { formatElapsed } from "../util/time.js";
import { createActiveClock } from "./activeClock.js";
import * as achievementsStore from "../storage/achievementsStore.js";
import * as solveHistory from "../storage/solveHistoryStore.js";
import { characterIndexForKey, stepForKey, steppedCharacter } from "./characterKeys.js";
import { announce } from "../util/announcer.js";
import { snapshotBoard, describeBoardChange, describeSelection } from "./announcements.js";
import { describeClue } from "../model/clueTypes.js";
import { rolesSummary } from "../model/roles.js";
import { startProgress } from "../util/progressBanner.js";
import { notifyInTitle } from "../util/tabTitle.js";
import { t } from "../i18n/i18n.js";
import { readJson, writeJson } from "../storage/storage.js";
import { aidsOn, wireAidsToggle, AIDS_CHANGED } from "../util/aids.js";

// What is only needed after the board is on screen — the hint logic, the solver (hints, the solution check, highlighting what a clue
// refers to) and the win panel, about a quarter of the page's code — is loaded afterwards, in the idle time right after the first
// paint (or at once, if the player asks for a hint or checks the solution before that). `H` holds what they export, once loaded.
let H = null;
let heavyLoading = null;
function loadHeavy() {
  heavyLoading ??= Promise.all([
    import("./hintLogic.js"),
    import("./hintView.js"),
    import("./winPanel.js"),
    import("./effectiveSolution.js"),
    import("../solver/solverClient.js"),
    import("../solver/progress.js"),
    import("../solver/hoverTargets.js"),
  ]).then(
    (modules) => (H = Object.assign({}, ...modules)),
    (err) => {
      heavyLoading = null; // offline, say: the next try loads again
      throw err;
    }
  );
  return heavyLoading;
}

// Shared orchestration for a single puzzle-solving screen: toolbar, timer,
// hint-chain stepping, and submit-check. player.html and campaign.html's
// game screen were otherwise character-for-character identical here — the
// only real differences are WHERE a board snapshot gets saved (localStorage
// vs debounced Firestore) and what happens on a correct solve (mark a local
// puzzle completed vs call Firestore's markCaseCompleted), both captured as
// the `persistProgress`/`onSolved` callbacks instead of two parallel copies
// of this file. `achievementKey` is a third small per-caller input: a
// stable string identifying THIS puzzle for achievementsStore.recordSolve
// (`puzzle:<id>` for a standalone puzzle, `campaign:<campaignId>:<caseId>`
// for a campaign case) — gameScreen.js itself has no notion of which
// campaign/case a puzzle came from, only the caller does.
//
// Queries its own DOM refs by id rather than taking them as a parameter —
// player.html and campaign.html deliberately use the exact same ids for
// every element this module touches (#player-toolbar, #board, #clues-panel,
// #selected-clue-panel, #briefing-panel, #result-panel, #undo-btn, #clear-btn, #hint-btn,
// #hint-panel, #submit-btn, #timer). Keep it that way if either page's
// markup changes. #notes-hint also exists in both pages but is a static
// instruction paragraph now (no mode toggle to reflect) — this module never
// touches it.
// `challenge` ({ noHints: true }, the daily challenge): no hints at all — the button is off and the H key does nothing.
// `answerPuzzle`: the complete case when `puzzle` is a version with some clues
// hidden (campaigns): the answer key must come from ALL the clues, because
// without the hidden ones the solution is not unique. `winExtras()`, when given,
// returns an extra node shown under the "case solved" panel.
export function createGameScreen({
  puzzle,
  answerPuzzle = puzzle,
  state,
  persistProgress: saveBoard,
  onSolved,
  onStart,
  achievementKey,
  winExtras,
  challenge = null,
}) {
  const toolbarEl = qs("#player-toolbar");
  const boardEl = qs("#board");
  const cluesEl = qs("#clues-panel");
  const selectedClueEl = qs("#selected-clue-panel");
  const briefingEl = qs("#briefing-panel");
  const resultEl = qs("#result-panel");
  const undoBtn = qs("#undo-btn");
  const clearBtn = qs("#clear-btn");
  const hintBtn = qs("#hint-btn");
  const hintPanel = qs("#hint-panel");
  const submitBtn = qs("#submit-btn");
  const timerEl = qs("#timer");

  let hintHighlight = null; // { cells: [{row,col,cls}] } | null — ephemeral, not part of board.js state
  let hintChain = [];
  let hintChainIndex = 0;
  let spotlightOff = false; // Esc: the cells of the selected person are not lit (until a person or tool is picked again)
  let pinnedClueId = null; // a clue whose cells stay highlighted until it is clicked again
  let shownRoomId = null; // a room lit on the map from the rooms panel
  const roomsEl = el("div", { class: "panel rooms-panel hidden" });
  let hintLevels = []; // per chain step: how much of a graded hint is revealed (hintLogic.js)
  let timerInterval = null;
  let solved = false; // true once onSubmit's win branch has fired — keeps "Verifica soluzione" disabled until a placement/note actually changes again
  // The time really spent on the case: runs only while the page is visible and carries over from
  // earlier visits (the seconds are saved with the board).
  const clock = createActiveClock({ initialSeconds: state.activeSeconds });
  // Every save of the board also records the time so far.
  const persistProgress = () => {
    state.activeSeconds = clock.seconds();
    saveBoard();
  };
  let effectiveSolution = null; // made when first needed (it comes with the solver)
  const solution = () => (effectiveSolution ??= H.createEffectiveSolution(answerPuzzle));
  let hintAbort = null; // AbortController of the hint being worked out, if any
  let submitAbort = null; // ... and of the solution check

  const isVisible = () => typeof document === "undefined" || document.visibilityState !== "hidden";
  const showTime = () => {
    timerEl.textContent = `⏱ ${formatElapsed(clock.tick(isVisible()))}`;
  };

  function startTimer() {
    showTime();
    timerInterval = setInterval(showTime, 1000);
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  // Selecting a character also highlights their clue card and every candidate
  // mark they already have on the board (see renderClueCards/board.js), so
  // re-render both whenever the active tool changes.
  function selectTool(tool) {
    spotlightOff = false;
    // «Piazza» is for one placement: picking another person goes back to notes (it used to stay on, and every tap then placed)
    const another = tool?.kind !== "character" || state.selectedTool?.kind !== "character" || state.selectedTool.id !== tool.id;
    if (another && state.penMode === "place") state.penMode = "note";
    state.selectedTool = tool;
    if (tool?.kind === "character") {
      const character = puzzle.characters.find((c) => c.id === tool.id);
      if (character) {
        const texts = puzzle.clues.filter((c) => c.characterId === character.id).map((c) => describeClue(c, puzzle));
        announce(describeSelection(puzzle, character, texts));
      }
    } else if (tool?.kind === "x") announce(t("Strumento: segna X"));
    else if (tool?.kind === "erase") announce(t("Strumento: gomma"));
    else if (!tool) announce(t("Nessuno strumento: il dito scorre la pagina"));
    const pinned = puzzle.clues.find((c) => c.id === pinnedClueId);
    if (pinned && pinned.characterId && !(tool?.kind === "character" && tool.id === pinned.characterId)) pinnedClueId = null; // the pin follows its character
    renderToolbar();
    renderBoardAndClues();
  }

  // What a tap does with a character selected: a note, or place them (so a phone needs no long press).
  function setPenMode(mode) {
    state.penMode = mode === "place" || mode === "reserve" ? mode : "note";
    announce(
      state.penMode === "place"
        ? t("Un tocco piazza il personaggio")
        : state.penMode === "reserve"
          ? t("Un tocco riserva la casella al personaggio")
          : t("Un tocco segna una nota")
    );
    renderToolbar();
  }

  function renderToolbar() {
    renderToolbarChips(toolbarEl, puzzle, state, { selectTool, showCharacterHover, clearHover, setPenMode, undo: () => undoBtn.click() });
  }

  // The lit cells: where a person can still be, by all of their clues and the player's own marks. The rest of the board dims
  // (`spot-hover` while the mouse is on a person or a clue, `spot-pick` for the selected person or the pinned clue).
  const cellNode = (row, col) => boardEl.querySelector(`[data-row="${row}"][data-col="${col}"]`);
  function light(cells, cls, spot) {
    let lit = 0;
    for (const { row, col } of cells) {
      const node = cellNode(row, col);
      if (!node) continue;
      node.classList.add(cls);
      lit++;
    }
    if (lit) boardEl.classList.add(spot);
  }
  function markCorners(characterId, cls) {
    if (!H || !characterId) return;
    for (const { row, col } of H.resolveCornerCells(puzzle, characterId)) {
      const node = cellNode(row, col);
      if (!node) continue;
      node.classList.add(cls);
      const mark = document.createElement("span");
      mark.className = `corner-mark ${cls}-mark`;
      mark.setAttribute("aria-hidden", "true");
      node.appendChild(mark);
    }
  }
  function clearHover() {
    boardEl.classList.remove("spot-hover");
    boardEl.querySelectorAll(".corner-hover-mark").forEach((n) => n.remove());
    boardEl.querySelectorAll(".hover-target,.corner-hover").forEach((n) => n.classList.remove("hover-target", "corner-hover"));
  }
  function showCharacterHover(characterId) {
    clearHover();
    if (!H || !aidsOn()) return;
    light(H.resolveCharacterHoverDomain(puzzle, characterId, state.placements, state), "hover-target", "spot-hover");
    markCorners(characterId, "corner-hover");
  }
  function showClueHover(clue) {
    clearHover();
    if (!H || !aidsOn()) return;
    light(H.resolveClueSpotCells(clue, puzzle, state.placements, state), "hover-target", "spot-hover");
    markCorners(clue.characterId, "corner-hover");
  }

  // Dims every other cell while a hint is showing (see player.css) so the
  // highlighted one(s) can't get lost among character tokens, zone
  // textures, and wall borders on a busy board.
  function applyHintHighlight() {
    boardEl.classList.toggle("hint-active", !!hintHighlight);
    if (!hintHighlight) return;
    const spoken = {
      "hint-target": t("suggerimento: qui"),
      "hint-info": t("suggerimento: informazione"),
      "hint-culprit": t("suggerimento: in conflitto"),
    };
    for (const { row, col, cls } of hintHighlight.cells) {
      const node = boardEl.querySelector(`[data-row="${row}"][data-col="${col}"]`);
      if (node) {
        node.classList.add(cls);
        node.setAttribute("aria-label", `${node.getAttribute("aria-label")}, ${spoken[cls] ?? t("suggerimento")}`);
      }
    }
  }

  // The same for the SELECTED person and the pinned clue, applied again on every render. Not while a hint is showing, so the two
  // never compete.
  function applySelectedCharacterTargets() {
    boardEl.classList.remove("spot-hover", "spot-pick");
    boardEl.querySelectorAll(".corner-mark").forEach((n) => n.remove());
    boardEl.querySelectorAll(".corner-pick,.corner-hover").forEach((n) => n.classList.remove("corner-pick", "corner-hover"));
    if (!H || !aidsOn() || hintHighlight || spotlightOff || state.selectedTool?.kind !== "character") return;
    const { id } = state.selectedTool;
    light(H.resolveCharacterHoverDomain(puzzle, id, state.placements, state), "char-target", "spot-pick");
    markCorners(id, "corner-pick");
  }
  function applyPinnedClue() {
    const clue = puzzle.clues.find((c) => c.id === pinnedClueId);
    if (!H || !aidsOn() || !clue || hintHighlight) return;
    light(H.resolveClueSpotCells(clue, puzzle, state.placements, state), "clue-pin", "spot-pick");
    markCorners(clue.characterId, "corner-pick");
  }
  // The rooms panel: with somebody selected a room is used like a row label (tap = note, hold or «Riserva» = reservation);
  // with nobody selected a tap lights it up on the map.
  function applyShownRoom() {
    if (!shownRoomId || state.selectedTool?.kind === "character" || hintHighlight) return;
    light(roomCells(puzzle.grid, shownRoomId), "clue-pin", "spot-pick");
  }
  function onRoomHold(zoneId) {
    if (state.selectedTool?.kind === "character") applyBoardChange(() => toggleRoomReservation(state, puzzle.grid, zoneId));
  }
  function onRoomTap(zoneId) {
    const tool = state.selectedTool;
    if (tool?.kind === "character" && state.penMode === "reserve") return onRoomHold(zoneId);
    if (tool?.kind === "character" || tool?.kind === "erase") return applyBoardChange(() => handleLineTap(state, "room", zoneId));
    shownRoomId = shownRoomId === zoneId ? null : zoneId;
    clearHover();
    renderBoardAndClues();
  }
  function togglePinnedClue(clue) {
    if (!aidsOn()) return;
    pinnedClueId = pinnedClueId === clue.id ? null : clue.id;
    clearHover();
    renderBoardAndClues();
  }

  function clearHint() {
    hintLevels = [];
    hintHighlight = null;
    hintChain = [];
    hintChainIndex = 0;
    clear(hintPanel);
  }

  // Re-arms the submit button after a win — called from every handler that
  // can mutate state.placements/xMarks/candidates (tap, hold, drag, undo,
  // clear), since any of those can turn an already-solved board back into an
  // incomplete/wrong one (most directly: "Pulisci tutto" after a solve).
  // Deliberately not called from renderBoardAndClues() itself, which
  // selectTool()/showHintStep() also call without mutating anything.
  function markUnsolved() {
    solved = false;
    submitBtn.disabled = false;
  }

  // A move that is refused (a cell reserved for somebody else...) says why, on the page and aloud.
  let noticeEl = null;
  let noticeTimer = null;
  function refusalText(result) {
    if (!result || result.ok !== false) return "";
    if (result.reason === "reserved") {
      const name = puzzle.characters.find((c) => c.id === result.by)?.name ?? "";
      return t("Riservata a {name}: per cambiarla usa la gomma o annulla", { name });
    }
    if (result.reason === "room-reserved") return t("Stanza riservata a un gruppo: lo si cambia nel pannello delle stanze");
    const who = puzzle.characters.find((c) => c.id === result.by)?.name ?? "";
    if (result.reason === "room-occupied") return t("In questa stanza c'è già {name}", { name: who });
    if (result.reason === "placed-elsewhere") return t("{name} è già in un'altra stanza", { name: who });
    if (result.reason === "cell-unavailable") return t("Questa casella non si può riservare: c'è una X o un altro personaggio");
    return "";
  }
  function showNotice(text) {
    if (!noticeEl) {
      noticeEl = el("div", { class: "board-notice hidden", role: "status" });
      document.body.appendChild(noticeEl);
    }
    clearTimeout(noticeTimer);
    noticeEl.textContent = text;
    noticeEl.classList.remove("hidden");
    announce(text);
    noticeTimer = setTimeout(() => noticeEl.classList.add("hidden"), 3500);
  }

  // One board mutation = clear any hint, apply it, re-arm submit, save, redraw.
  function applyBoardChange(mutate, { rerenderToolbar = true } = {}) {
    const before = snapshotBoard(state);
    clearHint();
    const result = mutate();
    const refusal = refusalText(result);
    if (refusal) {
      showNotice(refusal);
      return; // nothing changed
    }
    markUnsolved();
    persistProgress();
    if (rerenderToolbar) renderToolbar();
    renderBoardAndClues();
    // said aloud for screen-reader users: what the move did (a note, a cross, a placement…)
    announce(describeBoardChange(puzzle, before, snapshotBoard(state)));
  }

  // A drag across many cells marks one cell per event; rebuilding the board for each
  // is what makes a big grid janky, so those renders are batched to one per frame.
  let dragRenderFrame = null;
  function scheduleBoardRender() {
    if (dragRenderFrame !== null) return;
    dragRenderFrame = requestAnimationFrame(() => {
      dragRenderFrame = null;
      renderBoardAndClues();
    });
  }

  // Snapshotted at the instant a press begins and read back — instead of the
  // live state.selectedTool — when the hold timer fires: selectedTool can be
  // reassigned while a hold is pending (e.g. showHintStep() auto-selecting a
  // character via a second touch), and pinning it here is what makes
  // handleCellHold's own `tool` override meaningful. (Outside the render: the board is
  // drawn in place now, and its handlers are the ones of the last render.)
  let pressStartTool = null;

  function renderBoardAndClues() {
    // nothing selected: a finger on the board scrolls the page instead of marking cells (see boardGestures.js)
    boardEl.classList.toggle("no-tool", !state.selectedTool);
    state.countedCells = litForSelected();
    renderPlayerBoard(
      boardEl,
      puzzle,
      state,
      (row, col) => {
        // tap: nota (o X/gomma); in «Piazza» un tocco piazza (o toglie) la persona e poi si torna alle note
        const placed = () => JSON.stringify([...state.placements]);
        const before = placed();
        applyBoardChange(() => handleCellTap(state, puzzle.grid, row, col));
        if (state.penMode === "place" && placed() !== before) setPenMode("note");
      },
      (row, col) =>
        // hold: conferma il personaggio selezionato all'inizio della pressione; da tastiera
        // (Maiusc+Invio) non c'è nessuna pressione: vale lo strumento selezionato ora
        applyBoardChange(() => handleCellHold(state, puzzle.grid, row, col, pressStartTool ?? state.selectedTool)),
      (row, col) => {
        // drag: note su più caselle (non azzera l'eventuale suggerimento)
        const before = snapshotBoard(state);
        const refusal = refusalText(handleCellDrag(state, puzzle.grid, row, col));
        if (refusal) showNotice(refusal);
        else announce(describeBoardChange(puzzle, before, snapshotBoard(state)));
        markUnsolved();
        persistProgress();
        scheduleBoardRender();
      },
      () => {
        pressStartTool = state.selectedTool;
        state.stroke = {}; // a stroke of the finger is one step to undo
      }, // onPressStart
      (kind, index) => applyBoardChange(() => handleLineTap(state, kind, index)), // tap su un'etichetta di riga/colonna: nota sull'intera riga/colonna
      (kind, index) => applyBoardChange(() => handleLineHold(state, puzzle.grid, kind, index)) // pressione lunga: la riga/colonna è riservata al personaggio
    );
    applyHintHighlight();
    applySelectedCharacterTargets();
    applyPinnedClue();
    applyShownRoom();
    if (!roomsEl.isConnected) selectedClueEl.after(roomsEl);
    renderRoomPanel(roomsEl, puzzle, state, { tap: onRoomTap, hold: onRoomHold }, shownRoomId);
    const pin = { clueId: pinnedClueId, onToggle: togglePinnedClue };
    renderClueCards(cluesEl, puzzle, state, showClueHover, clearHover, pin);
    renderSelectedClue(selectedClueEl, puzzle, state, showClueHover, clearHover, pin);
  }

  // What the numbers beside rows and columns count with somebody selected: the cells lit for them. null = every free cell.
  function litForSelected() {
    const tool = state.selectedTool;
    if (!H || !state.showLineSummary || tool?.kind !== "character" || state.placements.has(tool.id)) return null;
    return new Set(H.resolveCharacterHoverDomain(puzzle, tool.id, state.placements, state).map(({ row, col }) => key(row, col)));
  }

  function showHintStep() {
    const result = hintChain[hintChainIndex];
    hintHighlight = null;
    // Computed deductions come in levels (see hintLogic.js): before the last one
    // only the character is selected, no cell is highlighted.
    const level = H.isGradedStep(result) ? (hintLevels[hintChainIndex] ?? 1) : H.HINT_LEVELS;

    if (level < H.HINT_LEVELS) {
      state.selectedTool = { kind: "character", id: result.characterId };
    } else if (result.type === "forcedPlacement") {
      hintHighlight = { cells: [{ row: result.row, col: result.col, cls: "hint-target" }] };
      state.selectedTool = { kind: "character", id: result.characterId };
    } else if (result.type === "eliminatedCell") {
      hintHighlight = { cells: [{ row: result.row, col: result.col, cls: "hint-info" }] };
    } else if (result.type === "roleKnown") {
      state.selectedTool = { kind: "character", id: result.characterId };
    } else if (result.type === "contradiction" && result.culprits.length > 0) {
      hintHighlight = {
        cells: result.culprits
          .map((id) => state.placements.get(id))
          .filter(Boolean)
          .map((pos) => ({ row: pos.row, col: pos.col, cls: "hint-culprit" })),
      };
      if (result.culprits.length === 1) state.selectedTool = { kind: "erase" };
    }

    clear(hintPanel);
    for (const node of H.renderHintStep(puzzle, hintChain, hintChainIndex, {
      onPrev: () => {
        hintChainIndex--;
        showHintStep();
      },
      onNext: () => {
        hintChainIndex++;
        showHintStep();
      },
      level,
      onMore: () => {
        hintLevels[hintChainIndex] = Math.min(H.HINT_LEVELS, level + 1);
        showHintStep();
      },
    }))
      hintPanel.appendChild(node);
    renderToolbar();
    renderBoardAndClues();
    announce(hintPanel.innerText.replace(/\s+/g, " "));
  }

  // Counts once per click that discloses something real — never for the ‹ ›
  // nav buttons re-showing an already-computed chain (they call
  // showHintStep() directly, never onHint()).
  function countHintIfReal() {
    if (H.chainDisclosesSomething(hintChain)) {
      state.hintsUsed++;
      persistProgress();
    }
  }

  async function onHint() {
    hintBtn.disabled = true;
    try {
      await loadHeavy();
    } catch (err) {
      const message = t("Non sono riuscito a calcolare un suggerimento: {message}. Riprova.", { message: err.message });
      clear(hintPanel);
      hintPanel.appendChild(el("div", { class: "result-banner hint-error" }, message));
      hintBtn.disabled = false;
      return;
    }
    clear(hintPanel);
    hintLevels = [];

    // No Web Worker round-trip for author-written hints: the content is
    // already fully known synchronously.
    const manualChain = H.buildManualHintChain(puzzle);
    if (manualChain) {
      hintChain = manualChain;
      countHintIfReal();
      hintChainIndex = 0;
      showHintStep();
      hintBtn.disabled = false;
      return;
    }

    // Worked out in a worker: show the time passing and let the player give up.
    hintAbort = new AbortController();
    const mine = hintAbort;
    const progress = startProgress({
      label: t("Sto calcolando un suggerimento…"),
      onCancel: () => mine.abort(),
      className: "result-banner hint-info",
    });
    // a hint may need two jobs one after the other (the deduction, then the full solution when the deduction is stuck):
    // they share the bar as the stages of one (solver/progress.js)
    const bar = H.monotonic(progress.update);
    hintPanel.appendChild(progress.node);
    hintPanel.setAttribute("aria-busy", "true");
    try {
      // no time limit: the hint is worked out until it is ready or the player cancels
      hintChain = await H.computeHintChainAsync(puzzle, state.placements, state.candidates, {
        signal: mine.signal,
        onProgress: (fraction) => bar(H.staged(0, fraction)),
      });
      await H.extendChainWithOracleStep(hintChain, {
        puzzle,
        placements: state.placements,
        getEffectiveSolution: () => solution().get({ signal: mine.signal, onProgress: (fraction) => bar(H.staged(1, fraction)) }),
      });
      countHintIfReal();
      hintChainIndex = 0;
      showHintStep(); // already clears and re-renders hintPanel
      notifyInTitle(t("Suggerimento pronto"));
    } catch (err) {
      clear(hintPanel);
      if (err?.name === "AbortError") {
        hintPanel.appendChild(el("div", { class: "result-banner hint-warning" }, t("Suggerimento annullato.")));
        announce(t("Suggerimento annullato."));
      } else {
        const message = t("Non sono riuscito a calcolare un suggerimento: {message}. Riprova.", { message: err.message });
        hintPanel.appendChild(el("div", { class: "result-banner hint-error" }, message));
        announce(message, "assertive");
      }
    } finally {
      progress.stop();
      hintPanel.removeAttribute("aria-busy");
      if (hintAbort === mine) hintAbort = null;
      hintBtn.disabled = false;
    }
  }

  async function onSubmit() {
    clear(resultEl);
    submitBtn.disabled = true;
    try {
      await loadHeavy();
    } catch (err) {
      const message = t("Non sono riuscito a verificare la soluzione: {message}. Riprova.", { message: err.message });
      resultEl.appendChild(el("div", { class: "result-banner hint-error" }, message));
      submitBtn.disabled = solved;
      return;
    }
    submitAbort = new AbortController();
    const mine = submitAbort;
    const progress = startProgress({
      label: t("Sto verificando la soluzione…"),
      onCancel: () => mine.abort(),
      className: "result-banner hint-info",
    });
    resultEl.appendChild(progress.node);
    resultEl.setAttribute("aria-busy", "true");
    try {
      const effective = await solution().get({ signal: mine.signal, onProgress: progress.update });
      clear(resultEl);
      if (effective.status !== "unique") {
        const message =
          effective.status === "unsatisfiable"
            ? H.SOLUTION_UNSATISFIABLE_MSG
            : effective.status === "ambiguous"
              ? H.SOLUTION_AMBIGUOUS_MSG
              : H.SOLUTION_INCONCLUSIVE_MSG;
        const cls = effective.status === "inconclusive" ? "hint-warning" : "hint-error";
        resultEl.appendChild(el("div", { class: `result-banner ${cls}` }, message));
        announce(message, "assertive");
        notifyInTitle(t("Verifica terminata"));
        return;
      }

      const total = puzzle.characters.length;
      let correct = 0;
      for (const p of effective.placements) {
        const placed = state.placements.get(p.characterId);
        if (placed && placed.row === p.row && placed.col === p.col) correct++;
      }

      if (correct === total && state.placements.size === total) {
        solved = true;
        const elapsed = Math.max(1, clock.tick(isVisible()));
        const previousBest = puzzle.bestTimeSeconds;
        stopTimer();
        state.activeSeconds = elapsed;
        const hintsUsed = state.hintsUsed;
        const checks = state.checks;
        await onSolved(elapsed, { hintsUsed, checks });
        const newlyUnlocked = achievementsStore.recordSolve({ key: achievementKey, elapsedSeconds: elapsed, hintsUsed });
        solveHistory.recordSolveEntry({ key: achievementKey, title: puzzle.title, elapsedSeconds: elapsed, hintsUsed, checks });
        const winNode = H.renderWinPanel({
          puzzle,
          murderer: H.murdererName(puzzle, effective),
          elapsed,
          previousBest,
          hintsUsed,
          newlyUnlocked,
        });
        resultEl.appendChild(winNode);
        const extras = winExtras?.();
        if (extras) resultEl.appendChild(extras);
        // The case is closed: say so, and bring a keyboard/screen-reader user to the result.
        winNode.setAttribute("role", "region");
        winNode.setAttribute("aria-label", t("Caso risolto"));
        winNode.tabIndex = -1;
        announce(
          t("Caso risolto! {murderer} Tempo: {time}.", {
            murderer: H.murdererName(puzzle, effective) ? culpritLine(puzzle, H.murdererName(puzzle, effective)) : "",
            time: formatElapsed(elapsed),
          }),
          "assertive"
        );
        winNode.focus({ preventScroll: false });
        notifyInTitle(t("Caso risolto"));
        lightsFinale(boardEl);
      } else {
        // Deliberately doesn't say how many are right — that would let you brute
        // force it by trial and error instead of reasoning from the clues.
        state.checks++; // counted for the statistics: a wrong "Verifica soluzione"
        persistProgress();
        const message = t("Non è ancora tutto corretto. Continua a dedurre dagli indizi.");
        resultEl.appendChild(el("div", { class: "result-banner partial" }, message));
        announce(message);
        notifyInTitle(t("Verifica terminata"));
      }
    } catch (err) {
      clear(resultEl);
      if (err?.name === "AbortError") {
        resultEl.appendChild(el("div", { class: "result-banner hint-warning" }, t("Verifica annullata.")));
        announce(t("Verifica annullata."));
      } else {
        const message = t("Non sono riuscito a verificare la soluzione: {message}. Riprova.", { message: err.message });
        resultEl.appendChild(el("div", { class: "result-banner hint-error" }, message));
        announce(message, "assertive");
      }
    } finally {
      progress.stop();
      resultEl.removeAttribute("aria-busy");
      if (submitAbort === mine) submitAbort = null;
      submitBtn.disabled = solved;
    }
  }

  // The aids switch (util/aids.js): with it off the lit cells, the counts and the buttons that work things out for the player are
  // gone; turning it on again puts back what the player had chosen.
  let summaryChosen = true;
  function applyAids({ redraw = true } = {}) {
    const on = aidsOn();
    state.aidsOff = !on;
    state.showLineSummary = on && summaryChosen;
    for (const node of cluesEl.parentElement?.querySelectorAll(".line-summary-button, .fill-notes-button") ?? []) node.hidden = !on;
    if (!on) {
      pinnedClueId = null;
      clearHover();
    }
    if (redraw) renderBoardAndClues();
  }

  // The switch of the summary beside rows and columns (who has notes there), on by default and remembered.
  function addSummaryButton() {
    const KEY = "murdoku:line-summary";
    summaryChosen = readJson(KEY, true) !== false;
    state.showLineSummary = aidsOn() && summaryChosen;
    if (cluesEl.parentElement?.querySelector(".line-summary-button")) return;
    const button = el("button", { type: "button", class: "btn line-summary-button" }, t("👥 Riepilogo di righe e colonne"));
    button.setAttribute("aria-pressed", String(summaryChosen));
    button.addEventListener("click", () => {
      summaryChosen = !summaryChosen;
      state.showLineSummary = summaryChosen;
      writeJson(KEY, summaryChosen);
      button.setAttribute("aria-pressed", String(summaryChosen));
      renderBoardAndClues();
    });
    cluesEl.before(button);
  }

  // «Metti tutte le note»: everybody gets a note on the cells that light up for them, worked out from their own clues, who is
  // placed, the crosses and the reservations. The notes already there are left out of the reckoning, so that the result does not
  // depend on the order of the people and the page does not go on solving the case.
  function addFillNotesButton() {
    if (cluesEl.parentElement?.querySelector(".fill-notes-button")) return;
    const button = el("button", { type: "button", class: "btn fill-notes-button" }, t("✏️ Metti tutte le note"));
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await loadHeavy();
        const marks = { xMarks: state.xMarks, reservations: state.reservations, roomReservations: state.roomReservations };
        const domains = puzzle.characters
          .filter(({ id }) => !state.placements.has(id))
          .map(({ id }) => ({ characterId: id, cells: H.resolveCharacterHoverDomain(puzzle, id, state.placements, marks) }));
        let people = 0;
        applyBoardChange(() => {
          const result = fillNotes(state, domains);
          people = result.people;
          return result;
        });
        showNotice(
          people === 0
            ? t("Nessuna nota da aggiungere: chi non è piazzato ne ha già")
            : t("Note messe per {count} persone (annulla per toglierle)", { count: people })
        );
      } catch (err) {
        showNotice(t("Non sono riuscito a mettere le note: {message}", { message: err.message }));
      } finally {
        button.disabled = false;
      }
    });
    cluesEl.before(button);
  }

  // The button of the case's own glossary, above the clue cards.
  function addGlossaryButton() {
    if (cluesEl.previousElementSibling?.classList.contains("case-glossary-button")) return;
    const open = () => import("./caseGlossary.js").then((m) => m.openCaseGlossary(puzzle));
    cluesEl.before(el("button", { type: "button", class: "btn case-glossary-button", onClick: open }, t("📖 Glossario di questo caso")));
  }

  // The solution told step by step, for the cases that carry it (not in the daily challenge).
  function addWalkthroughButton() {
    if (challenge || !walkthroughSteps(puzzle) || cluesEl.parentElement?.querySelector(".walkthrough-button")) return;
    const open = () => import("./walkthroughView.js").then((m) => m.openWalkthrough(puzzle));
    cluesEl.before(el("button", { type: "button", class: "btn walkthrough-button", onClick: open }, t("🧩 Soluzione del libro")));
  }

  function renderBriefing() {
    clear(briefingEl);
    const roleLines = rolesSummary(puzzle);
    briefingEl.classList.toggle("hidden", !puzzle.briefing && roleLines.length === 0);
    if (puzzle.briefing || roleLines.length > 0) briefingEl.appendChild(el("h3", { "aria-level": "2" }, t("Il caso")));
    if (puzzle.briefing) briefingEl.appendChild(el("p", {}, puzzle.briefing));
    if (roleLines.length > 0) briefingEl.appendChild(el("p", { class: "role-summary" }, roleLines.join(" ")));
  }

  function wireControls() {
    undoBtn.addEventListener("click", () => applyBoardChange(() => undo(state)));
    attachHoldToConfirm(clearBtn, 700, () => {
      applyBoardChange(() => clearAll(state));
      clear(resultEl);
    });
    hintBtn.addEventListener("click", onHint);
    submitBtn.addEventListener("click", onSubmit);
    document.addEventListener("keydown", onShortcut);
  }

  // Keyboard shortcuts: 1-9 and 0 pick a character (the 1st to the 10th), [ ] (or
  // , .) the previous/next one, X = cross, E = eraser, U (or Ctrl/Cmd+Z) = undo,
  // H = hint, Esc = lights out. Ignored while typing in a form control or with a modifier held (so
  // browser shortcuts keep working; AltGr, which some keyboards need for [ and ],
  // is not a modifier here).
  function onShortcut(e) {
    const target = e.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    const altGr = typeof e.getModifierState === "function" && e.getModifierState("AltGraph");
    if (e.altKey && !altGr) return;
    const key = e.key.toLowerCase();
    if (key === "escape") {
      // Esc puts the lights out: the cells of the selected person and of a pinned clue (the person stays selected for notes)
      if (spotlightOff && !pinnedClueId) return;
      spotlightOff = true;
      pinnedClueId = null;
      clearHover();
      renderBoardAndClues();
      announce(t("Caselle illuminate spente"));
      return;
    }
    if (!altGr && (e.ctrlKey || e.metaKey) && key === "z") {
      e.preventDefault();
      undoBtn.click();
      return;
    }
    if (!altGr && (e.ctrlKey || e.metaKey)) return;
    const index = characterIndexForKey(key);
    const step = stepForKey(key);
    if (index !== null) {
      const character = puzzle.characters[index];
      if (character) {
        e.preventDefault();
        selectTool({ kind: "character", id: character.id });
      }
    } else if (step !== 0) {
      const selected = state.selectedTool?.kind === "character" ? state.selectedTool.id : null;
      const character = steppedCharacter(puzzle.characters, selected, step);
      if (character) {
        e.preventDefault();
        selectTool({ kind: "character", id: character.id });
      }
    } else if (key === "p" && state.selectedTool?.kind === "character") {
      setPenMode(state.penMode === "place" ? "note" : "place");
    } else if (key === "r" && state.selectedTool?.kind === "character") {
      setPenMode(state.penMode === "reserve" ? "note" : "reserve");
    } else if (key === "x") {
      selectTool({ kind: "x" });
    } else if (key === "e") {
      selectTool({ kind: "erase" });
    } else if (key === "u") {
      undoBtn.click();
    } else if (key === "h" && !hintBtn.disabled) {
      hintBtn.click();
    }
  }

  // Full initial setup — render, briefing, timer, and every control's event
  // listener. Call once, after `puzzle`/`state` are both ready; there's no
  // teardown/re-init support since both callers are full-page-navigation apps
  // where this only ever runs once per page load.
  function start() {
    if (challenge?.noHints) {
      hintBtn.disabled = true;
      hintBtn.title = t("Nella sfida del giorno i suggerimenti non ci sono");
    }
    // Regions a screen-reader user can jump to, and the keyboard help the board points at.
    hintPanel.setAttribute("role", "region");
    hintPanel.setAttribute("aria-label", t("Suggerimento"));
    resultEl.setAttribute("role", "region");
    resultEl.setAttribute("aria-label", t("Esito"));
    boardEl.setAttribute("aria-label", t("Griglia di gioco"));
    if (!document.getElementById("board-help")) {
      const help = el(
        "p",
        { id: "board-help", class: "visually-hidden" },
        t(
          "Frecce per muoversi tra le caselle, Invio per segnare una nota, Maiusc+Invio per piazzare il personaggio selezionato. Tasti 1-9 e 0 scelgono un personaggio, X segna una X, E gomma, U annulla, H suggerimento. Sull'etichetta di una riga o colonna Invio segna una nota, Maiusc+Invio la riserva al personaggio selezionato; R alterna la modalità Riserva."
        )
      );
      boardEl.parentNode.insertBefore(help, boardEl);
    }
    boardEl.setAttribute("aria-describedby", "board-help");
    renderToolbar();
    renderBoardAndClues();
    renderBriefing();
    addGlossaryButton();
    addWalkthroughButton();
    addSummaryButton();
    addFillNotesButton();
    wireAidsToggle();
    document.addEventListener(AIDS_CHANGED, () => applyAids());
    applyAids({ redraw: false });
    clear(resultEl);
    startTimer();
    wireControls();
    // leaving the page (or the tab) saves the time so far
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden" && !solved) persistProgress();
    });
    solveHistory.recordStart({ key: achievementKey, title: puzzle.title });
    onStart?.();
    // the rest of the code (hints, solver, win panel) comes in the idle time after the first paint; then what a selected character or
    // a pinned clue points at is drawn, if the player already chose one
    const idle = typeof requestIdleCallback === "function" ? requestIdleCallback : (fn) => setTimeout(fn, 200);
    idle(() =>
      loadHeavy().then(
        () => renderBoardAndClues(),
        () => {}
      )
    );
  }

  return { start };
}

// The «Stanze» panel beside the board: for each room who has to do with it, the free cells, how many men and women, and the
// group it is reserved for. A room is used like the label of a row: a tap notes it for the selected character, a long press
// (or a tap in «Riserva» mode) reserves it; with nobody selected a tap shows the room on the map.
import { el, clear, keepFocus } from "../util/dom.js";
import { zoneDisplayName } from "../model/placeNames.js";
import { roomCells, roomSummaries } from "./board.js";
import { makeMark } from "./boardView.js";
import { t } from "../i18n/i18n.js";

const HOLD_MS = 500; // as on the board
const SLIP = 10; // px: a finger that moves more than this is scrolling

// Men and women of a room: for sure (there, or with all their notes in it) and, besides, possibly.
export function genderCounts(characters, people) {
  const byId = new Map(characters.map((c) => [c.id, c]));
  const counts = { male: { certain: 0, possible: 0 }, female: { certain: 0, possible: 0 } };
  for (const { characterId, status } of people) {
    const tally = counts[byId.get(characterId)?.gender];
    if (tally) tally[status === "possible" ? "possible" : "certain"]++;
  }
  return counts;
}

const counted = (symbol, { certain, possible }) => `${symbol} ${certain}${possible ? ` (+${possible})` : ""}`;

function wirePress(node, onTap, onHold) {
  let timer = null;
  let held = false;
  let from = null;
  const cancel = () => clearTimeout(timer);
  node.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    held = false;
    from = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      held = true;
      onHold();
    }, HOLD_MS);
  });
  node.addEventListener("pointermove", (e) => {
    if (from && Math.hypot(e.clientX - from.x, e.clientY - from.y) > SLIP) cancel();
  });
  for (const type of ["pointerup", "pointerleave", "pointercancel"]) node.addEventListener(type, cancel);
  node.addEventListener("contextmenu", (e) => e.preventDefault());
  node.addEventListener("click", () => {
    if (!held) onTap();
    held = false;
  });
  node.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    e.stopPropagation(); // the page's own keys act on the board
    (e.shiftKey ? onHold : onTap)();
  });
}

// `handlers`: { tap(zoneId), hold(zoneId) }. `shown`: the room lit on the map, if any.
export function renderRoomPanel(container, puzzle, state, handlers, shown = null) {
  const visible = state.showLineSummary !== false;
  const rooms = puzzle.grid.zones.filter((zone) => roomCells(puzzle.grid, zone.id).length > 0);
  container.classList.toggle("hidden", !visible || rooms.length === 0);
  if (!visible || rooms.length === 0) {
    container.__roomsSignature = null;
    return;
  }
  const summaries = roomSummaries(state, puzzle.grid, state.countedCells);
  const selected = state.selectedTool?.kind === "character" ? state.selectedTool.id : null;
  const data = rooms.map((zone) => {
    const { free, people } = summaries.get(zone.id);
    const members = state.roomReservations.get(zone.id)?.members ?? new Set();
    const order = new Map(people.map((p) => [p.characterId, p]));
    return {
      id: zone.id,
      name: zoneDisplayName(zone),
      color: zone.color,
      free,
      shown: shown === zone.id,
      members: puzzle.characters.filter((c) => members.has(c.id)).map((c) => c.id),
      people: puzzle.characters.filter((c) => order.has(c.id)).map((c) => order.get(c.id)),
    };
  });
  const signature = JSON.stringify([puzzle.id, selected, data]);
  if (container.__roomsSignature === signature && container.isConnected) return;
  container.__roomsSignature = signature;
  container.__roomsHandlers = handlers;
  keepFocus(container, ".room-row", () => build(container, puzzle, data, selected));
}

function build(container, puzzle, data, selected) {
  clear(container);
  container.appendChild(el("h3", { "aria-level": "2" }, t("Stanze")));
  const byId = new Map(puzzle.characters.map((c) => [c.id, c]));
  for (const room of data) {
    const { male, female } = genderCounts(puzzle.characters, room.people);
    const names = (ids) => ids.map((id) => byId.get(id).name).join(", ");
    const said = [
      room.name,
      t("caselle libere: {count}", { count: room.free }),
      t("uomini: {certain} di certo, {possible} possibili", male),
      t("donne: {certain} di certo, {possible} possibili", female),
    ];
    if (room.members.length) said.push(t("riservata a {name}", { name: names(room.members) }));
    if (room.people.length) said.push(names(room.people.map((p) => p.characterId)));

    const group = room.members.length
      ? el("span", { class: "room-group line-notes", title: t("Riservata a {name}", { name: names(room.members) }) }, [
          el("span", { class: "room-lock" }, "🔒"),
          ...room.members.map((id) => makeMark(byId.get(id), selected)),
        ])
      : null;
    const people = room.people.map(({ characterId, status, manual }) => {
      const mark = makeMark(byId.get(characterId), selected);
      if (status === "placed") mark.classList.add("placed");
      else mark.classList.add("auto", status);
      if (manual) mark.classList.add("manual");
      return mark;
    });
    const swatch = el("span", { class: "room-swatch" });
    swatch.style.background = room.color;

    const row = el(
      "div",
      {
        class: "room-row" + (room.shown ? " shown" : "") + (room.members.length ? " reserved" : ""),
        role: "button",
        tabindex: "0",
      },
      [
        el("span", { class: "room-head" }, [
          swatch,
          el("strong", {}, room.name),
          // the numbers and symbols below are said in words here
          el("span", { class: "visually-hidden" }, `, ${said.slice(1).join(", ")}. `),
          el(
            "span",
            { class: "line-free" + (room.free === 0 ? " none" : ""), title: t("Caselle libere: {count}", { count: room.free }) },
            String(room.free)
          ),
          el("span", { class: "room-genders" }, `${counted("♂", male)} · ${counted("♀", female)}`),
        ]),
        group,
        people.length ? el("span", { class: "room-people line-notes" }, people) : null,
      ]
    );
    wirePress(
      row,
      () => container.__roomsHandlers.tap(room.id),
      () => container.__roomsHandlers.hold(room.id)
    );
    container.appendChild(row);
  }
}

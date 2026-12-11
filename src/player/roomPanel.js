// The «Stanze» panel beside the board: for each room who has to do with it, the free cells, how many men and women, and the
// group it is reserved for. A room is used like the label of a row: a tap notes it for the selected character, a long press
// (or a tap in «Riserva» mode) reserves it; with nobody selected a tap shows the room on the map.
import { el, clear, keepFocus } from "../util/dom.js";
import { zoneDisplayName } from "../model/placeNames.js";
import { roomCells, roomSummaries } from "./board.js";
import { characterIcon } from "../model/icons.js";
import { characterColor } from "../model/puzzle.js";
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

// One person of a room: portrait and name. The border says how sure it is, and so do the words for the screen reader.
function face(character, { status, manual }, selected) {
  const portrait = el("span", { class: "room-portrait", "aria-hidden": "true" });
  portrait.innerHTML = characterIcon(character.isVictim ? "victim" : character.iconId).icon;
  const said = status === "placed" ? t("piazzato") : status === "certain" ? t("di sicuro") : t("forse");
  const node = el("span", { class: `room-face ${status}`, title: `${character.name}: ${said}` }, [
    portrait,
    el("span", { class: "room-nick" }, character.name),
    el("span", { class: "visually-hidden" }, `, ${said}. `),
  ]);
  node.style.setProperty("--mark-color", character.isVictim ? "var(--danger)" : characterColor(character));
  if (manual) node.classList.add("manual");
  if (character.id === selected) node.classList.add("selected");
  return node;
}

// «Uomini 1–3»: from those who are there for sure to all those who may be, then their portraits.
function genderLine(label, symbol, people, byId, selected) {
  const certain = people.filter((p) => p.status !== "possible").length;
  const count = certain === people.length ? String(certain) : `${certain}–${people.length}`;
  const order = [...people].sort((a, b) => (a.status === "possible") - (b.status === "possible"));
  return el("span", { class: "room-line" + (people.length ? "" : " none") }, [
    el("span", { class: "room-kind" }, [el("span", { "aria-hidden": "true" }, `${symbol} `), label]),
    el("b", { class: "room-count" }, count),
    el(
      "span",
      { class: "room-faces" },
      order.map((p) => face(byId.get(p.characterId), p, selected))
    ),
  ]);
}

function build(container, puzzle, data, selected) {
  clear(container);
  container.appendChild(el("h3", { "aria-level": "2" }, t("Stanze")));
  container.appendChild(el("p", { class: "room-key muted" }, t("Cerchio pieno: di sicuro. Tratteggiato: forse.")));
  const byId = new Map(puzzle.characters.map((c) => [c.id, c]));
  for (const room of data) {
    const names = room.members.map((id) => byId.get(id).name).join(", ");
    const of = (gender) => room.people.filter((p) => (byId.get(p.characterId).gender ?? "") === gender);
    const lines = room.people.length
      ? [
          genderLine(t("Uomini"), "♂", of("male"), byId, selected),
          genderLine(t("Donne"), "♀", of("female"), byId, selected),
          of("").length ? genderLine(t("Altri"), "•", of(""), byId, selected) : null,
        ]
      : [el("span", { class: "room-empty muted" }, t("Nessuna nota qui"))];

    const row = el(
      "div",
      {
        class: "room-row" + (room.shown ? " shown" : "") + (room.members.length ? " reserved" : ""),
        role: "button",
        tabindex: "0",
      },
      [
        el("span", { class: "room-head" }, [
          el("strong", {}, room.name),
          el(
            "span",
            { class: "room-free" + (room.free === 0 ? " none" : "") },
            room.free === 1 ? t("1 libera") : t("{count} libere", { count: room.free })
          ),
        ]),
        ...lines,
        room.members.length ? el("span", { class: "room-group" }, `🔒 ${t("Riservata a {name}", { name: names })}`) : null,
      ]
    );
    row.style.setProperty("--room-color", room.color);
    wirePress(
      row,
      () => container.__roomsHandlers.tap(room.id),
      () => container.__roomsHandlers.hold(room.id)
    );
    container.appendChild(row);
  }
}

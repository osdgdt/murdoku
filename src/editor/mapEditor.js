import { roomColor } from "../skin/paper/rooms.js";
import { ROOM_PALETTE } from "../model/roomColors.js";
import { el, clear } from "../util/dom.js";
import { renderBoard } from "../util/boardRender.js";
import {
  addZone,
  removeZone,
  renameZone,
  setZoneColor,
  MAX_ZONE_NAME,
  paintCellZone,
  placeObject,
  removeObject,
  resizeGrid,
  setBlocked,
  setSeal,
  sealOf,
  edgeObjectsAt,
  edgeObjectOnSide,
  misplacedEdgeObjects,
} from "../model/grid.js";
import { OBJECT_TYPES, EDGE_SIDES, isEdgeObjectType, sideLabel } from "../model/icons.js";
import { ZONE_TEXTURES, floorStyle } from "../model/textures.js";
import { t } from "../i18n/i18n.js";
import { sealIcon } from "../skin/paper/seals.js";
import { renderRolePanel } from "./roleEditor.js";
import { renderTerrainPanel } from "./terrainEditor.js";
import { renderPlaceNamePanel } from "./placeNameEditor.js";
import { renderSectorPanel } from "./sectorEditor.js";
import { setRoleCell, roleCellOf } from "../model/roles.js";
import { hasFloors } from "../model/sectors.js";
import { placeElevator, placeStairs } from "../model/floors.js";
import { placeCar } from "../model/cars.js";

const ZONE_COLORS = ["#f4c2c2", "#c2e0f4", "#c9f4c2", "#f4ecc2", "#e0c2f4", "#f4d3c2", "#c2f4e8", "#e8e8e8"];

// Side of the cell the next door/window goes on — picked explicitly in the panel.
let edgeSide = "N";
// Why the last door/window could not be placed (shown under the palette until the next try).
let edgeNotice = "";
// Stairs take two clicks (where they start, where they come out): the first cell, while the second is awaited.
let stairsFrom = null;
let carFrom = null;
let tool = null; // { kind: 'zone', zoneId } | { kind: 'object', typeId } | { kind: 'block' } | { kind: 'seal', seal } | { kind: 'roleCell', roleId } | { kind: 'erase' }

// Enter/Space equivalent of a click, for custom (non-<button>) widgets like
// the zone swatches and object-palette items below — they're plain <div>s so
// they need tabindex/role wired alongside this to actually be reachable.
function onActivateKey(onActivate) {
  return (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onActivate();
    }
  };
}

// Which side (N/E/S/W) of a cell a click landed closest to — how an author
// picks the side of a door/window: click near the edge it should sit on.
// Falls back to "N" when there's no usable event (e.g. keyboard activation).
function nearestSide(e) {
  const node = e && e.currentTarget;
  if (!node || typeof e.clientX !== "number") return "N";
  const rect = node.getBoundingClientRect();
  const dx = (e.clientX - rect.left) / rect.width - 0.5;
  const dy = (e.clientY - rect.top) / rect.height - 0.5;
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "E" : "W";
  return dy > 0 ? "S" : "N";
}

// Erase under the pointer: the door/window on the nearest side if there is one
// (it may be stored under the neighbouring cell: it is the same piece of wall),
// else the whole-cell object, else any door/window left on the cell. Returns
// whether it removed something.
function eraseObjectAt(grid, row, col, side) {
  const cell = grid.cells[row][col];
  const onSide = edgeObjectOnSide(grid, row, col, side);
  if (onSide) {
    removeObject(grid, onSide.id);
    return true;
  }
  if (cell.objectId) {
    removeObject(grid, cell.objectId);
    return true;
  }
  const edges = edgeObjectsAt(grid, row, col);
  if (edges.length) {
    removeObject(grid, edges[0].id);
    return true;
  }
  return false;
}

// The eraser (and the right click): first what stands on the cell (an object, a
// door or a window), and only a cell with nothing on it loses its room: erasing a
// chair must not also wipe the room under it.
function eraseCell(grid, row, col, side) {
  if (eraseObjectAt(grid, row, col, side)) return;
  if (sealOf(grid, row, col)) {
    setSeal(grid, row, col, null);
    return;
  }
  if (roleCellOf(grid, row, col)) {
    setRoleCell(grid, row, col, null);
    return;
  }
  grid.cells[row][col].zoneId = null;
}

export function renderMapEditor(panelEl, boardEl, puzzle, onChange) {
  clear(panelEl);

  panelEl.appendChild(el("h3", { "aria-level": "2" }, t("Mappa")));

  // Grid size controls
  const rowsInput = el("input", {
    type: "number",
    "aria-label": t("Righe"),
    min: "3",
    max: "16",
    value: String(puzzle.grid.size.rows),
    style: "width:4em",
  });
  const colsInput = el("input", {
    type: "number",
    "aria-label": t("Colonne"),
    min: "3",
    max: "16",
    value: String(puzzle.grid.size.cols),
    style: "width:4em",
  });
  const applySize = el(
    "button",
    {
      onClick: () => {
        const rows = Math.max(3, Math.min(16, parseInt(rowsInput.value, 10) || 6));
        const cols = Math.max(3, Math.min(16, parseInt(colsInput.value, 10) || 6));
        puzzle.grid = resizeGrid(puzzle.grid, rows, cols);
        onChange();
      },
    },
    t("Applica")
  );
  panelEl.appendChild(
    el("div", { class: "field-row" }, [el("label", {}, t("Righe")), rowsInput, el("label", {}, t("Colonne")), colsInput, applySize])
  );

  // Several maps in one (the train: wagons side by side; the skyscraper: floors stacked).
  renderSectorPanel(panelEl, puzzle, { onChange });

  // Zones
  panelEl.appendChild(el("h3", { "aria-level": "2" }, t("Stanze / Zone")));
  const zoneNameInput = el("input", { type: "text", placeholder: t("Nome stanza"), maxlength: String(MAX_ZONE_NAME) });
  const addZoneBtn = el(
    "button",
    {
      onClick: () => {
        const name = zoneNameInput.value.trim() || t("Stanza {v}", { v: puzzle.grid.zones.length + 1 });
        const color = ZONE_COLORS[puzzle.grid.zones.length % ZONE_COLORS.length];
        const zone = addZone(puzzle.grid, name, color);
        tool = { kind: "zone", zoneId: zone.id };
        edgeNotice = "";
        zoneNameInput.value = "";
        onChange();
      },
    },
    t("+ Aggiungi stanza")
  );
  panelEl.appendChild(el("div", { class: "field-row" }, [zoneNameInput, addZoneBtn]));

  const zoneList = el("div", { class: "zone-swatch-list" });
  for (const zone of puzzle.grid.zones) {
    const selectZone = () => {
      tool = { kind: "zone", zoneId: zone.id };
      edgeNotice = "";
      onChange();
    };
    const swatch = el("div", {
      class: "swatch" + (tool?.kind === "zone" && tool.zoneId === zone.id ? " selected" : ""),
      style: `background:${roomColor(zone.color)}`,
      title: zone.name + t(" (click per dipingere, doppio click per rimuovere)"),
      tabindex: "0",
      role: "button",
      "aria-label": t("Stanza {name}: seleziona per dipingere", { name: zone.name }),
      onClick: selectZone,
      onKeydown: onActivateKey(selectZone),
      onDblclick: () => {
        removeZone(puzzle.grid, zone.id);
        if (tool?.zoneId === zone.id) tool = null;
        onChange();
      },
    });
    // Floor picker: a collapsed <details> showing the current floor as a
    // miniature, opening into a grid of miniatures (picking one re-renders the
    // panel, which closes it again). Miniatures carry the zone tint too, so
    // they preview what the room will actually look like.
    const currentId = zone.textureId || "hatch";
    const chipStyle = (id) => {
      const { image, size } = floorStyle(id, roomColor(zone.color));
      return `background-color:${roomColor(zone.color)};background-image:${image};background-size:${size}`;
    };
    const floorPicker = el(
      "div",
      { class: "floor-picker" },
      Object.entries(ZONE_TEXTURES).map(([id, def]) =>
        el("button", {
          class: "floor-chip" + (id === currentId ? " selected" : ""),
          type: "button",
          title: def.label,
          "aria-label": t("Pavimento: {label}", { label: def.label }),
          style: chipStyle(id),
          onClick: () => {
            zone.textureId = id;
            onChange();
          },
        })
      )
    );
    const textureSelect = el("details", { class: "floor-details" }, [
      el("summary", { title: t("Pavimento: {label}", { label: ZONE_TEXTURES[currentId]?.label || ZONE_TEXTURES.hatch.label }) }, [
        el("span", { class: "floor-chip current", style: chipStyle(currentId) }),
      ]),
      floorPicker,
    ]);
    zoneList.appendChild(el("div", { class: "zone-swatch-item" }, [swatch, textureSelect]));
  }
  panelEl.appendChild(zoneList);

  // The room being painted can be renamed here. Committed on Enter / when the field
  // loses focus (not on every keystroke: each change re-draws this panel and one undo
  // step per letter would be useless). A blank name is refused and the old one comes back.
  const selectedZone = tool?.kind === "zone" ? puzzle.grid.zones.find((z) => z.id === tool.zoneId) : null;
  if (selectedZone) {
    const renameInput = el("input", { id: "zone-rename-input", type: "text", maxlength: String(MAX_ZONE_NAME) });
    renameInput.value = selectedZone.name;
    const commitRename = () => {
      if (renameInput.value.trim() === selectedZone.name) return;
      if (renameZone(puzzle.grid, selectedZone.id, renameInput.value)) onChange();
      else renameInput.value = selectedZone.name;
    };
    renameInput.addEventListener("change", commitRename);
    renameInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        renameInput.blur();
      }
    });
    panelEl.appendChild(el("div", { class: "field-row" }, [el("label", { for: "zone-rename-input" }, t("Rinomina stanza")), renameInput]));

    // Colour of the room: a palette of named chips and a free colour picker. The chips are
    // drawn with the colour the board really shows (roomColor), so what you pick is what you see;
    // the legend, the room list and the board all read zone.color and follow on the next draw.
    const currentColor = String(selectedZone.color || "").toLowerCase();
    const pickColor = (color) => {
      if (color !== currentColor && setZoneColor(puzzle.grid, selectedZone.id, color)) onChange();
    };
    const chips = ROOM_PALETTE.map(({ color, name }) =>
      el("button", {
        type: "button",
        class: "room-color-chip" + (color === currentColor ? " selected" : ""),
        style: `background:${roomColor(color)}`,
        title: name,
        "aria-label": t("Colore stanza: {name}", { name }),
        "aria-pressed": String(color === currentColor),
        onClick: () => pickColor(color),
      })
    );
    const customInput = el("input", { id: "zone-color-input", type: "color" });
    customInput.value = roomColor(selectedZone.color);
    customInput.addEventListener("change", () => pickColor(customInput.value.toLowerCase()));
    panelEl.appendChild(
      el("div", { class: "room-color-row", role: "group", "aria-label": t("Colore della stanza") }, [
        el("span", { class: "room-color-title" }, t("Colore")),
        el("div", { class: "room-color-palette" }, chips),
        el("label", { class: "room-color-custom", for: "zone-color-input" }, [t("Personalizzato"), customInput]),
      ])
    );
  }

  panelEl.appendChild(
    el(
      "p",
      { class: "muted" },
      t(
        "Seleziona una stanza e clicca sulle celle per dipingerle; sotto trovi il suo nome e il suo colore, che puoi cambiare (la legenda si aggiorna da sola). Doppio click su uno swatch per eliminare la stanza."
      )
    )
  );

  // Objects
  panelEl.appendChild(el("h3", { "aria-level": "2" }, t("Oggetti / Mobili")));
  // The classic furniture first, then a group of medieval / dark-fantasy props.
  for (const group of ["classic", "medieval", "nature", "sea", "vehicles", "building"]) {
    if (group === "building" && !hasFloors(puzzle.grid)) continue; // the lift and the stairs only make sense between floors
    if (group === "medieval") panelEl.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, t("Medioevo e fantasy")));
    if (group === "nature") panelEl.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, t("Animali e natura")));
    if (group === "sea") panelEl.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, t("Mare e isole")));
    if (group === "vehicles") panelEl.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, t("Veicoli")));
    if (group === "building") panelEl.appendChild(el("h4", { class: "palette-group", "aria-level": "3" }, t("Scale e ascensore")));
    const objectPalette = el("div", { class: "object-palette" });
    for (const [typeId, def] of Object.entries(OBJECT_TYPES)) {
      if ((def.group || "classic") !== group || def.hidden) continue;
      const selectObject = () => {
        tool = { kind: "object", typeId };
        stairsFrom = null;
        carFrom = null;
        edgeNotice =
          typeId === "stairs"
            ? t("Scale: clicca la casella di partenza, poi quella d'arrivo nel piano sopra o sotto.")
            : typeId === "car_front"
              ? t("Auto: clicca la casella della parte anteriore, poi quella vicina della parte posteriore.")
              : "";
        onChange();
      };
      const item = el("div", {
        class: "palette-item" + (tool?.kind === "object" && tool.typeId === typeId ? " selected" : ""),
        title: def.paletteLabel || def.label,
        tabindex: "0",
        role: "button",
        "aria-label": t("Oggetto: {label}", { label: def.paletteLabel || def.label }),
        onClick: selectObject,
        onKeydown: onActivateKey(selectObject),
      });
      item.innerHTML = def.icon;
      objectPalette.appendChild(item);
    }
    panelEl.appendChild(objectPalette);
  }
  // Doors and windows are a piece of WALL, shared by the two cells it lies
  // between: the author picks here which side of the clicked cell it goes on.
  if (tool?.kind === "object" && isEdgeObjectType(tool.typeId)) {
    panelEl.appendChild(
      el("div", { class: "field-row side-picker", role: "group", "aria-label": t("Lato della cella") }, [
        el("label", {}, t("Lato")),
        ...EDGE_SIDES.map((side) =>
          el(
            "button",
            {
              type: "button",
              class: "side-btn" + (side === edgeSide ? " selected" : ""),
              "aria-pressed": String(side === edgeSide),
              onClick: () => {
                edgeSide = side;
                onChange();
              },
            },
            sideLabel(side)
          )
        ),
      ])
    );
  }
  panelEl.appendChild(
    el(
      "p",
      { class: "muted" },
      t(
        "Porte e finestre sono un pezzo di muro, condiviso dalle due caselle ai suoi lati: scegli qui sopra da quale lato della casella cliccata va messo. Si possono mettere solo su un muro (tra due stanze, tra una stanza e l'esterno, o sul bordo della mappa), e le persone possono stare in entrambe le caselle. Con la gomma o il tasto destro si toglie quella più vicina al click."
      )
    )
  );
  if (edgeNotice) panelEl.appendChild(el("p", { class: "violation", role: "alert" }, edgeNotice));
  const misplaced = misplacedEdgeObjects(puzzle.grid).length;
  if (misplaced > 0) {
    panelEl.appendChild(
      el(
        "p",
        { class: "violation" },
        misplaced === 1
          ? t("⚠ Una porta o finestra non è più su un muro (le stanze sono cambiate): spostala o cancellala.")
          : t("⚠ {n} porte o finestre non sono più su un muro (le stanze sono cambiate): spostale o cancellale.", { n: misplaced })
      )
    );
  }

  // Shape tool
  panelEl.appendChild(el("h3", { "aria-level": "2" }, t("Forma della mappa")));
  const blockBtn = el(
    "button",
    {
      onClick: () => {
        tool = { kind: "block" };
        edgeNotice = "";
        onChange();
      },
    },
    tool?.kind === "block" ? t("🚫 Blocca/sblocca cella (attivo)") : t("🚫 Blocca/sblocca cella")
  );
  panelEl.appendChild(el("div", { class: "field-row" }, [blockBtn]));
  panelEl.appendChild(
    el(
      "p",
      { class: "muted" },
      t("Clicca sulle celle per escluderle dalla mappa (es. per creare forme a L o irregolari). Clicca di nuovo per riattivarle.")
    )
  );

  // Seals (Egypt / Rome): the author marks the cells; Anubis wants whoever stands there alone in the room, Ra wants company.
  panelEl.appendChild(el("h3", { "aria-level": "2" }, t("Sigilli")));
  const sealRow = el("div", { class: "field-row" });
  for (const [seal, label] of [
    ["anubis", t("Sigillo di Anubi")],
    ["ra", t("Sigillo di Ra")],
  ]) {
    const active = tool?.kind === "seal" && tool.seal === seal;
    const iconNode = el("span", { class: "seal-tool-icon", "aria-hidden": "true" });
    iconNode.innerHTML = sealIcon(seal);
    const btn = el(
      "button",
      {
        class: "seal-tool",
        "aria-pressed": active ? "true" : "false",
        onClick: () => {
          tool = { kind: "seal", seal };
          edgeNotice = "";
          onChange();
        },
      },
      [iconNode, active ? t("{label} (attivo)", { label }) : label]
    );
    sealRow.appendChild(btn);
  }
  panelEl.appendChild(sealRow);
  panelEl.appendChild(
    el(
      "p",
      { class: "muted" },
      t(
        "Chi sta sul sigillo di Anubi deve essere solo nella sua stanza; chi sta sul sigillo di Ra non può esserlo. Clicca su una cella per metterlo o toglierlo."
      )
    )
  );

  // Hidden roles: the roles themselves, the noble areas and the cells reserved to a role.
  renderRolePanel(panelEl, puzzle, {
    tool,
    selectTool: (next) => {
      tool = next;
      edgeNotice = "";
      onChange();
    },
    onChange,
  });

  // Sea and land (Pirates): what each room is.
  renderTerrainPanel(panelEl, puzzle, { onChange });

  // Places whose name is to be deduced («???»).
  renderPlaceNamePanel(panelEl, puzzle, { onChange });

  const eraseBtn = el(
    "button",
    {
      onClick: () => {
        tool = { kind: "erase" };
        edgeNotice = "";
        onChange();
      },
    },
    tool?.kind === "erase" ? t("Gomma (attiva)") : t("Gomma")
  );
  panelEl.appendChild(el("div", { class: "field-row" }, [eraseBtn]));

  renderBoard(boardEl, puzzle.grid, {
    roles: puzzle.roles,
    onCellClick: (row, col, e) => {
      if (!tool) return;
      const cell = puzzle.grid.cells[row][col];
      if (tool.kind === "block") {
        setBlocked(puzzle.grid, row, col, !cell.blocked);
      } else if (cell.blocked) {
        // ignore paint/object/erase attempts on blocked cells
      } else if (tool.kind === "zone") {
        paintCellZone(puzzle.grid, row, col, tool.zoneId);
      } else if (tool.kind === "object" && tool.typeId === "elevator") {
        const result = placeElevator(puzzle.grid, row, col);
        edgeNotice = result.ok ? "" : result.message;
      } else if (tool.kind === "object" && tool.typeId === "car_front") {
        if (!carFrom) {
          carFrom = { row, col };
          edgeNotice = t("Auto: ora clicca la casella vicina della parte posteriore.");
        } else {
          const result = placeCar(puzzle.grid, carFrom, { row, col });
          carFrom = null;
          edgeNotice = result.ok
            ? t("Auto: clicca la casella della parte anteriore, poi quella vicina della parte posteriore.")
            : result.message;
        }
      } else if (tool.kind === "object" && tool.typeId === "stairs") {
        if (!stairsFrom) {
          stairsFrom = { row, col };
          edgeNotice = t("Scale: ora clicca la casella d'arrivo, nel piano sopra o sotto.");
        } else {
          const result = placeStairs(puzzle.grid, stairsFrom, { row, col });
          stairsFrom = null;
          edgeNotice = result.ok ? t("Scale: clicca la casella di partenza, poi quella d'arrivo nel piano sopra o sotto.") : result.message;
        }
      } else if (tool.kind === "object") {
        const placed = placeObject(puzzle.grid, tool.typeId, row, col, isEdgeObjectType(tool.typeId) ? edgeSide : undefined);
        edgeNotice =
          placed || !isEdgeObjectType(tool.typeId)
            ? ""
            : t("Qui non c'è un muro: porte e finestre vanno tra due stanze, tra una stanza e l'esterno, o sul bordo della mappa.");
      } else if (tool.kind === "seal") {
        const same = sealOf(puzzle.grid, row, col) === tool.seal;
        edgeNotice =
          setSeal(puzzle.grid, row, col, same ? null : tool.seal) || same
            ? ""
            : t("Un sigillo va su una casella dove una persona può stare: non su un mobile alto.");
      } else if (tool.kind === "roleCell") {
        const same = roleCellOf(puzzle.grid, row, col) === tool.roleId;
        edgeNotice =
          setRoleCell(puzzle.grid, row, col, same ? null : tool.roleId) || same
            ? ""
            : t("Una casella riservata va dove una persona può stare: non su un mobile alto.");
      } else if (tool.kind === "erase") {
        eraseCell(puzzle.grid, row, col, nearestSide(e));
      }
      onChange();
    },
    onCellRightClick: (row, col, e) => {
      const cell = puzzle.grid.cells[row][col];
      if (cell.blocked) setBlocked(puzzle.grid, row, col, false);
      else eraseCell(puzzle.grid, row, col, nearestSide(e));
      onChange();
    },
  });
}

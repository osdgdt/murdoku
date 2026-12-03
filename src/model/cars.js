import { t } from "../i18n/i18n.js";
import { makeId } from "../util/id.js";
import { cellAt, isUsable, clearCellObjects } from "./grid.js";
import { floorOf } from "./sectors.js";
import { carPartOf } from "./icons.js";

// The car (`car_front` + `car_back`): ONE thing on TWO neighbouring cells of the same room, a front half and a back half that
// share a `carId`. Each half is a real object a person can stand on, so a clue can point at the front, at the back or at the
// car as a whole (both halves); the halves are placed, drawn and erased together.
export const carIdOf = (obj) => (carPartOf(obj?.typeId) ? (obj.carId ?? null) : null);

// The other half of a car (null when the object is not a half of a car or lost its partner).
export function carPartner(grid, obj) {
  const id = carIdOf(obj);
  return id ? (grid.objects.find((o) => o.id !== obj.id && o.carId === id) ?? null) : null;
}

// Which way the car faces, from the back half to the front half: "north" | "east" | "south" | "west" (null without a partner).
export function carFacing(grid, obj) {
  const part = carPartOf(obj?.typeId);
  const other = carPartner(grid, obj);
  if (!part || !other) return null;
  const front = part === "front" ? obj : other;
  const back = part === "front" ? other : obj;
  const dr = front.row - back.row;
  const dc = front.col - back.col;
  if (dr === -1 && dc === 0) return "north";
  if (dr === 1 && dc === 0) return "south";
  if (dr === 0 && dc === 1) return "east";
  if (dr === 0 && dc === -1) return "west";
  return null;
}

// A car with the front half on `front` and the back half on `back`: two neighbouring cells (not diagonal) of the same room and
// floor where a person can stand. What was there goes. -> { ok: true, objects } | { ok: false, message }
export function placeCar(grid, front, back) {
  const adjacent = Math.abs(front.row - back.row) + Math.abs(front.col - back.col) === 1;
  if (!adjacent) return { ok: false, message: t("L'auto occupa due caselle vicine: scegli la seconda accanto alla prima.") };
  if (!isUsable(grid, front.row, front.col) || !isUsable(grid, back.row, back.col)) {
    return { ok: false, message: t("L'auto va su caselle dove una persona può stare.") };
  }
  const a = cellAt(grid, front.row, front.col);
  const b = cellAt(grid, back.row, back.col);
  if (a.zoneId !== b.zoneId || floorOf(grid, front.row) !== floorOf(grid, back.row)) {
    return { ok: false, message: t("Le due parti dell'auto devono stare nella stessa stanza.") };
  }
  const carId = makeId("car");
  const put = (typeId, pos) => {
    clearCellObjects(grid, pos.row, pos.col);
    const obj = { id: makeId("obj"), typeId, row: pos.row, col: pos.col, carId };
    grid.objects.push(obj);
    cellAt(grid, pos.row, pos.col).objectId = obj.id;
    return obj;
  };
  return { ok: true, objects: [put("car_front", front), put("car_back", back)] };
}

// What is wrong with the cars of the map (none for a well-formed one): a half alone, two halves of the same kind, halves
// that are not neighbours or not in the same room.
export function carProblems(grid) {
  const groups = new Map();
  let problems = 0;
  for (const obj of grid.objects) {
    if (!obj || !carPartOf(obj.typeId)) continue;
    if (typeof obj.carId !== "string") {
      problems++;
      continue;
    }
    if (!groups.has(obj.carId)) groups.set(obj.carId, []);
    groups.get(obj.carId).push(obj);
  }
  for (const halves of groups.values()) {
    const [x, y] = halves;
    const ok =
      halves.length === 2 &&
      carPartOf(x.typeId) !== carPartOf(y.typeId) &&
      Math.abs(x.row - y.row) + Math.abs(x.col - y.col) === 1 &&
      cellAt(grid, x.row, x.col)?.zoneId === cellAt(grid, y.row, y.col)?.zoneId;
    if (!ok) problems++;
  }
  return problems ? [t("Un'auto non è completa: ci vogliono la parte anteriore e quella posteriore, vicine e nella stessa stanza.")] : [];
}

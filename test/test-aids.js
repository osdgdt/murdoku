// L'interruttore degli aiuti: predefinito acceso, si ricorda, avvisa la pagina, spegne le ombreggiature delle righe.
import { aidsOn, setAids } from "../src/util/aids.js";
import { shadeTakenLines } from "../src/player/boardAids.js";
import { assert, assertEqual } from "./assert.js";

const fakeBoard = () => {
  const classes = new Set(["line-taken"]);
  const node = { classList: { remove: (c) => classes.delete(c), toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)) } };
  return {
    classes,
    board: { grid: { size: { rows: 1, cols: 1 }, cells: [[{}]], zones: [], objects: [] }, cells: new Map([["0,0", node]]) },
  };
};

export const tests = [
  {
    name: "aiuti: acceso di partenza, la scelta si ricorda",
    fn: () => {
      assertEqual(aidsOn(), true);
      setAids(false);
      assertEqual(aidsOn(), false);
      setAids(true);
      assertEqual(aidsOn(), true);
    },
  },
  {
    name: "aiuti spenti: le righe già prese non si ombreggiano",
    fn: () => {
      const { classes, board } = fakeBoard();
      shadeTakenLines(board, { aidsOff: true, placements: new Map() });
      assert(!classes.has("line-taken"), "ombreggiatura tolta");
    },
  },
];

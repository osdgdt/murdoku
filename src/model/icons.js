import { t } from "../i18n/i18n.js";
import { OBJECT_ART, EDGE_ART, paperSvg, edgeSvg } from "../skin/paper/objects.js";
import { CHARACTER_ART } from "../skin/paper/characters.js";

// What things look like lives in src/skin/paper/ (paper-cut artwork); this
// module only says WHAT exists: ids, labels, grammar and gameplay flags.
// Character artwork uses currentColor for the body, so it can be tinted via
// CSS `color` on the wrapping element; object artwork carries its own colors.

// `article` is the Italian indefinite article for the label, used when a clue
// refers to "a <object>" generically (any instance of this type) rather than
// one specific placed instance — e.g. "è accanto a una porta".
export const OBJECT_TYPES = {
  shelf: { label: t("Scaffale"), article: "uno", icon: paperSvg(OBJECT_ART.shelf) },
  plant: { label: t("Pianta"), article: "una", icon: paperSvg(OBJECT_ART.plant) },
  // `floor: true`: it lies on the floor, so other furniture can stand ON it (see placeObject in grid.js)
  carpet: { label: t("Tappeto"), article: "un", occupiable: true, floor: true, icon: paperSvg(OBJECT_ART.carpet) },
  chair: { label: t("Sedia"), article: "una", occupiable: true, seat: true, icon: paperSvg(OBJECT_ART.chair) },
  stool: { label: t("Sgabello"), article: "uno", occupiable: true, seat: true, icon: paperSvg(OBJECT_ART.stool) },
  table: { label: t("Tavolo"), article: "un", icon: paperSvg(OBJECT_ART.table) },
  lamp: { label: t("Lampada"), article: "una", icon: paperSvg(OBJECT_ART.lamp) },
  // `edge: true` types (doors, windows) are NOT furniture filling a cell: they
  // sit on ONE side of a cell (object.side: "N"|"E"|"S"|"W"), are drawn thin on
  // that edge from `edgeIcon` (horizontal; rotated by CSS for E/W), never block
  // the cell (a person can stand in it) and several can share one cell.
  // `icon` is still used for the palette and the clue labels.
  door: { label: t("Porta"), article: "una", edge: true, icon: paperSvg(OBJECT_ART.door), edgeIcon: edgeSvg(EDGE_ART.door) },
  window: { label: t("Finestra"), article: "una", edge: true, icon: paperSvg(OBJECT_ART.window), edgeIcon: edgeSvg(EDGE_ART.window) },
  tv: { label: t("Televisore"), article: "un", icon: paperSvg(OBJECT_ART.tv) },

  // Medieval / dark-fantasy props. `group` only orders the editor palette.
  // `articleEn` is the English indefinite article when it is not "a" (the
  // Italian `article` is the key of the usual dictionary lookup).
  // low and flat: a person can stand on them (beds, benches and thrones are also seats for "seduto" clues)
  bed: { label: t("Letto"), article: "un", occupiable: true, group: "medieval", icon: paperSvg(OBJECT_ART.bed) },
  bench: { label: t("Panca"), article: "una", occupiable: true, seat: true, group: "medieval", icon: paperSvg(OBJECT_ART.bench) },
  throne: { label: t("Trono"), article: "un", occupiable: true, seat: true, group: "medieval", icon: paperSvg(OBJECT_ART.throne) },
  bearskin: { label: t("Pelle d'orso"), article: "una", occupiable: true, group: "medieval", icon: paperSvg(OBJECT_ART.bearskin) },
  pallet: { label: t("Giaciglio"), article: "un", occupiable: true, group: "medieval", icon: paperSvg(OBJECT_ART.pallet) },
  // they block the cell
  barrel: { label: t("Botte"), article: "una", group: "medieval", icon: paperSvg(OBJECT_ART.barrel) },
  chest: { label: t("Forziere"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.chest) },
  fireplace: { label: t("Camino"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.fireplace) },
  anvil: { label: t("Incudine"), article: "un'", articleEn: "an", group: "medieval", icon: paperSvg(OBJECT_ART.anvil) },
  altar: { label: t("Altare"), article: "un", articleEn: "an", group: "medieval", icon: paperSvg(OBJECT_ART.altar) },
  statue: { label: t("Statua"), article: "una", group: "medieval", icon: paperSvg(OBJECT_ART.statue) },
  armor: { label: t("Armatura"), article: "un'", group: "medieval", icon: paperSvg(OBJECT_ART.armor) },
  weapon_rack: { label: t("Rastrelliera"), article: "una", group: "medieval", icon: paperSvg(OBJECT_ART.weapon_rack) },
  cauldron: { label: t("Calderone"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.cauldron) },
  well: { label: t("Pozzo"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.well) },
  cart: { label: t("Carro"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.cart) },
  sarcophagus: { label: t("Sarcofago"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.sarcophagus) },
  lectern: { label: t("Leggio"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.lectern) },
  banner: { label: t("Stendardo"), article: "uno", group: "medieval", icon: paperSvg(OBJECT_ART.banner) },
  candelabrum: { label: t("Candelabro"), article: "un", group: "medieval", icon: paperSvg(OBJECT_ART.candelabrum) },
  cage: { label: t("Gabbia"), article: "una", group: "medieval", icon: paperSvg(OBJECT_ART.cage) },
  gravestone: { label: t("Lapide"), article: "una", group: "medieval", icon: paperSvg(OBJECT_ART.gravestone) },
  crystal_ball: { label: t("Sfera di cristallo"), article: "una", group: "medieval", icon: paperSvg(OBJECT_ART.crystal_ball) },
  // on the edge of a cell, like doors and windows
  portcullis: {
    label: t("Saracinesca"),
    article: "una",
    edge: true,
    group: "medieval",
    icon: paperSvg(OBJECT_ART.portcullis),
    edgeIcon: edgeSvg(EDGE_ART.portcullis),
  },
  arrow_slit: {
    label: t("Feritoia"),
    article: "una",
    articleEn: "an",
    edge: true,
    group: "medieval",
    icon: paperSvg(OBJECT_ART.arrow_slit),
    edgeIcon: edgeSvg(EDGE_ART.arrow_slit),
  },

  // Animals and outdoor props. `category: "animal"` groups the animals for clues such as "next to an animal" (see
  // animalTargetId below). `mount: true` = a person can be "in sella" (riding) it: the horse. The horse and the
  // mud puddle are low enough to stand on; the rest block the cell.
  horse: {
    label: t("Cavallo"),
    article: "un",
    occupiable: true,
    mount: true,
    category: "animal",
    group: "nature",
    icon: paperSvg(OBJECT_ART.horse),
  },
  mud: { label: t("Pozza di fango"), article: "una", occupiable: true, group: "nature", icon: paperSvg(OBJECT_ART.mud) },
  boar: { label: t("Cinghiale"), article: "un", category: "animal", group: "nature", icon: paperSvg(OBJECT_ART.boar) },
  cow: { label: t("Mucca"), article: "una", category: "animal", group: "nature", icon: paperSvg(OBJECT_ART.cow) },
  tiger: { label: t("Tigre"), article: "una", category: "animal", group: "nature", icon: paperSvg(OBJECT_ART.tiger) },
  tree: { label: t("Albero"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.tree) },
  vase: { label: t("Vaso"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.vase) },
  fire: { label: t("Fuoco"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.fire) },
  bones: { label: t("Mucchio di ossa"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.bones) },

  // The sea and the islands (Pirates). The raft and the sand can be stood on; the pig and the shark are animals
  // ("next to an animal"); the rest blocks the cell. The crate is not only a pirate thing, but it belongs to this book.
  raft: { label: t("Zattera"), article: "una", occupiable: true, group: "sea", icon: paperSvg(OBJECT_ART.raft) },
  hammock: { label: t("Amaca"), article: "un'", occupiable: true, group: "sea", icon: paperSvg(OBJECT_ART.hammock) },
  cannon: { label: t("Cannone"), article: "un", group: "sea", icon: paperSvg(OBJECT_ART.cannon) },
  sand: { label: t("Sabbia"), article: "della", occupiable: true, group: "sea", icon: paperSvg(OBJECT_ART.sand) },
  crate: { label: t("Cassa"), article: "una", group: "sea", icon: paperSvg(OBJECT_ART.crate) },
  pig: { label: t("Maiale"), article: "un", category: "animal", group: "sea", icon: paperSvg(OBJECT_ART.pig) },
  shark: { label: t("Squalo"), article: "uno", category: "animal", group: "sea", icon: paperSvg(OBJECT_ART.shark) },
  rock: { label: t("Masso"), article: "un", group: "sea", icon: paperSvg(OBJECT_ART.rock) },
  rope: { label: t("Corda arrotolata"), article: "una", group: "sea", icon: paperSvg(OBJECT_ART.rope) },

  // The frontier and the ice age: all of them fill their cell. The mammoth is an animal; a big one takes several cells.
  sack: { label: t("Sacco"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.sack) },
  dynamite: { label: t("Dinamite"), article: "della", group: "nature", icon: paperSvg(OBJECT_ART.dynamite) },
  cactus: { label: t("Cactus"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.cactus) },
  bush: { label: t("Cespuglio"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.bush) },
  mammoth: { label: t("Mammut"), article: "un", category: "animal", group: "nature", icon: paperSvg(OBJECT_ART.mammoth) },

  loom: { label: t("Telaio"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.loom) },

  water_wheel: { label: t("Ruota idraulica"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.water_wheel) },

  hay_bale: { label: t("Balla di fieno"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.hay_bale) },
  piano: { label: t("Pianoforte"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.piano) },
  counter: { label: t("Bancone"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.counter) },
  safe: { label: t("Cassaforte"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.safe) },
  cash_register: { label: t("Registratore di cassa"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.cash_register) },

  coal: { label: t("Carbone"), article: "del", group: "nature", icon: paperSvg(OBJECT_ART.coal) },
  time_machine: { label: t("Macchina del tempo"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.time_machine) },

  blood_pool: {
    label: t("Pozza di sangue"),
    article: "una",
    occupiable: true,
    onlyWhereDrawn: true,
    group: "sea",
    icon: paperSvg(OBJECT_ART.blood_pool),
  },

  barrier: { label: t("Barriera"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.barrier) },
  house: { label: t("Casa"), article: "una", occupiable: true, onlyWhereDrawn: true, group: "nature", icon: paperSvg(OBJECT_ART.house) },
  catapult: { label: t("Catapulta"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.catapult) },
  debris: { label: t("Detriti"), article: "dei", group: "nature", icon: paperSvg(OBJECT_ART.debris) },

  monkey: {
    label: t("Scimmia"),
    article: "una",
    occupiable: true,
    onlyWhereDrawn: true,
    category: "animal",
    group: "nature",
    icon: paperSvg(OBJECT_ART.monkey),
  },
  shell: { label: t("Conchiglia"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.shell) },
  cat: { label: t("Gatto"), article: "un", category: "animal", group: "nature", icon: paperSvg(OBJECT_ART.cat) },
  crocodile: { label: t("Coccodrillo"), article: "un", category: "animal", group: "nature", icon: paperSvg(OBJECT_ART.crocodile) },
  basket: { label: t("Cesta"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.basket) },
  papyrus: { label: t("Papiri"), article: "dei", group: "nature", icon: paperSvg(OBJECT_ART.papyrus) },

  lava: { label: t("Lava"), article: "della", group: "nature", icon: paperSvg(OBJECT_ART.lava) },

  bear: { label: t("Orso"), article: "un", category: "animal", group: "nature", icon: paperSvg(OBJECT_ART.bear) },

  boat: { label: t("Barca"), article: "una", occupiable: true, onlyWhereDrawn: true, group: "nature", icon: paperSvg(OBJECT_ART.boat) },

  column: { label: t("Colonna"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.column) },

  flowers: { label: t("Fiori"), article: "dei", group: "nature", icon: paperSvg(OBJECT_ART.flowers) },

  lilies: { label: t("Ninfee"), article: "delle", group: "nature", icon: paperSvg(OBJECT_ART.lilies) },

  basin: { label: t("Bacinella"), article: "una", group: "nature", icon: paperSvg(OBJECT_ART.basin) },

  pillar: { label: t("Pilastro"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.pillar) },

  obelisk: { label: t("Obelisco"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.obelisk) },

  grain: { label: t("Cereali"), article: "dei", group: "nature", icon: paperSvg(OBJECT_ART.grain) },

  stone_block: { label: t("Blocco di pietra"), article: "un", group: "nature", icon: paperSvg(OBJECT_ART.stone_block) },

  camel: {
    label: t("Cammello"),
    article: "un",
    occupiable: true,
    onlyWhereDrawn: true,
    mount: true,
    category: "animal",
    group: "nature",
    icon: paperSvg(OBJECT_ART.camel),
  },

  mine_cart: { label: t("Carrello"), article: "un", occupiable: true, group: "nature", icon: paperSvg(OBJECT_ART.mine_cart) },

  gold: { label: t("Oro"), article: "dell'", group: "nature", icon: paperSvg(OBJECT_ART.gold) },

  // The car (see model/cars.js): ONE object on TWO neighbouring cells, a front half and a back half, each one a place a person can
  // be in. `car` says which half; the editor places them together (the palette shows only the front one, as «Auto»).
  car_front: {
    label: t("Auto (parte anteriore)"),
    paletteLabel: t("Auto"),
    article: "un'",
    occupiable: true,
    car: "front",
    group: "vehicles",
    icon: paperSvg(OBJECT_ART.car_front),
  },
  car_back: {
    label: t("Auto (parte posteriore)"),
    article: "un'",
    occupiable: true,
    car: "back",
    group: "vehicles",
    hidden: true,
    icon: paperSvg(OBJECT_ART.car_back),
  },

  // The ways between the floors of a skyscraper (see model/floors.js): people can stand on both, and who stands on one end is next
  // to whoever stands on another end of the same way. The editor places them as a whole (the lift through every floor, the stairs
  // as a pair), never one by one.
  elevator: { label: t("Ascensore"), article: "un", occupiable: true, group: "building", icon: paperSvg(OBJECT_ART.elevator) },
  stairs: { label: t("Scale"), article: "una", occupiable: true, group: "building", icon: paperSvg(OBJECT_ART.stairs) },
};

// Ids stay stable (referenced by saved puzzles' character.iconId): the first
// twelve are the original cast, `victim` is reserved, the rest are professions
// added later. Artwork lives in src/skin/paper/characters.js.
export const CHARACTER_ICONS = Object.fromEntries(
  [
    ["person1", t("Persona 1")],
    ["person2", t("Persona 2")],
    ["hat", t("Cronista")],
    ["glasses", t("Studioso/a")],
    ["detective", t("Detective")],
    ["butler", t("Maggiordomo")],
    ["chef", t("Cuoco/a")],
    ["maid", t("Cameriera/e")],
    ["gardener", t("Giardiniere/a")],
    ["driver", t("Autista")],
    ["professor", t("Professore/essa")],
    ["artist", t("Artista")],
    ["doctor", t("Medico")],
    ["nurse", t("Infermiere/a")],
    ["police", t("Poliziotto/a")],
    ["judge", t("Giudice")],
    ["lawyer", t("Avvocato")],
    ["pilot", t("Pilota")],
    ["sailor", t("Marinaio")],
    ["firefighter", t("Pompiere")],
    ["pharmacist", t("Farmacista")],
    ["bartender", t("Barista")],
    ["baker", t("Fornaio")],
    ["butcher", t("Macellaio")],
    ["mechanic", t("Meccanico")],
    ["musician", t("Musicista")],
    ["scientist", t("Scienziato/a")],
    ["explorer", t("Esploratore")],
    ["priest", t("Sacerdote")],
    ["farmer", t("Contadino/a")],
    ["librarian", t("Bibliotecario/a")],
    ["photographer", t("Fotografo/a")],
    ["countess", t("Contessa")],
    ["pirate", t("Pirata")],
    ["spy", t("Spia")],
    ["wizard", t("Mago")],
    ["cowboy", t("Cowboy")],
    ["king", t("Re")],
    ["queen", t("Regina")],
    ["knight", t("Cavaliere")],
    ["monk", t("Monaco")],
    ["astronaut", t("Astronauta")],
    ["ninja", t("Ninja")],
    ["clown", t("Clown")],
    ["magician", t("Illusionista")],
    ["soldier", t("Soldato")],
    ["banker", t("Banchiere")],
    ["actor", t("Attore/Attrice")],
    ["construction", t("Operaio")],
    ["tourist", t("Turista")],
    ["rockstar", t("Rockstar")],
    ["vampire", t("Vampiro/a")],
    ["nun", t("Suora")],
    ["gangster", t("Gangster")],
    ["waiter", t("Cameriere")],
    // medieval / dark-fantasy cast
    ["blacksmith", t("Fabbro")],
    ["executioner", t("Boia")],
    ["herald", t("Araldo/a")],
    ["thief", t("Ladro/a")],
    ["alchemist", t("Alchimista")],
    ["archer", t("Arciere/a")],
    ["princess", t("Principessa")],
    ["prince", t("Principe")],
    ["jester", t("Giullare/a")],
    ["bard", t("Bardo/a")],
    ["victim", t("Vittima")],
  ].map(([id, label]) => [id, { label, icon: CHARACTER_ART[id] }])
);

// Ordered, stable ids for round-robin auto-assignment (characterEditor.js) —
// same pattern as CHARACTER_COLORS in puzzle.js. Excludes "victim" (never
// user-selectable for a regular character).
export const SELECTABLE_CHARACTER_ICON_IDS = Object.keys(CHARACTER_ICONS).filter((id) => id !== "victim");

export const EDGE_SIDES = ["N", "E", "S", "W"];

// Human name of a side, for labels ("Porta (2,3, lato Nord)").
export function sideLabel(side) {
  return { N: t("Nord"), E: t("Est"), S: t("Sud"), W: t("Ovest") }[side] || side;
}

// Doors and windows sit on a side of a cell instead of filling it.
export function isEdgeObjectType(typeId) {
  return !!OBJECT_TYPES[typeId]?.edge;
}

// Only some of the things you can stand on are things you can SIT on: a chair
// or a stool, not a rug (`seat: true`).
export function isObjectTypeSeat(typeId) {
  return !!OBJECT_TYPES[typeId]?.seat;
}

// A rug lies on the floor: furniture can be put on top of it and the rug stays under.
export function isObjectTypeFloor(typeId) {
  return !!OBJECT_TYPES[typeId]?.floor;
}

export function objectIcon(typeId) {
  return OBJECT_TYPES[typeId] || null;
}

// Most furniture blocks the cell it's in (shelves, tables, doors...) — a
// character can't stand on top of them. Low, flat furniture (a rug, a chair)
// is the exception: it doesn't stop anyone from standing there.
export function isObjectTypeOccupiable(typeId) {
  return !!OBJECT_TYPES[typeId]?.occupiable;
}

// A clue can target "any object of this type" (e.g. "a door") instead of one
// specific placed instance. These are encoded as synthetic target ids so they
// slot into the existing character/zone/object target-id parameter shape.
const OBJECT_TYPE_TARGET_PREFIX = "objtype:";

export function objectTypeTargetId(typeId) {
  return OBJECT_TYPE_TARGET_PREFIX + typeId;
}

export function isObjectTypeTarget(targetId) {
  return typeof targetId === "string" && targetId.startsWith(OBJECT_TYPE_TARGET_PREFIX);
}

export function parseObjectTypeTarget(targetId) {
  return isObjectTypeTarget(targetId) ? targetId.slice(OBJECT_TYPE_TARGET_PREFIX.length) : null;
}

// "Any animal" (a whole CATEGORY of types) is the same kind of target, with a `#` before the category name:
// `objtype:#animal`. Everything that matches objects by type goes through `objectTypeIdsOf`, so a category
// works wherever "any chair" does.
export const OBJECT_CATEGORIES = ["animal"];

export function objectCategoryTargetId(category) {
  return OBJECT_TYPE_TARGET_PREFIX + "#" + category;
}

export function isObjectCategoryTarget(targetId) {
  return isObjectTypeTarget(targetId) && targetId.charAt(OBJECT_TYPE_TARGET_PREFIX.length) === "#";
}

export function parseObjectCategoryTarget(targetId) {
  return isObjectCategoryTarget(targetId) ? targetId.slice(OBJECT_TYPE_TARGET_PREFIX.length + 1) : null;
}

// The type ids an `objtype:` target stands for: one type, or every type of a category.
export function objectTypeIdsOf(targetId) {
  const category = parseObjectCategoryTarget(targetId);
  if (category) return Object.keys(OBJECT_TYPES).filter((id) => OBJECT_TYPES[id].category === category);
  const typeId = parseObjectTypeTarget(targetId);
  return typeId ? [typeId] : [];
}

// The halves of a car: "front" | "back" (null for any other type).
export function carPartOf(typeId) {
  return OBJECT_TYPES[typeId]?.car ?? null;
}

// You can be "in sella" (riding) a horse: a clue about it says so instead of "su".
export function isObjectTypeMount(typeId) {
  return !!OBJECT_TYPES[typeId]?.mount;
}

export function characterIcon(iconId) {
  return CHARACTER_ICONS[iconId] || CHARACTER_ICONS.person1;
}

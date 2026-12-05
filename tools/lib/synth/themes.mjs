// The themes of the synthetic cases: room names, the furniture each room may get (in «motifs», a few pieces that go together:
// a table with its chairs, a bed of two cells, a rug), the names of the people and the special rules of the setting (the train
// of the Far West, the seals of Egypt, the sea of the pirates, the floors of a block of flats).
//
// The house is modelled on the 60 cases of the first book (per case on a 9×9: about 9 tables, 7 chairs, 5 rugs, 3-4 plants,
// 2-3 beds, 2-3 shelves, 2 televisions, 1-2 windows). The other settings use the furniture the app has for them.
//
// A motif is { kind, weight, … }:
//   group   a centre piece (`center`) with up to `max` pieces (`around`) on the cells next to it (a table and its chairs)
//   pair    two cells side by side of the same piece (the bed of the book takes two cells)
//   patch   1..`max` cells of a floor piece joined together (a rug); `on` may then be put on some of them
//   wall    one piece on a cell that touches the wall of the room (a shelf, a television)
//   single  one piece anywhere in the room
// Names are Italian only (the cases are written in Italian).

const MALE = {
  modern: [
    "Alberto",
    "Bruno",
    "Carlo",
    "Davide",
    "Enrico",
    "Fabio",
    "Giorgio",
    "Luca",
    "Marco",
    "Nicola",
    "Paolo",
    "Riccardo",
    "Stefano",
    "Tommaso",
    "Ugo",
  ],
  medieval: [
    "Aldo",
    "Bernardo",
    "Corrado",
    "Dante",
    "Ettore",
    "Federico",
    "Guido",
    "Lancillotto",
    "Manfredi",
    "Oddone",
    "Pietro",
    "Rolando",
    "Simone",
    "Tancredi",
    "Ubaldo",
  ],
  west: ["Abe", "Billy", "Cody", "Dallas", "Eli", "Frank", "Gus", "Hank", "Jesse", "Luke", "Morgan", "Nate", "Otis", "Sam", "Wyatt"],
  ancient: ["Amon", "Bek", "Chaf", "Djer", "Eshu", "Hor", "Imhotep", "Khufu", "Menes", "Nebka", "Ptah", "Ramses", "Seti", "Tutu", "Unas"],
  stone: ["Arg", "Brok", "Drun", "Eg", "Grum", "Hak", "Krag", "Lun", "Mok", "Nug", "Ork", "Rak", "Tok", "Ug", "Zog"],
  sea: [
    "Achab",
    "Barbanera",
    "Calico",
    "Drake",
    "Ezechiele",
    "Flint",
    "Gibbs",
    "Hook",
    "Israel",
    "Kidd",
    "Long",
    "Morgan",
    "Nemo",
    "Silver",
    "Teach",
  ],
};
const FEMALE = {
  modern: [
    "Anna",
    "Beatrice",
    "Chiara",
    "Daria",
    "Elena",
    "Francesca",
    "Giulia",
    "Ilaria",
    "Laura",
    "Marta",
    "Nadia",
    "Paola",
    "Rita",
    "Sara",
    "Teresa",
  ],
  medieval: [
    "Adelaide",
    "Bianca",
    "Costanza",
    "Diana",
    "Eleonora",
    "Fiammetta",
    "Ginevra",
    "Isotta",
    "Matilde",
    "Nives",
    "Ortensia",
    "Rosalinda",
    "Selvaggia",
    "Teodora",
    "Ursula",
  ],
  west: [
    "Abigail",
    "Betty",
    "Calamity",
    "Daisy",
    "Emma",
    "Flora",
    "Grace",
    "Hattie",
    "Ida",
    "Josie",
    "Lou",
    "Molly",
    "Nell",
    "Ruby",
    "Sadie",
  ],
  ancient: [
    "Ahmose",
    "Bastet",
    "Cleopatra",
    "Dedi",
    "Esi",
    "Hatshepsut",
    "Isis",
    "Kiya",
    "Meritamon",
    "Nefertari",
    "Nut",
    "Renenet",
    "Sitre",
    "Tiye",
    "Tuya",
  ],
  stone: ["Ama", "Bru", "Dana", "Ena", "Gaia", "Hela", "Ila", "Kala", "Lia", "Mua", "Nia", "Ola", "Rua", "Tala", "Una"],
  sea: ["Anne", "Bonny", "Cora", "Dora", "Esmeralda", "Flora", "Grace", "Isla", "Jade", "Kate", "Lucia", "Mary", "Nina", "Perla", "Read"],
};
// The victim's name starts with V (house rule).
const VICTIMS = {
  modern: { male: ["Valerio", "Vittorio", "Vincenzo"], female: ["Valeria", "Vittoria", "Vanessa"] },
  medieval: { male: ["Vassallo", "Valdemaro", "Vitale"], female: ["Violante", "Viviana", "Vanna"] },
  west: { male: ["Virgil", "Vance", "Vic"], female: ["Vera", "Violet", "Vicky"] },
  ancient: { male: ["Vizir", "Vaset", "Venef"], female: ["Vesna", "Vadjet", "Vanuk"] },
  stone: { male: ["Vrok", "Vug", "Varg"], female: ["Vala", "Vena", "Vua"] },
  sea: { male: ["Vane", "Vasco", "Velasco"], female: ["Vanda", "Vela", "Venere"] },
};

const HOUSE_FURNITURE = [
  { kind: "group", weight: 9, center: "table", around: ["chair"], max: 4 },
  { kind: "single", weight: 3, items: ["table"] },
  { kind: "single", weight: 3, items: ["chair"] },
  { kind: "patch", weight: 4, items: ["carpet"], max: 4, on: ["chair", "table", "bed"] },
  { kind: "pair", weight: 2.5, items: ["bed"] },
  { kind: "wall", weight: 3.5, items: ["plant", "shelf", "tv", "lamp"] },
  { kind: "single", weight: 1, items: ["plant", "stool", "chest", "vase"] },
];

export const THEMES = {
  house: {
    label: "Casa",
    names: "modern",
    rooms: [
      "Soggiorno",
      "Cucina",
      "Camera",
      "Bagno",
      "Studio",
      "Ingresso",
      "Sala da pranzo",
      "Lavanderia",
      "Ripostiglio",
      "Garage",
      "Cameretta",
      "Biblioteca",
      "Veranda",
      "Taverna",
      "Corridoio",
      "Salotto",
    ],
    furniture: HOUSE_FURNITURE,
    density: [0.32, 0.45], // pieces per usable cell, as in the book
    windows: [0, 3],
    doors: [0, 1],
    textures: ["hatch", "wood", "marble", "carpet", "stone"],
    specials: { floors: 0.08 },
  },
  castle: {
    label: "Castello",
    names: "medieval",
    rooms: [
      "Sala del trono",
      "Armeria",
      "Cappella",
      "Cucine",
      "Dormitorio",
      "Biblioteca",
      "Torre",
      "Cantina",
      "Scuderia",
      "Fucina",
      "Cortile",
      "Sala dei banchetti",
      "Prigione",
      "Alloggi",
      "Giardino",
    ],
    furniture: [
      { kind: "group", weight: 6, center: "table", around: ["bench", "chair", "stool"], max: 4 },
      { kind: "single", weight: 1.5, items: ["throne"] },
      { kind: "patch", weight: 2.5, items: ["carpet", "bearskin"], max: 3, on: ["chair", "throne", "table"] },
      { kind: "pair", weight: 1.5, items: ["bed", "pallet"] },
      { kind: "wall", weight: 4, items: ["armor", "weapon_rack", "banner", "fireplace", "candelabrum", "shelf", "statue"] },
      {
        kind: "single",
        weight: 3,
        items: ["barrel", "chest", "anvil", "cauldron", "well", "cart", "lectern", "altar", "cage", "crystal_ball"],
      },
    ],
    density: [0.28, 0.4],
    windows: [0, 2],
    doors: [0, 2],
    edgeKinds: ["window", "arrow_slit", "portcullis"],
    textures: ["stone", "wood", "hatch"],
    specials: {},
  },
  west: {
    label: "Far West",
    names: "west",
    rooms: [
      "Saloon",
      "Banca",
      "Ufficio dello sceriffo",
      "Prigione",
      "Emporio",
      "Stalla",
      "Albergo",
      "Barbiere",
      "Fucina",
      "Chiesa",
      "Stazione",
      "Ufficio postale",
    ],
    // the train: the wagons of a train, side by side
    wagons: ["Locomotiva", "Merci", "Passeggeri", "Ristorante", "Posta", "Bestiame"],
    furniture: [
      { kind: "group", weight: 6, center: "table", around: ["chair", "stool", "bench"], max: 4 },
      { kind: "single", weight: 2, items: ["horse"] },
      { kind: "patch", weight: 1.5, items: ["carpet", "bearskin"], max: 3, on: ["chair", "table"] },
      { kind: "pair", weight: 1, items: ["bed", "pallet"] },
      { kind: "wall", weight: 3, items: ["shelf", "barrel", "crate", "lamp"] },
      { kind: "single", weight: 3, items: ["barrel", "crate", "cart", "well", "anvil", "chest", "rope", "hammock", "cow", "pig"] },
    ],
    density: [0.25, 0.4],
    windows: [0, 2],
    doors: [0, 1],
    textures: ["wood", "hatch", "stone"],
    specials: { train: 0.4 },
  },
  stone: {
    label: "Preistoria",
    names: "stone",
    rooms: ["Caverna", "Grotta", "Radura", "Accampamento", "Bosco", "Fiume", "Palude", "Rupe", "Tana", "Sorgente", "Altura"],
    furniture: [
      { kind: "single", weight: 3, items: ["fire"] },
      { kind: "patch", weight: 3, items: ["bearskin", "mud", "pallet"], max: 3, on: [] },
      { kind: "single", weight: 4, items: ["rock", "tree", "bones", "vase"] },
      { kind: "single", weight: 2, items: ["boar", "tiger", "cow"] },
    ],
    density: [0.2, 0.32],
    windows: [0, 0],
    doors: [0, 0],
    textures: ["stone", "grass", "hatch"],
    specials: {},
  },
  egypt: {
    label: "Antico Egitto",
    names: "ancient",
    rooms: [
      "Tempio",
      "Cripta",
      "Sala del faraone",
      "Camera funeraria",
      "Tesoro",
      "Corridoio",
      "Santuario",
      "Scriptorium",
      "Giardino",
      "Cortile",
      "Anticamera",
    ],
    furniture: [
      { kind: "single", weight: 3, items: ["sarcophagus", "statue", "altar"] },
      { kind: "patch", weight: 2, items: ["carpet"], max: 3, on: ["throne", "chair"] },
      { kind: "single", weight: 1, items: ["throne"] },
      { kind: "wall", weight: 3, items: ["vase", "candelabrum", "chest", "shelf", "banner"] },
      { kind: "single", weight: 2, items: ["chest", "lectern", "vase", "crystal_ball", "bench"] },
    ],
    density: [0.22, 0.35],
    windows: [0, 1],
    doors: [0, 1],
    textures: ["stone", "marble", "hatch"],
    specials: { seals: 0.6 },
  },
  sea: {
    label: "Pirati",
    names: "sea",
    rooms: ["Spiaggia", "Isola", "Porto", "Taverna", "Grotta", "Faro", "Molo", "Scogliera", "Villaggio"],
    ships: ["Galeone", "Sloop", "Brigantino", "Fregata", "Caravella"],
    water: "Acqua",
    furniture: [
      { kind: "single", weight: 3, items: ["cannon", "barrel", "crate", "rope"] },
      { kind: "pair", weight: 1, items: ["hammock"] },
      { kind: "patch", weight: 2, items: ["sand"], max: 4, on: [] },
      { kind: "single", weight: 2, items: ["chest", "rock", "tree", "raft"] },
      { kind: "single", weight: 1, items: ["shark"] },
    ],
    density: [0.18, 0.3],
    windows: [0, 0],
    doors: [0, 0],
    textures: ["water", "wood", "grass", "hatch"],
    specials: { sea: 0.8 },
  },
};

export const THEME_IDS = Object.keys(THEMES);

// Names for a cast: `count` suspects (distinct, none starting with V, in alphabetical order) and the victim (starting with V).
export function castNames(theme, genders, victimGender, random) {
  const pool = THEMES[theme].names;
  const used = new Set();
  const take = (gender) => {
    // the names of the other gender too, when a large cast has used up those of its own (the letters of the book are the
    // alphabetical order, not the initials, so names only need to differ)
    const own = (gender === "female" ? FEMALE : MALE)[pool].filter((n) => !used.has(n));
    const free = own.length ? own : [...MALE[pool], ...FEMALE[pool]].filter((n) => !used.has(n));
    const name = free[Math.floor(random() * free.length)];
    used.add(name);
    return name;
  };
  const suspects = genders.map((g) => ({ name: take(g), gender: g }));
  suspects.sort((a, b) => a.name.localeCompare(b.name, "it"));
  const victimNames = VICTIMS[pool][victimGender];
  return { suspects, victim: { name: victimNames[Math.floor(random() * victimNames.length)], gender: victimGender } };
}

"""La bozza di un caso: quello che il lettore ha letto, in una forma che una persona corregge, e il montaggio nel caso dell'app.

La bozza (`lavoro/bozze/NNN.json`, fuori dal repository) è fatta per essere modificata a mano nella pagina di correzione
(`python -m reader.review`): una casella è {dentro, bloccata, stanza, oggetto}, una scheda è {lettera, nome, frase, vittima}.
`assemble` la trasforma nel caso `.murdoku.json` dell'app; `check` la fa giudicare dal solver (unica? uguale a quella stampata?).

Righe e colonne della bozza sono da **1**, come nel libro («R3 C2»); il caso dell'app le vuole da 0.
"""

from __future__ import annotations

import json
import re
import shutil
import subprocess
from pathlib import Path

from murdoku_ml.record import new_record, save_record
from murdoku_ml.validate import REPO_ROOT, validate_case

from . import config
from .grammar import default_wording, parse_sentence

ROOM_COLORS = ["#f4c2c2", "#c2e0f4", "#c9f4c2", "#f4ecc2", "#e0c2f4", "#f4d3c2", "#c2f4e8", "#e8e8e8", "#f4a8a8", "#d7f4c2", "#f4c2e2", "#c2f1f4"]
CHARACTER_COLORS = ["#608aea", "#ea558a", "#158060", "#d98b1f", "#8a5bd0", "#2aa1b8", "#c0504d", "#7a8f2b", "#b5651d", "#4f6d7a", "#9c4f96", "#3b7f3b"]


def _icon_types() -> list[tuple[str, str, bool]]:
    """(id, nome italiano, sta sul bordo di una casella?) dei tipi di oggetto dell'app, letti da src/model/icons.js (così non si disallineano).
    Un tipo sta su una riga (`  chair: { … },`) o su più (`  car_front: {` … `  },`, l'auto)."""
    text = (REPO_ROOT / "src" / "model" / "icons.js").read_text(encoding="utf-8")
    out, current, body = [], None, []

    def close() -> None:
        label = re.search(r'label: t\("([^"]+)"\)', " ".join(body))
        if current and label:
            out.append((current, label.group(1), "edge: true" in " ".join(body)))

    for line in text.splitlines():
        start = re.match(r"^ {2}(\w+): \{(.*)$", line)
        if start:
            close()
            current, body = start.group(1), [start.group(2)]
        elif current and (line.startswith("    ") or re.match(r"^ {2}\},?\s*$", line)):
            body.append(line)
        elif current:
            close()
            current, body = None, []
    close()
    return out


def object_types() -> dict[str, str]:
    """id → nome italiano degli oggetti che riempiono una casella (porte e finestre stanno sul bordo: vedi `edge_types`)."""
    return {type_id: label for type_id, label, edge in _icon_types() if not edge}


def floor_types() -> dict[str, str]:
    """id → nome italiano degli oggetti che stanno per terra (`floor: true` in icons.js: i tappeti): sotto un altro oggetto, nella stessa casella."""
    text = (REPO_ROOT / "src" / "model" / "icons.js").read_text(encoding="utf-8")
    found = re.finditer(r'^\s{2}(\w+): \{([^\n]*?label: t\("([^"]+)"\)[^\n]*)', text, re.M)
    return {m.group(1): m.group(3) for m in found if "floor: true" in m.group(2)}


# Quello che si segna sul bordo di una casella: un pezzo di muro condiviso fra le due caselle (o sul bordo della mappa).
EDGE_TYPE_IDS = ("door", "window")
SIDE_STEP = {"N": (-1, 0), "E": (0, 1), "S": (1, 0), "W": (0, -1)}
SIDE_NAME = {"N": "nord", "E": "est", "S": "sud", "W": "ovest"}


def edge_types() -> dict[str, str]:
    """id → nome italiano di ciò che si segna sul bordo di una casella (porta, finestra)."""
    return {type_id: label for type_id, label, edge in _icon_types() if edge and type_id in EDGE_TYPE_IDS}


def normalize_edge(row: int, col: int, side: str) -> tuple[int, int, str]:
    """Un solo modo di scrivere ogni segmento, come nell'app (src/model/grid.js): E e S, tranne sul bordo della mappa."""
    if side == "N" and row > 0:
        return row - 1, col, "S"
    if side == "W" and col > 0:
        return row, col - 1, "E"
    return row, col, side


def drafts_dir() -> Path:
    path = config.work_dir() / "bozze"
    path.mkdir(exist_ok=True)
    return path


def draft_path(number: int) -> Path:
    return drafts_dir() / f"{number:03d}.json"


def _shares_with(axis: str, target) -> dict:
    return {"type": "sharesWith", "params": {"relation": "same", "axis": axis, "targetId": target, "where": "anywhere"}}


_PROPERTY_KEYS = ("property", "targetId", "objectTypeId", "personIds", "customClue", "conditions", "conditionJoiner")


def _property_of(params: dict) -> dict:
    return {k: params[k] for k in _PROPERTY_KEYS if k in params}


def _fold_gender(params: dict) -> dict | None:
    """La proprietà di un indizio col vecchio filtro di genere (`onlyGender`), come una proprietà sola (come foldGender in
    src/model/clueUpgrade.js): il genere da solo, o il genere e la proprietà come due condizioni unite da «e». None se non si può dire
    (un genere e condizioni unite da «o»)."""
    prop = _property_of(params)
    gender = params.get("onlyGender")
    if gender not in ("male", "female") or prop.get("property") in ("male", "female"):
        return prop
    if not prop.get("property"):
        return {"property": gender}
    cond = lambda p: {"type": "hasProperty", "params": p}  # noqa: E731
    if prop["property"] == "several":
        if prop.get("conditionJoiner") == "or":
            return None
        return {"property": "several", "conditionJoiner": "and", "conditions": [cond({"property": gender}), *(prop.get("conditions") or [])]}
    single = {k: v for k, v in prop.items() if k not in ("conditions", "conditionJoiner")}
    return {"property": "several", "conditionJoiner": "and", "conditions": [cond({"property": gender}), cond(single)]}


def upgrade_clue_types(draft: dict) -> int:
    """Riscrive negli indizi col menu (`extra` delle schede e `general`) i tipi che l'app ha cambiato, con lo stesso significato
    (come la migrazione 5→6 dei casi, src/model/migrations.js): `rowOrColWith` e `sameRoomAs` → `sharesWith`, `inRowOrColWithAny` → un
    «oppure» di `sharesWith`, `aloneInRooms` → `inRoom` con una sola persona; e i tipi fusi in altri più generali (come la migrazione 15→16,
    src/model/clueUpgrade.js): `inRooms` → `inRoom`, `inRoomCorner` → `inCorner`, `seated` → `onObjectType`, `sameDiagonal` → `diagonal`,
    `rowOrColParity` → `inRowOrCol`, `someoneAtDirectionDistance` → `someoneAtOffset`, `sameFloor` e `objectInRoom` → `sharesWith`;
    e (come la migrazione 16→17) i sette modi di dire chi c'è nella sua stanza → `inOwnRoom`, i tre modi di contare le persone →
    `peopleCount` (il filtro di genere diventa una condizione di «più condizioni»). Dà quanti indizi ha cambiato (anche annidati)."""
    changed = 0

    def fix(spec) -> None:
        nonlocal changed
        if not isinstance(spec, dict):
            return
        params = spec.get("params") if isinstance(spec.get("params"), dict) else None
        if params is None:
            return
        for key in ("a", "b", "customClue"):
            fix(params.get(key))
        for condition in params.get("conditions") or []:
            fix(condition)
        kind = spec.get("type")
        if kind == "rowOrColWith":
            spec["type"], spec["params"] = "sharesWith", _shares_with(params.get("axis"), params.get("targetId"))["params"]
        elif kind == "sameRoomAs":
            spec["type"], spec["params"] = "sharesWith", _shares_with("room", params.get("targetId"))["params"]
        elif kind == "inRowOrColWithAny":
            targets = params.get("targetIds") if isinstance(params.get("targetIds"), list) else []

            def build(items: list) -> dict:  # «oppure» annidati a destra: (A o (B o C))
                if len(items) <= 1:
                    return _shares_with(params.get("axis"), items[0] if items else None)
                return {"type": "orClue", "params": {"a": _shares_with(params.get("axis"), items[0]), "b": build(items[1:])}}

            folded = build(targets)
            spec["type"], spec["params"] = folded["type"], folded["params"]
        elif kind == "aloneInRooms":
            spec["type"], spec["params"] = "inRoom", {"zoneId": params.get("zoneIds") or [], "count": 1}
        elif kind == "inRooms":
            spec["type"] = "inRoom"
            spec["params"] = {"zoneId": params.get("zoneIds") or [], **({"count": params["count"]} if params.get("count") else {})}
        elif kind == "inRoomCorner":
            spec["type"], spec["params"] = "inCorner", {"scope": "room"}
        elif kind == "seated":
            spec["type"], spec["params"] = "onObjectType", {"objectTypeId": "anySeat"}
        elif kind == "sameDiagonal":
            spec["type"], spec["params"] = "diagonal", {"targetId": params.get("targetId"), "reach": "any"}
        elif kind == "rowOrColParity":
            spec["type"], spec["params"] = "inRowOrCol", {"axis": params.get("axis"), "parity": params.get("parity")}
        elif kind == "someoneAtDirectionDistance":
            vertical = params.get("direction") in ("north", "south")
            distance = params.get("distance") or None
            kept = {k: params[k] for k in ("property", "targetId", "objectTypeId", "customClue", "conditions", "conditionJoiner") if k in params}
            spec["type"] = "someoneAtOffset"
            spec["params"] = {
                **kept,
                "rowDirection": params.get("direction") if vertical else "",
                "rows": distance if vertical else None,
                "colDirection": "" if vertical else params.get("direction"),
                "cols": None if vertical else distance,
            }
        elif kind == "sameFloor":
            spec["type"], spec["params"] = "sharesWith", {"relation": "same", "axis": "floor", "targetId": params.get("targetId")}
        elif kind == "aloneInRoom":
            spec["type"], spec["params"] = "inOwnRoom", {"who": "nobody", **({"zoneId": params["zoneId"]} if params.get("zoneId") else {})}
        elif kind in ("someoneInRoomWithProperty", "aloneWithPersonProperty"):
            who = "someone" if kind == "someoneInRoomWithProperty" else "only"
            spec["type"], spec["params"] = "inOwnRoom", {"who": who, **_property_of(params)}
        elif kind == "aloneWithPerson":
            target = params.get("targetId")
            people = target if isinstance(target, list) else [target] if target else []
            spec["type"], spec["params"] = "inOwnRoom", {"who": "only", "property": "oneOf", "personIds": people}
        elif kind == "allInOwnRoom":
            spec["type"] = "inOwnRoom"
            spec["params"] = {"who": "all", **_property_of(params), "includeSelf": params.get("includeSelf") is not False}
        elif kind == "onlyTheseInRoom":
            spec["type"] = "inOwnRoom"
            spec["params"] = {"who": "all", "includeSelf": False, "property": "oneOf", "personIds": params.get("personIds") or []}
        elif kind == "peopleInOwnRoom" and _fold_gender(params) is not None:
            spec["type"] = "inOwnRoom"
            spec["params"] = {"who": "count", "count": params.get("count") or 1, **_fold_gender(params)}
        elif kind == "peopleIn":
            axis = params.get("axis") if params.get("axis") in ("row", "col") else "room"
            place = {"zoneId": params.get("zoneId")} if axis == "room" else {"index": params.get("index")}
            spec["type"], spec["params"] = "peopleCount", {"count": params.get("count"), "axis": axis, **place}
        elif kind == "exactlyNWithProperty":
            spec["type"] = "peopleCount"
            spec["params"] = {"count": params.get("count") or 1, "axis": "anywhere", **_property_of(params)}
        elif kind == "noOneWithProperty" and _fold_gender(params) is not None:
            room = bool(params.get("zoneId"))
            spec["type"] = "peopleCount"
            spec["params"] = {"count": 0, "axis": "room" if room else "anywhere", **({"zoneId": params["zoneId"]} if room else {}), **_fold_gender(params)}
        elif kind == "objectInRoom":
            types = params.get("objectTypeId")
            target = [{"object": t} for t in types] if isinstance(types, list) else {"object": types}
            spec["type"], spec["params"] = "sharesWith", {"relation": "same", "axis": "room", "targetId": target}
        else:
            return
        changed += 1

    for card in draft.get("cards") or []:
        for extra in card.get("extra") or []:
            fix(extra)
    for extra in draft.get("general") or []:
        fix(extra)
    return changed


def load_draft(number: int) -> dict | None:
    path = draft_path(number)
    if not path.exists():
        return None
    draft = json.loads(path.read_text(encoding="utf-8"))
    upgrade_clue_types(draft)  # una bozza fatta con un'app più vecchia si apre con i tipi di indizio di oggi
    return draft


def convert_old_drafts() -> list[tuple[int, int]]:
    """Riscrive su disco le bozze che hanno indizi col menu di un tipo vecchio (vedi `upgrade_clue_types`). Prima copia ogni file
    toccato in `bozze_prima_della_conversione/`, senza sovrascrivere una copia già fatta. Dà (numero della bozza, indizi cambiati)."""
    done = []
    backup = drafts_dir().parent / "bozze_prima_della_conversione"
    for path in sorted(drafts_dir().glob("*.json")):
        draft = json.loads(path.read_text(encoding="utf-8"))
        count = upgrade_clue_types(draft)
        if not count:
            continue
        backup.mkdir(exist_ok=True)
        if not (backup / path.name).exists():
            shutil.copy2(path, backup / path.name)
        save_draft(draft)
        done.append((int(draft["number"]), count))
    return done


def save_draft(draft: dict) -> None:
    draft_path(int(draft["number"])).write_text(json.dumps(draft, ensure_ascii=False, indent=1), encoding="utf-8")


# i pezzi degli scacchi che un ruolo può essere (gli stessi di `CHESS_PIECES` in src/model/roles.js) e le direzioni del pedone
ROLE_PIECES = ("pawn", "knight", "bishop", "rook", "queen", "king")
PIECE_FACINGS = ("north", "south")
ROLE_RULES = ("none", "inNoble", "notInNoble", "onePerSector", "onRoleCell")  # come in src/model/roles.js
CHESS_ROLES = (  # il preset «Pezzi degli scacchi» dell'editor (nome, pezzo, direzione)
    ("Pedone", "pawn", "north"), ("Cavallo (scacchi)", "knight", None), ("Alfiere", "bishop", None),
    ("Torre", "rook", None), ("Regina", "queen", None), ("Re", "king", None),
)


def blank_draft(number: int, title: str = "") -> dict:
    return {
        "number": number, "title": title, "rows": 0, "cols": 0, "cells": [], "edges": [], "rooms": [], "cards": [],
        "culprit": "", "placements": [], "unsupported": [], "notes": "", "boxes": {},
        "roles": {"everyone": False, "defs": [], "counts": {}},
    }


# ----------------------------------------------------------------------------------------------- dalla lettura automatica


def auto_draft(entry: dict) -> dict:
    """La bozza che il lettore ricava dalle foto del caso (griglia + schede). Tutto è da controllare."""
    from . import characters, imageio, pipeline, schematic

    draft = blank_draft(entry["number"], entry.get("title", ""))
    if entry["mappa"]:
        page = imageio.load(config.data_dir() / entry["mappa"][0])
        box = schematic.locate(page)
        sch = schematic.read(page, box) if box else None
        if sch is not None:
            rooms = sch.rooms()
            draft["rows"], draft["cols"] = sch.rows, sch.cols
            draft["cells"] = [
                [
                    {
                        "inside": bool(sch.inside[r, c]),
                        "blocked": bool(sch.blocked[r, c]),
                        "room": int(max(rooms[r, c], 0)),
                        "object": "",
                    }
                    for c in range(sch.cols)
                ]
                for r in range(sch.rows)
            ]
            for mark in sch.marks:  # rettangoli arrotondati: oggetti occupabili, tipo da scegliere
                for r, c in mark:
                    draft["cells"][r][c]["object"] = "?"
            draft["rooms"] = [{"name": f"Stanza {i + 1}"} for i in range(int(rooms.max()) + 1)] or [{"name": "Stanza 1"}]
    if entry["personaggi"]:
        page = pipeline._load_upright(entry["personaggi"][0])
        cards = characters.read_cards(page)
        names, _ = characters.mentioned(cards)
        for card in cards:
            draft["cards"].append(
                {"letter": card.letter, "name": card.name if card.name_conf >= 60 else "", "sentence": card.sentence, "victim": card.victim, "conf": round(card.sentence_conf)}
            )
            draft["boxes"][card.letter] = list(card.box)
        # i nomi citati nelle frasi riempiono i nomi vuoti con la stessa iniziale
        for name in names:
            for card in draft["cards"]:
                if not card["name"] and card["letter"] == name[:1].upper():
                    card["name"] = name
                    break
        draft["page_size"] = list(page.shape[1::-1])
        draft["letters_by_name"] = bool(cards) and all(c.by_name for c in cards)
    # assassino e posizioni (pagina dei passaggi) costano un minuto per caso: si leggono a richiesta, dalla pagina di correzione
    return draft


def read_solution(draft: dict, entry: dict) -> list[str]:
    """Legge dalla pagina dei passaggi l'assassino e le posizioni finali e li scrive nella bozza (sostituisce quelli che c'erano).

    Usa le schede e la griglia della bozza (corrette a mano, se è il caso): le lettere da cercare e le dimensioni attese.
    Ritorna i problemi incontrati, che la pagina di correzione mostra: la lettura va controllata sulla foto."""
    from . import pipeline, solution

    if not entry.get("passaggi"):
        return ["pagina dei passaggi non abbinata a questo caso"]
    number = int(draft["number"])
    index = 0 if number % 2 == 1 else 1  # due casi per pagina: i dispari sopra, i pari sotto
    letters = [c["letter"] for c in draft["cards"]] or list("ABCDEFGHV")
    plausible = 5 <= int(draft.get("rows") or 0) <= 10 and 5 <= int(draft.get("cols") or 0) <= 10  # una griglia letta storta (3×7) farebbe sbagliare la cornice
    dims = [(draft["rows"], draft["cols"]) if plausible else None] * 2
    best, best_score = None, -1
    for name in entry["passaggi"]:  # più foto della stessa pagina: si tiene la lettura migliore
        page = pipeline._load_upright(name)
        results = solution.read_page(page, letters, dims, only=index)
        case = results[index] if index < len(results) else results[-1]
        score = len(case.pawns) + (3 if case.culprit_name else 0)
        if score > best_score:
            best, best_score = (name, case), score
    name, case = best
    draft["culprit"] = solution.culprit_letter(case.culprit_name, draft["cards"])
    order_issue = solution.alphabetical_issue(draft["cards"])
    if order_issue:
        case.issues.append(order_issue)
    draft["placements"] = [
        {"letter": p.letter, "row": p.row, "col": p.col, "conf": round(p.conf), "margin": round(p.margin, 2), "fr": [round(p.fr[0], 2), round(p.fr[1], 2)], "via": p.via, "color": [round(v, 4) for v in p.color]}
        for p in sorted(case.pawns, key=lambda p: p.letter)
        if p.row and p.col
    ]
    issues = list(case.issues)
    if case.culprit_name and not draft["culprit"]:
        issues.append(f"assassino: letto «{case.culprit_name}», ma non corrisponde a nessuna scheda")
    draft["solution_source"] = {"file": name, "culprit_name": case.culprit_name, "issues": issues, "lattice": case.lattice}
    return issues


# ----------------------------------------------------------------------------------------------- montaggio


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9à-ÿ ]", "", text.lower()).strip()


def card_names(draft: dict) -> list[str]:
    """Il nome con cui ogni scheda entra nel caso: quello scritto, o «Personaggio X» se manca."""
    names = []
    for card in draft["cards"]:
        names.append((card.get("name") or "").strip() or f"Personaggio {card['letter']}")
    return names


_catalog_cache: dict = {}


def clue_catalog() -> list[dict]:
    """I tipi di indizio che si possono comporre col menu (id, nome, parametri), letti dall'app (`tools/ml-catalog.mjs`, serve Node)."""
    if "types" not in _catalog_cache:
        node = shutil.which("node")
        if node is None:
            raise RuntimeError("Node non è installato: serve per leggere i tipi di indizio dell'app")
        done = subprocess.run([node, str(REPO_ROOT / "tools" / "ml-catalog.mjs")], capture_output=True, text=True, encoding="utf-8", timeout=60, cwd=REPO_ROOT, check=False)
        if done.returncode != 0:
            raise RuntimeError(f"il ponte dei tipi di indizio è uscito con {done.returncode}: {done.stderr.strip()}")
        _catalog_cache["types"] = json.loads(done.stdout)["types"]
    return _catalog_cache["types"]


def parse_cards(draft: dict) -> list[dict]:
    """Per ogni scheda: indizi, pezzi non capiti, codici non supportati (la grammatica sulla frase scritta nella bozza).

    Gli indizi composti col menu (`extra`: [{type, negate, params}], con i bersagli simbolici {name|object|room}) si aggiungono a quelli
    letti dalla frase; un pezzo non capito che la persona ha detto di aver coperto col menu (`covered`) non è più un problema."""
    names = card_names(draft)
    rooms = [r["name"] for r in draft["rooms"]]
    out = []
    for card in draft["cards"]:
        # `manual`: gli indizi della scheda sono SOLO quelli composti a mano; la frase resta scritta ma non viene interpretata
        parsed = parse_sentence("" if card.get("manual") else card.get("sentence", ""), names, rooms)
        extra = [e for e in card.get("extra") or [] if isinstance(e, dict) and e.get("type")]
        covered = set(card.get("covered") or [])
        if extra or card.get("noClues") or card.get("manual"):
            covered.add("")  # una scheda con un indizio composto a mano, o dichiarata «senza indizi», non è «vuota»
        clues = parsed.clues + [{"type": e["type"], "params": e.get("params") or {}, "negate": bool(e.get("negate")), "manual": True} for e in extra]
        out.append({"clues": clues, "unknown": [u for u in parsed.unknown if u not in covered], "unsupported": parsed.unsupported, "victim": parsed.victim})
    return out


def assemble(draft: dict) -> tuple[dict | None, list[dict], list[str], list[dict]]:
    """(caso dell'app o None, soluzione stampata [{name,row,col}] da 0, problemi, analisi di ogni scheda)."""
    problems: list[str] = []
    rows, cols = int(draft.get("rows") or 0), int(draft.get("cols") or 0)
    cards = draft["cards"]
    analysis = parse_cards(draft)
    if rows < 2 or cols < 2 or not draft["cells"]:
        return None, [], ["la griglia non c'è"], analysis
    if len(cards) < 2:
        return None, [], ["servono almeno due schede"], analysis

    names = card_names(draft)
    if len({n.lower() for n in names}) != len(names):
        problems.append("due schede hanno lo stesso nome")
    victims = [i for i, c in enumerate(cards) if c.get("victim") or analysis[i]["victim"]]
    if len(victims) != 1:
        problems.append(f"serve una sola vittima (ora {len(victims)})")

    zone_ids = [f"zone_{i}" for i in range(len(draft["rooms"]))]
    zones = [
        {"id": zone_ids[i], "name": room["name"] or f"Stanza {i + 1}", "color": ROOM_COLORS[i % len(ROOM_COLORS)], "textureId": "hatch"}
        for i, room in enumerate(draft["rooms"])
    ]
    for zone, room in zip(zones, draft["rooms"]):  # area nobile (corona) e terreno speciale (mare, nave)
        if room.get("noble"):
            zone["kind"] = "noble"
        if room.get("terrain") in ("water", "ship"):
            zone["terrain"] = room["terrain"]
        if room.get("floating"):  # nave di posizione ignota: [larghezza, altezza]; la mappa la mostra dov'è nella soluzione
            zone["floating"] = {"width": int(room["floating"][0]), "height": int(room["floating"][1])}
        if room.get("nameHidden"):  # il «???» dei pirati: quale stanza sia si deduce (indizio inPlaceNamed)
            zone["nameHidden"] = True
    objects, grid_cells = [], []
    floors = floor_types()
    for r in range(rows):
        line = []
        for c in range(cols):
            cell = draft["cells"][r][c]
            usable = cell["inside"] and not cell["blocked"]
            obj_id = None
            rug_id = None
            # un tappeto sotto un altro oggetto (`under`): nella casella il pezzo in cima è `objectId`, quello per terra `rugId`
            under = cell.get("under") if usable else None
            if under and under not in floors:
                problems.append(f"in R{r + 1} C{c + 1} «{under}» non può stare sotto un oggetto (solo i tappeti)")
                under = None
            if under and cell.get("object") in floors:
                problems.append(f"in R{r + 1} C{c + 1} ci sono due tappeti")
                under = None
            if under and not cell.get("object"):  # nessun oggetto sopra: il tappeto è l'oggetto della casella
                obj_id = f"obj_{r}_{c}"
                objects.append({"id": obj_id, "typeId": under, "row": r, "col": c})
                under = None
            if usable and cell.get("object"):
                if cell["object"] == "?":
                    problems.append(f"oggetto senza tipo in R{r + 1} C{c + 1}")
                elif cell["object"] in EDGE_TYPE_IDS:
                    problems.append(f"in R{r + 1} C{c + 1} c'è una porta o finestra scelta come oggetto: si segna sul bordo, con lo strumento dei bordi")
                else:
                    obj_id = f"obj_{r}_{c}"
                    objects.append({"id": obj_id, "typeId": cell["object"], "row": r, "col": c})
                    if under and cell["object"] != "?":
                        rug_id = f"rug_{r}_{c}"
                        objects.append({"id": rug_id, "typeId": under, "row": r, "col": c})
            room = cell.get("room", 0)
            grid_cell = {"zoneId": zone_ids[room] if usable and 0 <= room < len(zone_ids) else None, "objectId": obj_id, "blocked": not usable}
            if rug_id:
                grid_cell["rugId"] = rug_id
            if usable and cell.get("seal"):  # i sigilli egizi (anubis, ra)
                grid_cell["seal"] = cell["seal"]
            line.append(grid_cell)
        grid_cells.append(line)

    # l'auto: due caselle vicine, una parte anteriore e una posteriore, unite da uno stesso `carId` (come le piazza l'editor dell'app)
    fronts = [o for o in objects if o["typeId"] == "car_front"]
    backs = [o for o in objects if o["typeId"] == "car_back"]
    for front in fronts:
        mate = next((b for b in backs if "carId" not in b and abs(b["row"] - front["row"]) + abs(b["col"] - front["col"]) == 1), None)
        if mate is None:
            problems.append(f"l'auto con la parte anteriore in R{front['row'] + 1} C{front['col'] + 1} non ha la parte posteriore in una casella vicina")
            continue
        front["carId"] = mate["carId"] = f"car_{front['row']}_{front['col']}"
    for back in backs:
        if "carId" not in back:
            problems.append(f"la parte posteriore di un'auto in R{back['row'] + 1} C{back['col'] + 1} non ha la parte anteriore in una casella vicina")

    # porte e finestre: pezzi di muro sul bordo di una casella (`edges`: tipo, riga e colonna da 0, lato N/E/S/W)
    def room_at(r: int, c: int):
        cell = draft["cells"][r][c]
        return cell.get("room", 0) if cell["inside"] and not cell["blocked"] else None

    seen: set[tuple[int, int, str]] = set()
    labels = edge_types()
    for edge in draft.get("edges") or []:
        kind, side = edge.get("type"), edge.get("side")
        r, c = edge.get("row"), edge.get("col")
        if kind not in EDGE_TYPE_IDS or side not in SIDE_STEP or not isinstance(r, int) or not isinstance(c, int) or not (0 <= r < rows and 0 <= c < cols):
            problems.append(f"una porta o finestra non è valida: {edge}")
            continue
        r, c, side = normalize_edge(r, c, side)
        dr, dc = SIDE_STEP[side]
        nr, nc = r + dr, c + dc
        outside = not (0 <= nr < rows and 0 <= nc < cols)
        here, there = room_at(r, c), None if outside else room_at(nr, nc)
        where = f"R{r + 1} C{c + 1}, lato {SIDE_NAME[side]}"
        name = labels.get(kind, kind).lower()
        if here is None and there is None:
            problems.append(f"{name} in {where}: nessuna delle due caselle è libera")
        elif not outside and here == there:
            problems.append(f"{name} in {where}: non è su un muro (le due caselle sono nella stessa stanza)")
        elif (r, c, side) in seen:
            problems.append(f"due porte o finestre sullo stesso muro in {where}")
        else:
            seen.add((r, c, side))
            objects.append({"id": f"edge_{r}_{c}_{side}", "typeId": kind, "row": r, "col": c, "side": side})

    # oggetti sull'INCROCIO di quattro caselle (i gatti egizi): `corners`, riga e colonna da 0 della casella in alto a sinistra;
    # nessuna casella li referenzia con `objectId`
    taken: set[tuple[int, int]] = set()
    for item in draft.get("corners") or []:
        kind, r, c = item.get("type"), item.get("row"), item.get("col")
        if kind not in object_types() or kind in EDGE_TYPE_IDS or not isinstance(r, int) or not isinstance(c, int) or not (0 <= r < rows - 1 and 0 <= c < cols - 1):
            problems.append(f"un oggetto su un incrocio non è valido: {item}")
        elif (r, c) in taken:
            problems.append(f"due oggetti sullo stesso incrocio in R{r + 1} C{c + 1}")
        else:
            taken.add((r, c))
            objects.append({"id": f"corner_{r}_{c}", "typeId": kind, "row": r, "col": c, "corner": True})

    ids = [f"char_{card['letter']}" for card in cards]
    by_name = {n.lower(): ids[i] for i, n in enumerate(names)}
    zone_by_name = {z["name"].lower(): z["id"] for z in zones}

    # i ruoli nascosti (anche i pezzi degli scacchi): nella bozza si chiamano per NOME, come le stanze e le persone
    roles_draft = draft.get("roles") if isinstance(draft.get("roles"), dict) else {}
    role_ids: dict[str, str] = {}
    role_list: list[dict] = []
    for i, item in enumerate(d for d in roles_draft.get("defs") or [] if isinstance(d, dict)):
        role_name = str(item.get("name") or "").strip()
        if not role_name:
            problems.append("un ruolo non ha il nome")
            continue
        if role_name.lower() in role_ids:
            problems.append(f"due ruoli hanno lo stesso nome «{role_name}»")
            continue
        rule = item.get("rule") if item.get("rule") in ROLE_RULES else "none"
        role = {"id": f"role_{i}", "name": role_name, "rule": rule}
        piece = item.get("piece") or None
        if piece is not None and piece not in ROLE_PIECES:
            problems.append(f"il ruolo «{role_name}» ha un pezzo che non esiste: {piece}")
            piece = None
        if piece:
            role["piece"] = piece
            if piece == "pawn":
                role["facing"] = item.get("facing") if item.get("facing") in PIECE_FACINGS else "north"
        role_ids[role_name.lower()] = role["id"]
        role_list.append(role)

    # le caselle riservate a un ruolo (le mansioni della preistoria): `roleCell` = nome del ruolo
    for r in range(rows):
        for c in range(cols):
            wanted = str(draft["cells"][r][c].get("roleCell") or "").strip()
            if not wanted:
                continue
            if wanted.lower() in role_ids:
                grid_cells[r][c]["roleCell"] = role_ids[wanted.lower()]
            else:
                problems.append(f"in R{r + 1} C{c + 1}: il ruolo «{wanted}» non è nella lista dei ruoli")

    def resolve_role(value, card_index: int | None):
        if isinstance(value, list):
            return [found for found in (resolve_role(x, card_index) for x in value) if found]
        if value == "*":
            return "*"
        found = role_ids.get(str(value).lower())
        if not found:
            problems.append(f"{who(card_index)}: il ruolo «{value}» non è nella lista dei ruoli")
        return found

    def who(card_index: int | None) -> str:
        return f"scheda {cards[card_index]['letter']}" if card_index is not None else "indizio generale"

    def resolve_target(target: dict | None, card_index: int | None) -> str | None:
        if target is None:
            return None
        if "name" in target:
            found = by_name.get(target["name"].lower())
            if not found:
                problems.append(f"{who(card_index)}: il nome «{target['name']}» non corrisponde a nessuna scheda")
            return found
        if "object" in target:
            return "objtype:" + target["object"]
        if "room" in target:
            found = zone_by_name.get(target["room"].lower())
            if not found:
                problems.append(f"{who(card_index)}: la stanza «{target['room']}» non è nella lista delle stanze")
            return found
        return None

    def resolve_params(params: dict, card_index: int | None) -> dict:
        out = {}
        for key, value in params.items():
            if key == "target":
                out["targetId"] = resolve_target(value, card_index)
            elif key == "roleId":
                out["roleId"] = resolve_role(value, card_index)
            elif key == "room":
                out["zoneId"] = zone_by_name.get(str(value).lower())
                if out["zoneId"] is None:
                    problems.append(f"{who(card_index)}: la stanza «{value}» non è nella lista delle stanze")
            elif key == "conditions" and isinstance(value, list):  # «più condizioni»: ogni condizione è un indizio `hasProperty`
                out[key] = []
                for condition in value:
                    if not isinstance(condition, dict):
                        continue
                    built = {"type": condition.get("type") or "hasProperty", "params": resolve_params(condition.get("params") or {}, card_index)}
                    if condition.get("negate"):
                        built["negate"] = True
                    out[key].append(built)
            elif key in ("a", "b", "customClue") and isinstance(value, dict) and "type" in value:
                out[key] = {"type": value["type"], "params": resolve_params(value.get("params", {}), card_index)}
                if value.get("negate"):
                    out[key]["negate"] = True
            elif isinstance(value, list) and value and all(isinstance(x, dict) for x in value):  # più bersagli (un insieme di stanze)
                out[key] = [found for found in (resolve_target(x, card_index) for x in value) if found]
            elif isinstance(value, dict) and any(k in value for k in ("name", "object", "room")):  # un bersaglio scelto col menu
                out[key] = resolve_target(value, card_index)
            else:
                out[key] = value
        return out

    clues = []
    use_own_words = (draft.get("wording") or default_wording()) == "mio"
    unsupported: list[str] = list(draft.get("unsupported") or [])
    for i, item in enumerate(analysis):
        if item["unknown"]:
            problems.append(f"scheda {cards[i]['letter']}: frase non capita ({'; '.join(u for u in item['unknown'] if u) or 'vuota'})")
        for code in item["unsupported"]:
            if code not in unsupported:
                unsupported.append(code)
        for clue in item["clues"]:
            built = {"id": f"clue_{i}_{len(clues)}", "characterId": ids[i], "type": clue["type"], "params": resolve_params(clue["params"], i)}
            if clue.get("negate"):
                built["negate"] = True
            if use_own_words and clue.get("source"):
                built["text"] = clue["source"]  # le parole scritte dalla persona, non quelle scelte dall'app
            clues.append(built)

    # gli indizi generali (un fatto sulla scena, di nessun personaggio) composti col menu: `general` della bozza
    for k, item in enumerate(e for e in draft.get("general") or [] if isinstance(e, dict) and e.get("type")):
        built = {"id": f"clue_g{k}", "characterId": None, "type": item["type"], "params": resolve_params(item.get("params") or {}, None)}
        if item.get("negate"):
            built["negate"] = True
        clues.append(built)

    characters = [
        {
            "id": ids[i], "name": names[i], "iconId": "construction", "isVictim": i in victims, "bio": "",
            "color": CHARACTER_COLORS[i % len(CHARACTER_COLORS)], "gender": cards[i].get("gender") if cards[i].get("gender") in ("male", "female") else None,
        }
        for i in range(len(cards))
    ]
    puzzle = {
        "schemaVersion": 11 if role_list else 4, "id": f"puzzle_ml_{draft['number']:03d}", "title": draft.get("title") or f"Caso {draft['number']}",
        "author": "", "difficulty": "medium", "completed": False, "bestTimeSeconds": None, "briefing": "", "resolutionNote": "",
        "tense": "past", "createdAt": 0, "updatedAt": 0,
        "grid": {"size": {"rows": rows, "cols": cols}, "cells": grid_cells, "zones": zones, "objects": objects},
        "characters": characters, "clues": clues, "solution": {"placements": []}, "manualHints": [],
    }

    # più mappe in una (vagoni del treno, piani del grattacielo): nella bozza `first`/`last` partono da 1, come il resto
    sectors = draft.get("sectors") if isinstance(draft.get("sectors"), dict) else None
    if sectors and sectors.get("list"):
        puzzle["grid"]["sectorAxis"] = "row" if sectors.get("axis") == "row" else "col"
        puzzle["grid"]["sectors"] = [
            {"id": f"sector_{i}", "name": item.get("name") or f"Mappa {i + 1}", "first": int(item["first"]) - 1, "last": int(item["last"]) - 1,
             **({"width": int(item["width"])} if item.get("width") else {})}
            for i, item in enumerate(sectors["list"])
        ]

    if role_list:
        counts = {}
        for role_name, n in (roles_draft.get("counts") or {}).items():
            if str(role_name).lower() in role_ids and isinstance(n, int) and n >= 0:
                counts[role_ids[str(role_name).lower()]] = n
        puzzle["roles"] = {"everyone": bool(roles_draft.get("everyone")), "defs": role_list, "counts": counts}
        # il ruolo di ogni scheda, se la bozza lo dice (la soluzione dell'autore: serve a chi legge, il giudizio non lo usa)
        declared = {}
        for i, card in enumerate(cards):
            if "role" in card:
                wanted = str(card.get("role") or "").strip().lower()
                if wanted and wanted not in role_ids:
                    problems.append(f"scheda {card['letter']}: il ruolo «{card['role']}» non è nella lista dei ruoli")
                declared[ids[i]] = role_ids.get(wanted)
        if declared:
            puzzle["solution"]["roles"] = declared

    printed: list[dict] = []
    letter_to_name = {card["letter"]: names[i] for i, card in enumerate(cards)}
    for item in draft.get("placements") or []:
        name = letter_to_name.get(item.get("letter"))
        if name and item.get("row") and item.get("col"):
            printed.append({"name": name, "row": int(item["row"]) - 1, "col": int(item["col"]) - 1})
    return puzzle, printed, problems, analysis


# Il tetto di tempo della ricerca quando si controlla una bozza (dal tool di revisione, a ogni salvataggio): una bozza ancora
# aperta, con pochi indizi, farebbe esplorare al solver milioni di casi (minuti) prima di dire «non so». I casi completi finora
# si risolvono in pochi secondi, ma un 12×12 con indizi deboli chiede più di tre minuti (caso 77).
CHECK_TIME_MS = 240_000


def check(draft: dict) -> dict:
    """Montaggio + giudizio del solver. `verdict`: ok | da_correggere | non_valido."""
    puzzle, printed, problems, analysis = assemble(draft)
    result: dict = {"problems": problems, "cards": analysis, "report": None, "unsupported": draft.get("unsupported") or []}
    if puzzle is None:
        result["verdict"] = "non_valido"
        return result
    result["unsupported"] = sorted(set(result["unsupported"]) | {c for a in analysis for c in a["unsupported"]})
    try:
        report = validate_case(puzzle, printed or None, time_ms=CHECK_TIME_MS, timeout=CHECK_TIME_MS / 1000 + 60)
    except Exception as error:  # Node assente, ponte rotto: si dice, non si inventa
        result["problems"].append(f"solver non raggiungibile: {error}")
        result["verdict"] = "non_valido"
        return result
    result["report"] = report
    complete = len(printed) == len(draft["cards"]) and bool(draft.get("culprit"))
    good = report.get("ok") and not problems and not result["unsupported"] and complete
    by_solver = [p["letter"] for p in draft.get("placements") or [] if p.get("via") == "solver"]
    if by_solver:  # una posizione scelta dal solver non può poi dimostrare che il solver ha ragione
        result["problems"].append("posizioni scelte dal solver (" + ", ".join(by_solver) + "): confrontale con la foto e correggile a mano se serve")
        good = False
    result["verdict"] = "ok" if good else "da_correggere"
    result["printed_complete"] = complete
    return result


def _doubtful(p: dict) -> bool:
    return p.get("conf", 100) < 60 or p.get("margin", 0) > 0.3 or p.get("via") == "testo"


def refine_with_solver(draft: dict) -> dict:
    """Il solver come arbitro fra caselle vicine: se il caso (come scritto nella bozza) ha UNA soluzione, ogni pedina dubbia (lettera
    letta con poca sicurezza, vicina a un bordo, spostata dal testo) che la soluzione mette in una casella a meno di una casella di distanza
    dalla posizione fotografata viene portata lì. Le pedine sicure non si toccano, e se non coincidono con la soluzione si lascia il dubbio
    all'esito (`mismatches`). Segna `via: "solver"`: il verdetto non diventa `ok` finché non le confermi a mano.
    Ritorna {changed:[{letter,from,to}], notes:[…]}; modifica `draft["placements"]`."""
    import math

    notes: list[str] = []
    puzzle, _, problems, _ = assemble(draft)
    if puzzle is None:
        return {"changed": [], "notes": ["il caso non è ancora completo: " + "; ".join(problems)]}
    try:
        report = validate_case(puzzle, None, time_ms=CHECK_TIME_MS)
    except Exception as error:
        return {"changed": [], "notes": [f"solver non raggiungibile: {error}"]}
    if not report.get("unique"):
        count = report.get("solutionCount")
        return {"changed": [], "notes": [f"il caso ha {count if count is not None else 'nessuna'} soluzioni: il solver non può arbitrare (finisci prima le schede)"]}
    names = dict(zip((c["letter"] for c in draft["cards"]), card_names(draft)))
    solved = {s["name"]: (s["row"] + 1, s["col"] + 1) for s in report["solution"]}
    changed = []
    for p in draft.get("placements") or []:
        target = solved.get(names.get(p["letter"], ""))
        if not target or not p.get("row") or not p.get("col"):
            continue
        here = (int(p["row"]), int(p["col"]))
        if here == target:
            continue
        fr = p.get("fr")
        close = fr is not None and math.hypot(fr[0] - target[0], fr[1] - target[1]) <= 1.0
        if _doubtful(p) and close:
            changed.append({"letter": p["letter"], "from": list(here), "to": list(target)})
            p["row"], p["col"], p["via"] = target[0], target[1], "solver"
        elif _doubtful(p):
            notes.append(f"{p['letter']}: la soluzione la mette in R{target[0]} C{target[1]}, lontano da R{here[0]} C{here[1]} (letta): controlla la foto")
        else:
            notes.append(f"{p['letter']}: letta in R{here[0]} C{here[1]} con sicurezza, ma la soluzione trovata dal solver è R{target[0]} C{target[1]}: o la lettura o gli indizi sono sbagliati")
    return {"changed": changed, "notes": notes}


def accept(draft: dict) -> dict:
    """Scrive il record `lavoro/record/NNN.record.json` col caso corretto. `verificato` solo se tutto torna (è un caso d'oro)."""
    outcome = check(draft)
    puzzle, printed, _, _ = assemble(draft)
    record = new_record(int(draft["number"]), puzzle)
    record["source"]["title"] = draft.get("title", "")
    culprit_letter = draft.get("culprit") or ""
    names = {c["letter"]: n for c, n in zip(draft["cards"], card_names(draft))}
    record["printed"] = {"culprit": names.get(culprit_letter), "placements": printed, "steps": []}
    record["unsupported"] = outcome["unsupported"]
    record["extraction"]["report"] = outcome["report"]
    record["extraction"]["issues"] = outcome["problems"]
    status = "verificato" if outcome["verdict"] == "ok" else "incerto"
    record["extraction"]["status"] = status
    if puzzle is None:
        record["extraction"]["status"] = "scartato"
    out_dir = config.work_dir() / "record"
    out_dir.mkdir(exist_ok=True)
    path = out_dir / f"{int(draft['number']):03d}.record.json"
    save_record(record, path)
    return {"status": record["extraction"]["status"], "path": str(path), "verdict": outcome["verdict"]}

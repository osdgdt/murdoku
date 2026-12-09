"""Un caso trascritto a mano dalle foto, in forma compatta → bozza → solver → record (se tutto torna).

    python -m reader.transcribe caso.json            # salva la bozza, controlla; se il solver conferma, scrive il record
    python -m reader.transcribe caso.json --lento    # ricerca del solver fino a un'ora (griglie grandi)
    python -m reader.transcribe caso.json --prova    # controlla soltanto, senza scrivere niente
    python -m reader.transcribe --catalogo           # i tipi di indizio, oggetto e bordo che si possono scrivere

Righe e colonne partono da 1 e si scrivono "R2C3". Il formato:

    {"number": 7, "title": "…",
     "map": ["AAABBB", "AA#B..", …],          una riga per riga; lettera = stanza, "." = fuori dalla mappa, "#" = casella inutilizzabile
     "rooms": {"A": "Cucina", "B": {"name": "Camera", "noble": true}},            anche "terrain": "water" | "ship"; nave di posizione ignota: "floating": [larghezza, altezza]
                                                                                  una stanza «???»: "nameHidden": true (col nome vero), indizio inPlaceNamed {"placeName": "…"}
     "objects": {"barrel": ["R1C1", "R2C3"], "carpet": ["R3C3"]},                 un tappeto sotto un altro oggetto: in "rugs"
     "rugs": {"carpet": ["R4C4"]},
     "corners": {"cat": ["R2C1"]},                                                oggetti sull'incrocio di quattro caselle: si scrive quella in alto a sinistra
     "doors": ["R1C3 E"], "windows": ["R1C1 N"],                                  casella e lato N/E/S/W
     "cards": [{"name": "Anna", "gender": "female", "sentence": "parola per parola",
                "clues": [{"type": "…", "params": {…}, "negate": false}]},        senza "clues" la frase la legge la grammatica
               {"name": "Vilfredo", "gender": "male", "victim": true, "sentence": "…"}],
     "general": [{"type": "…", "params": {…}}],
     "culprit": "Anna",
     "solution": {"Anna": "R1C1", "Vilfredo": "R2C2"},
     "roles": {"everyone": true, "defs": [{"name": "Nobile", "rule": "inNoble"}], "counts": {"Nobile": 2}},
     "seals": {"anubis": ["R1C1"], "ra": []}, "roleCells": {"Cacciatore": ["R2C2"]},
     "sectors": {"axis": "col", "list": [{"name": "Vagone 1", "first": 1, "last": 5}]},
     "unsupported": [], "notes": ""}

Nei parametri i bersagli sono simbolici: {"target": {"name": "Anna"}} / {"object": "barrel"} / {"room": "Cucina"} (diventa targetId);
"room": "Cucina" diventa zoneId; "roleId" è il nome del ruolo. Le lettere delle schede sono le iniziali (V = la vittima).
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

from . import config, draft as D

_CELL = re.compile(r"^R(\d+)C(\d+)$", re.IGNORECASE)


def cell_of(text: str) -> tuple[int, int]:
    """"R2C3" → (2, 3), da 1."""
    found = _CELL.match(str(text).replace(" ", ""))
    if not found:
        raise ValueError(f"casella scritta male: «{text}» (si scrive R2C3)")
    return int(found.group(1)), int(found.group(2))


def build(case: dict) -> dict:
    """La bozza del tool di correzione, dal formato compatto."""
    draft = D.blank_draft(int(case["number"]), case.get("title", ""))
    lines = case["map"]
    rows, cols = len(lines), max(len(line) for line in lines)
    if any(len(line) != cols for line in lines):
        raise ValueError("le righe della mappa non sono lunghe uguali")
    letters = list(case["rooms"])
    for key in letters:
        room = case["rooms"][key]
        draft["rooms"].append({"name": room} if isinstance(room, str) else dict(room))
    cells = []
    for line in lines:
        out = []
        for char in line:
            if char not in (".", "#") and char not in letters:
                raise ValueError(f"nella mappa c'è «{char}», che non è in rooms")
            out.append({"inside": char != ".", "blocked": char == "#", "room": letters.index(char) if char in letters else 0, "object": ""})
        cells.append(out)
    draft.update(rows=rows, cols=cols, cells=cells)

    def at(text: str) -> dict:
        r, c = cell_of(text)
        if not (1 <= r <= rows and 1 <= c <= cols):
            raise ValueError(f"la casella {text} è fuori dalla griglia {rows}×{cols}")
        return cells[r - 1][c - 1]

    def usable(text: str) -> dict:
        cell = at(text)
        if not cell["inside"] or cell["blocked"]:
            raise ValueError(f"{text}: la casella è fuori mappa o inutilizzabile, non può avere oggetti o segni")
        return cell

    known = D.object_types()
    for key, target in (("objects", "object"), ("rugs", "under")):
        for type_id, places in (case.get(key) or {}).items():
            if type_id not in known:
                raise ValueError(f"oggetto sconosciuto: {type_id}")
            for place in places:
                cell = usable(place)
                if cell.get(target):
                    raise ValueError(f"{place}: due oggetti nella stessa casella")
                cell[target] = type_id
    for kind, places in (case.get("seals") or {}).items():
        for place in places:
            usable(place)["seal"] = kind
    for role, places in (case.get("roleCells") or {}).items():
        for place in places:
            usable(place)["roleCell"] = role
    for key, kind in (("doors", "door"), ("windows", "window")):
        for item in case.get(key) or []:
            place, side = str(item).split()
            r, c = cell_of(place)
            draft["edges"].append({"type": kind, "row": r - 1, "col": c - 1, "side": side.upper()})

    for type_id, places in (case.get("corners") or {}).items():
        if type_id not in known:
            raise ValueError(f"oggetto sconosciuto: {type_id}")
        for place in places:
            r, c = cell_of(place)
            if not (1 <= r < rows and 1 <= c < cols):
                raise ValueError(f"{place}: non è la casella in alto a sinistra di un incrocio nella griglia {rows}×{cols}")
            draft.setdefault("corners", []).append({"type": type_id, "row": r - 1, "col": c - 1})

    letter_of: dict[str, str] = {}
    for card in sorted(case["cards"], key=lambda c: (bool(c.get("victim")), c["name"].lower())):
        letter = "V" if card.get("victim") else card["name"][0].upper()
        while letter in letter_of.values():
            letter = chr(ord(letter) + 1)
        letter_of[card["name"]] = letter
        item = {"letter": letter, "name": card["name"], "sentence": card.get("sentence", ""), "victim": bool(card.get("victim")), "gender": card.get("gender")}
        if "clues" in card:
            item["manual"] = True
            item["extra"] = card["clues"]
        if "role" in card:
            item["role"] = card["role"]
        draft["cards"].append(item)

    culprit = case.get("culprit") or ""
    if culprit and culprit not in letter_of:
        raise ValueError(f"l'assassino «{culprit}» non è fra le schede")
    draft["culprit"] = letter_of.get(culprit, "")
    for name, place in (case.get("solution") or {}).items():
        if name not in letter_of:
            raise ValueError(f"in solution c'è «{name}», che non ha una scheda")
        r, c = cell_of(place)
        draft["placements"].append({"letter": letter_of[name], "row": r, "col": c})
    for key in ("general", "roles", "sectors", "unsupported", "notes", "wording"):
        if case.get(key):
            draft[key] = case[key]
    return draft


def summary(result: dict) -> str:
    report = result.get("report") or {}
    lines = [f"verdetto: {result['verdict']}"]
    lines += [f"  problema: {p}" for p in result["problems"]]
    if result.get("unsupported"):
        lines.append(f"  non supportato: {', '.join(result['unsupported'])}")
    if report:
        lines.append("  solver: " + json.dumps({k: v for k, v in report.items() if k not in ("human", "path")}, ensure_ascii=False)[:1500])
    return "\n".join(lines)


def catalog() -> str:
    out = ["TIPI DI INDIZIO (type [ambito] etichetta: parametri; * = facoltativo)"]
    out.append('Stanze nei parametri: UNA si scrive "room": "Nome" (anche dove sotto dice zoneId); PIÙ stanze "zoneId": [{"room": "Nome"}, …]')
    for kind in D.clue_catalog():
        params = []
        for p in kind["params"]:
            values = "=" + "|".join(str(v["value"]) for v in p.get("values") or []) if p.get("values") else ""
            params.append(f"{p['name']}{'*' if p.get('optional') else ''}:{p['kind']}{values}")
        out.append(f"{kind['id']} [{kind['scope']}] {kind['label']}: {', '.join(params)}")
    out.append("orClue (indizio di una scheda) e orGeneral (generale): params {joiner: or|and, a: {type, params, negate}, b: {type, params, negate}}")
    out.append("OGGETTI: " + ", ".join(f"{k} ({v})" for k, v in D.object_types().items()))
    out.append("BORDI: " + ", ".join(D.edge_types()))
    return "\n".join(out)


def main(argv: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    argv = config.take_data_option(argv)
    if "--catalogo" in argv:
        print(catalog())
        return 0
    only_check = "--prova" in argv
    if "--lento" in argv:  # griglie grandi con indizi deboli: un'ora di ricerca invece di quattro minuti
        D.CHECK_TIME_MS = 3_600_000
    paths = [a for a in argv if a not in ("--prova", "--lento")]
    if len(paths) != 1:
        print(__doc__)
        return 2
    try:
        draft = build(json.loads(Path(paths[0]).read_text(encoding="utf-8")))
    except (ValueError, KeyError) as error:
        print(f"errore nel file: {type(error).__name__}: {error}")
        return 2
    if not only_check:
        D.save_draft(draft)
    result = D.check(draft)
    print(summary(result))
    if only_check:
        return 0 if result["verdict"] == "ok" else 1
    if result["verdict"] == "ok":
        print("record:", D.accept(draft)["status"])
        return 0
    print("bozza salvata, record non scritto")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

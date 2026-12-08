"""Il formato compatto della trascrizione a mano diventa la bozza e il caso dell'app."""

import pytest

from reader import draft as D
from reader import transcribe as T


def tiny():
    return {
        "number": 1,
        "title": "Prova",
        "map": ["AAB", "AAB", "A.#"],
        "rooms": {"A": "Sala", "B": {"name": "Camera", "noble": True}},
        "objects": {"chair": ["R1C1"]},
        "rugs": {"carpet": ["R2C1"]},
        "doors": ["R1C2 E"],
        "seals": {"ra": ["R2C2"]},
        "roles": {"everyone": False, "defs": [{"name": "Nobile", "rule": "inNoble"}], "counts": {"Nobile": 1}},
        "roleCells": {"Nobile": ["R1C3"]},
        "cards": [
            {"name": "Vilma", "victim": True, "gender": "female", "sentence": "La vittima."},
            {"name": "Anna", "gender": "female", "sentence": "Frase che la grammatica non sa.", "clues": [{"type": "onObjectType", "params": {"objectTypeId": "chair"}}]},
        ],
        "culprit": "Anna",
        "solution": {"Anna": "R1C1", "Vilma": "R2C2"},
    }


def test_formato_compatto_diventa_il_caso():
    puzzle, printed, problems, _ = D.assemble(T.build(tiny()))
    assert problems == []
    assert [c["name"] for c in puzzle["characters"]] == ["Anna", "Vilma"]
    assert [c["type"] for c in puzzle["clues"]] == ["onObjectType"]
    assert puzzle["grid"]["zones"][1]["kind"] == "noble"
    assert puzzle["grid"]["cells"][1][1]["seal"] == "ra"
    assert puzzle["grid"]["cells"][0][2]["roleCell"] == "role_0" and puzzle["roles"]["defs"][0]["rule"] == "inNoble"
    assert puzzle["grid"]["cells"][2][1]["blocked"] and puzzle["grid"]["cells"][2][2]["blocked"]
    assert {o["typeId"] for o in puzzle["grid"]["objects"]} == {"chair", "carpet", "door"}
    assert printed == [{"name": "Anna", "row": 0, "col": 0}, {"name": "Vilma", "row": 1, "col": 1}]


def test_i_vagoni_partono_da_zero_nel_caso():
    case = tiny()
    case["sectors"] = {"axis": "col", "list": [{"name": "Uno", "first": 1, "last": 2}, {"name": "Due", "first": 3, "last": 3}]}
    puzzle = D.assemble(T.build(case))[0]
    assert [(s["first"], s["last"]) for s in puzzle["grid"]["sectors"]] == [(0, 1), (2, 2)] and puzzle["grid"]["sectorAxis"] == "col"


@pytest.mark.parametrize("change", [{"objects": {"unicorn": ["R1C1"]}}, {"objects": {"chair": ["R3C2"]}}, {"culprit": "Zeno"}, {"map": ["AAZ", "AAB", "A.#"]}])
def test_gli_errori_di_scrittura_si_dicono(change):
    with pytest.raises(ValueError):
        T.build({**tiny(), **change})

"""La bozza corretta a mano → caso dell'app → giudizio del solver (serve Node, come test_validate)."""

import json
import shutil

import pytest

from reader import draft as D

needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="Node non installato")


def tiny_draft():
    """3×3, una stanza sola, due personaggi: Anna in una sedia, Bors (la vittima) sola con l'assassino."""
    cells = [[{"inside": True, "blocked": False, "room": 0, "object": ""} for _ in range(3)] for _ in range(3)]
    cells[0][0]["object"] = "chair"
    d = D.blank_draft(1, "Prova")
    d.update(rows=3, cols=3, cells=cells, rooms=[{"name": "Sala"}])
    d["cards"] = [
        {"letter": "A", "name": "Anna", "sentence": "Era seduta su una sedia.", "victim": False},
        {"letter": "V", "name": "Bors", "sentence": "La vittima. Era solo con l'assassino.", "victim": True},
    ]
    return d


def test_assemble_costruisce_il_caso():
    puzzle, printed, problems, analysis = D.assemble(tiny_draft())
    assert problems == []
    assert [c["name"] for c in puzzle["characters"]] == ["Anna", "Bors"]
    assert puzzle["characters"][1]["isVictim"] is True
    assert [c["type"] for c in puzzle["clues"]] == ["onObjectType"] and puzzle["clues"][0]["params"] == {"objectTypeId": "chair"}
    assert puzzle["grid"]["objects"] == [{"id": "obj_0_0", "typeId": "chair", "row": 0, "col": 0}]


def test_oggetto_senza_tipo_e_nome_sconosciuto_sono_problemi():
    d = tiny_draft()
    d["cells"][1][1]["object"] = "?"
    d["cards"][0]["sentence"] = "Era a sud di Zeno."
    _, _, problems, _ = D.assemble(d)
    assert any("senza tipo" in p for p in problems) and any("Zeno" in p for p in problems)


def test_frase_non_capita_e_non_supportata_si_vedono():
    d = tiny_draft()
    d["cards"][0]["sentence"] = "Mangiava una mela."
    _, _, problems, analysis = D.assemble(d)
    assert analysis[0]["unknown"] and any("non capita" in p for p in problems)
    d["cards"][0]["sentence"] = "Era seduta su una sedia o su un leone."
    assert D.check(d)["unsupported"] == ["animals"]


def test_i_luoghi_si_risolvono_per_nome():
    d = tiny_draft()
    d["cards"][0]["sentence"] = "Era nella Sala."
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == [] and puzzle["clues"][0]["params"] == {"zoneId": "zone_0"}


@needs_node
def test_check_chiama_il_solver():
    d = tiny_draft()
    d["culprit"] = "A"
    d["placements"] = [{"letter": "A", "row": 1, "col": 1}, {"letter": "V", "row": 2, "col": 2}]
    result = D.check(d)
    assert result["report"] is not None and result["verdict"] in ("ok", "da_correggere")


def test_solver_arbitro_sposta_solo_le_pedine_dubbie_vicine(monkeypatch):
    d = tiny_draft()
    d["placements"] = [
        {"letter": "A", "row": 1, "col": 1, "conf": 30, "margin": 0.2, "fr": [1.4, 1.0]},  # dubbia, vicina alla soluzione (R2 C1)
        {"letter": "V", "row": 3, "col": 3, "conf": 95, "margin": 0.1, "fr": [3.0, 3.0]},  # sicura e coincide
    ]
    report = {"unique": True, "solutionCount": 1, "solution": [{"name": "Anna", "row": 1, "col": 0}, {"name": "Bors", "row": 2, "col": 2}]}
    monkeypatch.setattr(D, "validate_case", lambda puzzle, printed=None, **kw: report)
    outcome = D.refine_with_solver(d)
    assert outcome["changed"] == [{"letter": "A", "from": [1, 1], "to": [2, 1]}]
    assert (d["placements"][0]["row"], d["placements"][0]["via"]) == (2, "solver")
    assert "via" not in d["placements"][1]


def test_solver_arbitro_non_tocca_pedine_sicure_ne_lontane(monkeypatch):
    d = tiny_draft()
    d["placements"] = [
        {"letter": "A", "row": 1, "col": 1, "conf": 30, "margin": 0.2, "fr": [1.0, 1.0]},  # dubbia ma la soluzione è lontana
        {"letter": "V", "row": 3, "col": 3, "conf": 95, "margin": 0.1, "fr": [3.0, 3.0]},  # sicura ma la soluzione dice altro
    ]
    report = {"unique": True, "solutionCount": 1, "solution": [{"name": "Anna", "row": 2, "col": 2}, {"name": "Bors", "row": 2, "col": 1}]}
    monkeypatch.setattr(D, "validate_case", lambda puzzle, printed=None, **kw: report)
    outcome = D.refine_with_solver(d)
    assert outcome["changed"] == [] and len(outcome["notes"]) == 2
    assert (d["placements"][0]["row"], d["placements"][1]["row"]) == (1, 3)


def test_senza_soluzione_unica_il_solver_non_arbitra(monkeypatch):
    d = tiny_draft()
    d["placements"] = [{"letter": "A", "row": 1, "col": 1, "conf": 30, "fr": [1.4, 1.0]}]
    monkeypatch.setattr(D, "validate_case", lambda puzzle, printed=None, **kw: {"unique": False, "solutionCount": 4, "solution": []})
    outcome = D.refine_with_solver(d)
    assert outcome["changed"] == [] and "4 soluzioni" in outcome["notes"][0]


def two_rooms_draft():
    """Come tiny_draft, ma con due stanze (colonna 0 e 1 nella prima, colonna 2 nella seconda): un muro in mezzo, fra le colonne 1 e 2."""
    d = tiny_draft()
    for r in range(3):
        d["cells"][r][2]["room"] = 1
    d["rooms"] = [{"name": "Sala"}, {"name": "Studio"}]
    return d


def test_porte_e_finestre_si_segnano_sul_bordo_e_diventano_oggetti_con_il_lato():
    d = two_rooms_draft()
    d["edges"] = [
        {"type": "door", "row": 1, "col": 1, "side": "E"},  # il muro fra le due stanze
        {"type": "window", "row": 0, "col": 0, "side": "N"},  # il bordo della mappa
        {"type": "window", "row": 2, "col": 2, "side": "S"},
    ]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    edges = [o for o in puzzle["grid"]["objects"] if o["typeId"] in ("door", "window")]
    assert [(o["typeId"], o["row"], o["col"], o["side"]) for o in edges] == [("door", 1, 1, "E"), ("window", 0, 0, "N"), ("window", 2, 2, "S")]
    # il bordo è scritto come nell'app: il lato W di una casella è il lato E di quella a sinistra
    d["edges"] = [{"type": "door", "row": 1, "col": 2, "side": "W"}]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    assert [(o["row"], o["col"], o["side"]) for o in puzzle["grid"]["objects"] if o["typeId"] == "door"] == [(1, 1, "E")]


def test_porta_non_su_un_muro_o_doppia_o_senza_caselle_libere_sono_problemi():
    d = two_rooms_draft()
    d["edges"] = [{"type": "door", "row": 1, "col": 0, "side": "E"}]  # fra due caselle della stessa stanza
    assert any("non è su un muro" in p for p in D.assemble(d)[2])
    d["edges"] = [{"type": "door", "row": 1, "col": 1, "side": "E"}, {"type": "window", "row": 1, "col": 2, "side": "W"}]  # lo stesso muro due volte
    assert any("stesso muro" in p for p in D.assemble(d)[2])
    d["edges"] = [{"type": "door", "row": 0, "col": 0, "side": "E"}, {"type": "table", "row": 0, "col": 0, "side": "N"}]
    assert any("non è valida" in p for p in D.assemble(d)[2])
    d = two_rooms_draft()
    d["cells"][0][0]["blocked"] = True
    d["cells"][0][1]["blocked"] = True
    d["edges"] = [{"type": "window", "row": 0, "col": 0, "side": "E"}]  # il muro fra due caselle bloccate
    assert any("nessuna delle due" in p for p in D.assemble(d)[2])


def test_porta_e_finestra_non_sono_oggetti_di_casella():
    assert "door" not in D.object_types() and "window" not in D.object_types()
    assert D.edge_types() == {"door": "Porta", "window": "Finestra"}
    d = tiny_draft()
    d["cells"][1][1]["object"] = "door"  # una bozza vecchia, scelta dall'elenco degli oggetti
    assert any("bordo" in p for p in D.assemble(d)[2])


@needs_node
def test_la_porta_sul_bordo_passa_il_controllo_di_forma_dell_app():
    d = two_rooms_draft()
    d["edges"] = [{"type": "door", "row": 1, "col": 1, "side": "E"}, {"type": "window", "row": 0, "col": 0, "side": "N"}]
    result = D.check(d)
    assert result["problems"] == []
    assert not [p for p in (result["report"] or {}).get("problems", []) if "porta" in p.lower() or "finestra" in p.lower() or "muro" in p.lower()]


def test_l_auto_e_fra_gli_oggetti_e_le_due_parti_vicine_diventano_una_sola_auto():
    types = D.object_types()
    assert types["car_front"] == "Auto (parte anteriore)" and types["car_back"] == "Auto (parte posteriore)"
    d = tiny_draft()
    d["cells"][0][0]["object"] = "car_front"
    d["cells"][0][1]["object"] = "car_back"
    puzzle, _, problems, _ = D.assemble(d)
    assert not [p for p in problems if "auto" in p]
    cars = [o for o in puzzle["grid"]["objects"] if o["typeId"] in ("car_front", "car_back")]
    assert len(cars) == 2 and cars[0]["carId"] == cars[1]["carId"]


def test_un_auto_con_una_parte_sola_o_lontana_e_un_problema():
    d = tiny_draft()
    d["cells"][0][0]["object"] = "car_front"
    assert any("auto" in p and "posteriore" in p for p in D.assemble(d)[2])
    d["cells"][2][2]["object"] = "car_back"  # non è vicina
    assert any("auto" in p for p in D.assemble(d)[2])


# ---- indizi composti col menu (quando la frase non si capisce)
def test_indizio_col_menu_si_aggiunge_a_quelli_della_frase_e_si_risolve():
    d = tiny_draft()
    d["cards"][0]["sentence"] = "Era seduta su una sedia. Mangiava una mela."
    d["cards"][0]["extra"] = [
        {"type": "adjacent", "negate": True, "params": {"targetId": {"name": "Bors"}}},
        {"type": "inRoom", "negate": False, "params": {"zoneId": {"room": "Sala"}}},
        {"type": "directionDistance", "negate": False, "params": {"direction": "south", "targetId": {"object": "chair"}}},
    ]
    puzzle, _, problems, analysis = D.assemble(d)
    mine = [c for c in puzzle["clues"] if c["type"] != "onObjectType"]
    assert [c["type"] for c in mine] == ["adjacent", "inRoom", "directionDistance"]
    assert mine[0]["params"] == {"targetId": "char_V"} and mine[0]["negate"] is True
    assert mine[1]["params"] == {"zoneId": "zone_0"} and "negate" not in mine[1]
    assert mine[2]["params"] == {"direction": "south", "targetId": "objtype:chair"}
    assert "text" not in mine[0]  # nessuna frase del libro: l'app sceglie le sue parole
    assert [c.get("manual") for c in analysis[0]["clues"]] == [None, True, True, True]
    assert any("non capita" in p for p in problems)  # la frase «Mangiava una mela» resta un pezzo non capito…


def test_pezzo_non_capito_coperto_col_menu_non_e_piu_un_problema():
    d = tiny_draft()
    d["cards"][0]["sentence"] = "Era seduta su una sedia. Mangiava una mela."
    unknown = D.assemble(d)[3][0]["unknown"]
    assert unknown and unknown[0]
    d["cards"][0]["covered"] = list(unknown)
    _, _, problems, analysis = D.assemble(d)
    assert analysis[0]["unknown"] == [] and not any("non capita" in p for p in problems)


def test_scheda_vuota_con_un_indizio_col_menu_non_e_vuota():
    d = tiny_draft()
    d["cards"][0]["sentence"] = ""
    assert any("vuota" in p for p in D.assemble(d)[2])
    d["cards"][0]["extra"] = [{"type": "inCorner", "negate": False, "params": {}}]
    _, _, problems, _ = D.assemble(d)
    assert problems == []


def test_bersaglio_del_menu_sconosciuto_e_un_problema():
    d = tiny_draft()
    d["cards"][0]["extra"] = [{"type": "adjacent", "negate": False, "params": {"targetId": {"name": "Zeno"}}}]
    assert any("Zeno" in p for p in D.assemble(d)[2])


@needs_node
def test_il_catalogo_dei_tipi_viene_dall_app():
    types = {t["id"]: t for t in D.clue_catalog()}
    assert {"adjacent", "inRoom", "directionDistance", "inCorner", "nextToWall"} <= set(types)
    assert [p["kind"] for p in types["adjacent"]["params"]] == ["characterOrObject", "enum", "flag", "enum"]  # bersaglio, lato, insieme a qualcun altro, chi
    side = next(p for p in types["adjacent"]["params"] if p["name"] == "side")  # «da che lato»: due lati opposti o uno solo
    assert side["optional"] and {v["value"] for v in side["values"]} == {"vertical", "horizontal", "north", "south", "east", "west"}
    direction = next(p for p in types["directionDistance"]["params"] if p["name"] == "direction")
    assert {v["value"] for v in direction["values"]} == {"north", "south", "east", "west"}
    # i ruoli sono della bozza: i tipi che li nominano ci sono e portano la marca (`roles` / `pieces`) per offrirli solo quando servono
    assert types["hasRole"]["roles"] and types["hasRole"]["params"][0]["dynamic"] == "roles"
    assert types["hasPiece"]["pieces"] and types["hasPiece"]["params"][0]["multi"]
    assert not any(t.get("roles") or t.get("pieces") for t in (types["adjacent"], types["inRoom"]))
    assert not [t for t in types if t.startswith("inPlaceNamed")]  # i luoghi da identificare no: la bozza non li ha
    # i composti (O / E) ci sono, con due parti: per le persone e per i fatti generali
    assert {i: types[i]["scope"] for i in ("orClue", "orGeneral")} == {"orClue": "character", "orGeneral": "generic"}
    assert all(types[i].get("combinator") and [p["name"] for p in types[i]["params"]] == ["joiner"] for i in ("orClue", "orGeneral"))
    joiner = types["orClue"]["params"][0]
    assert {v["value"] for v in joiner["values"]} == {"or", "and"} and joiner["default"] == "or"


def test_indizio_generale_col_menu_non_ha_personaggio_e_si_risolve():
    d = tiny_draft()
    d["general"] = [
        {"type": "peopleCount", "negate": False, "params": {"count": 0, "axis": "room", "zoneId": {"room": "Sala"}}},
        {"type": "peopleNear", "negate": True, "params": {"count": 0, "targetId": {"object": "chair"}, "together": "any"}},
        {"type": "peopleCount", "negate": False, "params": {"count": 0, "axis": "anywhere", "property": "sittingOn", "objectTypeId": "chair"}},
    ]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    generic = [c for c in puzzle["clues"] if c["characterId"] is None]
    assert [c["type"] for c in generic] == ["peopleCount", "peopleNear", "peopleCount"]
    assert generic[0]["params"] == {"count": 0, "axis": "room", "zoneId": "zone_0"}
    assert generic[1]["params"] == {"count": 0, "targetId": "objtype:chair", "together": "any"} and generic[1]["negate"] is True
    assert generic[2]["params"]["objectTypeId"] == "chair"


def test_indizio_generale_esattamente_n_persone_col_menu():
    types = {t["id"]: t for t in D.clue_catalog()}
    count = {p["name"]: p for p in types["peopleCount"]["params"]}["count"]
    assert types["peopleCount"]["scope"] == "generic" and count["kind"] == "number" and count["min"] == 0
    d = tiny_draft()
    params = {"count": 2, "axis": "anywhere", "property": "sittingOn", "objectTypeId": "chair"}
    d["general"] = [{"type": "peopleCount", "negate": False, "params": dict(params)}]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    clue = [c for c in puzzle["clues"] if c["characterId"] is None][0]
    assert clue["type"] == "peopleCount" and clue["params"] == params


def test_indizio_generale_con_un_altra_condizione_annidata():
    d = tiny_draft()
    d["general"] = [
        {
            "type": "peopleCount",
            "negate": False,
            "params": {"count": 2, "axis": "anywhere", "property": "custom", "customClue": {"type": "inRoom", "negate": True, "params": {"zoneId": {"room": "Sala"}}}},
        }
    ]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    clue = [c for c in puzzle["clues"] if c["characterId"] is None][0]
    assert clue["params"]["property"] == "custom"
    assert clue["params"]["customClue"] == {"type": "inRoom", "negate": True, "params": {"zoneId": "zone_0"}}


def test_indizi_compositi_col_menu_specifici_e_generali():
    d = tiny_draft()
    d["cards"][0]["extra"] = [
        {"type": "orClue", "negate": False, "params": {"a": {"type": "inCorner", "negate": False, "params": {}}, "b": {"type": "inRoom", "negate": True, "params": {"zoneId": {"room": "Sala"}}}}},
        {"type": "orClue", "negate": True, "params": {"joiner": "and", "a": {"type": "inCorner", "params": {}}, "b": {"type": "nextToWall", "params": {}}}},
    ]
    d["general"] = [
        {"type": "orGeneral", "negate": False, "params": {"a": {"type": "peopleCount", "params": {"count": 0, "axis": "room", "zoneId": {"room": "Sala"}}}, "b": {"type": "peopleNear", "negate": True, "params": {"count": 0, "targetId": {"object": "chair"}, "together": "any"}}}},
        {"type": "orGeneral", "negate": False, "params": {"joiner": "and", "a": {"type": "peopleCount", "params": {"count": 0, "axis": "room", "zoneId": {"room": "Sala"}}}, "b": {"type": "peopleNear", "params": {"count": 0, "targetId": {"object": "chair"}, "together": "any"}}}},
    ]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    ors = [c for c in puzzle["clues"] if c["type"] == "orClue"]
    either = next(c for c in ors if c["params"].get("joiner") != "and")
    both = next(c for c in ors if c["params"].get("joiner") == "and")
    assert either["params"]["b"] == {"type": "inRoom", "negate": True, "params": {"zoneId": "zone_0"}}
    assert both["negate"] is True and both["characterId"] is not None
    generals = [c for c in puzzle["clues"] if c["type"] == "orGeneral"]
    either_g = next(c for c in generals if c["params"].get("joiner") != "and")
    both_g = next(c for c in generals if c["params"].get("joiner") == "and")
    assert either_g["characterId"] is None
    assert either_g["params"]["b"] == {"type": "peopleNear", "negate": True, "params": {"count": 0, "targetId": "objtype:chair", "together": "any"}}
    assert both_g["params"]["a"]["params"] == {"count": 0, "axis": "room", "zoneId": "zone_0"}


def test_tre_nuovi_indizi_e_il_genere_delle_persone():
    d = tiny_draft()
    d["cards"][0]["gender"] = "female"
    d["cards"][0]["extra"] = [
        {"type": "sharesWith", "negate": False, "params": {"axis": "col", "targetId": {"object": "chair"}, "where": "ownRoom"}},
        {"type": "sharesWith", "negate": False, "params": {"relation": "notSame", "axis": "row", "targetId": {"object": "chair"}, "where": "anywhere"}},
        {"type": "inRoom", "negate": False, "params": {"zoneId": [{"room": "Sala"}], "count": 1}},
    ]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    shares = {c["params"].get("relation", "same"): c for c in puzzle["clues"] if c["type"] == "sharesWith"}
    by_type = {c["type"]: c for c in puzzle["clues"]}
    assert shares["same"]["params"] == {"axis": "col", "targetId": "objtype:chair", "where": "ownRoom"}
    assert shares["notSame"]["params"]["where"] == "anywhere"
    assert by_type["inRoom"]["params"] == {"zoneId": ["zone_0"], "count": 1}
    assert puzzle["characters"][0]["gender"] == "female" and puzzle["characters"][1]["gender"] is None


@needs_node
def test_il_catalogo_ha_i_tre_nuovi_indizi():
    types = {t["id"]: t for t in D.clue_catalog()}
    where = {p["name"]: p for p in types["sharesWith"]["params"]}["where"]
    assert where["showIf"] == {"axis": ["row", "col"]} and {v["value"] for v in where["values"]} == {"anywhere", "ownRoom", "otherRoom"}
    relation = {p["name"]: p for p in types["sharesWith"]["params"]}["relation"]
    assert {v["value"] for v in relation["values"]} == {"same", "notSame"} and relation["default"] == "same"
    assert "notSharesWith" not in types
    rooms = types["inRoom"]["params"][0]
    assert rooms["kind"] == "zoneMulti" and types["inRoom"]["scope"] == "character"  # una stanza o più
    assert "inRooms" not in types


def test_indizio_generale_con_bersaglio_sconosciuto_e_un_problema():
    d = tiny_draft()
    d["general"] = [{"type": "peopleNear", "negate": False, "params": {"count": 0, "targetId": {"name": "Zeno"}, "together": "any"}}]
    assert any("indizio generale" in p and "Zeno" in p for p in D.assemble(d)[2])


@needs_node
def test_il_catalogo_ha_i_tipi_generali_e_tutte_le_proprieta_compresa_un_altra_condizione():
    types = {t["id"]: t for t in D.clue_catalog()}
    assert types["peopleCount"]["scope"] == "generic" and types["adjacent"]["scope"] == "character"
    assert not {"peopleIn", "noOneWithProperty", "exactlyNWithProperty"} & set(types)  # forme interne di «Quante persone…»
    prop = types["peopleCount"]
    names = {p["name"]: p for p in prop["params"]}
    # tutte le proprietà dell'app, anche «un'altra condizione» con la sua condizione annidata e «una fra queste persone»
    values = {v["value"] for v in names["property"]["values"]}
    assert values == {"adjacentTo", "male", "female", "sittingOn", "seated", "standing", "oneOf", "custom", "several"}
    assert names["property"]["optional"] is True  # «chiunque»
    assert names["customClue"]["kind"] == "clueRef" and names["customClue"]["showIf"] == {"property": "custom"}
    assert names["targetId"]["showIf"] == {"property": "adjacentTo"} and names["objectTypeId"]["showIf"] == {"property": "sittingOn"}
    assert names["personIds"]["showIf"] == {"property": "oneOf"} and names["personIds"]["kind"] == "personMulti"
    assert names["zoneId"]["showIf"] == {"axis": ["room"]}


def test_l_unica_persona_accanto_a_una_finestra_arriva_al_caso_dell_app():
    d = tiny_draft()
    d["cards"][0]["sentence"] = "Era l'unica persona accanto a una finestra. Era l'unica persona nella Sala."
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    first, second = puzzle["clues"]
    assert first["type"] == "onlyOneWithProperty" and first["params"] == {"property": "adjacentTo", "targetId": "objtype:window"}
    assert second["params"] == {"property": "custom", "customClue": {"type": "inRoom", "params": {"zoneId": "zone_0"}}}


@needs_node
def test_indizio_nella_sua_stanza_solo_queste_persone():
    d = tiny_draft()
    names = [c["name"] for c in d["cards"]]
    params = {"who": "all", "includeSelf": False, "property": "oneOf", "personIds": [{"name": names[1]}]}
    d["cards"][0]["extra"] = [{"type": "inOwnRoom", "negate": False, "params": params}]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    clue = next(c for c in puzzle["clues"] if c["type"] == "inOwnRoom")
    assert len(clue["params"]["personIds"]) == 1 and clue["characterId"] is not None
    types = {t["id"]: t for t in D.clue_catalog()}
    assert types["inOwnRoom"]["scope"] == "character" and "onlyTheseInRoom" not in types
    who = {p["name"]: p for p in types["inOwnRoom"]["params"]}["who"]
    assert {v["value"] for v in who["values"]} == {"someone", "nobody", "count", "only", "all"} and who["default"] == "someone"


# ---- un oggetto sopra un tappeto
def test_i_tappeti_sono_gli_oggetti_che_stanno_per_terra():
    assert D.floor_types() == {"carpet": "Tappeto"}


def test_una_sedia_su_un_tappeto_ha_il_tappeto_sotto():
    d = tiny_draft()
    d["cells"][0][0]["under"] = "carpet"
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    assert puzzle["grid"]["objects"] == [
        {"id": "obj_0_0", "typeId": "chair", "row": 0, "col": 0},
        {"id": "rug_0_0", "typeId": "carpet", "row": 0, "col": 0},
    ]
    cell = puzzle["grid"]["cells"][0][0]
    assert cell["objectId"] == "obj_0_0" and cell["rugId"] == "rug_0_0"
    assert "rugId" not in puzzle["grid"]["cells"][0][1]


def test_un_tappeto_senza_nulla_sopra_e_l_oggetto_della_casella():
    d = tiny_draft()
    d["cells"][1][1]["under"] = "carpet"
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    cell = puzzle["grid"]["cells"][1][1]
    assert cell["objectId"] == "obj_1_1" and "rugId" not in cell
    assert {"id": "obj_1_1", "typeId": "carpet", "row": 1, "col": 1} in puzzle["grid"]["objects"]


def test_sotto_un_oggetto_ci_sta_solo_un_tappeto_e_non_due():
    d = tiny_draft()
    d["cells"][0][0]["under"] = "table"
    _, _, problems, _ = D.assemble(d)
    assert any("sotto" in p for p in problems)
    d = tiny_draft()
    d["cells"][0][0]["object"] = "carpet"
    d["cells"][0][0]["under"] = "carpet"
    _, _, problems, _ = D.assemble(d)
    assert any("due tappeti" in p for p in problems)


def test_il_tappeto_sotto_sparisce_se_la_casella_non_e_libera():
    d = tiny_draft()
    d["cells"][0][0]["under"] = "carpet"
    d["cells"][0][0]["blocked"] = True
    puzzle, _, _, _ = D.assemble(d)
    assert [o for o in puzzle["grid"]["objects"] if o["typeId"] == "carpet"] == []


# ---- un personaggio senza indizi
def test_scheda_vuota_e_un_problema_ma_dichiarata_senza_indizi_no():
    d = tiny_draft()
    d["cards"][0]["sentence"] = ""
    _, _, problems, _ = D.assemble(d)
    assert any("vuota" in p for p in problems)
    d["cards"][0]["noClues"] = True
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    assert [c for c in puzzle["clues"] if c["characterId"] == puzzle["characters"][0]["id"]] == []


# ---- bozze fatte con tipi di indizio che l'app ha rinominato
def _old_draft():
    d = tiny_draft()
    d["cards"][0]["extra"] = [
        {"type": "rowOrColWith", "negate": False, "params": {"axis": "col", "targetId": {"object": "chair"}}},
        {"type": "sameRoomAs", "negate": True, "params": {"targetId": {"name": "Bors"}}},
        {"type": "aloneInRooms", "negate": False, "params": {"zoneIds": [{"room": "Sala"}]}},
        {"type": "orClue", "negate": False, "params": {"joiner": "or", "a": {"type": "sameRoomAs", "params": {"targetId": {"name": "Bors"}}}, "b": {"type": "adjacent", "params": {"targetId": {"object": "chair"}}}}},
    ]
    d["general"] = [{"type": "inRowOrColWithAny", "negate": False, "params": {"axis": "row", "targetIds": [{"name": "Anna"}, {"name": "Bors"}]}}]
    return d


def test_i_tipi_vecchi_diventano_quelli_di_oggi_con_lo_stesso_significato():
    d = _old_draft()
    assert D.upgrade_clue_types(d) == 5
    row, room, alone, nested = d["cards"][0]["extra"]
    assert row == {"type": "sharesWith", "negate": False, "params": {"relation": "same", "axis": "col", "targetId": {"object": "chair"}, "where": "anywhere"}}
    assert room["type"] == "sharesWith" and room["negate"] is True and room["params"]["axis"] == "room" and room["params"]["targetId"] == {"name": "Bors"}
    assert alone == {"type": "inRoom", "negate": False, "params": {"zoneId": [{"room": "Sala"}], "count": 1}}
    assert nested["params"]["a"]["type"] == "sharesWith" and nested["params"]["b"]["type"] == "adjacent"  # anche dentro un «oppure»
    either = d["general"][0]
    assert either["type"] == "orClue" and either["params"]["a"]["params"]["targetId"] == {"name": "Anna"}
    assert either["params"]["b"]["type"] == "sharesWith" and either["params"]["b"]["params"]["targetId"] == {"name": "Bors"}
    assert D.upgrade_clue_types(d) == 0  # già convertita: non cambia più nulla


def test_gli_indizi_convertiti_sono_tipi_che_il_menu_conosce_e_si_risolvono():
    d = _old_draft()
    D.upgrade_clue_types(d)
    known = {t["id"] for t in D.clue_catalog()}
    for e in d["cards"][0]["extra"] + d["general"]:
        assert e["type"] in known
    puzzle, _, problems, _ = D.assemble(d)
    assert not [p for p in problems if "sconosciut" in p or "tipo" in p], problems
    assert {c["type"] for c in puzzle["clues"]} >= {"sharesWith", "inRoom"}


def test_aprire_una_bozza_vecchia_la_converte_e_convert_old_drafts_la_riscrive_con_una_copia(tmp_path, monkeypatch):
    monkeypatch.setattr(D, "drafts_dir", lambda: tmp_path / "bozze")
    (tmp_path / "bozze").mkdir()
    d = _old_draft()
    d["number"] = 7
    D.draft_path(7).write_text(json.dumps(d), encoding="utf-8")
    assert D.load_draft(7)["cards"][0]["extra"][0]["type"] == "sharesWith"  # la lettura converte
    assert D.convert_old_drafts() == [(7, 5)]
    on_disk = json.loads(D.draft_path(7).read_text(encoding="utf-8"))
    assert on_disk["cards"][0]["extra"][0]["type"] == "sharesWith"
    backup = tmp_path / "bozze_prima_della_conversione" / "007.json"
    assert json.loads(backup.read_text(encoding="utf-8"))["cards"][0]["extra"][0]["type"] == "rowOrColWith"
    assert D.convert_old_drafts() == []  # niente da rifare, e la copia non si sovrascrive


# ---------------------------------------------------------------- ruoli nascosti (anche i pezzi degli scacchi)


def roles_draft():
    d = tiny_draft()
    d["roles"] = {"everyone": False, "defs": [{"name": "Alfiere", "piece": "bishop"}, {"name": "Pedone", "piece": "pawn", "facing": "south"}, {"name": "Contadino"}], "counts": {"Contadino": 1}}
    d["cards"][0]["role"] = "Alfiere"
    d["cards"][0]["extra"] = [
        {"type": "hasPiece", "negate": False, "params": {"piece": ["bishop", "queen"]}},
        {"type": "seesCount", "negate": False, "params": {"what": "people", "comparison": "atLeast", "count": 0}},
        {"type": "hasRole", "negate": True, "params": {"roleId": ["Contadino"]}},
    ]
    return d


def test_la_bozza_con_ruoli_diventa_un_caso_con_ruoli():
    puzzle, _, problems, _ = D.assemble(roles_draft())
    assert problems == []
    assert puzzle["schemaVersion"] == 11
    defs = {r["name"]: r for r in puzzle["roles"]["defs"]}
    assert defs["Alfiere"]["piece"] == "bishop" and "facing" not in defs["Alfiere"]
    assert defs["Pedone"]["piece"] == "pawn" and defs["Pedone"]["facing"] == "south"
    assert "piece" not in defs["Contadino"] and defs["Contadino"]["rule"] == "none"
    assert puzzle["roles"]["counts"] == {defs["Contadino"]["id"]: 1} and puzzle["roles"]["everyone"] is False
    assert puzzle["solution"]["roles"] == {puzzle["characters"][0]["id"]: defs["Alfiere"]["id"]}
    clues = {c["type"]: c for c in puzzle["clues"] if c["characterId"] == puzzle["characters"][0]["id"]}
    assert clues["hasPiece"]["params"] == {"piece": ["bishop", "queen"]}
    assert clues["seesCount"]["params"]["count"] == 0  # lo zero resta zero
    assert clues["hasRole"]["params"]["roleId"] == [defs["Contadino"]["id"]] and clues["hasRole"]["negate"] is True


def test_una_bozza_senza_ruoli_resta_com_era():
    puzzle, _, problems, _ = D.assemble(tiny_draft())
    assert problems == [] and puzzle["schemaVersion"] == 4 and "roles" not in puzzle and "roles" not in puzzle["solution"]


def test_ruoli_sbagliati_sono_problemi():
    d = roles_draft()
    d["roles"]["defs"].append({"name": "alfiere"})  # stesso nome (senza badare alle maiuscole)
    d["roles"]["defs"].append({"name": "Drago", "piece": "dragon"})
    d["cards"][0]["extra"].append({"type": "hasRole", "negate": False, "params": {"roleId": "Fantasma"}})
    d["cards"][1]["role"] = "Spettro"
    _, _, problems, _ = D.assemble(d)
    text = " | ".join(problems)
    assert "stesso nome" in text and "pezzo che non esiste" in text and "Fantasma" in text and "Spettro" in text


@needs_node
def test_il_solver_giudica_un_caso_con_i_pezzi():
    d = roles_draft()
    result = D.check(d)
    assert result["problems"] == [] or all("solver" not in p for p in result["problems"])
    assert result["report"] is not None  # il solver ha risposto (con ruoli dichiarati nel caso), senza errori di forma


def test_i_tipi_fusi_diventano_quelli_generali_anche_dentro_un_oppure():
    d = tiny_draft()
    d["cards"][0]["extra"] = [
        {"type": "seated", "negate": True, "params": {}},
        {"type": "inRoomCorner", "negate": False, "params": {}},
        {"type": "sameDiagonal", "negate": False, "params": {"targetId": {"name": "Bors"}}},
        {"type": "rowOrColParity", "negate": False, "params": {"axis": "row", "parity": "odd"}},
        {"type": "someoneAtDirectionDistance", "negate": False, "params": {"direction": "west", "distance": 2, "property": "male"}},
        {"type": "orClue", "negate": False, "params": {"a": {"type": "objectInRoom", "params": {"objectTypeId": "table"}}, "b": {"type": "inRooms", "params": {"zoneIds": [{"room": "Sala"}]}}}},
    ]
    assert D.upgrade_clue_types(d) == 7
    seated, corner, diagonal, parity, offset, either = d["cards"][0]["extra"]
    assert seated == {"type": "onObjectType", "negate": True, "params": {"objectTypeId": "anySeat"}}
    assert corner["type"] == "inCorner" and corner["params"] == {"scope": "room"}
    assert diagonal["params"] == {"targetId": {"name": "Bors"}, "reach": "any"}
    assert parity == {"type": "inRowOrCol", "negate": False, "params": {"axis": "row", "parity": "odd"}}
    assert offset["params"] == {"property": "male", "rowDirection": "", "rows": None, "colDirection": "west", "cols": 2}
    assert either["params"]["a"] == {"type": "sharesWith", "params": {"relation": "same", "axis": "room", "targetId": {"object": "table"}}}
    assert either["params"]["b"] == {"type": "inRoom", "params": {"zoneId": [{"room": "Sala"}]}}
    assert D.upgrade_clue_types(d) == 0


def test_i_tipi_di_chi_c_e_nella_stanza_e_di_quante_persone_diventano_quelli_fusi():
    d = tiny_draft()
    d["cards"][0]["extra"] = [
        {"type": "aloneInRoom", "negate": True, "params": {}},
        {"type": "aloneWithPerson", "negate": False, "params": {"targetId": {"name": "Bors"}}},
        {"type": "peopleInOwnRoom", "negate": False, "params": {"count": 2, "onlyGender": "male", "property": "seated"}},
        {"type": "onlyTheseInRoom", "negate": False, "params": {"personIds": [{"name": "Bors"}]}},
    ]
    d["general"] = [
        {"type": "peopleIn", "negate": False, "params": {"axis": "row", "index": 2, "count": 1}},
        {"type": "noOneWithProperty", "negate": False, "params": {"zoneId": {"room": "Sala"}, "onlyGender": "female", "property": "female"}},
        {"type": "exactlyNWithProperty", "negate": False, "params": {"count": 2, "property": "seated"}},
    ]
    assert D.upgrade_clue_types(d) == 7
    alone, pair, count, these = d["cards"][0]["extra"]
    assert alone == {"type": "inOwnRoom", "negate": True, "params": {"who": "nobody"}}
    assert pair["params"] == {"who": "only", "property": "oneOf", "personIds": [{"name": "Bors"}]}
    assert count["params"] == {
        "who": "count",
        "count": 2,
        "property": "several",
        "conditionJoiner": "and",
        "conditions": [{"type": "hasProperty", "params": {"property": "male"}}, {"type": "hasProperty", "params": {"property": "seated"}}],
    }
    assert these["params"] == {"who": "all", "includeSelf": False, "property": "oneOf", "personIds": [{"name": "Bors"}]}
    row, nobody, exactly = d["general"]
    assert row == {"type": "peopleCount", "negate": False, "params": {"count": 1, "axis": "row", "index": 2}}
    assert nobody["params"] == {"count": 0, "axis": "room", "zoneId": {"room": "Sala"}, "property": "female"}  # il genere è già la proprietà
    assert exactly["params"] == {"count": 2, "axis": "anywhere", "property": "seated"}
    assert D.upgrade_clue_types(d) == 0  # una seconda volta non cambia niente


@needs_node
def test_piu_condizioni_col_menu_nel_catalogo_e_nel_caso():
    types = {t["id"]: t for t in D.clue_catalog()}
    names = {p["name"]: p for p in types["inOwnRoom"]["params"]}
    conditions, joiner = names["conditions"], names["conditionJoiner"]
    assert conditions["kind"] == "conditionList" and conditions["showIf"] == {"property": "several"}
    assert joiner["showIf"] == {"property": "several"} and joiner["default"] == "and"
    inner = {p["name"]: p for p in conditions["condition"]}
    # una condizione è una proprietà semplice (non di nuovo «più condizioni»), con i suoi parametri che compaiono quando servono
    assert "several" not in {v["value"] for v in inner["property"]["values"]} and "female" in {v["value"] for v in inner["property"]["values"]}
    assert inner["targetId"]["showIf"] == {"property": "adjacentTo"}
    d = tiny_draft()
    d["cards"][0]["extra"] = [
        {
            "type": "inOwnRoom",
            "negate": False,
            "params": {
                "who": "someone",
                "property": "several",
                "conditionJoiner": "and",
                "conditions": [
                    {"type": "hasProperty", "negate": False, "params": {"property": "female"}},
                    {"type": "hasProperty", "negate": True, "params": {"property": "adjacentTo", "targetId": {"object": "table"}}},
                ],
            },
        }
    ]
    puzzle, _, problems, _ = D.assemble(d)
    assert problems == []
    clue = next(c for c in puzzle["clues"] if c["type"] == "inOwnRoom")
    assert clue["params"]["conditions"] == [
        {"type": "hasProperty", "params": {"property": "female"}},
        {"type": "hasProperty", "params": {"property": "adjacentTo", "targetId": "objtype:table"}, "negate": True},
    ]

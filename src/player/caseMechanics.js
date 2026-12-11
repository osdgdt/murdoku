// The unusual rules of one case, for its glossary: only the ones this map really uses (seals, several maps in one, rooms with
// no name, a ship to find, the sea, objects on a crossing).
import { t } from "../i18n/i18n.js";
import { sealedCells } from "../model/grid.js";
import { hasLights } from "../model/lights.js";
import { hasSectors, hasFloors } from "../model/sectors.js";
import { hiddenNameZones } from "../model/placeNames.js";
import { floatingShipZones, isSeaZone } from "../model/terrain.js";

export function caseMechanics(puzzle) {
  const { grid } = puzzle;
  const found = [];
  if (puzzle.story === "theft")
    found.push({
      id: "theft",
      title: t("Un furto"),
      lines: [t("Nessun delitto: chi resta nella stanza con la persona derubata, da sola con lei, ha preso quello che manca.")],
    });
  if (hasLights(grid))
    found.push({
      id: "lights",
      title: t("Al buio: le luci"),
      lines: [
        t("Ognuno ha una luce che illumina le caselle vicine, fino a {n} passi, anche in diagonale.", { n: grid.lights.radius }),
        t("La luce non passa i muri: resta nella sua stanza."),
        t("La vittima non ha la luce."),
        t("Dove due luci si toccano diventa viola: chi vede la luce di un altro sta nel viola."),
      ],
    });
  const seals = new Set(sealedCells(grid).map((s) => s.seal));
  if (seals.size) {
    const lines = [];
    if (seals.has("anubis")) lines.push(t("Sigillo di Anubi: chi ci sta sopra è da solo nella sua stanza."));
    if (seals.has("ra")) lines.push(t("Sigillo di Ra: chi ci sta sopra non è da solo nella sua stanza."));
    lines.push(t("Un sigillo può anche restare vuoto."));
    found.push({ id: "seals", title: t("Sigilli"), lines });
  }
  if (hasFloors(grid))
    found.push({
      id: "floors",
      title: t("Grattacielo: più piani"),
      lines: [
        t("Ogni piano è una mappa a sé: righe e colonne si contano dentro il piano."),
        t("In ogni piano c'è al massimo una persona per riga e una per colonna."),
        t("La stessa posizione (stessa riga del piano e stessa colonna) può avere una sola persona in tutto il palazzo."),
      ],
    });
  else if (hasSectors(grid))
    found.push({
      id: "train",
      title: t("Treno: più vagoni"),
      lines: [
        t("Le colonne continuano da un vagone all'altro: una sola persona per colonna in tutto il treno."),
        t("Le righe si ripetono in ogni vagone: una persona per riga in ciascun vagone."),
      ],
    });
  if (hiddenNameZones(grid).length)
    found.push({
      id: "names",
      title: t("Luoghi senza nome"),
      lines: [t("I luoghi segnati «???» hanno un nome da scoprire: gli indizi aiutano a capire quale è quale.")],
    });
  if (floatingShipZones(grid).length)
    found.push({
      id: "ship",
      title: t("Nave di posizione ignota"),
      lines: [t("La nave è tutta in acqua, non copre gli scogli e non ruota: va scoperto dov'è."), t("Sulla mappa si vede come acqua.")],
    });
  if (grid.zones.some(isSeaZone))
    found.push({
      id: "sea",
      title: t("Il mare"),
      lines: [t("Chi è «in mare» sta in acqua o su una nave; chi è «su una nave» sta solo su una nave.")],
    });
  if (grid.objects.some((o) => o.corner))
    found.push({
      id: "crossing",
      title: t("Oggetti sugli incroci"),
      lines: [
        t("Un oggetto sull'incrocio di quattro caselle non ne occupa nessuna."),
        t("Gli è «accanto» chi sta in una di quelle quattro caselle."),
      ],
    });
  return found;
}

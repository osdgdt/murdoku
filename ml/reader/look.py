"""Una foto raddrizzata, ritagliata e ridotta, da guardare spendendo poco.

    python -m reader.look 20261123_213648.jpg                         # tutta, larga al massimo 1100 punti
    python -m reader.look 20261123_213648.jpg --box 0,0.5,1,1 --largo 1400 --ruota 1

`--box x0,y0,x1,y1` sono frazioni della foto già raddrizzata; `--ruota` sono quarti di giro in senso orario, in più di quelli
già noti al lettore. Il file finisce in `lavoro/vista/` (fuori dal repository) e il programma ne stampa il percorso.
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import cv2

from . import config, imageio


def view(name: str, box: tuple[float, float, float, float] = (0, 0, 1, 1), width: int = 1100, turns: int = 0) -> Path:
    image = imageio.load(config.data_dir() / name)
    cache = config.work_dir() / "pagine" / (Path(name).stem + ".json")
    if cache.exists():
        turns += json.loads(cache.read_text(encoding="utf-8")).get("rotation", 0)
    if turns % 4:
        image = imageio.rotate(image, turns)
    h, w = image.shape[:2]
    x0, y0, x1, y1 = box
    image = image[int(y0 * h) : int(y1 * h), int(x0 * w) : int(x1 * w)]
    scale = min(1.0, width / max(image.shape[:2]))
    if scale < 1:
        image = cv2.resize(image, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    out = config.work_dir() / "vista"
    out.mkdir(exist_ok=True)
    tag = "_".join(str(round(v * 100)) for v in box)
    path = out / f"{Path(name).stem}_{tag}_{turns % 4}_{width}.jpg"
    cv2.imencode(".jpg", image, [cv2.IMWRITE_JPEG_QUALITY, 82])[1].tofile(str(path))
    return path


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("foto", nargs="+")
    parser.add_argument("--box", default="0,0,1,1")
    parser.add_argument("--largo", type=int, default=1100)
    parser.add_argument("--ruota", type=int, default=0)
    args = parser.parse_args()
    box = tuple(float(v) for v in args.box.split(","))
    for name in args.foto:
        print(view(name, box, args.largo, args.ruota))


if __name__ == "__main__":
    main()

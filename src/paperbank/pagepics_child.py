"""Child process for page pictures: `python -m paperbank.pagepics_child`.

Reads one JSON request per stdin line, {"pdf": path, "page": n, "out": path}, draws page n (1-based) as a JPEG at
SCALE (144 dpi), at most MAX_WIDTH pixels wide, writes it to `out` atomically and answers {"ok": true} or
{"ok": false, "error": "..."} on one stdout line. It lowers its own priority: pictures are background work.
"""

from __future__ import annotations

import json
import os
import sys

from paperbank.portable import lower_priority

SCALE = 2.0
MAX_WIDTH = 2000
QUALITY = 72


def main() -> None:
    lower_priority()
    import pymupdf

    opened: dict[str, pymupdf.Document] = {}
    for line in sys.stdin:
        request = json.loads(line)
        try:
            doc = opened.get(request["pdf"])
            if doc is None:
                for old in opened.values():
                    old.close()
                opened = {request["pdf"]: pymupdf.open(request["pdf"])}
                doc = opened[request["pdf"]]
            page = doc[int(request["page"]) - 1]
            zoom = min(SCALE, MAX_WIDTH / page.rect.width)
            jpeg = page.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), alpha=False).tobytes("jpeg", jpg_quality=QUALITY)
            out = request["out"]
            os.makedirs(os.path.dirname(out), exist_ok=True)
            tmp = f"{out}.{os.getpid()}.tmp"
            with open(tmp, "wb") as fh:
                fh.write(jpeg)
            os.replace(tmp, out)
            answer = {"ok": True}
        except Exception as error:  # noqa: BLE001 - one bad page must not end the child
            answer = {"ok": False, "error": f"{type(error).__name__}: {error}"}
        sys.stdout.write(json.dumps(answer) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()

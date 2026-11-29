"""Rebuilds manifest.json from the absolute source paths in manifest.win.json.

Paths become repo-relative with clean names, and every image gets its byte size and sha256 so a public
reader can confirm they hold the same set even when the screenshots themselves stay private.
"""
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent


def main():
    man = json.loads((HERE / "manifest.win.json").read_text(encoding="utf-8"))
    out = []
    for img in man["images"]:
        src = Path(img["src"] if "src" in img else img["path"])
        if not src.exists():
            raise SystemExit("missing source image: %s" % src)
        raw = src.read_bytes()
        rec = dict(img)
        rec["src_name"] = src.name
        rec["path"] = "images/%s%s" % (img["id"], src.suffix.lower())
        rec["bytes"] = len(raw)
        rec["sha256"] = hashlib.sha256(raw).hexdigest()
        rec.pop("src", None)
        out.append(rec)
    (HERE / "manifest.json").write_text(json.dumps({"images": out}, indent=1), encoding="utf-8")
    print("manifest.json: %d images, %.1f MB, hashes recorded"
          % (len(out), sum(r["bytes"] for r in out) / 1e6))


if __name__ == "__main__":
    main()

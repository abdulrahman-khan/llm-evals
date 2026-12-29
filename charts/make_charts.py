"""Draws every chart from data.json: light and dark for the docs, plus a narrow one for a web page.
Run: python charts/make_charts.py"""
import json
from html import escape
from pathlib import Path

HERE = Path(__file__).resolve().parent
THEMES = {
    "light": {"bg": "#ffffff", "ink": "#191919", "muted": "#666666", "axis": "#c4c4c4", "track": "#f1f2f4",
              "blue": "#257de0", "orange": "#f47230", "aqua": "#00b894", "violet": "#6a4ce2"},
    "dark": {"bg": "#0d1117", "ink": "#efefef", "muted": "#9c9c9c", "axis": "#4a4f57", "track": "#1b212a",
             "blue": "#338ced", "orange": "#e76624", "aqua": "#00a888", "violet": "#9887ef"},
}
WIDTH, NARROW, PAD, GAP = 860, 480, 24, 36
ROW, BAR = 28, 16
LABEL_W, VALUE_W = 128, 58
HEAD, PANEL_HEAD, PANEL_GAP = 66, 46, 22


def text(x, y, s, size, fill, weight=400, anchor="start"):
    return (f'<text x="{x:.1f}" y="{y:.1f}" font-size="{size}" fill="{fill}" font-weight="{weight}" '
            f'text-anchor="{anchor}">{escape(s)}</text>')


def bar(x, y, w, fill):
    return f'<rect x="{x:.1f}" y="{y}" width="{w:.1f}" height="{BAR}" fill="{fill}"/>'


def panel(p, x, y, width, t):
    out = [text(x, y + 14, p["title"], 14, t["ink"], 600), text(x, y + 31, p["note"], 12, t["muted"])]
    x0, top = x + LABEL_W, y + PANEL_HEAD
    span = width - LABEL_W - VALUE_W
    peak = p.get("max") or max(r[1] for r in p["rows"])
    values = [r[1] for r in p["rows"]]
    best = min(values) if "lower" in p["note"] else max(values)
    for i, (name, value, color) in enumerate(p["rows"]):
        cy = top + i * ROW
        weight = 700 if value == best and p.get("mark_best", True) else 400
        if p.get("unit") == "%":
            out.append(bar(x0, cy, span, t["track"]))
        out.append(text(x0 - 10, cy + 12.5, name, 13, t["ink"], weight, "end"))
        out.append(bar(x0, cy, max(2, span * value / peak), t[color]))
        label = f"{value:g}{p.get('unit', '')}"
        end = span if p.get("unit") == "%" else max(2, span * value / peak)
        out.append(text(x0 + end + 7, cy + 12.5, label, 13, t["ink"], weight))
    bottom = top + len(p["rows"]) * ROW - (ROW - BAR)
    out.append(f'<path d="M{x0 - .5} {top - 4}V{bottom + 4}" stroke="{t["axis"]}"/>')
    return out


def draw(c, t, narrow=False):
    total, cols, pad = (NARROW, 1, 0) if narrow else (WIDTH, 2, PAD)
    width = (total - 2 * pad - GAP * (cols - 1)) / cols
    body, y = [], 0 if narrow else HEAD + PAD
    if not narrow:
        body += [text(PAD, 38, c["title"], 19, t["ink"], 700), text(PAD, 60, c["subtitle"], 13, t["muted"])]
    for i in range(0, len(c["panels"]), cols):
        line = c["panels"][i:i + cols]
        for j, p in enumerate(line):
            body += panel(p, pad + j * (width + GAP), y, width, t)
        y += PANEL_HEAD + max(len(p["rows"]) for p in line) * ROW + PANEL_GAP
    height = y - PANEL_GAP + (0 if narrow else PAD - 8)
    desc = "; ".join(f'{p["title"]}: ' + ", ".join(f'{r[0]} {r[1]:g}{p.get("unit", "")}' for r in p["rows"])
                     for p in c["panels"])
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {total} {height}" width="{total}" '
            f'height="{height}" role="img" font-family="-apple-system,Segoe UI,Helvetica,Arial,sans-serif">'
            f'<title>{escape(c["title"])}</title><desc>{escape(desc)}</desc>'
            f'<rect width="100%" height="100%" fill="{t["bg"]}"/>' + "".join(body) + "</svg>\n")


for name, chart in json.loads((HERE / "data.json").read_text(encoding="utf-8")).items():
    for mode, theme in THEMES.items():
        (HERE / f"{name}-{mode}.svg").write_text(draw(chart, theme), encoding="utf-8", newline="\n")
    (HERE / f"{name}-narrow.svg").write_text(draw(chart, THEMES["light"], narrow=True), encoding="utf-8", newline="\n")

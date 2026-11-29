"""Shared helpers for dark AWS architecture posters. See README.md."""
from __future__ import annotations
import base64
import html
import pathlib

ROOT = pathlib.Path(__file__).parent
W, H = 1360, 1456
CW, CH = 210, 92

def icon(name: str) -> str:
    return "data:image/svg+xml;base64," + base64.b64encode((ROOT / "icons" / name).read_bytes()).decode()

def esc(s: str) -> str:
    return html.escape(s, quote=True)

def card(n: tuple) -> str:
    """(id, x, y, icon_or_None, title, subtitle, color, kind)
    kind: aws | code | actor. Optional 9th value chip=True adds ×2.
    """
    nid, x, y, ic, title, sub, col, kind, *rest = n
    chip = rest[0] if rest else False
    cls = "card"
    if kind == "actor":
        cls += " actorcard"
    elif kind == "code":
        cls += " codecard"
    if ic:
        img = f'<img class="icon{" actor" if kind == "actor" else ""}" src="{icon(ic)}"/>'
    else:
        img = '<div class="dot"></div>'
    chip_html = '<span class="chip">×2</span>' if chip else ""
    return f'''<div class="{cls}" style="left:{x}px;top:{y}px;--c:{col}">
  {img}
  <div class="txt"><div class="t">{esc(title)}</div><div class="s">{esc(sub)}</div></div>{chip_html}
</div>'''

def markers_svg(colors: dict[str, str]) -> str:
    out = []
    for lab, col in colors.items():
        out.append(
            f'<marker id="a{lab}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="{col}"/></marker>'
        )
        out.append(
            f'<marker id="s{lab}" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M10,0 L0,5 L10,10 z" fill="{col}"/></marker>'
        )
    return "".join(out)

def edge_svg(e: tuple, colors: dict[str, str]) -> str:
    lab, pts, _badge, aend, astart = e
    col = colors[lab]
    d = "M" + " L".join(f"{x},{y}" for x, y in pts)
    mk = f'marker-end="url(#a{lab})"' if aend else ""
    ms = f'marker-start="url(#s{lab})"' if astart else ""
    return f'<path d="{d}" stroke="{col}" class="edge glow"/><path d="{d}" stroke="{col}" class="edge" {mk} {ms}/>'

def badge_svg(e: tuple, colors: dict[str, str]) -> str:
    lab, _pts, (bx, by), *_ = e
    col = colors[lab]
    r = 13
    fs = 10.5 if len(lab) > 1 else 12
    return (
        f'<circle cx="{bx}" cy="{by}" r="{r+5}" fill="{col}" opacity="0.28" filter="url(#blur)"/>'
        f'<circle cx="{bx}" cy="{by}" r="{r}" fill="{col}" stroke="#0b0d10" stroke-width="2"/>'
        f'<text x="{bx}" y="{by+0.5}" font-size="{fs}" class="bt">{esc(lab)}</text>'
    )

def legend_item(item: tuple, colors: dict[str, str], li_height: int) -> str:
    lab, title, sub = item
    col = colors[lab]
    fs = 12 if len(lab) > 1 else 14
    return (
        f'<div class="li" style="height:{li_height}px">'
        f'<div class="num" style="--c:{col};font-size:{fs}px">{esc(lab)}</div>'
        f'<div><div class="lt" style="color:{col}">{esc(title)}</div><div class="ls">{esc(sub)}</div></div></div>'
    )

def page(*, title: str, subtitle: str, pill_html: str, layout_css: str,
         body: str, edges: list, colors: dict[str, str],
         legend: list, legend_split: int, li_height: int,
         iac_html: str, iac_box: str, sep_top: int, how_top: int, cols_top: int,
         out: pathlib.Path) -> None:
    left = "".join(legend_item(i, colors, li_height) for i in legend[:legend_split])
    right = "".join(legend_item(i, colors, li_height) for i in legend[legend_split:])
    svg = f'''<svg class="ov" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<defs><filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>{markers_svg(colors)}</defs>
{''.join(edge_svg(e, colors) for e in edges)}
{''.join(badge_svg(e, colors) for e in edges)}
</svg>'''
    html_out = f'''<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>{esc(title)}</title>
<link rel="stylesheet" href="poster.css">
<style>
{layout_css}
.iac {{ {iac_box} }}
.sep {{ top: {sep_top}px; }}
.how {{ top: {how_top}px; }}
.cols {{ top: {cols_top}px; }}
</style>
</head>
<body>
<div class="title">{esc(title)}</div>
<div class="subtitle">{esc(subtitle)}</div>
<div class="pill">{pill_html}</div>
{body}
{svg}
<div class="iac">{iac_html}</div>
<div class="sep"></div>
<div class="how">How it works</div>
<div class="cols"><div>{left}</div><div>{right}</div></div>
</body>
</html>
'''
    out.write_text(html_out)
    print(f"wrote {out}")

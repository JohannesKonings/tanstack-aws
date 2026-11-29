/** Shared helpers for dark AWS architecture posters. See README.md. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.dirname(fileURLToPath(import.meta.url));

const W = 1360;
const H = 1456;

export type Kind = 'actor' | 'aws' | 'code';

export type Node = [string, number, number, string | null, string, string, string, Kind, boolean?];

export type Point = [number, number];

export type Edge = [string, Point[], Point, boolean, boolean];

export type LegendItem = [string, string, string];

export type Colors = Map<string, string>;

export function icon(name: string): string {
  const bytes = fs.readFileSync(path.join(root, 'icons', name));
  return `data:image/svg+xml;base64,${bytes.toString('base64')}`;
}

/** Python html.escape(s, quote=True). */
export function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#x27;');
}

function colorOf(colors: Colors, lab: string): string {
  const col = colors.get(lab);
  if (col === undefined) {
    throw new Error(`missing color ${lab}`);
  }
  return col;
}

/** (id, x, y, icon or null, title, subtitle, color, kind). Optional 9th value true adds ×2. */
export function card(node: Node): string {
  const x = node[1];
  const y = node[2];
  const iconName = node[3];
  const title = node[4];
  const subtitle = node[5];
  const color = node[6];
  const kind = node[7];
  const chip = node[8] === true;
  let cls = 'card';
  if (kind === 'actor') {
    cls += ' actorcard';
  } else if (kind === 'code') {
    cls += ' codecard';
  }
  const img =
    iconName === null
      ? '<div class="dot"></div>'
      : `<img class="icon${kind === 'actor' ? ' actor' : ''}" src="${icon(iconName)}"/>`;
  const chipHtml = chip ? '<span class="chip">×2</span>' : '';
  return `<div class="${cls}" style="left:${x}px;top:${y}px;--c:${color}">
  ${img}
  <div class="txt"><div class="t">${esc(title)}</div><div class="s">${esc(subtitle)}</div></div>${chipHtml}
</div>`;
}

function markersSvg(colors: Colors): string {
  let out = '';
  for (const [lab, col] of colors) {
    out += `<marker id="a${lab}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${col}"/></marker>`;
    out += `<marker id="s${lab}" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M10,0 L0,5 L10,10 z" fill="${col}"/></marker>`;
  }
  return out;
}

function edgeSvg(edge: Edge, colors: Colors): string {
  const lab = edge[0];
  const pts = edge[1];
  const aend = edge[3];
  const astart = edge[4];
  const col = colorOf(colors, lab);
  const d = `M${pts.map(([x, y]) => `${x},${y}`).join(' L')}`;
  const mk = aend ? `marker-end="url(#a${lab})"` : '';
  const ms = astart ? `marker-start="url(#s${lab})"` : '';
  return `<path d="${d}" stroke="${col}" class="edge glow"/><path d="${d}" stroke="${col}" class="edge" ${mk} ${ms}/>`;
}

function badgeSvg(edge: Edge, colors: Colors): string {
  const lab = edge[0];
  const bx = edge[2][0];
  const by = edge[2][1];
  const col = colorOf(colors, lab);
  const r = 13;
  const fontSize = lab.length > 1 ? 10.5 : 12;
  return (
    `<circle cx="${bx}" cy="${by}" r="${r + 5}" fill="${col}" opacity="0.28" filter="url(#blur)"/>` +
    `<circle cx="${bx}" cy="${by}" r="${r}" fill="${col}" stroke="#0b0d10" stroke-width="2"/>` +
    `<text x="${bx}" y="${by + 0.5}" font-size="${fontSize}" class="bt">${esc(lab)}</text>`
  );
}

function legendItem(item: LegendItem, colors: Colors, liHeight: number): string {
  const lab = item[0];
  const title = item[1];
  const sub = item[2];
  const col = colorOf(colors, lab);
  const fontSize = lab.length > 1 ? 12 : 14;
  return (
    `<div class="li" style="height:${liHeight}px">` +
    `<div class="num" style="--c:${col};font-size:${fontSize}px">${esc(lab)}</div>` +
    `<div><div class="lt" style="color:${col}">${esc(title)}</div><div class="ls">${esc(sub)}</div></div></div>`
  );
}

export function page(opts: {
  title: string;
  subtitle: string;
  pillHtml: string;
  layoutCss: string;
  body: string;
  edges: Edge[];
  colors: Colors;
  legend: LegendItem[];
  legendSplit: number;
  liHeight: number;
  iacHtml: string;
  iacBox: string;
  sepTop: number;
  howTop: number;
  colsTop: number;
  out: string;
}): void {
  const left = opts.legend
    .slice(0, opts.legendSplit)
    .map((item) => legendItem(item, opts.colors, opts.liHeight))
    .join('');
  const right = opts.legend
    .slice(opts.legendSplit)
    .map((item) => legendItem(item, opts.colors, opts.liHeight))
    .join('');
  const svg = `<svg class="ov" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs><filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3"/></filter>${markersSvg(opts.colors)}</defs>
${opts.edges.map((edge) => edgeSvg(edge, opts.colors)).join('')}
${opts.edges.map((edge) => badgeSvg(edge, opts.colors)).join('')}
</svg>`;
  const htmlOut = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${esc(opts.title)}</title>
<link rel="stylesheet" href="poster.css">
<style>
${opts.layoutCss}
.iac { ${opts.iacBox} }
.sep { top: ${opts.sepTop}px; }
.how { top: ${opts.howTop}px; }
.cols { top: ${opts.colsTop}px; }
</style>
</head>
<body>
<div class="title">${esc(opts.title)}</div>
<div class="subtitle">${esc(opts.subtitle)}</div>
<div class="pill">${opts.pillHtml}</div>
${opts.body}
${svg}
<div class="iac">${opts.iacHtml}</div>
<div class="sep"></div>
<div class="how">How it works</div>
<div class="cols"><div>${left}</div><div>${right}</div></div>
</body>
</html>
`;
  fs.writeFileSync(opts.out, htmlOut);
  console.log(`wrote ${opts.out}`);
}

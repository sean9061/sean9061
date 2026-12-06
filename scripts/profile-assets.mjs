#!/usr/bin/env node
// Static profile assets: the tech-stack panel and the link buttons (light + dark).
// These only change when the stack or links change, so run this by hand and commit
// the output — it is not part of the daily workflow.
//
//   node scripts/profile-assets.mjs
//
// Brand icons come from Simple Icons (CC0), fetched from jsDelivr at a pinned version.

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = resolve(ROOT, process.env.OUT_DIR || 'profile');
const SI = 'https://cdn.jsdelivr.net/npm/simple-icons@16.30.0';

// Same width as the contribution images (scripts/contribution-layers.mjs), so they line up.
const WIDTH = 683;

// Source: the "Tech Stack" section of https://s3an.dev (years as listed there).
const STACK = [
  ['Languages', [
    ['Python', 'python', 5], ['Go', 'go', 3], ['TypeScript', 'typescript', 3], ['JavaScript', 'javascript', 5],
    ['C', 'c', 5], ['C++', 'cplusplus'], ['C#', '@csharp', 5], ['HTML', 'html5'], ['CSS', 'css'],
  ]],
  ['Web', [
    ['React', 'react', 2], ['Next.js', 'nextdotjs', 2], ['Vite', 'vite', 2], ['Astro', 'astro'],
    ['Three.js', 'threedotjs'], ['Tailwind CSS', 'tailwindcss'], ['Node.js', 'nodedotjs', 2],
  ]],
  ['Mobile', [['Flutter', 'flutter', 1], ['React Native', 'react', 1], ['Expo', 'expo', 1]]],
  ['Infra & DB', [
    ['Docker', 'docker', 4], ['AWS', '@aws', 2], ['GCP', 'googlecloud', 2], ['Terraform', 'terraform', 1],
    ['Nginx', 'nginx', 2], ['Apache', 'apache', 3], ['PostgreSQL', 'postgresql', 2], ['MySQL', 'mysql', 4],
    ['Git', 'git', 5], ['Linux', 'linux'],
  ]],
  ['Hardware', [
    ['Arduino', 'arduino', 5], ['Raspberry Pi', 'raspberrypi'], ['Spresense', 'sony'], ['KiCad', 'kicad'],
    ['Fusion 360', 'autodesk', 5], ['3D Printer', '@printer', 5],
  ]],
  ['XR & AI', [['Unity', 'unity', 5], ['Ollama', 'ollama']]],
];

const LINKS = [
  { file: 'link-portfolio', label: 's3an.dev', icon: '@globe' },
  { file: 'link-x', label: '@sean_9061', icon: 'x' },
];

// Icons Simple Icons doesn't carry (removed or generic), drawn on a 24×24 grid.
const CUSTOM = {
  csharp: { hex: 'A179DC', svg: (c) => `<path d="M12 1.5 21.5 7v10L12 22.5 2.5 17V7z" fill="${c}"/><text x="12" y="15.6" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="9.5" font-weight="700" fill="#fff">C#</text>` },
  aws: { hex: 'FF9900', svg: (c) => `<text x="12" y="13.5" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="10.5" font-weight="700" fill="${c}">aws</text><path d="M4.5 16.5c4.6 2.6 10.4 2.6 15 0" fill="none" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/><path d="m17.6 15.2 2.4 1.1-1.2 2.3" fill="none" stroke="${c}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>` },
  printer: { hex: 'F0883E', svg: (c) => `<path fill="${c}" fill-rule="evenodd" d="M12 1.8 2.8 7v10L12 22.2l9.2-5.2V7zm0 2.4 6.6 3.7L12 11.6 5.4 7.9zM4.9 9.7l6 3.4v6.6l-6-3.4zm8.2 10v-6.6l6-3.4v6.6z"/>` },
  globe: { hex: null, svg: (c) => `<g fill="none" stroke="${c}" stroke-width="1.7"><circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c2.8 2.6 4.2 5.8 4.2 9.5s-1.4 6.9-4.2 9.5c-2.8-2.6-4.2-5.8-4.2-9.5S9.2 5.1 12 2.5z"/></g>` },
};

const THEMES = {
  dark: { card: '#161b22', chip: '#0d1117', edge: '#30363d', text: '#e6edf3', sub: '#8b949e', faint: '#6e7681', btn: '#21262d', btnEdge: '#363b42' },
  light: { card: '#ffffff', chip: '#f6f8fa', edge: '#d0d7de', text: '#1f2328', sub: '#57606a', faint: '#8c959f', btn: '#f6f8fa', btnEdge: '#d0d7de' },
};
const SANS = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

// ───────────────────────── helpers ─────────────────────────
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
// rough advance widths (em) for a Helvetica-like face — good enough to size chips
function textWidth(s, size, weight = 400) {
  let w = 0;
  for (const ch of s) {
    if ('iljI.,:;\'|!'.includes(ch)) w += 0.26;
    else if ('ft r'.includes(ch)) w += 0.33;
    else if ('mwMW@'.includes(ch)) w += 0.86;
    else if (/[A-Z]/.test(ch)) w += 0.67;
    else if (/[0-9]/.test(ch)) w += 0.56;
    else if ('#+_-/'.includes(ch)) w += 0.56;
    else w += 0.54;
  }
  return w * size * (weight >= 600 ? 1.06 : 1);
}
function luminance(hex) {
  const n = parseInt(hex, 16), c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
// keep brand colours readable on the card background
function iconColor(hex, mode, T) {
  if (!hex) return T.text;
  const L = luminance(hex);
  if (mode === 'dark' && L < 0.06) return T.text;
  if (mode === 'light' && L > 0.75) return T.text;
  return `#${hex}`;
}

async function loadIcons() {
  const slugs = new Set([...STACK.flatMap(([, items]) => items.map((i) => i[1])), ...LINKS.map((l) => l.icon)].filter((s) => !s.startsWith('@')));
  const meta = await (await fetch(`${SI}/data/simple-icons.json`)).json();
  const list = Array.isArray(meta) ? meta : meta.icons;
  const icons = {};
  await Promise.all([...slugs].map(async (slug) => {
    const res = await fetch(`${SI}/icons/${slug}.svg`);
    if (!res.ok) throw new Error(`icon not found: ${slug}`);
    const svg = await res.text();
    const d = svg.match(/<path d="([^"]+)"/)?.[1];
    if (!d) throw new Error(`no path in icon: ${slug}`);
    const entry = list.find((e) => (e.slug ?? e.title.toLowerCase().replace(/\+/g, 'plus').replace(/\./g, 'dot').replace(/[^a-z0-9]/g, '')) === slug);
    icons[slug] = { d, hex: entry?.hex ?? null };
  }));
  return icons;
}

function icon(slug, icons, mode, T, x, y, size) {
  const open = `<svg x="${n1(x)}" y="${n1(y)}" width="${size}" height="${size}" viewBox="0 0 24 24">`;
  if (slug.startsWith('@')) {
    const c = CUSTOM[slug.slice(1)];
    return `${open}${c.svg(iconColor(c.hex, mode, T))}</svg>`;
  }
  const ic = icons[slug];
  return `${open}<path d="${ic.d}" fill="${iconColor(ic.hex, mode, T)}"/></svg>`;
}

// ───────────────────────── tech stack panel ─────────────────────────
function renderStack(icons, mode) {
  const T = THEMES[mode];
  const PAD = 14, IN = 16, LABEL_W = 92, CH = 26, GX = 6, GY = 6, ROW_GAP = 12, FS = 11, IS = 14;
  const x0 = PAD + IN + LABEL_W, x1 = WIDTH - PAD - IN;
  let y = PAD + IN, body = '';
  STACK.forEach(([cat, items], r) => {
    if (r > 0) {
      body += `<line x1="${PAD + IN}" y1="${n1(y - ROW_GAP / 2 - 0.5)}" x2="${x1}" y2="${n1(y - ROW_GAP / 2 - 0.5)}" stroke="${T.edge}" stroke-width=".7" opacity=".7"/>`;
    }
    body += `<text x="${PAD + IN}" y="${n1(y + CH / 2 + 4)}" font-family="${SANS}" font-size="11" font-weight="600" fill="${T.sub}">${esc(cat)}</text>`;
    let x = x0;
    for (const [name, slug, years] of items) {
      const yrs = years ? `${years}y` : '';
      const w = 8 + IS + 6 + textWidth(name, FS, 600) + (yrs ? 5 + textWidth(yrs, 9.5) : 0) + 10;
      if (x + w > x1) { x = x0; y += CH + GY; }
      body += `<g transform="translate(${n1(x)},${n1(y)})"><rect x=".5" y=".5" width="${n1(w - 1)}" height="${CH - 1}" rx="6" fill="${T.chip}" stroke="${T.edge}"/>`;
      body += icon(slug, icons, mode, T, 8, (CH - IS) / 2, IS);
      body += `<text x="${8 + IS + 6}" y="${CH / 2 + 4}" font-family="${SANS}" font-size="${FS}" font-weight="600" fill="${T.text}">${esc(name)}`;
      if (yrs) body += `<tspan dx="5" font-size="9.5" font-weight="400" fill="${T.faint}">${yrs}</tspan>`;
      body += '</text></g>';
      x += w + GX;
    }
    y += CH + ROW_GAP;
  });
  const H = Math.ceil(y - ROW_GAP + IN + PAD);
  const card = `<rect x="${PAD + 0.5}" y="${PAD + 0.5}" width="${WIDTH - PAD * 2 - 1}" height="${H - PAD * 2 - 1}" rx="8" fill="${T.card}" stroke="${T.edge}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${H}" width="${WIDTH}" height="${H}" role="img" aria-label="Tech stack: ${esc(STACK.flatMap(([, i]) => i.map((t) => t[0])).join(', '))}">
<title>Tech stack</title>${card}${body}</svg>`;
}

// ───────────────────────── link buttons ─────────────────────────
function renderButton(link, icons, mode) {
  const T = THEMES[mode];
  const H = 38, IS = 16, FS = 13.5;
  const W = Math.ceil(14 + IS + 9 + textWidth(link.label, FS, 600) + 8 + 10 + 14);
  let s = `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="${H / 2}" fill="${T.btn}" stroke="${T.btnEdge}"/>`;
  s += icon(link.icon, icons, mode, T, 14, (H - IS) / 2, IS);
  s += `<text x="${14 + IS + 9}" y="${H / 2 + 4.8}" font-family="${SANS}" font-size="${FS}" font-weight="600" fill="${T.text}">${esc(link.label)}</text>`;
  // ↗ arrow
  const ax = W - 14 - 9, ay = H / 2;
  s += `<path d="M${n1(ax)} ${n1(ay + 4)}l8-8M${n1(ax + 2)} ${n1(ay - 4)}h6v6" fill="none" stroke="${T.sub}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(link.label)}"><title>${esc(link.label)}</title>${s}</svg>`;
}

// ───────────────────────── main ─────────────────────────
const icons = await loadIcons();
mkdirSync(OUT_DIR, { recursive: true });
for (const mode of ['dark', 'light']) {
  const out = [[`stack-${mode}.svg`, renderStack(icons, mode)], ...LINKS.map((l) => [`${l.file}-${mode}.svg`, renderButton(l, icons, mode)])];
  for (const [name, svg] of out) {
    writeFileSync(resolve(OUT_DIR, name), svg);
    console.log(`wrote ${resolve(OUT_DIR, name)} (${(svg.length / 1024).toFixed(1)} KB)`);
  }
}

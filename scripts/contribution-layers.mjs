#!/usr/bin/env node
// Contribution Layers — one year of GitHub contributions drawn six ways and
// stacked as an exploded, isometric layer diagram (light + dark SVGs). Visual only, no text.
// No dependencies; Node 18+. README-safe: no JS, only CSS/SMIL animation.
//
//   GH_TOKEN=... node scripts/contribution-layers.mjs            # fetch from GitHub
//   node scripts/contribution-layers.mjs path/to/response.json   # use a saved GraphQL response
//
// Env: GH_USER (default: sean9061), OUT_DIR (default: profile)

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const USER = process.env.GH_USER || 'sean9061';
const OUT_DIR = resolve(ROOT, process.env.OUT_DIR || 'profile');

// ───────────────────────── data ─────────────────────────
async function loadCalendar() {
  if (process.argv[2]) {
    const j = JSON.parse(readFileSync(process.argv[2], 'utf8'));
    return j.data.user.contributionsCollection.contributionCalendar;
  }
  const token = process.env.GH_TOKEN;
  if (!token) throw new Error('GH_TOKEN is required (or pass a saved GraphQL response as an argument)');
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
    totalContributions weeks{contributionDays{contributionCount date weekday}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'contribution-layers' },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const j = await res.json();
  if (!res.ok || j.errors) throw new Error(`GitHub API error: ${res.status} ${JSON.stringify(j.errors ?? j)}`);
  return j.data.user.contributionsCollection.contributionCalendar;
}

// ───────────────────────── helpers ─────────────────────────
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const pts = (arr) => arr.map((p) => `${n1(p[0])},${n1(p[1])}`).join(' ');
function shade(hex, k) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * k))).toString(16).padStart(2, '0');
  return `#${c((n >> 16) & 255)}${c((n >> 8) & 255)}${c(n & 255)}`;
}
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ───────────────────────── projection ─────────────────────────
// x = week (runs right, slightly down), y = weekday (runs left-down), z = up
const AX = 10.9, AY = 1.35, BX = 6.4, BY = 3.9;
const P = (x, y, z = 0) => [x * AX - y * BX, x * AY + y * BY - z];
const GAP = 66;                         // vertical distance between layers
const PX0 = -1, PX1 = 54, PY0 = -1, PY1 = 7.6; // plate extent (world)

// ───────────────────────── themes ─────────────────────────
const THEMES = {
  dark: {
    plate: '#161b22', plateOp: 0.62, edge: '#30363d', edgeHi: '#8b949e', guide: '#30363d',
    grid: ['#21262d', '#0e4429', '#006d32', '#26a641', '#39d353'],
    pillar: ['#0e4429', '#006d32', '#26a641', '#39d353'],
    dot: ['#7ee8fa', '#1f9bd1'], dotDim: '#30363d',
    terrain: (t) => `hsl(${n1(172 + t * 140)},88%,${n1(52 + t * 14)}%)`,
    mesh: '#2dd4bf',
    flow: '#f778ba', flowFill: '#f778ba', cum: '#f2cc60',
    heatZero: '#10141b',
    heat: ['#1d1150', '#5b1a8a', '#b5306b', '#f0662a', '#fdd94c'],
    accents: ['#f0662a', '#39d353', '#26a641', '#7ee8fa', '#2dd4bf', '#f778ba'],
    text: '#e6edf3', sub: '#8b949e', glass: '#161b22', glassOp: 0.82, track: '#30363d',
    stat: ['#39d353', '#7ee8fa', '#f778ba', '#f2cc60', '#f0662a', '#2dd4bf'],
  },
  light: {
    plate: '#ffffff', plateOp: 0.7, edge: '#d0d7de', edgeHi: '#57606a', guide: '#d0d7de',
    grid: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'],
    pillar: ['#9be9a8', '#40c463', '#30a14e', '#216e39'],
    dot: ['#7cc8ff', '#0969da'], dotDim: '#d0d7de',
    terrain: (t) => `hsl(${n1(190 + t * 125)},78%,${n1(42 + t * 6)}%)`,
    mesh: '#1b7c83',
    flow: '#bf3989', flowFill: '#e85aad', cum: '#9a6700',
    heatZero: '#f6f8fa',
    heat: ['#fff1c9', '#ffc46b', '#f26b38', '#b8235a', '#4b1460'],
    accents: ['#f26b38', '#2da44e', '#1a7f37', '#0969da', '#1b7c83', '#bf3989'],
    text: '#1f2328', sub: '#57606a', glass: '#ffffff', glassOp: 0.9, track: '#d8dee4',
    stat: ['#1a7f37', '#0969da', '#bf3989', '#9a6700', '#d1442b', '#1b7c83'],
  },
};

// ───────────────────────── renderer ─────────────────────────
function render(cal, M, mode) {
  // day grid: cells[i][wd] = count | null (future / outside the window)
  const weeks = cal.weeks.map((w) => {
    const row = Array(7).fill(null);
    for (const d of w.contributionDays) row[d.weekday ?? new Date(`${d.date}T00:00:00Z`).getUTCDay()] = d.contributionCount;
    return row;
  });
  const NW = weeks.length;
  const days = cal.weeks.flatMap((w) => w.contributionDays);
  const counts = days.map((d) => d.contributionCount);
  const max = Math.max(1, ...counts);
  const nz = counts.filter((c) => c > 0).sort((a, b) => a - b);
  const q = (p) => nz[Math.min(nz.length - 1, Math.floor(p * nz.length))] ?? 1;
  const [q1, q2, q3] = [q(0.25), q(0.5), q(0.75)];
  const level = (c) => (c <= 0 ? 0 : c <= q1 ? 1 : c <= q2 ? 2 : c <= q3 ? 3 : 4);
  // weekly totals; a trailing week that is still in progress is left out of the curve
  const complete = weeks.filter((r, i) => i < weeks.length - 1 || r.every((c) => c !== null));
  const weekly = complete.map((r) => r.reduce((a, c) => a + (c ?? 0), 0));
  const wmax = Math.max(1, ...weekly);

  const bb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  const track = (p) => { bb.x0 = Math.min(bb.x0, p[0]); bb.x1 = Math.max(bb.x1, p[0]); bb.y0 = Math.min(bb.y0, p[1]); bb.y1 = Math.max(bb.y1, p[1]); return p; };
  const poly = (arr, fill, extra = '') => `<polygon points="${pts(arr)}" fill="${fill}"${extra}/>`;
  const quad = (x0, y0, x1, y1, z) => [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)];
  const lineP = (a, b, stroke, w, extra = '') => `<line x1="${n1(a[0])}" y1="${n1(a[1])}" x2="${n1(b[0])}" y2="${n1(b[1])}" stroke="${stroke}" stroke-width="${w}"${extra}/>`;

  let defs = '';
  defs += `<radialGradient id="sph" cx=".35" cy=".32" r=".7"><stop offset="0" stop-color="${M.dot[0]}"/><stop offset="1" stop-color="${M.dot[1]}"/></radialGradient>`;
  defs += `<linearGradient id="flowg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${M.flowFill}" stop-opacity=".55"/><stop offset="1" stop-color="${M.flowFill}" stop-opacity="0"/></linearGradient>`;
  defs += `<filter id="heatblur" x="-5%" y="-20%" width="110%" height="140%"><feGaussianBlur stdDeviation="4 2.2"/></filter>`;
  defs += `<clipPath id="heatclip"><polygon points="${pts([P(PX0 + 0.4, PY0 + 0.4, 0), P(PX1 - 0.4, PY0 + 0.4, 0), P(PX1 - 0.4, PY1 - 0.4, 0), P(PX0 + 0.4, PY1 - 0.4, 0)])}"/></clipPath>`;

  // plate: translucent slab with a thin front/right edge
  const plate = (z, accent) => {
    const top = quad(PX0, PY0, PX1, PY1, z).map(track);
    const th = 2.2;
    let s = poly([P(PX0, PY1, z), P(PX1, PY1, z), P(PX1, PY1, z - th), P(PX0, PY1, z - th)], shade(M.plate, mode === 'dark' ? 0.75 : 0.93));
    s += poly([P(PX1, PY1, z), P(PX1, PY0, z), P(PX1, PY0, z - th), P(PX1, PY1, z - th)], shade(M.plate, mode === 'dark' ? 0.6 : 0.86));
    s += poly(top, M.plate, ` fill-opacity="${M.plateOp}" stroke="${M.edge}" stroke-width=".7"`);
    s += lineP(P(PX0, PY1, z), P(PX1, PY1, z), accent, 1.1, ' opacity=".9"');
    return s;
  };

  const layers = [];

  // HEAT — a blurred thermal field (heatmap); drawn on the bottom plate (z = 0)
  const heatColor = (t) => {
    const st = M.heat, f = Math.min(0.9999, Math.max(0, t)) * (st.length - 1), k = Math.floor(f), u = f - k;
    const a = parseInt(st[k].slice(1), 16), b = parseInt(st[k + 1].slice(1), 16);
    const ch = (sh) => Math.round(((a >> sh) & 255) * (1 - u) + ((b >> sh) & 255) * u).toString(16).padStart(2, '0');
    return `#${ch(16)}${ch(8)}${ch(0)}`;
  };
  layers.push({
    name: 'HEAT',
    draw: (z) => {
      let s = poly(quad(PX0, PY0, PX1, PY1, z), M.heatZero);
      weeks.forEach((r, i) => r.forEach((c, j) => {
        if (!c) return;
        // slightly oversized cells so neighbours melt together under the blur
        s += poly(quad(i - 0.15, j - 0.15, i + 1.15, j + 1.15, z), heatColor(Math.sqrt(c / max)));
      }));
      return `<g clip-path="url(#heatclip)"><g filter="url(#heatblur)">${s}</g></g>`;
    },
  });

  // GRID — the classic calendar, flat tiles
  layers.push({
    name: 'GRID',
    draw: (z) => {
      let s = '';
      weeks.forEach((r, i) => r.forEach((c, j) => {
        if (c === null) return;
        s += poly(quad(i + 0.1, j + 0.1, i + 0.9, j + 0.9, z), M.grid[level(c)]);
      }));
      return s;
    },
  });

  // 02 PILLARS — extruded bars
  layers.push({
    name: 'PILLARS',
    draw: (z) => {
      const cells = [];
      weeks.forEach((r, i) => r.forEach((c, j) => { if (c) cells.push([i, j, c]); }));
      cells.sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
      let s = '';
      for (const [i, j, c] of cells) {
        const h = 3 + Math.sqrt(c / max) * (GAP - 18);
        const col = M.pillar[level(c) - 1];
        const x0 = i + 0.2, x1 = i + 0.8, y0 = j + 0.2, y1 = j + 0.8;
        track(P(x0, y0, z + h));
        s += poly([P(x0, y1, z), P(x1, y1, z), P(x1, y1, z + h), P(x0, y1, z + h)], shade(col, 0.78));
        s += poly([P(x1, y1, z), P(x1, y0, z), P(x1, y0, z + h), P(x1, y1, z + h)], shade(col, 0.6));
        s += poly(quad(x0, y0, x1, y1, z + h), shade(col, 1.12));
      }
      return s;
    },
  });

  // 03 DOTS — floating spheres sized by count, pulsing in a wave across the year
  layers.push({
    name: 'DOTS',
    draw: (z) => {
      let shadows = '', dots = '';
      weeks.forEach((r, i) => r.forEach((c, j) => {
        if (c === null) return;
        const p = P(i + 0.5, j + 0.5, z + 7);
        if (!c) { const g = P(i + 0.5, j + 0.5, z); dots += `<circle cx="${n1(g[0])}" cy="${n1(g[1])}" r=".55" fill="${M.dotDim}"/>`; return; }
        const r = 0.9 + Math.sqrt(c / max) * 3.6;
        const g = P(i + 0.5, j + 0.5, z);
        shadows += `<ellipse cx="${n1(g[0])}" cy="${n1(g[1])}" rx="${n1(r * 0.9)}" ry="${n1(r * 0.38)}" fill="#000" opacity="${mode === 'dark' ? 0.35 : 0.12}"/>`;
        dots += `<circle class="pl" style="animation-delay:${n1(i * 0.06 - 4)}s" cx="${n1(p[0])}" cy="${n1(p[1])}" r="${n1(r)}" fill="url(#sph)"/>`;
      }));
      return shadows + dots;
    },
  });

  // 04 TERRAIN — smoothed activity field as a point cloud with a wire mesh
  layers.push({
    name: 'TERRAIN',
    draw: (z) => {
      const NZ = 13, raw = [], NW = complete.length; // skip the in-progress week
      for (let i = 0; i < NW; i++) {
        raw[i] = [];
        for (let j = 0; j < NZ; j++) {
          const d = j / 2, d0 = Math.floor(d), d1 = Math.min(6, d0 + 1), t = d - d0;
          raw[i][j] = (weeks[i][d0] ?? 0) * (1 - t) + (weeks[i][d1] ?? 0) * t;
        }
      }
      const H = [];
      let hmax = 0;
      for (let i = 0; i < NW; i++) {
        H[i] = [];
        for (let j = 0; j < NZ; j++) {
          let s = 0, w = 0;
          for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
            const ii = i + a, jj = j + b;
            if (ii < 0 || jj < 0 || ii >= NW || jj >= NZ) continue;
            const k = Math.exp(-(a * a + b * b) / 2.2);
            s += raw[ii][jj] * k; w += k;
          }
          H[i][j] = Math.sqrt(s / w);
          hmax = Math.max(hmax, H[i][j]);
        }
      }
      const TH = GAP - 16;
      const V = (i, j) => { const t = H[i][j] / hmax; return { p: track(P(i + 0.5, j / 2 + 0.5, z + 1 + t * TH)), t }; };
      let mesh = '', dotsS = '';
      for (let j = 0; j < NZ; j += 2) mesh += `<polyline points="${pts([...Array(NW).keys()].map((i) => V(i, j).p))}" fill="none" stroke="${M.mesh}" stroke-opacity=".28" stroke-width=".6"/>`;
      for (let i = 0; i < NW; i += 2) mesh += `<polyline points="${pts([...Array(NZ).keys()].map((j) => V(i, j).p))}" fill="none" stroke="${M.mesh}" stroke-opacity=".16" stroke-width=".5"/>`;
      const all = [];
      for (let i = 0; i < NW; i++) for (let j = 0; j < NZ; j++) all.push(V(i, j));
      all.sort((a, b) => a.t - b.t);
      for (const { p, t } of all) dotsS += `<circle cx="${n1(p[0])}" cy="${n1(p[1])}" r="${n1(0.55 + t * 1.3)}" fill="${M.terrain(t)}" opacity="${n1(0.5 + t * 0.5)}"/>`;
      return `<g class="sh">${mesh}</g>${dotsS}`;
    },
  });

  // 05 FLOW — weekly totals as a curtain, plus the cumulative climb
  layers.push({
    name: 'FLOW',
    draw: (z) => {
      const TH = GAP - 12;
      const yW = 2.2, yC = 5.8;
      const wp = weekly.map((w, i) => track(P(i + 0.5, yW, z + (w / wmax) * TH)));
      const base = weekly.map((_, i) => P(i + 0.5, yW, z));
      // Catmull-Rom → cubic Bézier
      const smooth = (p) => {
        let d = `M${n1(p[0][0])} ${n1(p[0][1])}`;
        for (let i = 0; i < p.length - 1; i++) {
          const p0 = p[Math.max(0, i - 1)], p1 = p[i], p2 = p[i + 1], p3 = p[Math.min(p.length - 1, i + 2)];
          const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
          const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
          d += `C${n1(c1[0])} ${n1(c1[1])} ${n1(c2[0])} ${n1(c2[1])} ${n1(p2[0])} ${n1(p2[1])}`;
        }
        return d;
      };
      const curve = smooth(wp);
      const b0 = base[0], b1 = base[base.length - 1];
      let s = `<path d="${curve}L${n1(b1[0])} ${n1(b1[1])}L${n1(b0[0])} ${n1(b0[1])}Z" fill="url(#flowg)"/>`;
      s += `<path d="${curve}" fill="none" stroke="${M.flow}" stroke-width="1.6"/>`;
      s += `<path class="fl" d="${curve}" fill="none" stroke="${mode === 'dark' ? '#ffffff' : M.flow}" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="1 23" opacity=".9"/>`;
      let cum = 0;
      const total = Math.max(1, weekly.reduce((a, b) => a + b, 0));
      const cp = weekly.map((w, i) => { cum += w; return track(P(i + 0.5, yC, z + (cum / total) * TH)); });
      s += `<path d="${smooth(cp)}" fill="none" stroke="${M.cum}" stroke-width="1.1" stroke-dasharray="3 2.5"/>`;
      const e = cp[cp.length - 1];
      s += `<circle cx="${n1(e[0])}" cy="${n1(e[1])}" r="2" fill="${M.cum}"/>`;
      return s;
    },
  });

  // ── compose: plates bottom → top, exploded guides at the corners
  const L = layers.length;
  const zTop = (L - 1) * GAP;
  let body = '';
  for (const [x, y] of [[PX0, PY1], [PX1, PY1], [PX1, PY0]]) {
    body += lineP(P(x, y, 0), P(x, y, zTop), M.guide, 0.8, ' stroke-dasharray="2 3"');
  }
  layers.forEach((ly, k) => {
    const z = k * GAP;
    body += plate(z, M.accents[k]);
    body += `<g>${ly.draw(z)}</g>`;
  });

  const pad = 14;
  const vx = Math.floor(bb.x0 - pad), vy = Math.floor(bb.y0 - pad);
  const vw = Math.ceil(bb.x1 - bb.x0 + pad * 2), vh = Math.ceil(bb.y1 - bb.y0 + pad * 2);
  const style = `<style>
.pl{transform-box:fill-box;transform-origin:center;animation:pl 3.2s ease-in-out infinite}
@keyframes pl{0%,100%{transform:scale(.82)}50%{transform:scale(1.12)}}
.fl{animation:fl 2.4s linear infinite}@keyframes fl{to{stroke-dashoffset:-24}}
.sh{animation:sh 5s ease-in-out infinite}@keyframes sh{50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.pl,.fl,.sh{animation:none}}
</style>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${vw} ${vh}" width="${vw}" height="${vh}" role="img" aria-label="${esc(USER)}: ${cal.totalContributions} contributions in the last year, shown as six stacked layers">
<title>${esc(USER)} contribution layers</title>${style}<defs>${defs}</defs>${body}</svg>`;
}

// ───────────────────────── stats cards ─────────────────────────
// Flat UI cards. Same width as the layer stack, so the two images line up when
// placed one above the other at the same display width.
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const fmtDate = (d, year = false) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' });

function activityStats(cal) {
  const days = cal.weeks.flatMap((w) => w.contributionDays).sort((a, b) => a.date.localeCompare(b.date));
  const active = days.filter((d) => d.contributionCount > 0).length;
  let run = 0, runStart = null, best = { len: 0, from: null, to: null };
  for (const d of days) {
    if (d.contributionCount > 0) { if (!run) runStart = d.date; run++; if (run > best.len) best = { len: run, from: runStart, to: d.date }; }
    else run = 0;
  }
  // current streak: today may still be empty, so start counting from yesterday in that case
  let i = days.length - 1;
  if (i >= 0 && days[i].contributionCount === 0) i--;
  let cur = 0, curFrom = null;
  for (; i >= 0 && days[i].contributionCount > 0; i--) { cur++; curFrom = days[i].date; }
  const top = days.reduce((a, d) => (d.contributionCount > a.contributionCount ? d : a), days[0]);
  const byWd = Array(7).fill(0);
  for (const d of days) byWd[d.weekday ?? new Date(`${d.date}T00:00:00Z`).getUTCDay()] += d.contributionCount;
  const weekly = cal.weeks.map((w) => w.contributionDays.reduce((a, d) => a + d.contributionCount, 0));
  const bestWeek = weekly.indexOf(Math.max(...weekly));
  const monthly = new Map();
  for (const d of days) monthly.set(d.date.slice(0, 7), (monthly.get(d.date.slice(0, 7)) ?? 0) + d.contributionCount);
  return { days, total: cal.totalContributions, active, best, cur, curFrom, top, byWd, weekly, bestWeek, monthly: [...monthly.values()] };
}

function renderStats(cal, M, mode) {
  const st = activityStats(cal);
  const mono = 'ui-monospace,SFMono-Regular,Menlo,Consolas,monospace';
  const sans = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";

  const pct = Math.round((st.active / st.days.length) * 100);
  const wdMax = Math.max(...st.byWd), wdTop = st.byWd.indexOf(wdMax);
  const cards = [
    { label: 'Contributions', value: st.total.toLocaleString('en-US'), unit: '', sub: 'in the last year', viz: 'months' },
    { label: 'Active days', value: String(st.active), unit: `/ ${st.days.length}`, sub: `${pct}% of days`, viz: 'ratio' },
    {
      label: 'Current streak', value: String(st.cur), unit: st.cur === 1 ? 'day' : 'days',
      sub: st.cur && st.cur >= st.best.len ? 'personal best' : `longest ${st.best.len} days`,
      viz: 'streak',
    },
    { label: 'Best day', value: String(st.top.contributionCount), unit: '', sub: fmtDate(st.top.date, true), viz: 'best' },
    { label: 'Best week', value: String(st.weekly[st.bestWeek]), unit: '', sub: `week of ${fmtDate(cal.weeks[st.bestWeek].contributionDays[0].date)}`, viz: 'weeks' },
    { label: 'Busiest weekday', value: WEEKDAYS[wdTop], unit: '', sub: `${Math.round((wdMax / Math.max(1, st.total)) * 100)}% of activity`, viz: 'weekday' },
  ];

  // overall width = the layer stack's plate width + padding
  const PAD = 14, GAPC = 10, COLS = 3, CH = 86;
  const W = Math.ceil(P(PX1, PY0)[0] - P(PX0, PY1)[0] + PAD * 2);
  const CW = (W - PAD * 2 - GAPC * (COLS - 1)) / COLS;
  const rows = Math.ceil(cards.length / COLS);
  const H = PAD * 2 + rows * CH + (rows - 1) * GAPC;
  const dateIdx = (d) => st.days.findIndex((e) => e.date === d);

  let body = '';
  cards.forEach((cd, k) => {
    const acc = M.stat[k];
    const x = PAD + (k % COLS) * (CW + GAPC), y = PAD + Math.floor(k / COLS) * (CH + GAPC);
    let c = `<rect x=".5" y=".5" width="${n1(CW - 1)}" height="${CH - 1}" rx="8" fill="${M.glass}" stroke="${M.edge}"/>`;
    c += `<circle cx="16" cy="20" r="3" fill="${acc}"/>`;
    c += `<text x="25" y="23.5" font-family="${sans}" font-size="10.5" font-weight="600" fill="${M.sub}">${cd.label}</text>`;
    c += `<text x="14" y="58" font-family="${sans}" font-size="${cd.value.length > 6 ? 21 : 26}" font-weight="700" fill="${M.text}">${esc(cd.value)}${cd.unit ? `<tspan font-size="11" font-weight="500" fill="${M.sub}" dx="4">${esc(cd.unit)}</tspan>` : ''}</text>`;
    c += `<text x="14" y="74" font-family="${mono}" font-size="9" fill="${M.sub}">${esc(cd.sub)}</text>`;

    // mini chart, right side of the card
    const vw = 78, vh = 26, vx = CW - 14 - vw, vy = 44;
    const bars = (vals, hi, faint) => {
      const m = Math.max(1, ...vals), bw = vw / vals.length;
      return vals.map((v, i) => {
        const h = Math.max(1, (v / m) * vh);
        const on = i === hi || !faint;
        return `<rect x="${n1(vx + i * bw + bw * 0.15)}" y="${n1(vy + vh - h)}" width="${n1(bw * 0.7)}" height="${n1(h)}" rx="${bw > 6 ? 1.2 : 0}" fill="${on ? acc : M.track}"${!faint ? ` opacity="${n1(0.35 + 0.65 * (v / m))}"` : ''}/>`;
      }).join('');
    };
    if (cd.viz === 'months') c += bars(st.monthly, -1, false);
    else if (cd.viz === 'weeks') c += bars(st.weekly, st.bestWeek, true);
    else if (cd.viz === 'weekday') c += bars(st.byWd, wdTop, true);
    else if (cd.viz === 'best') {
      const t = dateIdx(st.top.date), lo = Math.max(0, t - 10), hi = Math.min(st.days.length - 1, t + 10);
      c += bars(st.days.slice(lo, hi + 1).map((d) => d.contributionCount), t - lo, true);
    } else if (cd.viz === 'ratio') {
      // a ring: share of days with at least one contribution
      const r = 12, cx = vx + vw - r - 2, cy = vy + vh / 2 - 1, C = 2 * Math.PI * r;
      c += `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${r}" fill="none" stroke="${M.track}" stroke-width="5"/>`;
      c += `<circle cx="${n1(cx)}" cy="${n1(cy)}" r="${r}" fill="none" stroke="${acc}" stroke-width="5" stroke-linecap="round" stroke-dasharray="${n1((C * pct) / 100)} ${n1(C)}" transform="rotate(-90 ${n1(cx)} ${n1(cy)})"/>`;
    } else if (cd.viz === 'streak') {
      // the year as a track: longest run (faint) and current run (solid)
      const n = st.days.length, ty = vy + vh - 8;
      const seg = (from, to, op) => {
        const a = dateIdx(from), b = dateIdx(to);
        return `<rect x="${n1(vx + (a / n) * vw)}" y="${ty}" width="${n1(Math.max(3, ((b - a + 1) / n) * vw))}" height="6" rx="3" fill="${acc}" opacity="${op}"/>`;
      };
      c += `<rect x="${vx}" y="${ty}" width="${vw}" height="6" rx="3" fill="${M.track}"/>`;
      if (st.best.len) c += seg(st.best.from, st.best.to, 0.4);
      if (st.cur) c += seg(st.curFrom, st.days.at(-1).date, 1);
    }
    body += `<g transform="translate(${n1(x)},${n1(y)})">${c}</g>`;
  });

  const summary = `${st.total} contributions, ${st.active} active days, current streak ${st.cur} days (longest ${st.best.len}), best day ${st.top.contributionCount}, best week ${st.weekly[st.bestWeek]}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(USER)}: ${summary}">
<title>${esc(USER)} GitHub activity</title>${body}</svg>`;
}

// ───────────────────────── main ─────────────────────────
const cal = await loadCalendar();
mkdirSync(OUT_DIR, { recursive: true });
for (const mode of ['dark', 'light']) {
  const svg = render(cal, THEMES[mode], mode);
  const file = resolve(OUT_DIR, `layers-${mode}.svg`);
  writeFileSync(file, svg);
  console.log(`wrote ${file} (${(svg.length / 1024).toFixed(0)} KB)`);
  const stats = renderStats(cal, THEMES[mode], mode);
  const sfile = resolve(OUT_DIR, `stats-${mode}.svg`);
  writeFileSync(sfile, stats);
  console.log(`wrote ${sfile} (${(stats.length / 1024).toFixed(0)} KB)`);
}

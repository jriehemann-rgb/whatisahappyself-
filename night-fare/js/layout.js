// The street network. Everything (meshes, colliders, AI lanes, signals, routes) derives from these functions.
// Axes: +x = east, +z = south (downtown), y up. Streets repeat endlessly in z, Brooklyn endlessly in +x.
export const PITCH = 84;
const M = [
  { n: '12 AV', x: -860, hw: 12, p: 1.2, l: 6, two: 1 }, { n: '10 AV', x: -640, hw: 10, p: 2.6, l: 4, dir: -1 },
  { n: '9 AV', x: -430, hw: 10, p: 2.6, l: 4, dir: 1, bus: 1 }, { n: '8 AV', x: -210, hw: 10, p: 2.6, l: 4, dir: -1, bus: 1 },
  { n: '7 AV', x: 0, hw: 10, p: 2.4, l: 4, dir: 1 }, { n: 'BROADWAY', x: 86, hw: 9, p: 2.3, l: 4, dir: 1 },
  { n: '6 AV', x: 280, hw: 10, p: 2.6, l: 4, dir: -1, bus: 1 }, { n: '5 AV', x: 480, hw: 9, p: 2.3, l: 4, dir: 1, bus: 1 },
  { n: 'PARK AV', x: 690, hw: 15, p: 2.85, l: 6, two: 1, med: 2.25 }, { n: '1 AV', x: 880, hw: 12, p: 1.2, l: 6, two: 1 },
];
const BK = ['KENT AV', 'BEDFORD AV', 'BROADWAY', 'UNION AV', 'LORIMER ST', 'GRAHAM AV', 'MORGAN AV', 'IRVING AV', 'KNICKERBOCKER AV', 'WYCKOFF AV'];
const SOUTH = ['HOUSTON ST', 'PRINCE ST', 'SPRING ST', 'BROOME ST', 'GRAND ST', 'CANAL ST', 'WALKER ST', 'FRANKLIN ST', 'LEONARD ST', 'WORTH ST', 'DUANE ST', 'READE ST', 'CHAMBERS ST', 'WARREN ST', 'MURRAY ST', 'VESEY ST', 'FULTON ST', 'JOHN ST', 'MAIDEN LN', 'PINE ST', 'WALL ST', 'BEAVER ST'];
const WIDE = new Set([14, 23, 34, 42, 57, 72, 79, 86, 96, 106, 116, 125, 135, 145]);
export const mod = (a, n) => ((a % n) + n) % n;
export const hash = (a, b = 0, c = 0) => { let h = Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; };
export const rng = seed => { let s = (seed * 4294967296) >>> 0 || 1; return () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

const aCache = new Map(), sCache = new Map();
function lanes(r, street) {
  const a = [], med = r.med || 0, w = (2 * r.hw - 2 * r.p - 2 * med) / r.l; r.lw = w; r.lanes = a;
  for (let k = 0; k < r.l; k++) { let o = -r.hw + r.p + w * (k + .5); if (med && k >= r.l / 2) o += 2 * med; a.push({ o, dir: r.two ? (o > 0 ? 1 : -1) * (street ? 1 : -1) : r.dir, k }); }
  return r;
}
export function ave(i) {
  if (i < 0) return null; let r = aCache.get(i); if (r) return r;
  if (i < 10) r = { ...M[i] }; else { const k = i - 10; r = mod(k, 5) === 2 ? { n: BK[k % 10], x: 1320 + k * 170, hw: 10, p: 2.2, l: 4, two: 1, el: 1 } : { n: BK[k % 10], x: 1320 + k * 170, hw: 8, p: 2.6, l: 2, two: 1 }; r.bk = 1; }
  r.i = i; aCache.set(i, lanes(r, false)); return r;
}
export const isBridge = s => mod(s - 6, 32) === 0;
export function street(s) {
  let r = sCache.get(s); if (r) return r; const n = 42 - s, z = s * PITCH;
  const name = n > 0 ? `${n} ST` : SOUTH[mod(-n, SOUTH.length)];
  const wide = WIDE.has(n) || isBridge(s) || ((n < 1 || n > 150) && mod(s, 8) === 0);
  r = wide ? { hw: 11, p: 2.5, l: 4, two: 1 } : { hw: 5.6, p: 2.2, l: 2, dir: mod(n, 2) ? -1 : 1 };
  Object.assign(r, { s, z, num: n, n: name, wide, bridge: isBridge(s), cobble: !wide && (n <= 0 ? mod(n, 3) !== 0 : false) }); sCache.set(s, lanes(r, true)); return r;
}
export const AV_LAST_M = 9, RIVER0 = 892, RIVER1 = 1312, HUDSON = -884;
export const nearAve = x => { if (x >= 1100) return Math.max(10, Math.round((x - 1320) / 170) + 10); let b = 0, d = 1e9; for (let i = 0; i < 10; i++) { const q = Math.abs(x - M[i].x); if (q < d) { d = q; b = i; } } return b; };
export const nearStreet = z => Math.round(z / PITCH);
/** Block west-to-east index: block i lies between avenue i and i+1. Returns null for the river gap. */
export const blockI = x => { if (x > RIVER1) return Math.floor((x - 1320) / 170) + 10; for (let i = 8; i >= 0; i--) if (x >= M[i].x) return i; return -1; };
export function blockRect(i, s) {
  if (i < 0 || i === 9) return null; const a = ave(i), b = ave(i + 1), t = street(s), u = street(s + 1);
  return { i, s, x0: a.x + a.hw, x1: b.x - b.hw, z0: t.z + t.hw, z1: u.z - u.hw, a, b, t, u };
}
export function district(i, s) {
  const n = 42 - s; if (i >= 10) return 'bk';
  if (n >= 42 && n <= 48 && i >= 3 && i <= 5) return 'ts';
  if (n >= 28 && n <= 62 && i >= 3) return 'mid'; if (i <= 1 && n > 0) return 'west';
  if (n <= 0) return mod(n, 22) >= 16 ? 'fin' : 'soho'; if (n < 28) return 'vil'; if (n < 105) return 'upper'; return 'har';
}

/* ---- Park Avenue tunnel (repeats every 40 streets) ---- */
export const TUN = { x: 690, hw: 9, depth: 5.9, ramp: 66, period: 40 * PITCH };
export function tunnelAt(z) { const k = Math.round((z - 5.5 * PITCH) / TUN.period), o = k * TUN.period; return { z0: 2 * PITCH + 9 + o, z1: 9 * PITCH - 9 + o }; }
const sm = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
export function tunnelDepth(z, t = tunnelAt(z)) { if (z <= t.z0 || z >= t.z1) return 0; return -TUN.depth * Math.min(sm((z - t.z0) / TUN.ramp), sm((t.z1 - z) / TUN.ramp)); }
export const COVER = 5.35;
/* ---- East River bridge ---- */
export function bridgeH(x) { const t = (x - 896) / (1308 - 896); if (t <= 0 || t >= 1) return 0; const q = Math.sin(Math.PI * t); return 12.5 * q * q * (1 - .18 * q * q); }

export const SURF = {
  asphalt: { mu: 1.0, wet: .74, rough: .0035, roll: 1 }, concrete: { mu: .97, wet: .72, rough: .003, roll: 1 }, cobble: { mu: .82, wet: .56, rough: .011, roll: 1.5 },
  walk: { mu: .9, wet: .68, rough: .003, roll: 1.1 }, steel: { mu: .78, wet: .5, rough: .005, roll: 1 }, water: { mu: .05, wet: .05, rough: 0, roll: 60 },
};
const out = { h: 0, s: SURF.asphalt, kind: 'asphalt', tunnel: false, bridge: false };
/** Analytic ground query used by every wheel, pedestrian and AI car. `y` selects the level where roads overlap. */
export function ground(x, z, y = 0) {
  out.tunnel = out.bridge = false; let kind = 'asphalt', h = 0;
  const s = nearStreet(z), st = street(s), dz = Math.abs(z - st.z);
  if (x > RIVER0 - 2 && x < RIVER1 + 2) {
    if (st.bridge && dz < st.hw + 2.6) { h = bridgeH(x) + (dz > st.hw ? .15 : 0); kind = Math.floor(x / 24) & 1 ? 'concrete' : 'steel'; out.bridge = true; } else { h = x < RIVER0 + 8 || x > RIVER1 - 8 ? .15 : -4; kind = h < 0 ? 'water' : 'walk'; }
  } else if (x < HUDSON - 12) { h = -4; kind = 'water'; } else {
    const ai = nearAve(x), a = ave(ai), dx = Math.abs(x - a.x);
    const onA = dx <= a.hw, onS = dz <= st.hw && x > M[0].x;
    if (onA || onS) {
      kind = onS && !onA && st.cobble ? 'cobble' : ai >= 10 && onA && a.el ? 'concrete' : 'asphalt';
      if (ai === 8 && dx < TUN.hw) { const t = tunnelAt(z), d = tunnelDepth(z, t); if (d < 0 && (d > -COVER || y < -1.6)) { h = d; kind = 'concrete'; out.tunnel = d < -COVER + .3; } }
    } else { h = .15 * Math.min(1, (Math.min(onA ? 0 : dx - a.hw, onS ? 0 : dz - st.hw)) / .10); kind = 'walk'; }
  }
  const S = SURF[kind]; if (S.rough) { const f = kind === 'cobble' ? 9 : 1; h += S.rough * (Math.sin(x * 1.9 * f + z * .7) * Math.sin(z * 2.3 * f - x * .4) + .6 * Math.sin(x * .43 + z * .61)); }
  out.h = h; out.s = S; out.kind = kind; return out;
}

/* ---- signals: 50 s cycle, offsets form a green wave. Mirrored in the shader (city.js). ---- */
/* standing water: the noise of the road shader, so that the wheels find the puddles that can be seen */
const fr = x => x - Math.floor(x), h2 = (a, b) => { let x = fr(a * .1031), y = fr(b * .1031), z = x; const d = x * (y + 33.33) + y * (z + 33.33) + z * (x + 33.33); x += d; y += d; z += d; return fr((x + y) * z); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y); let u = x - i, v = y - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); const a = h2(i, j), b = h2(i + 1, j), c = h2(i, j + 1), d = h2(i + 1, j + 1); return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v; };
const fbm = (x, y) => { let a = .5, s = 0; for (let i = 0; i < 5; i++) { s += a * vn(x, y); const q = 1.6 * x - 1.2 * y; y = 1.2 * x + 1.6 * y; x = q; a *= .5; } return s; };
const sst = (a, b, x) => { x = (x - a) / (b - a); x = x < 0 ? 0 : x > 1 ? 1 : x; return x * x * (3 - 2 * x); };
export function puddle(x, z, wet, kind) {
  if (wet < .3 || kind === 'walk' || kind === 'water' || kind === 'steel') return 0; const a = ave(nearAve(x)), t = street(nearStreet(z)), da = a.hw - Math.abs(x - a.x), ds = t.hw - Math.abs(z - t.z), gut = da > 0 && ds > 0 ? 0 : sst(1.5, .2, Math.max(da, ds));
  return sst(.545, .60, fbm(x * .16 + 4, z * .16 + 4) * .78 + fbm(x * .9, z * .9) * .22 + gut * .13 + (kind === 'cobble' ? .03 : 0) - (1 - wet) * .25);
}
export const CYCLE = 50;
export function signal(t, s, ax) { // ax: true for the avenue direction. returns 0 green, 1 yellow, 2 red
  const p = mod(t + mod(s, 16) * 3.1, CYCLE); if (ax) return p < 25 ? 0 : p < 28 ? 1 : 2; return p < 29.5 ? 2 : p < 45.5 ? 0 : p < 48.5 ? 1 : 2;
}

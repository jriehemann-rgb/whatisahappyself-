// Streams the city around the player. Every cell (avenue i x street s) owns its road, a far mesh
// (facades only) and, when close, a near mesh with shops, street furniture, colliders and lights.
import * as THREE from 'three';
import { patch, U } from './gfx.js';
import { FACADES, SHOPS, streetLabels } from './textures.js';
import { ST, RF, cityMaterial, roadMaterial, waterMaterial, leafMaterial } from './citymat.js';
import { PITCH, ave, street, blockRect, district, hash, rng, mod, nearAve, nearStreet, TUN, tunnelAt, tunnelDepth, COVER, bridgeH, RIVER0, RIVER1, HUDSON } from './layout.js';

const AD_COL = [[1, .12, .08], [1, .6, .3], [.4, .8, 1], [1, .1, .1], [.7, .5, 1], [1, .95, .85], [.2, .5, 1], [.95, 1, .2], [.3, .7, 1], [.5, .5, 1], [1, .35, .3], [1, .75, .15], [.6, .15, 1], [1, .3, .5], [1, .1, .12], [1, .3, .2]];

/* ---------- geometry builder ---------- */
class Geo {
  constructor() { this.n = 0; this.cap = 4096; this.alloc(); this.idx = []; this.st(ST.PLAIN); this.c(.5, .5, .5); }
  alloc() { const c = this.cap, o = this; const g = (k, T, s) => { const a = new T(c * s); if (o[k]) a.set(o[k]); o[k] = a; }; g('P', Float32Array, 3); g('N', Int8Array, 4); g('UV', Float32Array, 2); g('C', Uint8Array, 4); g('M', Uint8Array, 4); }
  st(s, seed = 0, rough = .8, metal = 0) { this.s0 = s; this.s1 = seed * 255; this.s2 = rough * 255; this.s3 = metal * 255; return this; }
  c(r, g, b) { this.c0 = Math.sqrt(Math.min(1, r)) * 255; this.c1 = Math.sqrt(Math.min(1, g)) * 255; this.c2 = Math.sqrt(Math.min(1, b)) * 255; return this; }
  v(x, y, z, nx, ny, nz, u, v) {
    if (this.n >= this.cap) { this.cap *= 2; this.alloc(); } const i = this.n++, a = i * 3, b = i * 4, c = i * 2;
    this.P[a] = x; this.P[a + 1] = y; this.P[a + 2] = z; this.N[b] = nx * 127; this.N[b + 1] = ny * 127; this.N[b + 2] = nz * 127; this.UV[c] = u; this.UV[c + 1] = v;
    this.C[b] = this.c0; this.C[b + 1] = this.c1; this.C[b + 2] = this.c2; this.M[b] = this.s0; this.M[b + 1] = this.s1; this.M[b + 2] = this.s2; this.M[b + 3] = this.s3; return i;
  }
  /** quad from origin o along edges a and b; the normal is a x b */
  f(ox, oy, oz, ax, ay, az, bx, by, bz, u0 = 0, v0 = 0, u1 = 1, v1 = 1) {
    let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const i = this.v(ox, oy, oz, nx, ny, nz, u0, v0); this.v(ox + ax, oy + ay, oz + az, nx, ny, nz, u1, v0); this.v(ox + ax + bx, oy + ay + by, oz + az + bz, nx, ny, nz, u1, v1); this.v(ox + bx, oy + by, oz + bz, nx, ny, nz, u0, v1);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** box given by centre x/z, base y and size, optionally rotated about y. bottom face only if asked */
  box(x, y, z, sx, sy, sz, rot = 0, bot = false) {
    const c = Math.cos(rot), s = Math.sin(rot), hx = sx / 2, hz = sz / 2, X = (a, b) => x + a * c + b * s, Z = (a, b) => z - a * s + b * c;
    this.f(X(-hx, hz), y, Z(-hx, hz), sx * c, 0, -sx * s, 0, sy, 0, 0, 0, sx, sy); this.f(X(hx, -hz), y, Z(hx, -hz), -sx * c, 0, sx * s, 0, sy, 0, 0, 0, sx, sy);
    this.f(X(hx, hz), y, Z(hx, hz), -sz * s, 0, -sz * c, 0, sy, 0, 0, 0, sz, sy); this.f(X(-hx, -hz), y, Z(-hx, -hz), sz * s, 0, sz * c, 0, sy, 0, 0, 0, sz, sy);
    this.f(X(-hx, hz), y + sy, Z(-hx, hz), sx * c, 0, -sx * s, -sz * s, 0, -sz * c, 0, 0, sx, sz); if (bot) this.f(X(-hx, -hz), y, Z(-hx, -hz), sx * c, 0, -sx * s, sz * s, 0, sz * c, 0, 0, sx, sz);
  }
  /** tapered tube between two points */
  tube(x0, y0, z0, x1, y1, z1, r0, r1 = r0, seg = 6, cap = false) {
    let dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; const L = Math.hypot(dx, dy, dz); dx /= L; dy /= L; dz /= L; let ux = Math.abs(dy) > .9 ? 1 : 0, uy = ux ? 0 : 1, uz = 0; let ax = uy * dz - uz * dy, ay = uz * dx - ux * dz, az = ux * dy - uy * dx; const k = Math.hypot(ax, ay, az); ax /= k; ay /= k; az /= k; const bx = dy * az - dz * ay, by = dz * ax - dx * az, bz = dx * ay - dy * ax; const st = this.n;
    for (let i = 0; i <= seg; i++) { const t = i / seg * 6.28319, c = Math.cos(t), s = Math.sin(t), nx = ax * c + bx * s, ny = ay * c + by * s, nz = az * c + bz * s; this.v(x0 + nx * r0, y0 + ny * r0, z0 + nz * r0, nx, ny, nz, i / seg * 6.28 * r0, 0); this.v(x1 + nx * r1, y1 + ny * r1, z1 + nz * r1, nx, ny, nz, i / seg * 6.28 * r0, L); }
    for (let i = 0; i < seg; i++) { const a = st + i * 2; this.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    if (cap) { const c = this.v(x1, y1, z1, dx, dy, dz, 0, 0), m = this.n; for (let i = 0; i <= seg; i++) { const t = i / seg * 6.28319, q = Math.cos(t), s = Math.sin(t); this.v(x1 + (ax * q + bx * s) * r1, y1 + (ay * q + by * s) * r1, z1 + (az * q + bz * s) * r1, dx, dy, dz, 0, 0); } for (let i = 0; i < seg; i++) this.idx.push(c, m + i, m + i + 1); }
  }
  /** disc facing (nx,nz) */
  disc(x, y, z, nx, nz, r, seg = 8) { const ux = nz, uz = -nx, c = this.v(x, y, z, nx, 0, nz, .5, .5), m = this.n; for (let i = 0; i <= seg; i++) { const t = i / seg * 6.28319, a = Math.cos(t) * r, b = Math.sin(t) * r; this.v(x + ux * a, y + b, z + uz * a, nx, 0, nz, .5 + a / r / 2, .5 + b / r / 2); } for (let i = 0; i < seg; i++) this.idx.push(c, m + i, m + i + 1); }
  /** vertical wall of an axis-aligned rect. side: 0 +x, 1 -x, 2 +z, 3 -z */
  wall(side, x0, x1, z0, z1, y0, y1, u0, v0, u1, v1) { const h = y1 - y0; if (side === 0) this.f(x1, y0, z1, 0, 0, z0 - z1, 0, h, 0, u0, v0, u1, v1); else if (side === 1) this.f(x0, y0, z0, 0, 0, z1 - z0, 0, h, 0, u0, v0, u1, v1); else if (side === 2) this.f(x0, y0, z1, x1 - x0, 0, 0, 0, h, 0, u0, v0, u1, v1); else this.f(x1, y0, z0, x0 - x1, 0, 0, 0, h, 0, u0, v0, u1, v1); }
  top(x0, x1, z0, z1, y) { this.f(x0, y, z1, x1 - x0, 0, 0, 0, 0, z0 - z1, x0, z0, x1, z1); }
  build() {
    const g = new THREE.BufferGeometry(), n = this.n; g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 4), 4, true)); g.setAttribute('aUv', new THREE.BufferAttribute(this.UV.slice(0, n * 2), 2)); g.setAttribute('aCol', new THREE.BufferAttribute(this.C.slice(0, n * 4), 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(this.M.slice(0, n * 4), 4, false)); g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); return g;
  }
}
export { Geo };
class RoadGeo {
  constructor() { this.P = []; this.N = []; this.R = []; this.S = []; this.I = []; }
  /** one quad; p = 4 corners [x,y,z,offset,along] in ccw order seen from above */
  q(p, len, hw, pk, l, med, fl) { const i = this.P.length / 3, [a, b, c] = p; const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const k = (ny < 0 ? -1 : 1) / Math.hypot(nx, ny, nz); nx *= k; ny *= k; nz *= k; const flip = k < 0; for (const t of p) { this.P.push(t[0], t[1], t[2]); this.N.push(nx, ny, nz); this.R.push(t[3], t[4], len, hw); this.S.push(pk, l, med, fl); } flip ? this.I.push(i, i + 2, i + 1, i, i + 3, i + 2) : this.I.push(i, i + 1, i + 2, i, i + 2, i + 3); }
  av(a, z0, z1, x0 = -a.hw, x1 = a.hw, r = a, fl = 0, h = () => 0, len = z1 - z0, v0 = 0) { const o = a.x, y0 = h(z0), y1 = h(z1); this.q([[o + x0, y0, z0, x0, v0], [o + x0, y1, z1, x0, v0 + z1 - z0], [o + x1, y1, z1, x1, v0 + z1 - z0], [o + x1, y0, z0, x1, v0]], len, r.hw, r.p, r.l, r.med || 0, fl); }
  stx(t, x0, x1, fl, h = () => 0, len = x1 - x0, v0 = 0) { const y0 = h(x0), y1 = h(x1), w = t.hw; this.q([[x0, y0, t.z - w, -w, v0], [x0, y0, t.z + w, w, v0], [x1, y1, t.z + w, w, v0 + x1 - x0], [x1, y1, t.z - w, -w, v0 + x1 - x0]], len, w, t.p, t.l, 0, fl); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.N, 3)); g.setAttribute('aR', new THREE.Float32BufferAttribute(this.R, 4)); g.setAttribute('aS', new THREE.Float32BufferAttribute(this.S, 4)); g.setIndex(this.I); g.computeBoundingSphere(); return g; }
}

const roadFlags = (r, st) => { let f = 0; if (r.two) f |= RF.TWO; else if (r.dir > 0) f |= RF.DIRP; if (r.bus) f |= (r.dir < 0) !== !!st ? RF.BUSP : RF.BUSN; if (r.cobble) f |= RF.COBBLE; if (r.el) f |= RF.CONC; return f; };

/* ---------- building catalogue ---------- */
const col = (r, a) => a[Math.min(a.length - 1, r * a.length | 0)];
const WARM = [[.5, .5, .5], [.58, .52, .46], [.46, .40, .36], [.60, .56, .52], [.42, .44, .46]];
function lots(B, near) {
  const R = rng(hash(B.i, B.s, 77)), d = district(B.i, B.s), out = [], W = B.x1 - B.x0, D = B.z1 - B.z0, sw = d === 'bk' ? 3.6 : 4.2, x0 = B.x0 + sw, x1 = B.x1 - sw, z0 = B.z0 + sw, z1 = B.z1 - sw, zm = (z0 + z1) / 2;
  B.sw = sw; B.d = d; B.R = R; const n = 42 - B.s;
  if (d === 'upper' && (B.i === 5 || B.i === 6) && n > 59) { B.park = true; return out; }
  if (B.i === 4) { // the slim blocks between 7 Av and Broadway: towers and the Times Square plaza
    if (n === 46 || n === 47) { B.plaza = true; return out; } const h = d === 'ts' ? 70 + R() * 50 : d === 'mid' ? 60 + R() * 120 : 18 + R() * 26; out.push({ x0, x1, z0, z1, h, st: d === 'ts' ? 9 : h > 60 ? col(R(), [4, 5, 2]) : col(R(), [0, 1, 8]), t: [.5, .5, .5], open: 15, led: d === 'ts' }); return out;
  }
  const tall = { ts: [45, 150], mid: [48, 210], fin: [60, 190], west: [14, 60], soho: [17, 27], vil: [13, 34], upper: [24, 62], har: [13, 26], bk: [10, 20] }[d];
  const pick = (h, av) => { const r = R(); if (d === 'bk') return r < .45 ? 11 : r < .8 ? 0 : r < .92 ? 1 : 7; if (d === 'soho') return r < .6 ? 8 : r < .85 ? 0 : 1; if (d === 'har') return r < .55 ? 0 : r < .8 ? 11 : 1; if (h > 130) return col(r, [4, 5, 9, 3, 2, 4]); if (h > 60) return col(r, [2, 3, 4, 7, 9, 1, 6, 5]); if (h > 32) return col(r, [1, 2, 6, 7, 1, 3]); return col(r, [0, 1, 0, 1, 8, 2]); };
  const mk = (a, b, c, e, h, av, open) => { const st = pick(h, av), t = st === 4 || st === 9 || st === 5 ? [.5, .5, .5] : WARM[R() * 5 | 0].map(v => v * (.85 + R() * .3)); out.push({ x0: a, x1: b, z0: c, z1: e, h, st, t, open, av, led: d === 'ts' }); };
  const hh = (av, w) => { let r = Math.pow(R(), av ? 1.1 : 2.1); if (!av && w < 11) r *= .35; return tall[0] + (tall[1] - tall[0]) * r; };
  const ew = d === 'bk' || d === 'har' ? 13 : d === 'soho' || d === 'vil' ? 20 : 27 + R() * 10; // avenue-front buildings
  for (const [a, b, o] of [[x0, x0 + ew, 2], [x1 - ew, x1, 1]]) { if (R() < (d === 'mid' || d === 'ts' || d === 'fin' ? .55 : .2)) mk(a, b, z0, z1, hh(1, 30), 1, 12 | o); else { const k = R() < .4 && d !== 'mid' ? 3 : 2; for (let j = 0; j < k; j++) { const q = (z1 - z0) / k; mk(a, b, z0 + q * j, z0 + q * (j + 1), hh(1, 20) * (.6 + R() * .5), 1, o | (j === 0 ? 8 : 0) | (j === k - 1 ? 4 : 0)); } } }
  for (const [a, b, o] of [[z0, zm - 1.5, 8], [zm + 1.5, z1, 4]]) { let x = x0 + ew; while (x < x1 - ew - 3) { let w = d === 'bk' || d === 'har' ? 6.4 : d === 'mid' || d === 'ts' ? 12 + R() * 22 : 7.6 + R() * 12; if (x + w > x1 - ew - 6) w = x1 - ew - x; if (d === 'vil' && R() < .05 || d === 'bk' && R() < .04) { x += w; B.gap = 1; continue; } mk(x, x + w, a, b, hh(0, w), 0, o); x += w; } }
  return out;
}

const TINT = [[.45, .03, .03], [.02, .16, .09], [.03, .07, .2], [.05, .05, .055], [.55, .42, .20], [.30, .05, .09]];
/** open bits: 1 east(+x) 2 west 4 south(+z) 8 north */
const BIT = [1, 2, 4, 8];
function building(g, b, near, C, R) {
  const F = FACADES[b.st], seed = R(), gh = b.h > 60 ? 6.2 : 4.7, led = b.led, W = b.x1 - b.x0, D = b.z1 - b.z0; const nf = Math.max(1, Math.round((b.h - gh) / F.fh));
  // vertical massing with setbacks
  const tiers = []; let { x0, x1, z0, z1 } = b, f0 = 0; const setb = b.h > 55 && (b.st === 2 || b.st === 3 || b.st === 1) ? 3 : b.h > 90 ? 2 : 1;
  const cut = setb === 3 ? [.45, .74, 1] : setb === 2 ? [b.st === 5 ? .12 : .3, 1] : [1];
  cut.forEach((c, k) => { const f1 = Math.max(f0 + 1, Math.round(nf * c)); if (k) { const m = Math.min(x1 - x0, z1 - z0), q = Math.min(m * .15, 5.5); x0 += q; x1 -= q; z0 += q; z1 -= q; } tiers.push([x0, x1, z0, z1, f0, f1]); f0 = f1; });
  const rc = [.10, .098, .095];
  tiers.forEach(([a0, a1, c0, c1, p, q], k) => {
    const y0 = gh + p * F.fh, y1 = gh + q * F.fh;
    for (let s = 0; s < 4; s++) { const w = s < 2 ? c1 - c0 : a1 - a0, open = k > 0 || (b.open & BIT[s]) || b.h > 45; const sty = open || setb > 1 ? b.st : 10, f = FACADES[sty], nb = Math.max(1, Math.round(w / f.bw)); g.st(sty, seed).c(...b.t); const ofs = s * 16; g.wall(s, a0, a1, c0, c1, k ? y0 : (b.open & BIT[s]) ? y0 : 0, y1, ofs, k || (b.open & BIT[s]) ? p : p - gh / f.fh, ofs + nb, sty === b.st ? q : (y1 / f.fh));
      if (near && open && sty < 2 && b.h < 70) for (let fl = p; fl < Math.min(q, p + 7); fl++) for (let n = 0; n < nb; n++) if (hash(a0 * 3 + n, c0 * 3 + s, fl) < .13) { const [ox, oz, ux, uz, nx, nz] = frame({ x0: a0, x1: a1, z0: c0, z1: c1 }, s), u = (n + .5) * w / nb; C.dress.push([3, ox + ux * u + nx * .10, gh + (fl + f.r[1]) * f.fh + .01, oz + uz * u + nz * .10, Math.atan2(nx, nz), .46]); } }
    g.st(ST.PLAIN, 0, .95).c(...rc); g.top(a0, a1, c0, c1, y1);
    if (near || b.h > 40) { // parapet and cornice
      const last = k === tiers.length - 1, old = b.st <= 3 || b.st === 8 || b.st === 11, e = .22, ph = old ? 1.0 : .7; g.st(ST.PLAIN, 0, .85).c(b.t[0] * (old ? .9 : .35), b.t[1] * (old ? .84 : .36), b.t[2] * (old ? .76 : .38));
      g.box((a0 + a1) / 2, y1 - .1, c0 + e / 2, a1 - a0, ph, e); g.box((a0 + a1) / 2, y1 - .1, c1 - e / 2, a1 - a0, ph, e); g.box(a0 + e / 2, y1 - .1, (c0 + c1) / 2, e, ph, c1 - c0); g.box(a1 - e / 2, y1 - .1, (c0 + c1) / 2, e, ph, c1 - c0);
      if (near && last && old && b.h < 60) for (let s = 0; s < 4; s++) if (b.open & BIT[s]) for (const [dep, hh, yy] of [[.35, .35, -.9], [.62, .28, -.5], [.95, .24, -.2]]) { if (s === 0) g.box(a1 + dep / 2, y1 + yy, (c0 + c1) / 2, dep, hh, c1 - c0 + dep * .3, 0, true); if (s === 1) g.box(a0 - dep / 2, y1 + yy, (c0 + c1) / 2, dep, hh, c1 - c0 + dep * .3, 0, true); if (s === 2) g.box((a0 + a1) / 2, y1 + yy, c1 + dep / 2, a1 - a0 + dep * .3, hh, dep, 0, true); if (s === 3) g.box((a0 + a1) / 2, y1 + yy, c0 - dep / 2, a1 - a0 + dep * .3, hh, dep, 0, true); }
    }
  });
  const T = tiers[tiers.length - 1], ty = gh + T[5] * F.fh, tw = T[1] - T[0], td = T[3] - T[2], cx = (T[0] + T[1]) / 2, cz = (T[2] + T[3]) / 2;
  g.st(ST.PLAIN, 0, .9).c(.16, .15, .14); if (tw > 8 && td > 8) g.box(cx + tw * (.15 - R() * .3), ty, cz + td * (.15 - R() * .3), Math.min(7, tw * .4), b.h > 60 ? 6 : 3, Math.min(6, td * .4));
  if (near || b.h > 40) { const k = Math.min(5, tw * td / 90 | 0); g.c(.30, .30, .30).st(ST.PLAIN, 0, .55, .5); for (let i = 0; i < k; i++) g.box(T[0] + 2 + R() * (tw - 4), ty, T[2] + 2 + R() * (td - 4), 1.4 + R() * 1.6, .9 + R() * 1.1, 1.2 + R() * 1.3); }
  if (b.h > 16 && b.h < 110 && b.st !== 4 && b.st !== 9 && R() < .55 && tw > 7 && td > 7) { const x = T[0] + tw * (.25 + R() * .5), z = T[2] + td * (.25 + R() * .5), r = 1.7; g.st(ST.PLAIN, 0, .8).c(.05, .045, .04); for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) g.box(x + a * 1.1, ty, z + c * 1.1, .16, 3, .16); g.c(.17, .105, .065); g.tube(x, ty + 3, z, x, ty + 6.4, z, r, r, 12); g.c(.09, .08, .07); g.tube(x, ty + 6.4, z, x, ty + 7.9, z, r * 1.08, .05, 12); }
  if (b.h > 150) { g.st(ST.PLAIN, 0, .4, .8).c(.3, .3, .31); g.tube(cx, ty, cz, cx, ty + 30 + R() * 25, cz, .8, .12, 6); g.st(ST.NEON).c(1, .03, .02); g.box(cx, ty + 28, cz, .5, .5, .5); }
  // street level
  for (let s = 0; s < 4; s++) { if (!(b.open & BIT[s])) continue; const w = s < 2 ? D : W; streetFront(g, b, s, w, gh, seed, near, C, R); if (near && !led && (b.st === 0 || b.st === 1) && b.h < 30 && s >= 2 && R() < .75 && w > 6.5) fireEscape(g, b, s, w, gh, F, nf, R); if (led) ledWall(g, b, s, w, gh, near, C, R); }
}
const frame = (b, s) => s === 0 ? [b.x1, b.z1, 0, -1, 1, 0] : s === 1 ? [b.x0, b.z0, 0, 1, -1, 0] : s === 2 ? [b.x0, b.z1, 1, 0, 0, 1] : [b.x1, b.z0, -1, 0, 0, -1]; // origin, u dir, normal
function streetFront(g, b, s, w, gh, seed, near, C, R) {
  const [ox, oz, ux, uz, nx, nz] = frame(b, s), big = b.h > 60, resid = b.st === 11 || (b.st === 0 && !b.av && R() < .35); const at = (u, d) => [ox + ux * u + nx * d, oz + uz * u + nz * d];
  const pane = (u0, u1, y0, y1, d, st, sd, t = [.25, .25, .25], uv) => { const [x, z] = at(u0, d); g.st(st, sd).c(...t); g.f(x, y0, z, ux * (u1 - u0), 0, uz * (u1 - u0), 0, y1 - y0, 0, uv ? uv[0] : 0, uv ? uv[1] : 0, uv ? uv[2] : u1 - u0, uv ? uv[3] : y1 - y0); };
  const bx = (u0, u1, y, h, d0, d1, bot) => { const [x, z] = at((u0 + u1) / 2, (d0 + d1) / 2); g.box(x, y, z, Math.abs(ux) * (u1 - u0) + Math.abs(nx) * (d1 - d0), h, Math.abs(uz) * (u1 - u0) + Math.abs(nz) * (d1 - d0), 0, bot); };
  const [mx, mz] = at(w / 2, 2.4);
  if (resid) { // stoop, raised ground floor
    const f = FACADES[b.st], nb = Math.max(1, Math.round(w / f.bw)); g.st(b.st, seed).c(...b.t); pane(0, w, 0, gh, 0, b.st, seed, b.t, [0, -gh / f.fh, nb, 0]);
    if (near) { const d = w * (R() < .5 ? .25 : .72); g.st(ST.PLAIN, 0, .85).c(b.t[0] * .42, b.t[1] * .26, b.t[2] * .2); for (let k = 0; k < 6; k++) bx(d - .75, d + .75, 0, 1.2 - k * .2, k * .3, (k + 1) * .3); g.c(.02, .02, .022).st(ST.PLAIN, 0, .4, .6); for (const q of [-.78, .78]) { const [a, c] = at(d + q, .1), [e, h] = at(d + q, 1.8); g.tube(a, 2.1, c, e, 1.0, h, .028, .028, 5); g.tube(e, 0, h, e, 1.05, h, .04, .04, 5); } g.st(ST.PLAIN, 0, .35).c(...TINT[R() * 5 | 0]); bx(d - .55, d + .55, 1.2, 2.3, 0, .05); g.st(ST.LAMP).c(1, .7, .38); bx(d + .75, d + .9, 2.9, .28, .05, .2); const [lx, lz] = at(d, 1.2); C.lights.push([lx, 3, lz, 7, 1.6, .95, .5]); C.solid.push([...at(d, .9), 1.1]); if (R() < .6) { g.st(ST.PLAIN, 0, .5, .7).c(.02, .02, .02); for (let u = .2; u < w - .2; u += .22) if (Math.abs(u - d) > .9) { const [a, c] = at(u, 1.5); g.box(a, .15, c, .025, .95, .025); } bx(.1, d - .9, 1.06, .04, 1.48, 1.52); bx(d + .9, w - .1, 1.06, .04, 1.48, 1.52); } }
    return;
  }
  const shops = !big || R() < .5; const lob = !shops || (big && R() < .6);
  if (!near) { pane(0, w, 0, gh, 0, shops ? ST.SHOP : ST.LOBBY, seed, [.3, .3, .3]); C.lights.push([mx, 3, mz, 15, 3.4, 2.5, 1.6]); return; }
  g.st(ST.PLAIN, 0, .8).c(b.t[0] * .8, b.t[1] * .76, b.t[2] * .7); bx(0, w, gh - .42, .42, -.3, .28, true); // cornice line over the shops
  const n = Math.max(1, Math.round(w / (lob ? 9 : 6.2))), q = w / n;
  for (let i = 0; i < n; i++) {
    const a = i * q, e = a + q, sd = hash(b.x0 * 7, b.z0 * 3 + s, i), isL = lob && (n < 3 || i === (n >> 1)); g.st(ST.PLAIN, 0, .7).c(b.t[0] * .62, b.t[1] * .6, b.t[2] * .58); bx(a - .01, a + .32, 0, gh - .42, -.3, .16); if (i === n - 1) bx(e - .32, e, 0, gh - .42, -.3, .16);
    if (isL) { pane(a + .3, e - .3, .06, gh - .42, -.25, ST.LOBBY, sd, [.5, .45, .35]); g.st(ST.PLAIN, 0, .3, .9).c(.5, .42, .28); bx(a + q * .3, a + q * .7, 3.1, .22, -.25, 1.9, true); const [lx, lz] = at(a + q / 2, 1.6); C.lights.push([lx, 3, lz, 13, 4.5, 3.4, 2.2]); continue; }
    const closed = sd < .15, sign = Math.floor(hash(b.z0, i * 31 + s, b.x0) * 64), tint = TINT[sign % 6];
    if (closed) pane(a + .3, e - .3, .05, 3.3, -.2, ST.SHUTTER, sd * 6.6, [.34, .35, .36]); else { g.st(ST.PLAIN, 0, .6).c(...tint.map(v => v * .5)); bx(a + .3, e - .3, .04, .42, -.3, -.02); pane(a + .3, e - .3, .46, 3.35, -.18, ST.SHOP, sd, tint, [0, .4, q - .6, 3.3]); }
    g.st(ST.PLAIN, 0, .5).c(...tint.map(v => v * .35)); bx(a + .2, e - .2, 3.3, gh - 3.78, -.2, .12, true); // sign band
    const sw = Math.min(q - .7, (gh - 3.95) * 4.2), sx = a + (q - sw) / 2, u = (sign % 4) / 4, v = 1 - ((sign >> 2) + 1) / 16; pane(sx, sx + sw, 3.38, gh - .52, .135, ST.SIGN, sd < .15 ? .1 : .32 + sd * .68, [1, 1, 1], [u + .002, v + .001, u + .248, v + .0615]);
    if (!closed && hash(i, b.x0, b.z0) < .42) { const [x, z] = at(a + .25, .12), L = q - .5, d = 1.35; g.st(ST.AWNING, sd).c(...tint); g.f(x + nx * d, 2.55, z + nz * d, ux * L, 0, uz * L, -nx * d, .78, -nz * d, 0, 0, L, 1); g.f(x + nx * d, 2.3, z + nz * d, ux * L, 0, uz * L, 0, .26, 0, 0, 0, L, .2); }
    const [lx, lz] = at(a + q / 2, 1.5); if (!closed) C.lights.push([lx, 2.9, lz, 14, 6.2 + sd * 1.6, 4.7, 3.0 + sd * 1.5]);
    if ((b.d2 || sd > .62) && sd < .86 && b.h > 9) { // projecting neon blade sign
      const nc = [[1, .05, .12], [.1, .55, 1], [1, .35, .05], [.1, 1, .55], [1, .1, .7]][sign % 5], hh = 2.6 + sd * 2.5, yb = gh + .6; g.st(ST.PLAIN, 0, .5, .4).c(.03, .03, .035); bx(a + q / 2 - .11, a + q / 2 + .11, yb, hh, .25, 1.35, true); g.st(ST.NEON).c(...nc); for (const dd of [-.125, .125]) { bx(a + q / 2 + dd - .015, a + q / 2 + dd + .015, yb + .08, .07, .32, 1.28); bx(a + q / 2 + dd - .015, a + q / 2 + dd + .015, yb + hh - .15, .07, .32, 1.28); bx(a + q / 2 + dd - .015, a + q / 2 + dd + .015, yb + .1, hh - .2, 1.22, 1.29); }
      for (const dd of [-1, 1]) { g.st(ST.SIGN, .5 + sd * .4).c(1, 1, 1); const [fx, fz] = at(a + q / 2 + dd * .118, .8); const du = dd > 0 ? -1 : 1; const ax = nx * du * .38, az = nz * du * .38; const k = g.n; const N = [ux * dd, 0, uz * dd]; const uvq = [[u + .004, v + .004], [u + .246, v + .004], [u + .246, v + .058], [u + .004, v + .058]]; g.v(fx - ax, yb + hh - .2, fz - az, ...N, ...uvq[0]); g.v(fx - ax, yb + .2, fz - az, ...N, ...uvq[1]); g.v(fx + ax, yb + .2, fz + az, ...N, ...uvq[2]); g.v(fx + ax, yb + hh - .2, fz + az, ...N, ...uvq[3]); g.idx.push(k, k + 1, k + 2, k, k + 2, k + 3); }
      const [x, z] = at(a + q / 2, 1.9); C.lights.push([x, yb + hh * .4, z, 13, nc[0] * 7, nc[1] * 7, nc[2] * 7]);
    }
  }
  if (b.h > 24 && b.h < 90 && w > 18 && hash(b.x0, b.z1, 5) < .16) shed(g, at, w, C, ux, uz, nx, nz);
}
function shed(g, at, w, C, ux, uz, nx, nz) { // the eternal New York sidewalk shed
  g.st(ST.PLAIN, 0, .7).c(.03, .12, .075); const r = Math.atan2(-uz, ux); for (let u = .5; u < w; u += 2.6) for (const d of [.5, 3.3]) { const [x, z] = at(u, d); g.box(x, .15, z, .11, 2.9, .11); } const [x, z] = at(w / 2, 1.9); g.box(x, 3, z, w - .4, .22, 3.2, r, true); for (const d of [3.45]) { const [a, c] = at(w / 2, d); g.box(a, 3.2, c, w - .4, 1.15, .07, r); } g.st(ST.STRIP).c(.8, .72, .5); for (let u = 2; u < w - 1; u += 5) { const [a, c] = at(u, 1.9); g.box(a, 2.93, c, .9, .07, .1, r, true); C.lights.push([a, 2.8, c, 7, 2, 1.8, 1.3]); }
}
function fireEscape(g, b, s, w, gh, F, nf, R) {
  const [ox, oz, ux, uz, nx, nz] = frame(b, s), L = Math.min(w - 1, F.bw * 2), c = w / 2; g.st(ST.PLAIN, 0, .6, .3).c(.022, .02, .02); const r = Math.atan2(-uz, ux), at = (u, d) => [ox + ux * u + nx * d, oz + uz * u + nz * d];
  for (let f = 0; f < nf; f++) { const y = gh + f * F.fh + .25; const [x, z] = at(c, .6); g.box(x, y, z, L, .05, 1.1, r, true); const [a, e] = at(c, 1.14); g.box(a, y + .95, e, L, .05, .05, r); g.box(a, y + .5, e, L, .03, .03, r); for (const q of [-1, 1]) { const [p, t] = at(c + q * L / 2, .6); g.box(p, y + .95, t, .05, .05, 1.1, r); } for (let u = -L / 2; u <= L / 2 + .01; u += L / 9) { const [p, t] = at(c + u, 1.14); g.box(p, y, t, .025, .97, .025, r); }
    if (f < nf - 1) { const q = f & 1 ? 1 : -1, [p, t] = at(c - q * L * .36, .45), [p2, t2] = at(c + q * L * .30, .45), [p3, t3] = at(c - q * L * .36, .95), [p4, t4] = at(c + q * L * .30, .95); g.tube(p, y, t, p2, y + F.fh, t2, .035, .035, 4); g.tube(p3, y, t3, p4, y + F.fh, t4, .035, .035, 4); for (let k = 1; k < 9; k++) { const v = k / 9; g.box(p + (p2 - p) * v + nx * .25, y + F.fh * v, t + (t2 - t) * v + nz * .25, .2, .02, .5, r); } } }
}
function ledWall(g, b, s, w, gh, near, C, R) {
  const [ox, oz, ux, uz, nx, nz] = frame(b, s); let y = gh + .8; const top = Math.min(b.h - 4, 62), r = Math.atan2(-uz, ux);
  while (y < top) { let hh = 7 + R() * 13; if (y + hh > top) hh = top - y; if (hh < 4) break; let u = .5; const gap = R() < .12; while (u < w - 4) { let ww = Math.min(w - u - .5, hh * (.55 + R() * 2)); if (w - u - ww < 5) ww = w - u - .5; if (!gap) { const d = .35 + R() * .5, x = ox + ux * u + nx * d, z = oz + uz * u + nz * d, sd = R(); g.st(ST.PLAIN, 0, .5, .5).c(.025, .025, .03); g.box(x + ux * ww / 2 - nx * d / 2, y - .15, z + uz * ww / 2 - nz * d / 2, ww + .3, hh + .3, d - .04, r, true); g.st(ST.LED, sd); g.c0 = Math.min(255, ww / hh / 4 * 255); g.c1 = Math.max(4, hh); g.c2 = 0; g.f(x, y, z, ux * ww, 0, uz * ww, 0, hh, 0); C.leds.push([x + ux * ww / 2 + nx * 7, y + Math.min(3, hh * .3), z + uz * ww / 2 + nz * 7, Math.floor(sd * 255), ww * hh, y]); } u += ww + .5; } y += hh + .7; }
}

/* ---------- street furniture ---------- */
function lamp(g, x, z, dx, dz, C, old) {
  if (old) { g.st(ST.PLAIN, 0, .5, .6).c(.018, .022, .02); g.tube(x, .15, z, x, .9, z, .17, .1, 8); g.tube(x, .9, z, x, 5.2, z, .075, .055, 7); g.tube(x, 5.2, z, x + dx * .5, 5.8, z + dz * .5, .04, .035, 5); g.tube(x + dx * .5, 5.8, z + dz * .5, x + dx * 1.15, 5.5, z + dz * 1.15, .035, .03, 5); g.tube(x + dx * 1.15, 5.2, z + dz * 1.15, x + dx * 1.15, 5.5, z + dz * 1.15, .26, .08, 8); g.st(ST.LAMP).c(1, .68, .36); g.tube(x + dx * 1.15, 5.2, z + dz * 1.15, x + dx * 1.15, 4.92, z + dz * 1.15, .2, .09, 8, true); C.lights.push([x + dx * 1.3, 4.9, z + dz * 1.3, 23, 48, 29, 14, 1]); }
  else { g.st(ST.PLAIN, 0, .45, .7).c(.17, .175, .18); g.tube(x, .15, z, x, .7, z, .2, .13, 8); g.tube(x, .7, z, x, 8.2, z, .11, .07, 7); const px = [0, .5, 1.5, 2.7], py = [8.2, 8.75, 9.05, 9.1]; for (let i = 0; i < 3; i++) g.tube(x + dx * px[i], py[i], z + dz * px[i], x + dx * px[i + 1], py[i + 1], z + dz * px[i + 1], .05, .045, 6); const r = Math.atan2(-dz, dx); g.box(x + dx * 3, 8.98, z + dz * 3, .75, .16, .32, r, true); g.st(ST.LAMP).c(1, .80, .56); g.box(x + dx * 3, 8.93, z + dz * 3, .6, .05, .25, r, true); C.lights.push([x + dx * 3, 8.8, z + dz * 3, 30, 125, 90, 54, 1]); }
  C.pole.push([x, z, .13]);
}
function label(g, x, y, z, ux, uz, w, h, text, dbl = true) { const i = streetLabels.get(text); if (i === undefined) return; const u = (i % 8) / 8, v = 1 - ((i >> 3) + 1) / 32; g.st(ST.LABEL).c(1, 1, 1); g.f(x, y, z, ux * w, 0, uz * w, 0, h, 0, u + .001, v + .0006, u + .124, v + .0306); if (dbl) { const e = .012; g.f(x + ux * w + uz * -e, y, z + uz * w + ux * e, -ux * w, 0, -uz * w, 0, h, 0, u + .001, v + .0006, u + .124, v + .0306); } }
/** signal head hanging at x,y,z facing (nx,nz) */
function head(g, x, y, z, nx, nz, ax) { const r = Math.atan2(nx, nz); g.st(ST.PLAIN, 0, .5).c(.46, .27, .015); g.box(x, y, z, .36, 1.1, .26, r, true); g.c(.02, .02, .02); g.box(x + nx * .132, y + .03, z + nz * .132, .30, 1.04, .01, r); for (let k = 0; k < 3; k++) { const yy = y + .19 + (2 - (2 - k)) * .35; const c = k; g.st(ST.SIGNAL); g.s1 = ax * 3 + c; g.disc(x + nx * .145, yy, z + nz * .145, nx, nz, .12, 10); g.st(ST.PLAIN, 0, .5).c(.02, .02, .02); g.box(x + nx * .24, yy + .13, z + nz * .24, .28, .02, .22, r, true); } }
function signals(g, a, t, C) {
  for (const ax of [0, 1]) { const r = ax ? t : a; for (const d of r.two ? [1, -1] : [r.dir]) { // mast on the far right corner of every approach
      const fx = ax ? d : 0, fz = ax ? 0 : d, rx = -fz, rz = fx, along = ax ? a.hw : t.hw, across = ax ? t.hw : a.hw; const px = a.x + fx * (along + 1.1) + rx * (across + .9), pz = t.z + fz * (along + 1.1) + rz * (across + .9); g.st(ST.PLAIN, 0, .45, .7).c(.17, .175, .18); g.tube(px, .15, pz, px, 6.3, pz, .12, .09, 8); const L = Math.min(across * 1.05, 8.5), ex = px - rx * L, ez = pz - rz * L; g.tube(px, 5.6, pz, ex, 6.2, ez, .07, .045, 6); C.pole.push([px, pz, .15]);
      head(g, ex, 5.0, ez, -fx, -fz, ax); head(g, px - rx * L * .5, 4.8, pz - rz * L * .5, -fx, -fz, ax); head(g, px - rx * .32, 2.9, pz - rz * .32, -fx, -fz, ax);
      const name = ax ? a.n : t.n; label(g, px - rx * 2.5 - fx * .1, 6.02, pz - rz * 2.5 - fz * .1, rx, rz, 1.9, .46, name);
      const cross = ax ? a : t; if (!cross.two) label(g, px - fx * .14 - rx * .55, 3.95, pz - fz * .14 - rz * .55, rx, rz, 1.1, .32, cross.dir * (rx + rz) > 0 ? '>ONE WAY' : '<ONE WAY', false);
      g.st(ST.PLAIN, 0, .5).c(.03, .03, .03); g.box(px, 2.35, pz, .42, .46, .2, ax ? Math.PI / 2 : 0); g.st(ST.WALKSIG); g.s1 = ax; g.f(px - fx * .11 - rx * .19, 2.38, pz - fz * .11 - rz * .19, rx * .38, 0, rz * .38, 0, .4, 0); } }
}
/** a curb-side trash pile: black bags and a few cartons */
function heap(C, at, q, h) { const n = 3 + (h * 7 | 0); for (let k = 0; k < n; k++) { const r = hash(q * 9 | 0, h * 1e4 | 0, k), s = hash(k, q * 7 | 0, h * 1e4 | 0), up = k > 4 ? 1 : 0, box = r > .78, p = at(q + (k % 5) * .46 - .9 + s * .16, .62 + (k & 1) * .38 + r * .12); C.dress.push([box ? 1 : 0, p[0], .15 + up * .36, p[1], s * 6.28, box ? 1.15 + r * .3 : .95 + s * .4, box ? 0 : (r - .4) * .5]); } C.pole.push([...at(q, .8), .55]); }
function mailbox(g, x, z, r) { g.st(ST.PLAIN, 0, .4, .2).c(.012, .035, .17); g.box(x, .32, z, .56, .95, .52, r); const c = Math.cos(r), s = Math.sin(r); g.tube(x - .28 * c, 1.27, z + .28 * s, x + .28 * c, 1.27, z - .28 * s, .26, .26, 12, true); for (const [a, b] of [[-.22, -.2], [.22, -.2], [.22, .2], [-.22, .2]]) g.box(x + a * c + b * s, .15, z - a * s + b * c, .06, .2, .06); }
function bench(g, x, z, r) { g.st(ST.PLAIN, 0, .7).c(.14, .075, .04); const c = Math.cos(r), s = Math.sin(r); for (let k = 0; k < 4; k++) g.box(x + (k * .12 - .2) * s, .56, z + (k * .12 - .2) * c, 1.8, .04, .1, r); for (let k = 0; k < 3; k++) g.box(x - .27 * s, .70 + k * .13, z - .27 * c, 1.8, .1, .04, r); g.c(.03, .03, .03); for (const q of [-.8, .8]) g.box(x + q * c, .15, z - q * s, .07, .42, .5, r); }
function busStop(g, x, z, nx, nz, C, sd) { const r = Math.atan2(nx, nz), ux = nz, uz = -nx; g.st(ST.PLAIN, 0, .35, .8).c(.2, .2, .21); g.box(x, 2.45, z, 4.2, .1, 1.5, r, true); for (const u of [-2, 0, 2]) g.box(x + ux * u - nx * .65, .15, z + uz * u - nz * .65, .08, 2.3, .08, r); g.st(ST.GLASS).c(.1, .1, .1); g.box(x - nx * .68, .45, z - nz * .68, 3.9, 1.9, .02, r); g.st(ST.PLAIN, 0, .4, .5).c(.03, .03, .03); g.box(x + ux * 2.05, .25, z + uz * 2.05, .16, 2.1, 1.3, r); for (const q of [-1, 1]) { const bx = x + ux * (2.05 + q * .09), bz = z + uz * (2.05 + q * .09); g.st(ST.LED, sd); g.c0 = .56 / 4 * 255; g.c1 = 8; g.f(bx - nx * .58 * q * -1 * -1 + 0, .36, bz - nz * .58 * q, nx * 1.16 * q, 0, nz * 1.16 * q, 0, 1.88, 0); } C.lights.push([x + ux * 3, 1.6, z + uz * 3, 8, 3, 3, 3]); g.st(ST.PLAIN, 0, .6).c(.13, .07, .04); g.box(x - ux * .6 - nx * .35, .55, z - uz * .6 - nz * .35, 2.2, .06, .36, r); C.solid.push([x, z, 1.2]); }
function subway(g, x, z, nx, nz, C) { const r = Math.atan2(nx, nz), ux = nz, uz = -nx; g.st(ST.PLAIN, 0, .5, .3).c(.015, .11, .06); for (const d of [-.75, .75]) { g.box(x + nx * d, .15, z + nz * d, 4.4, .12, .1, r); g.box(x + nx * d, 1.1, z + nz * d, 4.4, .07, .07, r); for (let u = -2.1; u < 2.2; u += .28) g.box(x + nx * d + ux * u, .2, z + nz * d + uz * u, .035, .92, .035, r); } for (let u = -.7; u < .8; u += .28) g.box(x - ux * 2.2 + nx * u, .2, z - uz * 2.2 + nz * u, .035, .92, .035, r); g.st(ST.PLAIN, 0, 1).c(.004, .004, .004); g.f(x - ux * 2.1 - nx * .7, .165, z - uz * 2.1 - nz * .7, nx * 1.4, 0, nz * 1.4, ux * 4.2, 0, uz * 4.2); g.st(ST.PLAIN, 0, .5, .3).c(.015, .11, .06); for (const d of [-.75, .75]) { const a = x + ux * 2.2 + nx * d, b = z + uz * 2.2 + nz * d; g.tube(a, .15, b, a, 2.1, b, .05, .045, 6); g.st(ST.LAMP).c(.15, 1, .38); g.tube(a, 2.1, b, a, 2.28, b, .09, .17, 8); g.tube(a, 2.28, b, a, 2.46, b, .17, .06, 8, true); g.st(ST.PLAIN, 0, .5, .3).c(.015, .11, .06); } label(g, x + nx * .82 + ux * -1, 1.15, z + nz * .82 + uz * -1, ux, uz, 1.6, .4, 'SUBWAY', true); C.lights.push([x + ux * 2.2, 2.3, z + uz * 2.2, 8, .6, 3, 1.2]); C.solid.push([x, z, 1.8]); }
function steamStack(g, x, z, C) { for (let k = 0; k < 6; k++) { g.st(ST.PLAIN, 0, .6).c(...(k & 1 ? [.62, .60, .56] : [.72, .17, .02])); g.tube(x, k * .42, z, x, (k + 1) * .42, z, .27, .27, 12); } C.vents.push([x, 2.6, z, 1]); C.pole.push([x, z, .3]); g.st(ST.PLAIN, 0, .6).c(.72, .17, .02); g.tube(x, 0, z, x, .1, z, .6, .5, 10, true); }
function kiosk(g, x, z, r, sd, C) { g.st(ST.PLAIN, 0, .3, .8).c(.1, .1, .11); g.box(x, .15, z, .28, 2.9, .9, r); const c = Math.cos(r), s = Math.sin(r); for (const q of [-1, 1]) { g.st(ST.LED, sd); g.c0 = .55 / 4 * 255; g.c1 = 8; const ax = s * .4 * -q, az = c * .4 * -q; g.f(x + c * .145 * q - ax, 1.15, z - s * .145 * q - az, ax * 2, 0, az * 2, 0, 1.5, 0); } C.lights.push([x + c, 1.8, z - s, 6, 2, 2.2, 2.6], [x - c, 1.8, z + s, 6, 2, 2.2, 2.6]); C.pole.push([x, z, .35]); }
function cart(g, x, z, r, C) { g.st(ST.PLAIN, 0, .3, .9).c(.5, .5, .5); g.box(x, .5, z, 2.2, .85, 1, r); g.st(ST.PLAIN, 0, .6).c(.5, .03, .02); g.tube(x, 2.35, z, x, 2.9, z, 1.5, .05, 8); g.st(ST.PLAIN, 0, .6).c(.6, .55, .1); g.tube(x, 2.1, z, x, 2.35, z, 1.5, 1.5, 8); g.st(ST.PLAIN, 0, .4, .7).c(.3, .3, .3); g.tube(x, 1.3, z, x, 2.4, z, .03, .03, 5); g.st(ST.PLAIN, 0, .8).c(.03, .03, .03); for (const q of [-.7, .7]) g.tube(x + q * Math.cos(r) + .5 * Math.sin(r), .45, z - q * Math.sin(r) + .5 * Math.cos(r), x + q * Math.cos(r) - .5 * Math.sin(r), .45, z - q * Math.sin(r) - .5 * Math.cos(r), .28, .28, 10, true); C.lights.push([x, 2, z, 8, 4, 3, 1.8]); C.vents.push([x, 1.7, z, .35]); C.solid.push([x, z, .9]); }
function tree(g, x, z, R, C, k = 1) { const h = (2.6 + R() * 1.2) * k, lx = (R() - .5) * .5, lz = (R() - .5) * .5; g.st(ST.PLAIN, 0, .95).c(.075, .058, .045); g.tube(x, .1, z, x + lx, h, z + lz, .15 * k, .10 * k, 7); for (let i = 0; i < 4; i++) { const a = i * 1.6 + R(); g.tube(x + lx, h - .2, z + lz, x + lx + Math.cos(a) * 1.3 * k, h + 1.6 * k, z + lz + Math.sin(a) * 1.3 * k, .07 * k, .03, 5); } C.trees.push([x + lx, h - .2, z + lz, (1.45 + R() * .55) * k, R() * 6.28]); C.pole.push([x, z, .16 * k]); }

/* ---------- cells ---------- */
function roadCell(i, s, q) {
  const r = new RoadGeo(), a = ave(i), t = street(s), u = street(s + 1), b = i === 9 ? null : ave(i + 1); const za = t.z + t.hw, zb = u.z - u.hw, fa = roadFlags(a, 0), ft = roadFlags(t, 1); let tun = null;
  if (i === 8) { const T = tunnelAt((za + zb) / 2); if (zb > T.z0 && za < T.z1) tun = T; }
  if (!tun) r.av(a, za, zb, undefined, undefined, a, fa);
  else { const open = z => { const d = tunnelDepth(z, tun); return d < 0 && d > -COVER; }, zs = []; let c0 = za; const N = Math.ceil((zb - za) / 2); let st = open(za), from = za; // split into covered / open stretches
    for (let k = 1; k <= N; k++) { const z = za + (zb - za) * k / N, o = open(z); if (o !== st || k === N) { zs.push([from, k === N ? zb : z, st]); from = z; st = o; } }
    for (const [p, e, o] of zs) { const L = zb - za; if (o) { r.av(a, p, e, -a.hw, -TUN.hw - .3, a, fa, undefined, L, p - za); r.av(a, p, e, TUN.hw + .3, a.hw, a, fa, undefined, L, p - za); } else r.av(a, p, e, undefined, undefined, a, fa, undefined, L, p - za); } }
  if (i === 8) { const T = tunnelAt(t.z + 42); const lo = Math.max(t.z - t.hw - (s === 2 ? 0 : 0), T.z0), hi = Math.min(u.z - u.hw, T.z1); if (hi > lo) { const N = 12, tr = { hw: TUN.hw, p: .15, l: 4, med: 2.25 }; for (let k = 0; k < N; k++) { const p = lo + (hi - lo) * k / N, e = lo + (hi - lo) * (k + 1) / N; r.av(a, p, e, -TUN.hw, TUN.hw, tr, RF.TWO | RF.NOX, z => tunnelDepth(z, T) - .002, hi - lo, p - lo); } } }
  const X = { ...a, hw: a.hw }; r.q([[a.x - a.hw, 0, t.z - t.hw, -a.hw, 0], [a.x - a.hw, 0, t.z + t.hw, -a.hw, 2 * t.hw], [a.x + a.hw, 0, t.z + t.hw, a.hw, 2 * t.hw], [a.x + a.hw, 0, t.z - t.hw, a.hw, 0]], 2 * t.hw, a.hw, 0, 1, 0, RF.CROSS | (t.wide && a.hw > 8 ? RF.BOX : 0));
  if (b) r.stx(t, a.x + a.hw, b.x - b.hw, ft); else if (t.bridge) { const x0 = a.x + a.hw, x1 = ave(10).x - ave(10).hw, N = 48; for (let k = 0; k < N; k++) { const p = x0 + (x1 - x0) * k / N, e = x0 + (x1 - x0) * (k + 1) / N; r.stx(t, p, e, RF.TWO | (k > 0 && k < N - 1 ? RF.CONC | RF.NOX : RF.CONC), bridgeH, x1 - x0, p - x0); } }
  return r.build();
}
const mkC = () => ({ lights: [], leds: [], pole: [], solid: [], trees: [], vents: [], props: [], dress: [], box: [], park: [] });

function farCell(i, s) {
  const g = new Geo(), C = mkC(), B = blockRect(i, s);
  if (i === 9) { riverCell(g, s, C, false); return { g, C }; }
  if (i === -1) { hudsonCell(g, s, C); return { g, C }; }
  const L = lots(B, false); g.st(ST.WALK).c(.5, .5, .5); g.top(B.x0, B.x1, B.z0, B.z1, .15); if (B.park) { g.st(ST.GRASS).c(.1, .2, .05); g.top(B.x0 + 4, B.x1 - 4, B.z0 - B.t.hw * 0 + 4, B.z1 - 4, .2); } const R = rng(hash(i, s, 9)); for (const b of L) building(g, b, false, C, R); return { g, C };
}
function nearCell(i, s) {
  const g = new Geo(), C = mkC(), B = blockRect(i, s), a = ave(i), t = street(s), u = street(s + 1);
  if (i >= 0) signals(g, a, t, C);
  if (i === -1) { hudsonCell(g, s, C, true); return { g, C }; }
  if (i === 9) { riverCell(g, s, C, true); return { g, C }; }
  const L = lots(B, true), R = rng(hash(i, s, 9)), { x0, x1, z0, z1, d } = B, E = rng(hash(i, s, 123)); C.B = B; C.d = d;
  g.st(ST.WALK).c(.5, .5, .5); g.top(x0, x1, z0, z1, .15); g.st(ST.PLAIN, 0, .8).c(.27, .265, .255); for (let k = 0; k < 4; k++) g.wall(k, x0, x1, z0, z1, 0, .15, 0, 0, k < 2 ? z1 - z0 : x1 - x0, .15);
  const cw = .17, cy = .153; for (const [a0, a1, b0, b1] of [[x0, x1, z0, z0 + cw], [x0, x1, z1 - cw, z1], [x0, x0 + cw, z0, z1], [x1 - cw, x1, z0, z1]]) g.top(a0, a1, b0, b1, cy); // granite kerb
  for (const b of L) { b.d2 = d === 'ts' || (d === 'vil' && E() < .3); building(g, b, true, C, R); C.box.push([(b.x0 + b.x1) / 2, 15, (b.z0 + b.z1) / 2, (b.x1 - b.x0) / 2, 15.2, (b.z1 - b.z0) / 2]); }
  const old = d === 'soho' || d === 'vil' || d === 'upper' || d === 'bk' || d === 'har';
  // lamps and trees along all four kerbs, furniture at the corners
  const side = (len, at, nx, nz, rd, isA) => { const n = Math.max(1, Math.round(len / (isA ? 30 : 33))); for (let k = 0; k < n; k++) { const q = (k + .5) / n * len; lamp(g, ...at(q, .75), nx, nz, C, old && !isA || d === 'bk'); }
    const dens = { bk: .8, upper: .75, har: .5, vil: .6, soho: .12, mid: .22, ts: .05, west: .3, fin: .1 }[d]; for (let q = 9; q < len - 9; q += 8.2) { const near_ = Math.abs(mod(q / len * n, 1) - .5) * len / n < 1.6; if (near_) continue; if (isA && hash(x0 + q, z0, nx * 7 + 3) < .34) heap(C, at, q + 3.4, hash(z0 + q, x0, 5)); const e = E(); if (e < dens) { const p = at(q, .95); tree(g, p[0], p[1], E, C); g.st(ST.PLAIN, 0, 1).c(.045, .032, .022); g.top(p[0] - .65, p[0] + .65, p[1] - .65, p[1] + .65, .158); } else if (e < dens + .05) { const p = at(q, .7); C.dress.push([2, p[0], .15, p[1], Math.atan2(nx, nz), 1]); C.pole.push([...p, .18]); } else if (e < dens + .09) C.props.push(['bin', ...at(q, .8)]); else if (e < dens + .125) { for (let j = 0; j < 3; j++) C.props.push(['news', ...at(q + j * .62, .65), Math.atan2(nx, nz)]); } else if (e < dens + .15) bench(g, ...at(q, 1), Math.atan2(-nx, -nz)); else if (e < dens + .19 && isA) kiosk(g, ...at(q, .9), Math.atan2(nx, nz), E(), C); } };
  side(z1 - z0, (q, e) => [x0 + e, z0 + q], -1, 0, a, true); side(z1 - z0, (q, e) => [x1 - e, z0 + q], 1, 0, B.b, true); side(x1 - x0, (q, e) => [x0 + q, z0 + e], 0, -1, t, false); side(x1 - x0, (q, e) => [x0 + q, z1 - e], 0, 1, u, false);
  const city = d !== 'bk' && d !== 'har'; if (city && E() < .5) mailbox(g, x0 + .9, z0 + 6.5, Math.PI / 2); if (city && E() < .55) busStop(g, x1 - 1.3, z0 + 22, 1, 0, C, E()); if (city && E() < .4) busStop(g, x0 + 1.3, z1 - 22, -1, 0, C, E()); if (t.wide && city) subway(g, x0 + 8, z0 + 1.6, 0, -1, C); if (u.wide && city) subway(g, x1 - 9, z1 - 1.6, 0, 1, C); if (city && E() < .35) cart(g, x1 - 1.6, z1 - 9, Math.PI / 2, C); C.props.push(['bin', x0 + .8, z0 + 4], ['bin', x1 - .8, z1 - 4]);
  if (B.park) park(g, B, E, C); if (B.plaza) plaza(g, B, E, C);
  // steam in the roadway
  const v = E(); if (d !== 'bk') { if (v < .34) steamStack(g, a.x + a.hw - a.p - .6 - a.lw * (E() < .5 ? 0 : a.l - 1) * .96, z0 + 14 + E() * 30, C); else if (v < .75) C.vents.push([a.x + (E() - .5) * a.hw, .02, t.z + 12 + E() * 50, .55]); if (E() < .4) C.vents.push([x0 + 20 + E() * (x1 - x0 - 40), .02, t.z + (E() - .5) * 4, .5]); }
  if (E() < .13 && !t.two && i !== 4) { const x = x0 + 30 + E() * 40, sd = t.lanes[E() * 2 | 0].o; for (let k = 0; k < 7; k++) C.props.push(['barrel', x + k * 2.4, t.z + sd + (k < 2 ? (1 - k) * -1 * Math.sign(sd) : 0) - Math.sign(sd) * 1.5]); C.works = { s, lane: sd > 0 ? 1 : 0, x0: x - 4, x1: x + 19 }; }
  if (i === 8) parkAve(g, B, a, C, E); if (a.el) elevated(g, a, t.z, u.z, C);
  C.g0 = true; return { g, C };
}
function park(g, B, E, C) { const { x0, x1, z0, z1 } = B, m = 4; g.st(ST.GRASS).c(.1, .2, .05); g.top(x0 + m, x1 - m, z0 + m, z1 - m, .2); g.st(ST.STONE, 0, .9).c(.24, .22, .2); g.box((x0 + x1) / 2, .15, z0 + m, x1 - x0 - 2 * m, 1, .4); g.box((x0 + x1) / 2, .15, z1 - m, x1 - x0 - 2 * m, 1, .4); g.box(x0 + m, .15, (z0 + z1) / 2, .4, 1, z1 - z0 - 2 * m); g.box(x1 - m, .15, (z0 + z1) / 2, .4, 1, z1 - z0 - 2 * m); C.box.push([(x0 + x1) / 2, .6, (z0 + z1) / 2, (x1 - x0) / 2 - m, .6, (z1 - z0) / 2 - m]); for (let k = 0; k < 46; k++) tree(g, x0 + m + 3 + E() * (x1 - x0 - 2 * m - 6), z0 + m + 3 + E() * (z1 - z0 - 2 * m - 6), E, C, 1.25 + E() * .9); }
function plaza(g, B, E, C) { // Times Square: glowing red steps, LED totem, tables
  const { x0, x1, z0, z1 } = B, cx = (x0 + x1) / 2, n = 42 - B.s; if (n === 47) { const W = 17; for (let k = 0; k < 22; k++) { const z = z1 - 8 - k * .9; g.st(ST.PLAIN, 0, .4).c(.42, .012, .014); g.box(cx, .15 + k * .30, z, W, .30, .92); g.st(ST.NEON).c(1, .02, .03); g.box(cx, .15 + k * .30 + .04, z + .47, W, .06, .03); } g.st(ST.GLASS).c(.1, .1, .1); for (const q of [-1, 1]) g.box(cx + q * (W / 2 + .1), .15, z1 - 17.5, .06, 7.4, 20); g.st(ST.PLAIN, 0, .4, .6).c(.05, .05, .055); g.box(cx, .15, z1 - 29, W, 11, 1.6); const bb = { x0: cx - W / 2, x1: cx + W / 2, z0: z1 - 29.8, z1: z1 - 28.2, h: 27 }; ledWall(g, { ...bb }, 2, W, 7.2, true, C, E); ledWall(g, { ...bb }, 3, W, 3, true, C, E); C.box.push([cx, 3, z1 - 18, W / 2, 3.4, 11]); for (let k = 0; k < 4; k++) C.lights.push([cx - 7 + k * 4.6, 2.2, z1 - 4, 15, 11, .5, .5]); }
  g.st(ST.PLAIN, 0, .6).c(.35, .03, .03); for (let k = 0; k < 16; k++) { const x = x0 + 8 + E() * (x1 - x0 - 16), z = n === 47 ? z0 + 8 + E() * 14 : z0 + 8 + E() * (z1 - z0 - 16); g.tube(x, .15, z, x, .85, z, .03, .03, 5); g.tube(x, .85, z, x, .88, z, .38, .38, 10, true); for (const q of [-.7, .7]) { g.box(x + q, .15, z, .36, .45, .36); g.box(x + q * 1.22, .5, z, .05, .5, .36); } } for (let k = 0; k < 8; k++) { const x = k & 1 ? x0 + 3 : x1 - 3, z = z0 + 8 + k * 7; g.st(ST.STONE, 0, .8).c(.3, .29, .28); g.box(x, .15, z, 1.1, .8, 1.1); C.pole.push([x, z, .6]); } if (n === 46) for (let k = 0; k < 3; k++) { const x = cx - 14 + k * 14, z = (z0 + z1) / 2; g.st(ST.PLAIN, 0, .3, .8).c(.08, .08, .09); g.tube(x, .15, z, x, 15, z, .35, .22, 8); const b = { x0: x - 3, x1: x + 3, z0: z - .6, z1: z + .6, h: 20 }; for (const q of [2, 3]) ledWall(g, b, q, 6, 5.5, true, C, E); C.pole.push([x, z, .4]); } }
function parkAve(g, B, a, C, E) { const T = tunnelAt((B.z0 + B.z1) / 2), zA = B.z0 + 6, zB = B.z1 - 6; const x = a.x;
  const z0 = Math.max(B.t.z + B.t.hw, T.z0), z1 = Math.min(B.u.z - B.u.hw, T.z1); // open ramp extents in this block
  const isT = z1 > z0, D = z => tunnelDepth(z, T); let openLo = null, openHi = null; if (isT) for (let z = z0; z <= z1; z += .5) { const d = D(z); if (d < 0 && d > -COVER) { openLo ??= z; openHi = z; } }
  const med = (p, e) => { if (e - p < 4) return; g.st(ST.PLAIN, 0, .8).c(.3, .29, .28); g.box(x, 0, (p + e) / 2, 3.6, .32, e - p); g.st(ST.GRASS).c(.1, .2, .05); g.top(x - 1.5, x + 1.5, p + .3, e - .3, .34); C.box.push([x, .16, (p + e) / 2, 1.8, .16, (e - p) / 2]); for (let z = p + 5; z < e - 3; z += 9) tree(g, x, z, E, C, .8); };
  if (openLo === null) med(zA, zB); else { const down = D(openLo + 2) > D(openHi - 2); med(down ? openHi + 3 : zA, down ? zB : openLo - 3);
    const N = 14; for (const q of [-1, 1]) { const wx = x + q * (TUN.hw + .15); g.st(ST.PLAIN, 0, .8).c(.33, .32, .30); g.box(wx, 0, (openLo + openHi) / 2, .3, .95, openHi - openLo); C.box.push([wx, .3, (openLo + openHi) / 2, .2, .8, (openHi - openLo) / 2]); } const ez = down ? openHi + .2 : openLo - .2; g.box(x, 0, ez, TUN.hw * 2 + .6, 1.0, .4); C.box.push([x, .5, ez, TUN.hw + .3, .55, .2]);
    g.st(ST.PLAIN, 0, .8).c(.30, .29, .27); const nz = down ? -1 : 1; g.f(x - nz * TUN.hw, -COVER + 4.55, ez + nz * .22, nz * TUN.hw * 2, 0, 0, 0, .8, 0); label(g, x - nz * 1.6, .3, ez + nz * .23, nz, 0, 3.2, .62, 'TUNNEL', false); }
  const t0 = Math.max(B.t.z - B.t.hw, T.z0), t1 = Math.min(B.u.z - B.u.hw, T.z1); if (t1 > t0) tunnelCell(g, a, t0, t1, T, C);
}
function tunnelCell(g, a, lo, hi, T, C) { const x = a.x, N = 14, H = 4.7, w = TUN.hw, D = z => tunnelDepth(z, T);
  for (let k = 0; k < N; k++) { const p = lo + (hi - lo) * k / N, e = lo + (hi - lo) * (k + 1) / N, d0 = D(p), d1 = D(e), m = Math.min(d0, d1), cov = Math.max(d0, d1) < -COVER + .25; for (const q of [-1, 1]) { const X = x + q * w, top = cov ? -.35 : 0; g.st(ST.TILE).c(1, 1, 1); const i = g.n, nx = -q; const A = [[X, d0 - .1, p, p, 0], [X, d1 - .1, e, e, 0], [X, top, e, e, top - d1], [X, top, p, p, top - d0]]; if (q < 0) A.reverse(); A.forEach(v => g.v(v[0], v[1], v[2], nx, 0, 0, v[3], v[4])); g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); g.st(ST.PLAIN, 0, .8).c(.3, .29, .27); g.box(X - q * .25, m, (p + e) / 2, .5, .28 + Math.abs(d0 - d1), e - p); C.box.push([X + q * .2, m + 2, (p + e) / 2, .5, 2.6, (e - p) / 2]); }
    const pitch = Math.atan2(d1 - d0, e - p); C.box.push([x, (d0 + d1) / 2 - .5, (p + e) / 2, w + .5, .5, Math.hypot(e - p, d1 - d0) / 2 + .1, -pitch]);
    if (cov) { g.st(ST.PLAIN, 0, .9).c(.16, .155, .145); g.f(x - w, -.4, p, w * 2, 0, 0, 0, 0, e - p, 0, 0, w * 2, e - p); for (const q of [-5.2, 5.2]) { g.st(ST.STRIP).c(1, .74, .42); g.box(x + q, -.52, (p + e) / 2, .22, .1, (e - p) * .6, 0, true); C.tl = C.tl || []; C.tl.push([x + q, -.9, (p + e) / 2, 13, 13, 9, 4.6]); } }
    if (d0 < -.9 && k % 1 === 0) { g.st(ST.PLAIN, 0, .8).c(.34, .33, .31); g.box(x, m, p + .5, .7, cov ? H + 1 : 1.0, .7); C.box.push([x, m + .6, p + .5, .36, cov ? 3 : .6, .36]); } }
}
function elevated(g, a, z0, z1, C) { const x = a.x, y = 6.4, L = z1 - z0; g.st(ST.RUST, 0, .6, .4).c(.055, .075, .062); for (let z = z0 + 7; z < z1 - 2; z += 14) { for (const q of [-3.9, 3.9]) { g.box(x + q, 0, z, .34, y - .7, .42); g.box(x + q, 0, z, .8, .5, .8); C.pole.push([x + q, z, .3]); for (const e of [-1, 1]) g.tube(x + q, y - 2, z, x + q, y - .6, z + e * 1.6, .07, .07, 4); } g.box(x, y - .9, z, 9.6, .75, .36, 0, true); }
  for (const q of [-3.9, -1.6, 1.6, 3.9]) g.box(x + q, y - .15, z0 + L / 2, .3, .8, L, 0, true); for (let z = z0; z < z1; z += .95) { g.st(ST.PLAIN, 0, .9).c(.09, .065, .045); g.box(x, y + .65, z, 8.8, .16, .30, 0, true); } g.st(ST.PLAIN, 0, .3, .9).c(.32, .28, .25); for (const q of [-3.1, -1.65, 1.65, 3.1]) g.box(x + q, y + .8, z0 + L / 2, .08, .14, L); g.st(ST.RUST, 0, .6, .4).c(.055, .075, .062); for (const q of [-4.6, 4.6]) { g.box(x + q, y + 1.7, z0 + L / 2, .07, .07, L); g.box(x + q, y + 1.2, z0 + L / 2, .05, .05, L); for (let z = z0; z < z1; z += 2.4) g.box(x + q, y + .6, z, .07, 1.15, .07); } }
function riverCell(g, s, C, near) { const t = street(s), z0 = t.z, z1 = z0 + PITCH; g.st(ST.STONE, 0, .9).c(.22, .21, .2); for (const [x, q, xa] of [[RIVER0 + 6, 1, 892], [RIVER1 - 7, -1, 1305]]) { const bx0 = q > 0 ? 892 : 1305, bx1 = q > 0 ? 898 : 1312; g.st(ST.WALK).c(.5, .5, .5); g.top(bx0, bx1, z0 - (t.bridge ? -13.6 : 0) + 0, z1 - (street(s + 1).bridge ? 13.6 : 0), .15); g.st(ST.STONE, 0, .9).c(.20, .19, .18); g.wall(q > 0 ? 0 : 1, bx0, bx1, z0, z1, -5, .15, 0, 0, PITCH, 5); if (near) { g.st(ST.PLAIN, 0, .4, .7).c(.05, .055, .055); const rx = q > 0 ? bx1 - .2 : bx0 + .2, za = z0 + (t.bridge ? 13.9 : 0), zb = z1 - (street(s + 1).bridge ? 13.9 : 0), zc = (za + zb) / 2, zl = zb - za; g.box(rx, 1.15, zc, .07, .07, zl); g.box(rx, .65, zc, .04, .04, zl); for (let z = za; z < zb; z += 2.1) g.box(rx, .15, z, .07, 1.05, .07); C.box.push([rx, .8, zc, .15, 1.2, zl / 2]); for (const z of [z0 + 20, z0 + 62]) { lamp(g, q > 0 ? bx0 + .8 : bx1 - .8, z, -q, 0, C, true); bench(g, (bx0 + bx1) / 2, z + 9, q > 0 ? Math.PI / 2 : -Math.PI / 2); } } }
  if (t.bridge) bridge(g, t, C, near); }
function bridge(g, t, C, near) { const Z = t.z, w = t.hw + 2.8, X0 = 892, X1 = 1312, N = 42, H = x => bridgeH(x); const P = k => X0 + (X1 - X0) * k / N;
  for (let k = 0; k < N; k++) { const a = P(k), b = P(k + 1), h0 = H(a), h1 = H(b), m = (a + b) / 2, hm = (h0 + h1) / 2, L = Math.hypot(b - a, h1 - h0), pit = Math.atan2(h1 - h0, b - a); for (const q of [-1, 1]) { g.st(ST.WALK).c(.5, .5, .5); const za = q < 0 ? Z - w : Z + t.hw, i = g.n; g.v(a, h0 + .15, za + 2.8, 0, 1, 0, a, 0); g.v(b, h1 + .15, za + 2.8, 0, 1, 0, b, 0); g.v(b, h1 + .15, za, 0, 1, 0, b, 2.8); g.v(a, h0 + .15, za, 0, 1, 0, a, 2.8); g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); g.st(ST.PLAIN, 0, .8).c(.3, .3, .29); { const i = g.n, zz = Z + q * (t.hw), n = -q; g.v(a, h0, zz, 0, 0, n, a, 0); g.v(b, h1, zz, 0, 0, n, b, 0); g.v(b, h1 + .16, zz, 0, 0, n, b, .16); g.v(a, h0 + .16, zz, 0, 0, n, a, .16); q < 0 ? g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3) : g.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); }
      g.st(ST.RUST, 0, .5, .5).c(.10, .13, .15); for (const [zz, y, r] of [[w, 1.25, .06], [w, .8, .035], [w, .45, .035], [t.hw + .1, .75, .09]]) g.tube(a, h0 + y, Z + q * zz, b, h1 + y, Z + q * zz, r, r, 5); g.box(a, h0, Z + q * w, .1, 1.3, .1); g.box(a, h0, Z + q * (t.hw + .1), .12, .8, .12); { const i = g.n, zz = Z + q * w; g.v(a, h0 - 2.2, zz, 0, 0, q, 0, 0); g.v(b, h1 - 2.2, zz, 0, 0, q, L, 0); g.v(b, h1 + .1, zz, 0, 0, q, L, 2.3); g.v(a, h0 + .1, zz, 0, 0, q, 0, 2.3); q > 0 ? g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3) : g.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); } if (near) { C.box.push([m, hm + .8, Z + q * (t.hw + .25), L / 2 + .1, .9, .15, 0, pit]); C.box.push([m, hm + .15 - .25, Z + q * (t.hw + 1.4), L / 2 + .1, .25, 1.4, 0, pit]); } }
    if (near) C.box.push([m, hm - .5, Z, L / 2 + .1, .5, w, 0, pit]); if (k % 3 === 1) for (const q of [-1, 1]) { const y = hm; g.st(ST.PLAIN, 0, .45, .7).c(.17, .175, .18); g.tube(m, y, Z + q * (w - .3), m, y + 7, Z + q * (w - .3), .09, .06, 6); g.tube(m, y + 7, Z + q * (w - .3), m, y + 7.3, Z + q * (w - 2.4), .045, .04, 5); g.st(ST.LAMP).c(1, .8, .56); g.box(m, y + 7.2, Z + q * (w - 2.6), .25, .07, .6, 0, true); C.lights.push([m, y + 7, Z + q * (w - 2.8), 22, 46, 34, 21, 1]); } }
  const TX = [1030, 1174], TH = 48; for (const x of TX) { g.st(ST.STONE, 0, .9).c(.42, .36, .29); const d = 6.5; for (const q of [-1, 0, 1]) { const zz = q ? Z + q * (w + 1.6) : Z; if (q) g.box(x, -5, zz, d, TH + 5, 3.4); } for (const [yy, hh, ex] of [[16 + H(x) * 0 + 8, 3.5, 0], [TH - 7, 7, .5], [TH, 1.4, 1.2]]) g.box(x, yy, Z, d + ex, hh, 2 * (w + 3.3) + ex, 0, true); for (const q of [-1, 1]) for (let j = 0; j < 5; j++) { g.box(x, TH - 12 + j, Z + q * (w - .1 - (j * j) * .35) + 0, d * .9, 1.05, .4 + (j * j) * .7, 0, true); } if (near) for (const q of [-1, 1]) C.box.push([x, 20, Z + q * (w + 1.6), d / 2, 28, 1.7]); g.st(ST.NEON).c(1, .03, .02); g.box(x, TH + 1.4, Z, .5, .6, .5); }
  const cab = x => { const [a, b] = TX; if (x < a) { const v = (a - x) / (a - X0 + 10); return TH - (TH - 1) * (1 - (1 - v) * (1 - v)); } if (x > b) { const v = (x - b) / (X1 - b + 10); return TH - (TH - 1) * (1 - (1 - v) * (1 - v)); } const v = (x - (a + b) / 2) / ((b - a) / 2); return 17 + (TH - 17) * v * v; };
  for (const q of [-1, 1]) { const zz = Z + q * (w + .5); g.st(ST.PLAIN, 0, .5, .5).c(.14, .145, .15); let px = X0 - 4, py = cab(px); for (let x = X0; x <= X1 + 4; x += 7) { const y = Math.max(H(x) + .3, cab(x)); g.tube(px, py, zz, x, y, zz, .24, .24, 6); if (x > X0 + 4 && x < X1 - 4 && y > H(x) + 2) { g.tube(x, H(x), zz, x, y, zz, .035, .035, 4); if (near || 1) for (const tx of TX) if (Math.abs(tx - x) < 62 && Math.abs(tx - x) > 5) g.tube(x, H(x), zz, tx, TH - 1 - Math.abs(tx - x) * .05, zz, .028, .028, 3); } if ((x / 7 | 0) % 2 === 0) { g.st(ST.LAMP).c(.8, .9, 1); g.box(x, y + .25, zz, .22, .22, .22); g.st(ST.PLAIN, 0, .5, .5).c(.14, .145, .15); } px = x; py = y; } } }
function hudsonCell(g, s, C, near) { const a = ave(0), z0 = s * PITCH, z1 = z0 + PITCH, x1 = a.x - a.hw, x0 = HUDSON; g.st(ST.WALK).c(.5, .5, .5); g.top(x0, x1, z0, z1, .15); g.st(ST.STONE, 0, .9).c(.2, .19, .18); g.wall(1, x0, x1, z0, z1, -5, .15, 0, 0, PITCH, 5);
  if (near) { const E = rng(hash(s, 5)); g.st(ST.PLAIN, 0, .4, .7).c(.05, .055, .055); g.box(x0 + .2, 1.15, z0 + 42, .07, .07, PITCH); g.box(x0 + .2, .65, z0 + 42, .04, .04, PITCH); for (let z = z0; z < z1; z += 2.1) g.box(x0 + .2, .15, z, .07, 1.05, .07); C.box.push([x0 + .2, .8, z0 + 42, .15, 1.2, 42]); g.st(ST.PLAIN, 0, .8).c(.27, .265, .255); g.wall(0, x0, x1, z0, z1, 0, .15, 0, 0, PITCH, .15); for (const z of [z0 + 14, z0 + 56]) lamp(g, x1 - .8, z, 1, 0, C, false); for (let z = z0 + 5; z < z1; z += 11) tree(g, x1 - 5, z, E, C, 1.1); return; }
  const R = rng(hash(s, 99)); for (let k = 0; k < 4; k++) { const x = -1750 - R() * 380, w = 24 + R() * 34, h = 18 + Math.pow(R(), 2.6) * 190; building(g, { x0: x, x1: x + w, z0: z0 + k * 20, z1: z0 + k * 20 + 18, h, st: [4, 9, 1, 6, 7, 2][R() * 6 | 0], t: [.5, .5, .5], open: 0 }, false, C, R); } g.st(ST.GRASS).c(.1, .1, .05); g.top(-2400, -1730, z0, z1, 1); C.lights.length = 0; }

/* ---------- streaming manager ---------- */
function crownGeometry() { const g = new THREE.BufferGeometry(), P = [], N = [], UV = [], I = []; const R = rng(.37); for (let k = 0; k < 104; k++) { const th = R() * 6.283, ph = Math.acos(2 * R() - 1), r = .55 + .5 * Math.sqrt(R()), c = [Math.sin(ph) * Math.cos(th) * r * 1.05, 1.25 + Math.cos(ph) * r * .92, Math.sin(ph) * Math.sin(th) * r * 1.05], s = .30 + R() * .20; const e = new THREE.Euler(R() * 3, R() * 6, R() * 3), u = new THREE.Vector3(s, 0, 0).applyEuler(e), v = new THREE.Vector3(0, s, 0).applyEuler(e), n = new THREE.Vector3().crossVectors(u, v).normalize(), i = P.length / 3; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(c[0] + u.x * a + v.x * b, c[1] + u.y * a + v.y * b, c[2] + u.z * a + v.z * b); N.push(n.x, n.y, n.z); UV.push(a * .5 + .5, b * .5 + .5); } I.push(i, i + 1, i + 2, i, i + 2, i + 3); } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I); return g; }

export class City {
  constructor(scene, T, q, physics) {
    this.scene = scene; this.T = T; this.phys = physics; this.cells = new Map(); this.group = new THREE.Group(); scene.add(this.group); this.lightCells = [];
    this.trees = new THREE.InstancedMesh(crownGeometry(), leafMaterial(T.leaf), 1400); this.trees.castShadow = this.trees.receiveShadow = true; this.trees.frustumCulled = false; this.trees.count = 0; scene.add(this.trees);
    this.water = []; const wm = this.waterMat = waterMaterial(); for (const [x, w] of [[1102, 420], [-1310, 855]]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, 5000).rotateX(-Math.PI / 2), wm); m.position.set(x, -3.2, 0); m.receiveShadow = true; m.frustumCulled = false; scene.add(m); this.water.push(m); }
    this.setQuality(q);
  }
  setQuality(q) { this.q = q; this.mat?.dispose(); this.rmat?.dispose(); this.mat = cityMaterial(this.T, q); this.rmat = roadMaterial(this.T, q); for (const c of this.cells.values()) { if (c.far) c.far.material = this.mat; if (c.near) c.near.material = this.mat; if (c.road) c.road.material = this.rmat; } this.nearR = q.near; this.farR = q.far; this.dirty = true; }
  mesh(g, m, cast) { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; o.matrixAutoUpdate = false; this.group.add(o); return o; }
  /** sync=true builds everything in range at once (loading screen); otherwise work is time-sliced. */
  *plan(px, pz) {
    const s0 = nearStreet(pz), S = Math.ceil(this.farR / PITCH), ids = []; const ais = [-1]; for (let i = 0; i < 10; i++) ais.push(i); const k = Math.max(10, nearAve(px)); const spanB = Math.ceil(this.farR / 170); for (let i = Math.max(10, k - spanB); i <= k + spanB; i++) ais.push(i);
    for (const i of ais) { const cx = i === -1 ? -900 : i === 9 ? 1100 : (ave(i).x + ave(i + 1).x) / 2, hx = i === -1 ? 30 : i === 9 ? 220 : (ave(i + 1).x - ave(i).x) / 2; const dx = Math.max(0, Math.abs(px - cx) - hx); if (dx > this.farR) continue; for (let s = s0 - S; s <= s0 + S; s++) { const dz = Math.max(0, Math.abs(pz - (s + .5) * PITCH) - 42), d = Math.hypot(dx, dz); if (d < this.farR) ids.push([d, i, s]); } }
    ids.sort((a, b) => a[0] - b[0]); const want = new Set();
    for (const [d, i, s] of ids) { const key = i + ',' + s; want.add(key); let c = this.cells.get(key); if (!c) { c = { i, s }; this.cells.set(key, c); } c.d = d; }
    for (const [key, c] of this.cells) if (!want.has(key)) { this.drop(c, 'near'); this.drop(c, 'far'); this.drop(c, 'road'); this.cells.delete(key); }
    for (const [d, i, s] of ids) { const c = this.cells.get(i + ',' + s); if (!c) continue;
      if (!c.road && i >= 0) { c.road = this.mesh(roadCell(i, s), this.rmat, i === 8); yield; }
      if (d < this.nearR) { if (!c.near) { const { g, C } = nearCell(i, s); c.near = this.mesh(g.build(), this.mat, true); c.C = C; c.near.position.y = 0; if (c.far) c.far.visible = false; this.dirty = true; if (i === -1 && !c.far) { const f = farCell(i, s); c.far = this.mesh(f.g.build(), this.mat, false); } if (i === -1) c.far.visible = true; yield; } }
      else { if (c.near && d > this.nearR + 40) { this.drop(c, 'near'); c.C = c.Cf; this.dirty = true; } if (!c.far) { const { g, C } = farCell(i, s); c.far = this.mesh(g.build(), this.mat, true); c.Cf = C; if (!c.near) c.C = C; yield; } if (!c.near) c.far.visible = true; } }
  }
  drop(c, k) { const m = c[k]; if (!m) return; this.group.remove(m); m.geometry.dispose(); c[k] = null; if (k === 'near' && c.phys) { this.phys.dropCell(c); } }
  loadAll(px, pz) { for (const _ of this.plan(px, pz)); this.sync(px, pz); this.px = px; this.pz = pz; }
  *loadSteps(px, pz) { yield* this.plan(px, pz); this.px = px; this.pz = pz; this.it = null; }
  update(px, pz, budget = 3) {
    if (!this.it && (this.px === undefined || Math.hypot(px - this.px, pz - this.pz) > 22)) { this.it = this.plan(px, pz); this.px = px; this.pz = pz; }
    if (this.it) { const t = performance.now(); while (performance.now() - t < budget) if (this.it.next().done) { this.it = null; break; } }
    if (this.dirty || this.lastSync === undefined || Math.hypot(px - this.lastSync, pz - this.lastSz) > 15) this.sync(px, pz);
    for (const w of this.water) w.position.z = Math.round(pz / 50) * 50;
  }
  sync(px, pz) { // refresh instanced trees, light candidates, colliders
    this.dirty = false; this.lastSync = px; this.lastSz = pz; let n = 0; const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), Sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0); this.lightCells.length = 0; this.nearCells = [];
    for (const c of this.cells.values()) { if (!c.C) continue; const cx = c.i === -1 ? -880 : c.i === 9 ? 1100 : (ave(c.i).x + ave(c.i + 1).x) / 2, hx = c.i === 9 ? 220 : 120, d = Math.hypot(Math.max(0, Math.abs(px - cx) - hx), Math.max(0, Math.abs(pz - (c.s + .5) * PITCH) - 42)); if (c.near) { this.nearCells.push(c); for (const t of c.C.trees) { if (n >= 1400) break; M.compose(P.set(t[0], t[1], t[2]), Q.setFromAxisAngle(Y, t[4]), Sc.setScalar(t[3])); this.trees.setMatrixAt(n++, M); } if (d < 130 && !c.phys) this.phys.addCell(c); else if (d > 190 && c.phys) this.phys.dropCell(c); } if (d < 240) this.lightCells.push(c); }
    this.trees.count = n; this.trees.instanceMatrix.needsUpdate = true;
  }
  /** push static lights, nearest cells first */
  lights(grid, px, pz, fx, fz, night, time) {
    const L = []; const near = (x, z, r) => { const dx = x - px, dz = z - pz, d2 = dx * dx + dz * dz; if (d2 > 245 * 245) return; if (d2 > 1600 && dx * fx + dz * fz < -45) return; L.push([d2, r]); };
    for (const c of this.lightCells) { const C = c.C; if (C.tl) for (const l of C.tl) near(l[0], l[2], l); if (night > .05) { for (const l of C.lights) near(l[0], l[2], l); } for (const l of C.leds) near(l[0], l[2], l); }
    L.sort((a, b) => a[0] - b[0]); let k = 0;
    for (const [d2, l] of L) { if (k++ > 430) break; if (l.length === 6) { const tt = time / 8 + l[3] / 255 * 7, id = Math.floor(tt), q = AD_COL[mod(l[3] * 5 + id * 3, 16)], p = Math.min(26, l[4] * .13) * (.25 + .75 * night); if (l[5] < 30) grid.add(l[0], l[1], l[2], 27, q[0] * p, q[1] * p, q[2] * p); } else { const t = l[1] < -.5 ? 1 : night, m = l[7] ? 1 : .8; if (l[7]) grid.add(l[0], l[1], l[2], l[3], l[4] * t, l[5] * t, l[6] * t, 0, -1, 0, .12, .75); else grid.add(l[0], l[1], l[2], l[3], l[4] * t * m, l[5] * t * m, l[6] * t * m); } }
  }
}

// Architectural relief for the near cells: sills, lintels, courses, quoins, pipes, cables, roofscapes,
// shopfront clutter, and the distant skyline with its landmarks.
import * as THREE from 'three';
import { FACADES } from './textures.js';
import { ST } from './citymat.js';
import { hash, rng, PITCH, nearStreet } from './layout.js';

const TRIM = [[.50, .46, .39], [.42, .38, .33], [.58, .56, .52], [.26, .13, .09], [.10, .11, .12], [.20, .22, .20]];
/** stone and metal standing proud of one street wall. at(u, d) maps along / away from the wall, L = its length */
export function relief(g, b, L, at, r, nb, gh, f0, f1, seed, sty) {
  const F = FACADES[sty], bay = L / nb, h1 = hash(seed * 1e5, 3), h2 = hash(seed * 1e5, 7), T = TRIM[h1 * 6 | 0], top = Math.min(f1, f0 + 9), y = f => gh + f * F.fh, solid = sty < 3 || sty === 8 || sty === 11;
  const slab = (u, yb, w, h, d) => { const [x, z] = at(u, d / 2); g.box(x, yb, z, w, h, d, r, true); };
  if (solid) {
    const w = (F.r[2] - F.r[0]) * bay, kind = sty === 8 ? 4 : h2 * 4 | 0;
    for (let f = f0; f < top; f++) for (let n = 0; n < nb; n++) {
      const u = (n + (F.r[0] + F.r[2]) / 2) * bay, ys = y(f) + F.r[1] * F.fh, yt = y(f) + F.r[3] * F.fh; g.st(ST.STONE, 0, .85).c(...T);
      slab(u, ys - .13, w + .24, .12, .15); if (kind === 4) continue;
      slab(u, yt + .01, w + (kind ? .30 : .18), kind === 1 ? .30 : .2, kind ? .09 : .05); if (kind === 2) slab(u, yt + .2, w + .42, .09, .2); if (kind === 3) { slab(u, yt - .01, .2, .34, .15); if (f < f0 + 2) slab(u, yt + .3, w + .5, .08, .24); }
      if (f === f0 && h1 > .55) { g.st(ST.PLAIN, 0, .5, .5).c(.02, .02, .022); for (let k = 0; k <= 4; k++) { const [x, z] = at(u + (k / 4 - .5) * w, .05); g.box(x, ys, z, .018, (yt - ys) * .55, .018); } const [x, z] = at(u, .05); g.box(x, ys + (yt - ys) * .55, z, w, .02, .02, r); } // ironwork on the first floor
    }
    g.st(ST.STONE, 0, .85).c(...T); for (let f = f0 + 1; f < top; f++) if (hash(seed * 999, f) < .22) slab(L / 2, y(f) - .1, L, .2, .11);
    if (h2 > .55) for (const q of [.28, L - .28]) for (let k = 0, yy = y(f0); yy < y(top) - .5; k++, yy += .55) slab(q, yy, k & 1 ? .56 : .4, .46, .05);
  } else if (sty === 7) { g.st(ST.STONE, 0, .9).c(.36, .345, .325); for (let n = 0; n <= nb; n++) slab(n * bay, y(f0), .34, y(f1) - y(f0), .28); }
  else if (sty === 6) { g.st(ST.PLAIN, 0, .6).c(.5, .5, .49); for (let f = f0; f < top; f++) slab(L / 2, y(f) - .05, L, .1, .16); }
  if (!solid || L < 5) return;
  // rainwater pipe, conduit and the cables every old wall collects
  g.st(ST.RUST, 0, .6, .4).c(...(h1 > .5 ? [.05, .055, .055] : T.map(v => v * .55))); const q = h2 > .5 ? .55 : L - .55, yt = y(f1) - 1; let [x, z] = at(q, .11); g.tube(x, .15, z, x, yt, z, .055, .055, 6); for (let yy = 2; yy < yt; yy += 3.3) slab(q, yy, .2, .05, .16);
  g.st(ST.PLAIN, 0, .9).c(.012, .012, .013); const e = L - q, n = 2 + (h1 * 3 | 0); for (let k = 0; k < n; k++) { const u = e + (k - 1) * .09 * (e > q ? -1 : 1), yk = y(f0 + 1 + k); [x, z] = at(u, .03); const [x2, z2] = at(u, .03); g.tube(x, gh, z, x2, Math.min(yk, yt), z2, .012, .012, 4); const a = at(u, .03), c = at(u + (q - e) * (.25 + .2 * k), .03); if (yk < yt) g.tube(a[0], yk, a[1], c[0], yk - .18, c[1], .012, .012, 4); }
}
/** pipes, ducts, hatches, aerials and sometimes a lit billboard */
export function roofscape(g, x0, x1, z0, z1, y, b, R, C) {
  const w = x1 - x0, d = z1 - z0; if (w < 5 || d < 5) return; const px = () => x0 + 1 + R() * (w - 2), pz = () => z0 + 1 + R() * (d - 2);
  g.st(ST.PLAIN, 0, .5, .6).c(.30, .31, .31); for (let k = 0; k < 4; k++) { const x = px(), z = pz(), h = .6 + R() * 1.3; g.tube(x, y, z, x, y + h, z, .09, .09, 7); g.tube(x, y + h, z, x, y + h + .16, z, .2, .05, 7); }
  { const x = px(), z = pz(), L = Math.min(5, w - 3); g.box(Math.min(x, x1 - L / 2 - 1), y + .5, z, L, .55, .7); for (const q of [-1, 1]) g.box(Math.min(x, x1 - L / 2 - 1) + q * L * .4, y, z, .08, .5, .6); } // duct on feet
  { const x = px(), z = pz(); g.st(ST.STONE, 0, .9).c(.3, .2, .15); g.box(x, y, z, 2.3, 2.5, 2.9); g.st(ST.PLAIN, 0, .5).c(.05, .06, .06); g.box(x, y, z + 1.46, .9, 2.05, .04); g.st(ST.LAMP).c(1, .8, .5); g.box(x, y + 2.15, z + 1.5, .22, .12, .1); }
  g.st(ST.PLAIN, 0, .5, .5).c(.16, .16, .165); if (R() < .6) { const x = px(), z = pz(), h = 2.5 + R() * 3; g.tube(x, y, z, x, y + h, z, .025, .02, 5); for (let k = 0; k < 4; k++) g.box(x, y + h - .25 - k * .28, z, 1.1 - k * .16, .018, .018, .5); }
  for (let k = 0; k < 2; k++) if (R() < .5) { const x = px(), z = pz(); g.tube(x, y, z, x, y + .9, z, .03, .03, 5); g.tube(x, y + .95, z, x + .16, y + 1.1, z + .12, .05, .42, 9); }
  const lit = b.h > 11 && b.h < 34 && b.av && R() < .17; if (!lit) return; // billboard on a steel frame over the avenue
  const s = b.open & 1 ? 0 : 1, X = s ? x0 + .7 : x1 - .7, n = s ? -1 : 1, W = Math.min(10, d - 1.5), H = W * .5, cz = (z0 + z1) / 2, y0 = y + 2, sd = R(); g.st(ST.RUST, 0, .6, .5).c(.05, .055, .055);
  for (let k = 0; k <= 4; k++) { const z = cz + (k / 4 - .5) * W * .94; g.tube(X - n * .15, y, z, X - n * .15, y0 + H, z, .07, .06, 5); g.tube(X - n * 2.4, y, z, X - n * .2, y0 + H * .8, z, .05, .05, 5); } g.box(X - n * .06, y0 - .2, cz, .22, H + .4, W + .4, 0, true); g.box(X + n * .5, y0 - .5, cz, 1, .05, W, 0, true);
  g.st(ST.LED, sd); g.c0 = W / H / 4 * 255; g.c1 = H * 1.5; g.c2 = 0; g.f(X + n * .07, y0, cz + n * W / 2, 0, 0, -n * W, 0, H, 0); C.leds.push([X + n * 6, y0 - 1, cz, Math.round(sd * 255) + 256, W * H, 20]);
}
const FRUIT = [[.55, .05, .02], [.62, .30, .02], [.20, .38, .03], [.60, .48, .04], [.28, .03, .09], [.10, .20, .03]];
/** what stands and hangs in front of a shop */
export function clutter(g, at, r, a, q, seed, C) {
  const h = k => hash(seed * 1e5, k); let [x, z] = at(a + .16, .2); g.st(ST.PLAIN, 0, .3, .95).c(.55, .36, .10); if (h(1) < .4) { g.tube(x, .3, z, x, .75, z, .05, .05, 7); for (const d of [-.11, .11]) { const [c, e] = at(a + .16 + d, .22), [c2, e2] = at(a + .16 + d, .36); g.tube(c, .78, e, c2, .74, e2, .06, .055, 8, true); } } // fire department connection
  if (h(2) < .45) { const [c, e] = at(a + q * .5, .95); g.st(ST.PLAIN, 0, .42, .85).c(.17, .175, .18); g.box(c, .15, e, 1.5, .035, 1.25, r); g.st(ST.PLAIN, 0, .5, .8).c(.06, .06, .06); g.box(c, .16, e, .025, .035, 1.25, r); for (const d of [-.3, .3]) { const [i, j] = at(a + q * .5 + d, .5); g.box(i, .185, j, .16, .02, .05, r); } } // cellar hatch
  else if (h(3) < .42) for (let k = 0; k < 4; k++) for (let m = 0; m < 2; m++) { const [c, e] = at(a + .8 + k * .68, .45 + m * .4), y = .62 - m * .22; if (a + .8 + k * .68 > a + q - .4) break; g.st(ST.PLAIN, 0, .9).c(.24, .17, .09); g.box(c, y - .0, e, .62, .2, .38, r); g.box(c, .15, e, .56, y - .15, .05, r); const F = FRUIT[h(20 + k * 3 + m) * 6 | 0]; g.st(ST.PLAIN, 0, .35).c(...F); for (let n = 0; n < 8; n++) { const [i, j] = at(a + .8 + k * .68 - .24 + (n % 4) * .155, .36 + m * .4 + (n >> 2) * .17); g.tube(i, y + .17, j, i, y + .27, j, .078, .03, 6, true); } } // produce crates
  else if (h(4) < .5) { const [c, e] = at(a + q * .72, 1.5); g.st(ST.PLAIN, 0, .6).c(.05, .03, .02); for (const d of [-1, 1]) { const ry = r; g.f(...corner(c, e, ry, -.3, .22 * d, .16), ...dir(ry, .6 * d, 0), ...dirv(ry, 0, .85, -.2 * d), 0, 0, 1, 1); } }
  if (h(5) < .3) { const [c, e] = at(a + q - .2, .3); g.st(ST.PLAIN, 0, .5, .5).c(.5, .5, .5); g.box(c, 2.9, e, .1, .1, .4, r); g.st(ST.PLAIN, 0, .2, .2).c(.02, .02, .02); g.box(...at(a + q - .2, .55).reduce((v, t, i) => (v[i ? 2 : 0] = t, v), [0, 2.82, 0]), .09, .09, .2, r, true); } // camera
}
const corner = (x, z, r, a, b, y) => [x + a * Math.cos(r) + b * Math.sin(r), y, z - a * Math.sin(r) + b * Math.cos(r)], dir = (r, a) => [a * Math.cos(r), 0, -a * Math.sin(r)], dirv = (r, a, h, b) => [b * Math.sin(r), h, b * Math.cos(r)];
/** the flag over the door */
export function flag(g, at, u, y) { const [x, z] = at(u, .1), [x2, z2] = at(u, 2.3); g.st(ST.PLAIN, 0, .3, .9).c(.5, .42, .25); g.tube(x, y, z, x2, y + 1.5, z2, .035, .03, 6); const N = 8, W = 1.9; g.st(ST.FLAG); for (let k = 0; k < N; k++) { const p = k / N, q = (k + 1) / N, s = .35 + p * 1.9, e = .35 + q * 1.9, sw = t => Math.sin(t * 9) * .07, A = at(u + sw(p), s), B = at(u + sw(q), e), ya = y + s * .68, yb = y + e * .68; const i = g.v(A[0], ya - W, A[1], ...nf(at), p, 0); g.v(B[0], yb - W, B[1], ...nf(at), q, 0); g.v(B[0], yb, B[1], ...nf(at), q, 1); g.v(A[0], ya, A[1], ...nf(at), p, 1); g.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); g.idx.push(i, i + 2, i + 1, i, i + 3, i + 2); } }
const nf = at => { const [a, b] = at(0, 0), [c, d] = at(1, 0); return [c - a, 0, d - b]; };

/* ---------- landmarks ---------- */
function shaft(g, st, x, z, w, d, y0, y1, sd, t = [.5, .5, .5]) { const F = FACADES[st], n = Math.round(w / F.bw), m = Math.round(d / F.bw), f = (y1 - y0) / F.fh; g.st(st, sd).c(...t); for (let s = 0; s < 4; s++) g.wall(s, x - w / 2, x + w / 2, z - d / 2, z + d / 2, y0, y1, s * 16, 0, s * 16 + (s < 2 ? m : n), Math.round(f)); g.st(ST.PLAIN, 0, .9).c(.12, .12, .12); g.top(x - w / 2, x + w / 2, z - d / 2, z + d / 2, y1); }
const glow = (g, x, z, w, d, y, h, c) => { g.st(ST.GLOW).c(...c); for (let s = 0; s < 4; s++) g.wall(s, x - w / 2, x + w / 2, z - d / 2, z + d / 2, y, y + h, 0, 0, s < 2 ? d : w, 1); };
export function landmarks(g) {
  { // the setback giant on 34th Street
    const x = 438, z = 8.5 * PITCH, t = [.56, .53, .48]; for (const [w, d, a, b] of [[62, 58, 0, 24], [50, 46, 24, 92], [42, 38, 92, 250], [34, 30, 250, 292], [26, 24, 292, 318]]) shaft(g, 3, x, z, w, d, a, b, .31, t); for (const s of [-1, 1]) shaft(g, 3, x + s * 20, z, 8, 22, 92, 232, .31, t);
    glow(g, x, z, 42.4, 38.4, 251, 17, [1, .93, .80]); glow(g, x, z, 34.4, 30.4, 292, 14, [1, .93, .80]); glow(g, x, z, 26.4, 24.4, 318, 12, [1, .16, .10]); g.st(ST.GLOW).c(1, .93, .8); g.tube(x, 318, z, x, 352, z, 6.5, 4.6, 12); g.st(ST.PLAIN, 0, .4, .8).c(.3, .3, .32); g.tube(x, 352, z, x, 366, z, 4.8, 1.2, 12); g.tube(x, 366, z, x, 428, z, 1.1, .2, 6); g.st(ST.NEON).c(1, .03, .02); g.box(x, 427, z, .9, .9, .9); g.box(x, 392, z, 1.6, .8, 1.6);
  }
  { // the steel crown on 42nd Street
    const x = 752, z = .5 * PITCH, t = [.5, .5, .5]; shaft(g, 6, x, z, 46, 50, 0, 60, .7, t); shaft(g, 6, x, z, 34, 36, 60, 110, .7, t); shaft(g, 6, x, z, 26, 26, 110, 236, .7, t); let w = 24, y = 236; for (let k = 0; k < 7; k++) { const h = 9 - k * .5, q = w * .80; g.st(ST.PLAIN, 0, .25, .95).c(.55, .56, .58); g.tube(x, y, z, x, y + h, z, w * .62, q * .62, 8); g.st(ST.GLOW).c(1, .95, .86); for (let a = 0; a < 8; a++) { const A = a / 8 * 6.283 + .39, r = w * .6; g.tube(x + Math.cos(A) * r, y + .6, z + Math.sin(A) * r, x + Math.cos(A) * r * .84, y + h * .8, z + Math.sin(A) * r * .84, .8 - k * .05, .1, 3); } y += h; w = q; } g.st(ST.PLAIN, 0, .2, 1).c(.6, .6, .62); g.tube(x, y, z, x, y + 46, z, 3, .1, 8);
  }
  shaft(g, 9, 612, -13.5 * PITCH, 24, 24, 0, 372, .2); // the pencil tower
  { const x = 812, z = -11.5 * PITCH; shaft(g, 9, x, z, 42, 42, 32, 232, .5); g.st(ST.PLAIN, 0, .3, .8).c(.5, .52, .54); g.f(x - 21, 232, z + 21, 42, 0, 0, 0, 40, -42); g.wall(3, x - 21, x + 21, z - 21, z + 21, 232, 272, 0, 0, 42, 40); } // the slanted roof
  { // the tapering tower downtown
    const x = -560, z = 49 * PITCH, H = 417, a = 30, k = g.n; g.st(4, .4).c(.5, .5, .5); shaft(g, 4, x, z, 61, 61, 0, 56, .4); const B = [[a, a], [a, -a], [-a, -a], [-a, a]], T = [[a * 1.0, 0], [0, -a], [-a, 0], [0, a]]; g.st(4, .4).c(.5, .5, .5); for (let i = 0; i < 4; i++) { const p = B[i], q = B[(i + 1) % 4], t = T[i], u = T[(i + 3) % 4]; for (const [A, C, D, v] of [[p, q, t, 0], [p, t, u, 1]]) { const y = v ? [56, H, H] : [56, 56, H], ux = C[0] - A[0], uy = y[1] - y[0], uz = C[1] - A[1], vx = D[0] - A[0], vy = y[2] - y[0], vz = D[1] - A[1]; let n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; const l = Math.hypot(...n), sg = n[0] * (A[0] + C[0] + D[0]) + n[2] * (A[1] + C[1] + D[1]) < 0 ? -1 : 1; n = n.map(e => e / l * sg); const uv = v ? [[19, 0], [38, 92], [0, 92]] : [[0, 0], [38, 0], [19, 92]], i0 = g.v(x + A[0], y[0], z + A[1], ...n, ...uv[0]); g.v(x + C[0], y[1], z + C[1], ...n, ...uv[1]); g.v(x + D[0], y[2], z + D[1], ...n, ...uv[2]); sg > 0 ? g.idx.push(i0, i0 + 1, i0 + 2) : g.idx.push(i0, i0 + 2, i0 + 1); } } void k; g.st(ST.PLAIN, 0, .3, .9).c(.5, .5, .52); g.tube(x, H, z, x, H + 124, z, 3, .3, 8); g.st(ST.GLOW).c(.75, .85, 1); g.tube(x, H - 2, z, x, H + 5, z, 20, 20, 8); g.st(ST.NEON).c(1, .05, .03); g.box(x, H + 123, z, 2, 2, 2);
  }
}
/** everything tall beyond the streamed cells: one mesh, rebuilt in slices as the cab travels */
export class Skyline {
  constructor(city, farCell, Geo) { this.city = city; this.far = farCell; this.Geo = Geo; this.s = null; this.mat = null; }
  *build(s0, R) {
    const L = []; let g = this.Geo.take(); landmarks(g); const done = () => { if (g.n) { const m = new THREE.Mesh(g.build(), this.mat); m.matrixAutoUpdate = false; m.renderOrder = 2; m.layers.set(1); L.push(m); } g.free(); };
    for (let s = s0 - R; s <= s0 + R; s++) { if ((s - s0 + R) % 5 === 0) { done(); yield; g = this.Geo.take(); } for (let i = 0; i < 9; i++) { this.far(i, s, g); yield; } } done(); yield;
    // hand the pieces to the graphics card one by one, still undrawn; then swap old for new in one go
    if (this.mesh) for (const m of L) { const n = m.geometry.index.count; m.geometry.setDrawRange(0, 0); m.frustumCulled = false; this.city.group.add(m); yield 1; m.geometry.setDrawRange(0, n); this.city.group.remove(m); m.frustumCulled = true; } return L;
  }
  set(L, s0) { for (const m of this.mesh || []) { this.city.group.remove(m); m.geometry.dispose(); } for (const m of L) { m.material = this.mat; this.city.group.add(m); } this.mesh = L; this.s = s0; }
  material(m, R) { this.mat?.dispose(); this.mat = m; m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 8; this.R = R; for (const o of this.mesh || []) o.material = m; }
  update(pz, now) { const s0 = nearStreet(pz); if (now || this.s === null) { if (this.s !== null && Math.abs(s0 - this.s) < 7) return; const it = this.build(s0, this.R); let r; while (!(r = it.next()).done); this.it = null; return this.set(r.value, s0); } if (!this.it && Math.abs(s0 - this.s) > 9) { this.it = this.build(s0, this.R); this.at = s0; } if (this.it) { const t = performance.now(); let r; do r = this.it.next(); while (!r.done && !r.value && performance.now() - t < 1); if (r.done) { this.it = null; this.set(r.value, this.at); } } }
}
void rng;

// The upper body of the cab as one pressed shell: a single surface runs from the wings, hood and trunk
// through every pillar into the roof. Windows are cut out of it, and glass, headliner and trim are
// offsets of the same surface, so nothing can stand proud or leave a seam.
const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const Y0 = 1.045, YH = .485, VT = .945; // height of the belt, of the glass, and where the walls start to roll into the roof
const add = (p, q, k = 1) => [p[0] + q[0] * k, p[1] + q[1] * k, p[2] + q[2] * k], mix = (p, q, t) => p.map((a, i) => a + (q[i] - a) * t), bez = (a, b, c, t) => a.map((p, i) => p * (1 - t) * (1 - t) + 2 * b[i] * t * (1 - t) + c[i] * t * t);
const roofTop = (x, z) => 1.620 - .070 * (x / .7) ** 2 - .020 * (x / .7) ** 4 - .052 * ((z - .42) / .8) ** 2;
/** tumblehome of the flanks */
const flank = (v, z) => { const t = (Y0 + YH * v - 1.03) / .475; return lerp(.842, .706, t) + .048 * t * (1 - t) - .016 * ((z - .4) / 1.15) ** 2; };
export const wsP = (x, v) => { const k = 1 - (x / lerp(1, .825, v) / .80) ** 2; return [x, Y0 + YH * v + k * .010, lerp(-.70, -.235, v) - k * lerp(.13, .06, v)]; };
const rwP = (x, v) => { const k = 1 - (x / lerp(1, .84, v) / .74) ** 2; return [x, Y0 + YH * v + k * .010, lerp(1.72, 1.285, v) + k * lerp(.09, .05, v)]; };

/** convex polygon with rounded corners: signed distance (negative inside) and outline */
class Cut {
  constructor(P, r) { this.P = P; this.r = r; const n = P.length, a = P.reduce((s, p, i) => s + p[0] * P[(i + 1) % n][1] - p[1] * P[(i + 1) % n][0], 0); if (a < 0) P.reverse(); this.E = P.map((p, i) => { const q = P[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), N = [(q[1] - p[1]) / l, -(q[0] - p[0]) / l]; return [...N, p[0] * N[0] + p[1] * N[1] - r]; }); this.C = P.map((_, i) => { const a = this.E[(i + n - 1) % n], b = this.E[i], d = a[0] * b[1] - a[1] * b[0]; return [(a[2] * b[1] - a[1] * b[2]) / d, (a[0] * b[2] - a[2] * b[0]) / d]; }); }
  d(x, y) { let m = -9; for (const e of this.E) m = Math.max(m, x * e[0] + y * e[1] - e[2]); if (m > 0) { let b = 9; this.C.forEach((p, i) => { const q = this.C[(i + 1) % this.C.length], ux = q[0] - p[0], uy = q[1] - p[1], t = cl(((x - p[0]) * ux + (y - p[1]) * uy) / (ux * ux + uy * uy)); b = Math.min(b, Math.hypot(x - p[0] - ux * t, y - p[1] - uy * t)); }); m = b; } return m - this.r; }
  path(step = .035) { const o = [], n = this.C.length; this.C.forEach((c, i) => { const a = this.E[(i + n - 1) % n], b = this.E[i]; let w0 = Math.atan2(a[1], a[0]), w1 = Math.atan2(b[1], b[0]); if (w1 < w0) w1 += Math.PI * 2; for (let k = 0; k <= 7; k++) { const w = lerp(w0, w1, k / 7); o.push([c[0] + Math.cos(w) * this.r, c[1] + Math.sin(w) * this.r]); } const q = this.C[(i + 1) % n], L = Math.hypot(q[0] - c[0], q[1] - c[1]), m = Math.ceil(L / step); for (let k = 1; k < m; k++) o.push([lerp(c[0], q[0], k / m) + b[0] * this.r, lerp(c[1], q[1], k / m) + b[1] * this.r]); }); o.push(o[0].slice()); return o; }
}
const FRONT = new Cut([[-.772, 1.068], [.772, 1.068], [.640, 1.500], [-.640, 1.500]], .045), REAR = new Cut([[-.700, 1.112], [.700, 1.112], [.585, 1.486], [-.585, 1.486]], .060);
const DOOR_F = new Cut([[-.592, 1.058], [.412, 1.058], [.405, 1.482], [-.176, 1.482]], .032), DOOR_R = new Cut([[.492, 1.058], [1.285, 1.058], [1.062, 1.482], [.485, 1.482]], .040);

/**
 * @param b  body below the belt: { sh(z), sideX(z,y), hoodY(x,z), trunkY(x,z) }
 * @param M  mesh builders: paint, chrome, rubber, windscreen, glass, liner
 */
export function cabin(b, M) {
  const deck = (x, z) => { const s = b.sh(z); return s + (b.hoodY(x, z) - s) * ss(-.60, -.68, z) + (b.trunkY(x, z) - s) * ss(1.45, 1.68, z); };
  // plan curve at height v, from the middle of the windscreen round the right side to the middle of the rear window
  const NF = 18, NA = 8, NS = 56, NC = 11, NR = 15, N = NF + NA + NS + NC + NR, AF = .062, CF = .17;
  const plan = (k, v) => {
    const xa = flank(v, -.5), zf = wsP(xa, v)[2], xf = flank(v, zf), xr = flank(v, 1.45), zr = rwP(xr, v)[2], y = Y0 + YH * v, side = z => [flank(v, z), y, z];
    if (k <= NF) return wsP((xf - AF) * k / NF, v); k -= NF; if (k < NA) { const p = wsP(xf - AF, v), q = side(zf + AF), c = [xf, y, zf]; return bez(p, c, q, k / NA); } k -= NA;
    const CZ = CF * .9, CX = CF * .62; if (k <= NS) return side(lerp(zf + AF, zr - CZ, k / NS)); k -= NS; if (k < NC) return bez(side(zr - CZ), [xr, y, zr], rwP(xr - CX, v), k / NC); k -= NC; return rwP((xr - CX) * (1 - k / NR), v);
  };
  const out = (k, v) => { const a = plan(Math.max(0, k - 1), v), c = plan(Math.min(N, k + 1), v), l = Math.hypot(c[2] - a[2], c[0] - a[0]); return k === 0 ? [0, 0, -1] : k === N ? [0, 0, 1] : [(c[2] - a[2]) / l, 0, -(c[0] - a[0]) / l]; };
  const RC = 5, RW = 16, RR = 8, RT = 6, S = [], zone = k => k < NF + NA / 2 ? 0 : k < NF + NA + NS + NC / 2 ? 1 : 2;
  for (let k = 0; k <= N; k++) {
    const col = [], n = out(k, 0), c = ss(NF - 1, NF + NA, k); let v = -.1, f; for (let i = 0; i < 6; i++) { f = plan(k, v); v = (deck(f[0], f[2]) - Y0 - .003) / YH; } f = plan(k, v);
    const lim = b.sideX(f[2], b.sh(f[2])) - f[0], d = c * Math.min(.055, Math.max(0, lim) / Math.max(n[0], .001)), s = add(f, n, d); s[1] = deck(s[0], s[2]); const v0 = v + .075 * c + .004, w0 = plan(k, v0);
    for (let i = 0; i < RC; i++) col.push(bez(s, f, w0, i / RC)); for (let i = 0; i <= RW; i++) col.push(plan(k, lerp(v0, VT, i / RW)));
    // the roll into the roof: tangent to the wall below and to the crown above
    const a = plan(k, VT), t = mix(a, plan(k, VT - .01), 1).map((q, i) => (a[i] - q) * 100 / YH), e = lerp(.115, .19, Math.abs(n[2])), m = [0, 0, cl(a[2], .16, .86)], g = Math.hypot(a[0], a[2] - m[2]), r = [a[0] * (1 - e / g), 0, a[2] + (m[2] - a[2]) * e / g]; r[1] = roofTop(r[0], r[2]); const gx = (roofTop(r[0] + .01, r[2]) - r[1]) * 100, gz = (roofTop(r[0], r[2] + .01) - r[1]) * 100; let q = a, h = .05; for (let i = 0; i < 12; i++) { q = add(a, t, h); h += ((r[1] + gx * (q[0] - r[0]) + gz * (q[2] - r[2])) - q[1]) * .8; } q = add(a, t, h);
    for (let i = 1; i <= RR; i++) col.push(bez(a, q, r, i / RR)); for (let i = 1; i <= RT; i++) { const p = mix(r, m, i / RT); p[1] = roofTop(p[0], p[2]); col.push(p); }
    S.push(col);
  }
  const J = S[0].length, TOP = RC + RW + RR, sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], nrm = p => { const l = Math.hypot(...p) || 1; return p.map(a => a / l); }, cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
  const NM = S.map((col, k) => col.map((p, j) => { if (j >= TOP) { const e = .01; return nrm([-(roofTop(p[0] + e, p[2]) - p[1]) / e, 1, -(roofTop(p[0], p[2] + e) - p[1]) / e]); } const u = k === 0 ? [1, 0, 0] : k === N ? [-1, 0, 0] : sub(S[k + 1][j], S[k - 1][j]), w = sub(S[k][j + 1], S[k][Math.max(0, j - 1)]); const n = nrm(cross(w, u)); return n[1] < -.3 ? n.map(a => -a) : n; }));
  const F = S.map((col, k) => col.map((p, j) => { if (j < 1 || j > RC + RW) return .2; const z = zone(k); return z === 0 ? FRONT.d(p[0], p[1]) : z === 2 ? REAR.d(p[0], p[1]) : Math.min(DOOR_F.d(p[2], p[1]), DOOR_R.d(p[2], p[1])); }));
  /** the part of the shell where keep(distance) > 0, moved inwards by `in_` */
  const sheet = (B, in_, keep, pick = () => true, flip = false) => { for (const s of [1, -1]) { const id = new Map(), put = (key, p, n) => { let i = id.get(key); if (i === undefined) { i = B.p.length / 3; id.set(key, i); B.p.push(s * (p[0] - n[0] * in_), p[1] - n[1] * in_, p[2] - n[2] * in_); const g = flip ? -1 : 1; B.n.push(s * n[0] * g, n[1] * g, n[2] * g); B.u.push(p[2], p[1]); } return i; };
    const V = (k, j) => ({ key: k * J + j, p: S[k][j], n: NM[k][j], f: keep(F[k][j]) }); for (let k = 0; k < N; k++) { if (!pick(zone(k + .5))) continue; for (let j = 0; j < J - 1; j++) for (const T of [[V(k, j), V(k + 1, j), V(k + 1, j + 1)], [V(k, j), V(k + 1, j + 1), V(k, j + 1)]]) { const o = []; for (let i = 0; i < 3; i++) { const a = T[i], c = T[(i + 1) % 3]; if (a.f > 0) o.push(put(a.key, a.p, a.n)); if (a.f > 0 !== c.f > 0) { const t = a.f / (a.f - c.f), lo = Math.min(a.key, c.key), hi = Math.max(a.key, c.key); o.push(put(lo + '_' + hi, mix(a.p, c.p, t), nrm(mix(a.n, c.n, t)))); } } for (let i = 2; i < o.length; i++) s > 0 !== flip ? B.i.push(o[0], o[i], o[i - 1]) : B.i.push(o[0], o[i - 1], o[i]); } } } };
  sheet(M.paint, 0, f => f); sheet(M.liner, .026, f => f + .003, undefined, true); sheet(M.windscreen, .006, f => .004 - f, z => z === 0); sheet(M.glass, .006, f => .004 - f, z => z > 0);
  // trim: points of an outline laid onto the shell
  const face = (fn, s) => (x, y) => { let v = (y - Y0) / YH; for (let i = 0; i < 4; i++) v += (y - fn(x, v)[1]) / YH; const p = fn(x, v), a = sub(fn(x + .004, v), fn(x - .004, v)), c = sub(fn(x, v + .004), fn(x, v - .004)); return [p, nrm(cross(a, c)).map(q => q * s)]; }, flankP = s => (z, y) => { const v = (y - Y0) / YH, x = flank(v, z), a = (flank(v + .01, z) - x) / (.01 * YH), c = (flank(v, z + .01) - x) / .01; return [[s * x, y, z], nrm([s, -a, -c])]; };
  const trim = (cut, at, sg) => { const L = cut.path().map(([x, y]) => at(x, y)), on = (d) => L.map(([p, n]) => add(p, n, d)); M.chrome.tube(on(.0005), .0062, 6); M.rubber.tube(on(-.006), .0085, 6); M.rubber.grid([on(0), on(-.014), on(-.030)], sg < 0); };
  const ff = face(wsP, -1), fr = face(rwP, 1); { const q = ff(0, 1.3)[1][2] < 0 ? 1 : -1; trim(FRONT, (x, y) => { const [p, n] = ff(x, y); return [p, n.map(a => a * q)]; }, 1); } { const q = fr(0, 1.3)[1][2] > 0 ? 1 : -1; trim(REAR, (x, y) => { const [p, n] = fr(x, y); return [p, n.map(a => a * q)]; }, 1); }
  for (const s of [1, -1]) { const at = flankP(s); trim(DOOR_F, at, s); trim(DOOR_R, at, s);
    M.chrome.tube([-.60, -.3, 0, .3, .6, .9, 1.2, 1.36].map(z => { const [p, n] = at(z, 1.043); return add(p, n, .001); }), .0055, 6, .0055, true); // belt moulding
    M.chrome.tube([[-.238, 1.056], [-.226, 1.16], [-.212, 1.28], [-.198, 1.39], [-.186, 1.484]].map(([z, y]) => { const [p, n] = at(z, y); return add(p, n, -.002); }), .0075, 8); } // vent window post
  return { at: flankP };
}

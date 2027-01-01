// Sat-nav: shortest legal route over the street grid, turn instructions, addresses and the minimap.
import { ave, street, PITCH, nearAve, nearStreet, isBridge, RIVER0, RIVER1, HUDSON } from './layout.js';

const key = (i, s) => (i + 1) * 100000 + s + 50000, legal = (r, d) => r.two || r.dir === d;
export const where = (x, z) => { const i = nearAve(x), s = nearStreet(z), a = ave(i), t = street(s), da = Math.abs(x - a.x) - a.hw, dt = Math.abs(z - t.z) - t.hw; return da <= dt ? { ax: 0, i, p: z } : { ax: 1, i: s, p: x }; };
export const roadName = (ax, i) => (ax ? street(i) : ave(i)).n;
/** neighbouring crossings of a point on a road: [[i, s, direction from crossing to point, distance]] */
function ends(w) {
  if (!w.ax) { const s = Math.floor(w.p / PITCH); return [[w.i, s, 1, w.p - s * PITCH], [w.i, s + 1, -1, (s + 1) * PITCH - w.p]]; }
  let i = 0; while (i < 40 && ave(i + 1).x <= w.p) i++; const o = []; if (w.p >= ave(0).x) o.push([i, w.i, 1, w.p - ave(i).x]); o.push([w.p < ave(0).x ? 0 : i + 1, w.i, -1, ave(w.p < ave(0).x ? 0 : i + 1).x - w.p]); return o.filter(e => i !== 9 || isBridge(w.i) || (e[0] === 9 ? w.p < RIVER0 : w.p > RIVER1));
}
export function route(from, to, hx = 0, hz = 0) {
  const A = where(from.x, from.z), B = where(to.x, to.z), h = A.ax ? hx : hz; const pt = (w) => w.ax ? { x: w.p, z: street(w.i).z } : { x: ave(w.i).x, z: w.p };
  const direct = A.ax === B.ax && A.i === B.i ? Math.sign(B.p - A.p) : 0; if (direct && Math.abs(B.p - A.p) < 400 && legal(A.ax ? street(A.i) : ave(A.i), direct) && h * direct > -.3) return fin([pt(A), pt(B)]);
  const goal = new Map(), rB = B.ax ? street(B.i) : ave(B.i); for (const [i, s, d, l] of ends(B)) goal.set(key(i, s), l * (legal(rB, d) ? 1 : 5));
  const heap = [], best = new Map(), prev = new Map(), push = (c, i, s, p) => { const k = key(i, s); if (c >= (best.get(k) ?? 1e9)) return; best.set(k, c); prev.set(k, p); let n = heap.length; heap.push([c, i, s]); while (n) { const q = n - 1 >> 1; if (heap[q][0] <= heap[n][0]) break; [heap[q], heap[n]] = [heap[n], heap[q]]; n = q; } }, pop = () => { const t = heap[0], e = heap.pop(); if (heap.length) { heap[0] = e; let n = 0; for (;;) { let m = 2 * n + 1; if (m >= heap.length) break; if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++; if (heap[n][0] <= heap[m][0]) break; [heap[n], heap[m]] = [heap[m], heap[n]]; n = m; } } return t; };
  const rA = A.ax ? street(A.i) : ave(A.i); for (const [i, s, d, l] of ends(A)) push(l * (legal(rA, -d) ? 1 : 5) + (-d * h < -.3 ? 420 : 0), i, s, 0);
  let end = 0, bc = 1e9, guard = 0; while (heap.length && guard++ < 6000) { const [c, i, s] = pop(), k = key(i, s); if (c > best.get(k)) continue; if (c >= bc) break; if (goal.has(k) && c + goal.get(k) < bc) { bc = c + goal.get(k); end = k; }
    for (const d of [1, -1]) { push(c + PITCH * (legal(ave(i), d) ? 1 : 5) + 4, i, s + d, k); const j = i + d; if (j < 0 || ((i === 9 && j === 10 || i === 10 && j === 9) && !isBridge(s))) continue; push(c + Math.abs(ave(j).x - ave(i).x) * (legal(street(s), d) ? 1 : 5) + 9, j, s, k); } }
  if (!end) return fin([pt(A), pt(B)]); const P = [pt(B)]; for (let k = end; k; k = prev.get(k)) P.push({ x: ave(Math.floor(k / 100000) - 1).x, z: (k % 100000 - 50000) * PITCH }); P.push(pt(A)); return fin(P.reverse());
}
function fin(P) { const o = [P[0]]; for (let n = 1; n < P.length; n++) { const a = o[o.length - 1], b = P[n], c = P[n + 1]; if (Math.hypot(b.x - a.x, b.z - a.z) < .5 && c) continue; if (c && ((Math.abs(a.x - b.x) < .5 && Math.abs(b.x - c.x) < .5) || (Math.abs(a.z - b.z) < .5 && Math.abs(b.z - c.z) < .5)) && (b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z) >= 0) continue; o.push(b); } let len = 0; for (let n = 1; n < o.length; n++) len += Math.hypot(o[n].x - o[n - 1].x, o[n].z - o[n - 1].z); return { pts: o, len }; }
/** next manoeuvre: { d: metres, t: -1 left | 1 right | 2 u-turn | 0 arrive, n: road name } */
export function instruction(R, pos, fwd) {
  const P = R.pts; if (P.length < 2) return { d: 0, t: 0, n: '' }; const a = P[0], b = P[1], dx = Math.sign(b.x - a.x) * (Math.abs(b.x - a.x) > .5), dz = Math.sign(b.z - a.z) * (Math.abs(b.z - a.z) > .5), d = Math.hypot(b.x - pos.x, b.z - pos.z); if (dx * fwd.x + dz * fwd.z < -.5 && d > 14) return { d: 0, t: 2, n: '' }; if (P.length < 3) return { d, t: 0, n: '' }; const c = P[2], ex = c.x - b.x, ez = c.z - b.z, cr = dx * ez - dz * ex; return { d, t: cr > 0 ? 1 : -1, n: Math.abs(ex) > Math.abs(ez) ? street(nearStreet(b.z)).n : ave(nearAve(b.x)).n };
}
export function drawMap(g, size, pos, yaw, R, marks, k) {
  const c = size / 2, sc = c / 250, px = pos.x, pz = pos.z; g.save(); g.clearRect(0, 0, size, size); g.beginPath(); g.arc(c, c, c - 1, 0, 7); g.clip(); g.fillStyle = 'rgba(6,6,7,.66)'; g.fillRect(0, 0, size, size); g.translate(c, c * 1.28); g.rotate(yaw); g.scale(sc, sc); g.translate(-px, -pz); g.lineCap = 'butt';
  const W = 360; g.fillStyle = 'rgba(120,130,140,.16)'; g.fillRect(RIVER0, pz - W, RIVER1 - RIVER0, W * 2); g.fillRect(HUDSON - 600, pz - W, 590, W * 2); g.strokeStyle = 'rgba(255,255,255,.20)';
  for (let i = 0; i < 40; i++) { const a = ave(i); if (Math.abs(a.x - px) > W) { if (a.x > px + W && i > 9) break; continue; } g.lineWidth = a.hw * 1.5; g.beginPath(); g.moveTo(a.x, pz - W); g.lineTo(a.x, pz + W); g.stroke(); }
  for (let s = nearStreet(pz - W); s <= nearStreet(pz + W); s++) { const t = street(s); g.lineWidth = t.hw * 1.5; g.beginPath(); const x0 = Math.max(ave(0).x, px - W), x1 = px + W; if (t.bridge || x1 < RIVER0 || x0 > RIVER1) { g.moveTo(x0, t.z); g.lineTo(x1, t.z); } else { g.moveTo(x0, t.z); g.lineTo(Math.max(x0, RIVER0), t.z); g.moveTo(RIVER1, t.z); g.lineTo(Math.max(x1, RIVER1), t.z); } g.stroke(); }
  if (R && R.pts.length > 1) { g.strokeStyle = '#ff2a1c'; g.lineWidth = 10 / sc / 2.4; g.lineJoin = 'round'; g.beginPath(); R.pts.forEach((p, n) => n ? g.lineTo(p.x, p.z) : g.moveTo(px, pz)); g.stroke(); }
  for (const m of marks) { let dx = m.x - px, dz = m.z - pz; const d = Math.hypot(dx, dz), q = 205 * (1 - 0); if (d > q) { dx *= q / d; dz *= q / d; } g.fillStyle = m.c || '#ff2a1c'; g.beginPath(); g.arc(px + dx, pz + dz, 7 / sc / 1.3 * k, 0, 7); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 / sc; g.stroke(); }
  g.translate(px, pz); g.rotate(-yaw); g.scale(1 / sc, 1 / sc); g.fillStyle = '#fff'; const q = size / 220; g.beginPath(); g.moveTo(0, -11 * q); g.lineTo(8 * q, 9 * q); g.lineTo(0, 5 * q); g.lineTo(-8 * q, 9 * q); g.fill(); g.restore();
}

// Title screen: the name of the game as a red neon sky sign on a steel gantry over the street,
// lit letter by letter and reflected in the wet asphalt.
import * as THREE from 'three';
import { patch } from './gfx.js';

const TEXT = 'STEAM & CHROME', CAP = 1.75, BASE = 3.75, BACK = 8.5, PX = 150; // cap height, letter foot, distance behind the cab (m), texels per metre

export class Marquee {
  constructor(scene) {
    const G = this.g = new THREE.Group(), c = document.createElement('canvas'), g = c.getContext('2d'), fs = CAP * PX / .7, font = `700 ${fs}px "Barlow Condensed"`, gap = .05 * fs, pad = 26; G.visible = false; scene.add(G);
    g.font = font; const L = []; let x = pad; for (const ch of TEXT) { const w = g.measureText(ch).width * (ch === ' ' ? .8 : 1); if (ch !== ' ') L.push({ ch, x, w }); x += w + gap; } const W = c.width = Math.ceil(x - gap + pad), H = c.height = Math.ceil(CAP * PX + pad * 2);
    g.font = font; g.lineJoin = 'round'; g.textBaseline = 'alphabetic'; const y = H - pad;
    // sheet-metal letter, tube along its edge, hot core
    for (const l of L) { g.lineWidth = 34; g.strokeStyle = '#0d0202'; g.strokeText(l.ch, l.x, y); g.fillStyle = '#120202'; g.fillText(l.ch, l.x, y); g.lineWidth = 15; g.strokeStyle = '#a80a06'; g.strokeText(l.ch, l.x, y); g.lineWidth = 7; g.strokeStyle = '#ff5a48'; g.strokeText(l.ch, l.x, y); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; this.w = W / PX;
    this.L = L.map((l, i) => { const a = l.x - gap / 2 - (i ? 0 : pad), b = l.x + l.w + gap / 2 + (i === L.length - 1 ? pad : 0), q = new THREE.PlaneGeometry((b - a) / PX, H / PX), uv = q.attributes.uv; for (let k = 0; k < 4; k++) uv.setX(k, (uv.getX(k) ? b : a) / W); const m = patch(new THREE.MeshBasicMaterial({ map: t, alphaTest: .5, side: THREE.DoubleSide }), { key: 'neon', nofog: true }), o = new THREE.Mesh(q, m); o.position.set(((a + b) / 2 - W / 2) / PX, BASE + CAP / 2, .14); G.add(o); return { m, at: .25 + ((i * 7) % 12) * .09, on: 0 }; });
    // gantry: two chords, bracing behind the letters, legs
    const B = [], bar = (x0, y0, x1, y1, r, z = 0) => B.push([x0, y0, x1, y1, r, z]), h = this.w / 2 + .5, y0 = BASE - .22, y1 = BASE + CAP + .22; for (const z of [0, -.5]) { bar(-h, y0, h, y0, .07, z); bar(-h, y1, h, y1, .05, z); } const n = 12; for (let i = 0; i <= n; i++) { const a = -h + 2 * h * i / n; bar(a, y0, a, y1, .035); if (i < n) { const b = a + 2 * h / n; bar(a, i & 1 ? y0 : y1, b, i & 1 ? y1 : y0, .025, -.5); } } for (const s of [-1, 1]) for (const z of [0, -.5]) bar(s * h, 0, s * h, y1, .09, z);
    const steel = patch(new THREE.MeshStandardMaterial({ color: 0x0c0c0d, roughness: .45, metalness: .5 }), { key: 'steel' }), I = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), steel, B.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1); B.forEach(([a, b, d, e, r, z], i) => I.setMatrixAt(i, M.compose(new THREE.Vector3((a + d) / 2, (b + e) / 2, z), Q.setFromAxisAngle(Z, Math.atan2(e - b, d - a)), new THREE.Vector3(Math.hypot(d - a, e - b) + r, r, r)))); I.frustumCulled = false; I.castShadow = true; G.add(I);
  }
  show(x, z, yaw) { this.cab = [x, z, yaw]; const fx = -Math.sin(yaw), fz = -Math.cos(yaw); this.g.position.set(x - fx * BACK, 0, z - fz * BACK); this.g.rotation.y = yaw + Math.PI; this.g.visible = true; this.t = 0; }
  hide() { this.g.visible = false; }
  update(dt) { if (!this.g.visible) return; this.t += dt; const t = this.t; let s = 0; this.L.forEach((l, i) => { const a = t - l.at; let v = a < 0 ? 0 : a < .5 ? (Math.sin(a * 90 + i) > .1 ? .8 : .06) : 1; if (i === 7 && t > 6 && t % 11 < .5) v = Math.sin(t * 70) > -.2 ? .95 : .25; l.m.color.setScalar(.10 + v * 3.4); s += v; }); this.lum = s / this.L.length; }
  lights(grid) { if (!this.g.visible) return; const p = this.g.position, c = Math.cos(this.g.rotation.y), k = this.lum; for (const q of [-.34, 0, .34]) grid.add(p.x + c * q * this.w, BASE, p.z + 1.2, 16, 26 * k, 1.3 * k, .8 * k);
    const [x, z, a] = this.cab, fx = -Math.sin(a), fz = -Math.cos(a); for (const s of [-1, 1]) { const d = new THREE.Vector3(fz * s * 4.2 - fx * 6, -2.6, -fx * s * 4.2 - fz * 6).normalize(); grid.add(x + fx * 7.5 - fz * s * 4.2, 3.4, z + fz * 7.5 + fx * s * 4.2, 15, 60, 53, 42, d.x, d.y, d.z, .93, .985); } } // neon glow, then two work lights on the cab
 
}

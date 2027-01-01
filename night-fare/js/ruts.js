// Tyre tracks in the water film: a top-down map around the camera into which every wheel near the player
// presses its path. It follows the camera in whole texels and closes again as the rain refills it.
import * as THREE from 'three';
export const RUT = { uRt: { value: null }, uRo: { value: new THREE.Vector3(0, 0, 1) } };
const SIZE = 84, LIFE = 9, CAP = 700;
export class Ruts {
  constructor(r, n) {
    this.r = r; this.n = n; this.q = []; this.age = 0; this.last = new WeakMap(); this.c = [0, 0];
    this.t = [0, 1].map(() => new THREE.WebGLRenderTarget(n, n, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }));
    const S = (o, f, v) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, vertexShader: v, fragmentShader: 'precision highp float; out vec4 f; ' + f, ...o });
    this.copy = S({ uniforms: { m: { value: null }, s: { value: new THREE.Vector2() }, k: { value: 0 } } }, 'in vec2 u; uniform sampler2D m; uniform vec2 s; uniform float k; void main(){ vec2 p=u+s; f=vec4(p.x<0.||p.y<0.||p.x>1.||p.y>1.?0.:max(0.,texture(m,p).r-k)); }', 'in vec3 position; out vec2 u; void main(){ u=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }');
    this.pen = S({ uniforms: { o: RUT.uRo }, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide }, 'in float e; void main(){ f=vec4(smoothstep(1.,.62,abs(e))); }', 'in vec3 position; uniform vec3 o; out float e; void main(){ e=position.z; gl_Position=vec4((position.xy-o.xy)/o.z*2.,0.,1.); }');
    const g = this.g = new THREE.BufferGeometry(); this.p = new THREE.BufferAttribute(new Float32Array(CAP * 12), 3); this.p.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', this.p); const I = new Uint16Array(CAP * 6); for (let i = 0; i < CAP; i++) I.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6); g.setIndex(new THREE.BufferAttribute(I, 1));
    const mk = (g, m) => { const s = new THREE.Scene(), o = new THREE.Mesh(g, m); o.frustumCulled = false; s.add(o); return s; }; this.s0 = mk(new THREE.PlaneGeometry(2, 2), this.copy); this.s1 = mk(g, this.pen); this.cam = new THREE.Camera(); RUT.uRt.value = this.t[0].texture;
  }
  clear() { this.q.length = 0; this.age = 1e3; this.last = new WeakMap(); }
  /** one wheel, or one side of a car, at its present place */
  put(key, x, z, w) { const l = this.last.get(key); if (!l) { this.last.set(key, [x, z]); return; } const dx = x - l[0], dz = z - l[1], d = Math.hypot(dx, dz); if (d < .06) return; if (d < 4 && this.q.length < CAP) { const e = .03 / d; this.q.push([l[0] - dx * e, l[1] - dz * e, x + dx * e, z + dz * e, dz / d * w, -dx / d * w]); } l[0] = x; l[1] = z; }
  track(dt, pl, traf) {
    this.age += dt; for (const w of pl.w) if (w.hit && w.cx !== undefined) this.put(w, w.cx, w.cz, .115); else this.last.delete(w);
    for (const c of traf.near) { if (c.d2 > 1500) break; c.rl = c.rl || {}; c.rr = c.rr || {}; const s = Math.sin(c.yaw), k = Math.cos(c.yaw), b = 1.35, h = .78; this.put(c.rl, c.x + s * b - k * h, c.z + k * b + s * h, .11); this.put(c.rr, c.x + s * b + k * h, c.z + k * b - s * h, .11); }
  }
  flush(cam) {
    const px = SIZE / this.n, x = Math.round(cam.x / px) * px, z = Math.round(cam.z / px) * px, r = this.r, o = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false;
    this.copy.uniforms.m.value = this.t[0].texture; this.copy.uniforms.s.value.set((x - this.c[0]) / SIZE, (z - this.c[1]) / SIZE); this.copy.uniforms.k.value = this.age / LIFE; this.age = 0; this.c = [x, z]; RUT.uRo.value.set(x, z, SIZE);
    r.setRenderTarget(this.t[1]); r.render(this.s0, this.cam); const n = this.q.length; if (n) { const a = this.p.array; this.q.forEach((q, i) => a.set([q[0] + q[4], q[1] + q[5], 1, q[0] - q[4], q[1] - q[5], -1, q[2] + q[4], q[3] + q[5], 1, q[2] - q[4], q[3] - q[5], -1], i * 12)); this.p.needsUpdate = true; this.g.setDrawRange(0, n * 6); r.render(this.s1, this.cam); this.q.length = 0; }
    this.t.reverse(); RUT.uRt.value = this.t[0].texture; r.setRenderTarget(o); r.autoClear = ac;
  }
}

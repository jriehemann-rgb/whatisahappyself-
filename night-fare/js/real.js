// Scanned material and model library: photo textures (Poly Haven, CC0), pedestrians (Microsoft
// Rocketbox, MIT) and the traffic sedan, all preprocessed into compact binaries in assets/real.
import * as THREE from 'three';
import { fsMaterial, fsRender } from './gfx.js';
import { simplify, counts, front } from './lod.js';

const DIR = './assets/real/', TL = new THREE.TextureLoader();
/** layer order of the photo arrays; mean linear colour is used to regrade a photo to any target tint */
export const PH = { ASPHALT: 0, CONCRETE: 1, BRICK: 2, BRICK_MIX: 3, ASHLAR: 4, CAST: 5, SHUTTER: 6, RUST: 7, PLASTER: 8, CRACKED: 9, LEATHER: 10 };
export const MEAN = [[.2419, .2258, .2135], [.1467, .1251, .0966], [.2486, .1551, .0942], [.2481, .1817, .127], [.446, .3455, .2426], [.2708, .241, .1624], [.2187, .2325, .2434], [.1623, .0423, .0214], [.2764, .2253, .1537], [.1031, .1014, .0888], [.2239, .0741, .007]];
/** facade style -> photo layer, tiles per 4 bays (x, y), relief strength */
export const FPH = [[2, 7, 9, .9], [2, 8, 9, .8], [5, 4, 5, .5], [5, 3, 5, .5], [5, 2, 5, 0], [5, 2, 5, 0], [2, 9, 8, .6], [5, 5, 5, .8], [8, 5, 8, .25], [5, 2, 5, 0], [3, 9, 9, 1], [8, 6, 8, .5]];
export const PHOTO = /* glsl */`
uniform highp sampler2DArray uPA,uPB;
vec3 phA(vec2 p,float l,vec2 dx,vec2 dy){ vec3 c=textureGrad(uPA,vec3(p,l),dx,dy).rgb; return pow(c,vec3(2.2)); }
vec3 phB(vec2 p,float l,vec2 dx,vec2 dy){ vec3 c=textureGrad(uPB,vec3(p,l),dx,dy).rgb; c.xy=c.xy*2.-1.; return c; }
`;
const img = (n, srgb) => TL.loadAsync(DIR + n).then(t => { t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; });
const bin = async n => { const [j, b] = await Promise.all([fetch(DIR + n + '.json'), fetch(DIR + n + '.bin')]); if (!j.ok || !b.ok) throw new Error(n); return [await j.json(), await b.arrayBuffer()]; };

/** half panoramas of real shops (6) and lobbies (2), stored behind the surface layers */
export const ROOM0 = MEAN.length, ROOMS = 8;
async function photos(r, size) {
  const mk = n => new THREE.WebGLArrayRenderTarget(size, size, n, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }), A = mk(ROOM0 + ROOMS), B = mk(ROOM0);
  const m = fsMaterial('uniform sampler2D t; void main(){ O=vec4(texture(t,uv).rgb,1.); }', { t: { value: null } }), [a, b] = await Promise.all([[ROOM0 + ROOMS, 'a'], [ROOM0, 'b']].map(([n, c]) => Promise.all(Array.from({ length: n }, (_, i) => img(`m${i}${c}.jpg`)))));
  for (const [T, l] of [[A, a], [B, b]]) l.forEach((t, k) => { T.texture.generateMipmaps = k === l.length - 1; m.uniforms.t.value = t; fsRender(r, m, T, k); t.dispose(); }); m.dispose(); r.setRenderTarget(null); return { uPA: { value: A.texture }, uPB: { value: B.texture } };
}
export async function loadReal(r, size) {
  const [dba, dbb, dha, dhb, dhair, driver, ph, people, sedan, props, body, head, hair, pa, pb] = await Promise.all([img('driver_bodya.jpg', 1), img('driver_bodyb.jpg'), img('driver_heada.jpg', 1), img('driver_headb.jpg'), img('driver_hair.webp', 1), bin('driver'), photos(r, size), bin('people'), bin('sedan'), bin('props'), img('people_body.jpg', 1), img('people_head.jpg', 1), img('people_hair.webp', 1), img('props_a.jpg', 1), img('props_b.jpg')]);
  return { dba, dbb, dha, dhb, dhair, driver, ph, people, sedan, props, body, head, hair, pa, pb };
}

/** street litter and fittings: trash bags, cartons, hydrants, window air conditioners */
export class Dress {
  constructor(scene, city, R, patch) {
    const [meta, b] = R.props; this.city = city; this.m = meta.map((p, k) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b, p.p, p.nv * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(b, p.nn, p.nv * 4), 4, true)); const u = new Float32Array(b, p.u, p.nv * 2).slice(); for (let i = 0; i < p.nv; i++) { u[i * 2] = (k % 2 + u[i * 2]) / 2; u[i * 2 + 1] = 1 - ((k >> 1) + u[i * 2 + 1]) / 2; } g.setAttribute('uv', new THREE.BufferAttribute(u, 2)); g.setIndex(new THREE.BufferAttribute(new Uint16Array(b, p.i, p.ni), 1));
      const m = new THREE.InstancedMesh(g, this.mat || (this.mat = patch(new THREE.MeshStandardMaterial({ map: R.pa, roughness: 1, metalness: 0, side: THREE.DoubleSide }), { key: 'dress', dyn: true, uniforms: { uPr: { value: R.pb } }, fpars: 'uniform sampler2D uPr; vec3 pn;', map: 'pn=texture2D(uPr,vMapUv).xyz;', rough: 'roughnessFactor=mix(pn.z,pn.z*.45,uWet*.8);', normal: '{ vec3 e1=dFdx(vWPos),e2=dFdy(vWPos); vec2 d1=dFdx(vMapUv),d2=dFdy(vMapUv); vec3 N0=normalize((vec4(normal,0.)*viewMatrix).xyz); vec3 a=cross(e2,N0),b=cross(N0,e1); vec3 T=a*d1.x+b*d2.x,Bt=a*d1.y+b*d2.y; float k=inversesqrt(max(max(dot(T,T),dot(Bt,Bt)),1e-20)); vec2 q=pn.xy*2.-1.; normal=normalize((viewMatrix*vec4(normalize(T*k*q.x+Bt*k*q.y+N0*sqrt(max(.1,1.-dot(q,q)))),0.)).xyz); }' })), 420); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.count = 0; m.all = m.near = m.f = 0; scene.add(m); const g2 = simplify(g, k > 1 ? .09 : .13), f = new THREE.InstancedMesh(g2, this.mat, 420); f.castShadow = false; f.receiveShadow = true; f.frustumCulled = false; f.count = f.all = f.f = 0; scene.add(f); m.far = f; m.zs = 15; f.zs = 30; counts(m, w => w === 2 ? 0 : m.f, far => far ? 0 : m.near); counts(f, w => w === 0 ? f.f : 0, () => 0); return m; }); }
  /** only what the next picture can show is sent to be drawn; the far ones appear on the main picture alone */
  cull(sees, main) { for (const m of this.m) { m.f = front(m, m.near, [], sees, 1.8, .5); if (main) m.far.f = front(m.far, m.far.all, [], sees, 1.8, .5); } }
  /** refill when the set of near cells changed */
  update(x, z) { if (this.cells === this.city.nearCells && Math.hypot(x - this.x, z - this.z) < 12) return; this.cells = this.city.nearCells; this.x = x; this.z = z; const L = [[], [], [], []]; for (const c of this.cells || []) for (const d of c.C.dress) { const q = (d[1] - x) ** 2 + (d[3] - z) ** 2; if (q < 130 * 130) L[d[0]].push([q, d]); }
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), E = new THREE.Euler(); L.forEach((l, k) => { const m = this.m[k]; l.sort((a, b) => a[0] - b[0]); const near = l.findIndex(e => e[0] > 900), nn = Math.min(420, near < 0 ? l.length : near), tot = Math.min(l.length, nn + 420); m.near = m.f = nn; m.far.all = m.far.f = tot - nn; for (let i = 0; i < tot; i++) { const [, px, py, pz, yaw, s, tilt = 0] = l[i][1]; (i < nn ? m : m.far).setMatrixAt(i < nn ? i : i - nn, M.compose(P.set(px, py, pz), Q.setFromEuler(E.set(tilt, yaw, 0, 'YXZ')), S.setScalar(s))); } m.instanceMatrix.needsUpdate = m.far.instanceMatrix.needsUpdate = true; }); }
}

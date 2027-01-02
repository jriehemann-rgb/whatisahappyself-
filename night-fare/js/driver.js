// The cab driver: a scanned man with a full skeleton (Microsoft Rocketbox, MIT). Both arms are solved
// every frame so that the hands hold the steering wheel, ride round with it and change grip when it
// turns further than an arm can follow.
import * as THREE from 'three';
import { patch } from './gfx.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion, M4 = THREE.Matrix4, v = (x = 0, y = 0, z = 0) => new V3(x, y, z), lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;
/** tangent-space normal and gloss from one photo texture, tangents from screen derivatives */
const RELIEF = k => `{ vec3 e1=dFdx(vWPos),e2=dFdy(vWPos); vec2 d1=dFdx(vMapUv),d2=dFdy(vMapUv); vec3 N0=normalize((vec4(normal,0.)*viewMatrix).xyz); vec3 a=cross(e2,N0),b=cross(N0,e1); vec3 T=a*d1.x+b*d2.x,Bt=a*d1.y+b*d2.y; float k=inversesqrt(max(max(dot(T,T),dot(Bt,Bt)),1e-20))*sign(dot(cross(e1,e2),N0)); vec2 q=(pn.xy*2.-1.)*${k}; normal=normalize((viewMatrix*vec4(normalize(T*k*q.x+Bt*k*q.y+N0),0.)).xyz); }`;
const basis = (d, t, n) => new Q4().setFromRotationMatrix(new M4().makeBasis(d, t, n));
const ROOT = [-.414, -.395, .205]; // places the seated figure so that its eyes sit at the cockpit camera

// the grip at ten to two: wrist below the knuckles (LEAN), back of the hand towards the driver (ROLL), heel of the hand clear of the rim (HEEL), elbows hanging (ELBOW), thumb along the rim
const LEAN = .88, ROLL = .40, HEEL = .28, ELBOW = .12, FOLLOW = .45, PALM = .024, THUMB = [[.50, .35, .77], [.80, .60, .05], [.84, .52, -.15]], SHORT = .86, TIP = [.085, .024, .115, .014, .014];
export class Driver {
  constructor(body, wheel, R) {
    let [J, b] = R.driver; const A = (T, o, s, n) => new THREE.BufferAttribute(new T(b, o, J.nv * s), s, n); this.wheel = wheel; this.root = new THREE.Group(); this.root.position.set(...ROOT); body.add(this.root);
    // the scan rests his hands on his thighs with bent wrists; straighten them in the model, so that gripping the wheel never folds the skin
    const fix = {}; J = { ...J, bones: J.bones.map(j => ({ ...j })) }; for (const s of ['L', 'R']) {
      const ix = n => J.bones.findIndex(j => j.n === s + '_' + n), at = i => new V3(...J.bones[i].b), wq = i => { const c = J.bones[i].b; return new Q4(c[3], c[4], c[5], c[6]); }, h = ix('Hand'), f = ix('Forearm'), H = at(h), d = at(ix('Finger2')).add(at(ix('Finger3'))).multiplyScalar(.5).sub(H).normalize(), turn = new Q4().setFromUnitVectors(d, H.clone().sub(at(f)).normalize());
      J.bones[h].q = wq(f).invert().multiply(turn).multiply(wq(h)).toArray(); const own = i => { for (; i >= 0; i = J.bones[i].par) if (i === h) return true; return false; };
      J.bones.forEach((j, i) => { if (!own(i)) return; const P = at(i).sub(H).applyQuaternion(turn).add(H), q = turn.clone().multiply(wq(i)); j.b = [...P.toArray(), ...q.toArray()]; }); fix[s] = { H, turn };
    }
    const bones = J.bones.map(j => { const q = new THREE.Bone(); q.position.fromArray(j.p); q.quaternion.fromArray(j.q); return q; }), inv = J.bones.map(j => new M4().compose(new V3(...j.b), new Q4(j.b[3], j.b[4], j.b[5], j.b[6]), v(1, 1, 1)).invert()); this.b = {}; J.bones.forEach((j, i) => { this.b[j.n] = bones[i]; (j.par < 0 ? this.root : bones[j.par]).add(bones[i]); });
    const sk = new THREE.Skeleton(bones, inv), hand = { L: new Set(), R: new Set() }; let I = new THREE.BufferAttribute(new Uint16Array(b, J.i, J.c[0] + J.c[1] + J.c[2]), 1); const at = { position: A(Float32Array, J.p, 3), normal: A(Int8Array, J.n, 4, true), uv: A(Float32Array, J.u, 2), skinIndex: A(Uint8Array, J.j, 4), skinWeight: A(Float32Array, J.w, 4) };
    // sleeves pulled back from the wrists
    { const P = at.position, K = at.skinIndex, G = at.skinWeight, p = v(), D = .055, NV = at.normal, spin = (i, s) => { const { H, turn } = fix[s]; p.fromBufferAttribute(P, i).sub(H).applyQuaternion(turn).add(H); P.setXYZ(i, p.x, p.y, p.z); p.fromBufferAttribute(NV, i).applyQuaternion(turn); NV.setXYZ(i, p.x, p.y, p.z); }; for (const s of ['L', 'R']) { const f = J.bones.findIndex(j => j.n === s + '_Forearm'), F = new V3(...J.bones[f].b), H = new V3(...J.bones.find(j => j.n === s + '_Hand').b), d = H.clone().sub(F).normalize();
      for (let i = 0; i < J.nv; i++) { p.fromBufferAttribute(P, i).sub(H); const t = p.dot(d); if (t < -.26 || t > .05 || p.addScaledVector(d, -t).length() > .12) continue; if (t > -.03) hand[s].add(i); const w = clamp((t + .26) / .2, 0, 1), m = -D * w * w * (3 - 2 * w);
        P.setXYZ(i, P.getX(i) + d.x * m, P.getY(i) + d.y * m, P.getZ(i) + d.z * m); if (t > -.1) { K.setXYZW(i, f, 0, 0, 0); G.setXYZW(i, 1, 0, 0, 0); } }
      for (let i = 0; i < J.nv; i++) { let w = 0; for (let k = 0; k < 4; k++) if (J.bones[K.getComponent(i, k)].n.startsWith(s + '_Hand') || J.bones[K.getComponent(i, k)].n.startsWith(s + '_Finger')) w += G.getComponent(i, k); if (w > .05) hand[s].add(i); if (w > .5) spin(i, s); } } }
    // the right hand is the left one in the mirror, so that both look the same
    { const old = I.array, any = (S, k) => S.has(old[k]) || S.has(old[k + 1]) || S.has(old[k + 2]), part = {}; for (const q of ['L', 'R']) { part[q] = new Set(); for (let k = 0; k < J.c[0]; k += 3) if (any(hand[q], k)) part[q].add(k); for (const k of part[q]) for (let c = 0; c < 3; c++) hand[q].add(old[k + c]); }
      const L = [...hand.L], to = new Map(L.map((q, k) => [q, J.nv + k])), A2 = [], swap = J.bones.map((j, i) => j.n.startsWith('L_') ? J.bones.findIndex(q => q.n === 'R_' + j.n.slice(2)) : i);
      for (const k in at) { const a = at[k], n = a.itemSize, o = new a.array.constructor((J.nv + L.length) * n); o.set(a.array); L.forEach((q, i) => { const e = (J.nv + i) * n; for (let c = 0; c < n; c++) { const x = a.array[q * n + c]; o[e + c] = k === 'skinIndex' ? swap[x] : c === 0 && (k === 'position' || k === 'normal') ? -x : x; } }); at[k] = new THREE.BufferAttribute(o, n, a.normalized); }
      for (let k = 0; k < J.c[0]; k += 3) { if (!part.R.has(k)) A2.push(old[k], old[k + 1], old[k + 2]); if (part.L.has(k)) A2.push(to.get(old[k]), to.get(old[k + 2]), to.get(old[k + 1])); }
      I = new THREE.BufferAttribute(new Uint16Array([...A2, ...old.subarray(J.c[0])]), 1); J.c = [A2.length, J.c[1], J.c[2]]; }
    this.near = { value: 0 }; const mat = (map, rel, k, x = {}) => patch(new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, side: THREE.DoubleSide, ...x }), { key: 'driver' + k, uniforms: { uRel: { value: rel }, uNear: this.near }, fpars: 'uniform sampler2D uRel; uniform float uNear; vec3 pn; float skin;',
      map: 'if(distance(vWPos,cameraPosition)<uNear)discard; pn=texture2D(uRel,vMapUv).xyz; { vec3 c=diffuseColor.rgb; skin=' + (k ? '1.' : 'smoothstep(.05,.14,c.r-c.b)*smoothstep(.16,.3,c.r)') + '; }', rough: 'roughnessFactor=mix(.93,.50-.25*pn.z,skin);', normal: RELIEF('mix(1.,1.25,skin)'),
      emis: 'totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.,.32,.18)*skin*uBounce*.6;' }); // light bleeding through skin
    const hair = patch(new THREE.MeshStandardMaterial({ map: R.dhair, alphaTest: .35, roughness: .6, side: THREE.DoubleSide }), { key: 'driverhair', uniforms: { uNear: this.near }, fpars: 'uniform float uNear;', map: 'if(distance(vWPos,cameraPosition)<uNear)discard;' });
    { const a = I.array, o = J.c[0] + J.c[1], P = at.position, e = J.bones.find(q => q.n === 'LEye'), ex = e.b; let n = o; for (let i = o; i < a.length; i += 3) if (Math.abs(P.getY(a[i]) - ex[1]) < .035 && P.getZ(a[i]) < ex[2] + .03) { a[n++] = a[i]; a[n++] = a[i + 1]; a[n++] = a[i + 2]; } J.c[2] = n - o; }
    let s = 0; this.parts = [[mat(R.dba, R.dbb, 0), J.c[0]], [mat(R.dha, R.dhb, 1), J.c[1]], [hair, J.c[2]]].map(([m, n]) => { const g = new THREE.BufferGeometry(); for (const k in at) g.setAttribute(k, at[k]); g.setIndex(I); g.setDrawRange(s, n); s += n; const o = new THREE.SkinnedMesh(g, m); o.bind(sk, new M4()); o.frustumCulled = false; o.castShadow = o.receiveShadow = true; o.layers.set(1); o.layers.enable(2); this.root.add(o); return o; });
    body.updateWorldMatrix(true, true); this.toRoot = new M4().copy(this.root.matrixWorld).invert(); this.hq = this.b.Head.quaternion.clone(); this.legs(J); this.t = 0; this.arms = ['L', 'R'].map(s => this.rig(s));
  }
  wp(n) { return v().setFromMatrixPosition(this.b[n].matrixWorld).applyMatrix4(this.toRoot); }
  wq(n) { const q = new Q4(); new M4().multiplyMatrices(this.toRoot, this.b[n].matrixWorld).decompose(v(), q, v()); return q; }
  rig(s) {
    const n = k => s + '_' + k, W = this.wp(n('Hand')), K = [1, 2, 3, 4].map(i => this.wp(n('Finger' + i))), d = K[1].clone().sub(W).normalize(), t = K[0].clone().sub(K[3]); t.addScaledVector(d, -t.dot(d)).normalize(); const tip = this.wp(n('Finger22')).sub(K[1]), nn = v().crossVectors(d, t); if (nn.dot(tip) < 0) nn.negate(); const det = Math.sign(v().crossVectors(d, t).dot(nn));
    const a = { s: s === 'L' ? -1 : 1, up: this.b[n('UpperArm')], fo: this.b[n('Forearm')], ha: this.b[n('Hand')], S: this.wp(n('UpperArm')), cp: this.wp(n('Clavicle')), pq: this.wq(n('Clavicle')), uq: this.wq(n('UpperArm')), fq: this.wq(n('Forearm')), hq: this.wq(n('Hand')), det, home: s === 'L' ? 2.60 : .54, mv: 1, lift: 0, fingers: [] };
    const E = this.wp(n('Forearm')); a.l1 = E.distanceTo(a.S); a.l2 = W.distanceTo(E); a.ud = E.clone().sub(a.S).normalize(); a.fd = W.clone().sub(E).normalize(); a.iF = basis(d, t, det > 0 ? nn : nn.clone().negate()).invert(); const hi = a.hq.clone().invert();
    a.grip = K[1].clone().lerp(K[2], .5).sub(W).addScaledVector(nn, PALM).addScaledVector(d, -.004).applyQuaternion(hi); // centre of the closed fist, in hand space
    // finger poses: closed round the rim and relaxed open
    const dir = (A, B, C) => v().addScaledVector(d, A).addScaledVector(t, B).addScaledVector(nn, C).normalize(), curl = (q, g, sp) => { const c = q * Math.PI / 180; return dir(Math.cos(c), sp + g, Math.sin(c)); };
    for (let f = 0; f < 5; f++) { let pc = a.hq.clone(), po = a.hq.clone(); const name = i => n('Finger' + f + (i ? i : '')); for (let i = 0; i < 3; i++) { const B = this.b[name(i)], r = this.wq(name(i)), ax = v(1, 0, 0).applyQuaternion(r); const sp = (2.5 - f) * .035;
        const C = f ? curl([38, 112, 158][i], 0, sp) : dir(...THUMB[i]), O = f ? curl([12, 34, 52][i], 0, sp * 1.5) : dir(...[[.60, .70, .20], [.70, .60, .30], [.72, .50, .42]][i]);
        const qc = new Q4().setFromUnitVectors(ax, C).multiply(r), qo = new Q4().setFromUnitVectors(ax, O).multiply(r); a.fingers.push([B, pc.clone().invert().multiply(qc), po.clone().invert().multiply(qo)]); pc = qc; po = qo; } }
    { const N = k => n('Finger0' + (k || '')), P = [0, 1, 2].map(k => this.wp(N(k))), C0 = dir(...THUMB[0]), r0 = this.wq(N(0)); // the thumb: first bone as posed, the other two are aimed at the rim
      a.th = { W: W.clone(), j: P[0].clone().addScaledVector(C0, P[1].distanceTo(P[0]) * SHORT), q0: new Q4().setFromUnitVectors(v(1, 0, 0).applyQuaternion(r0), C0).multiply(r0), r: [1, 2].map(k => this.wq(N(k))), C: dir(...THUMB[1]), l: P[2].distanceTo(P[1]) * SHORT, i: a.fingers.findIndex(f => f[0] === this.b[N(1)]) }; }
    for (const k of [1, 2]) this.b[n('Finger0' + k)].position.multiplyScalar(SHORT);
    a.g = a.home; return a;
  }
  /** legs solved into the footwell: left foot flat on the floor, right foot on the pedals, both inside the body */
  legs(J) {
    const bind = n => { const b = J.bones.find(j => j.n === n).b; return new Q4(b[3], b[4], b[5], b[6]); };
    for (const [s, x, y, z, pitch] of [['L', -.60, .385, -.44, .10], ['R', -.34, .405, -.47, .42]]) {
      const n = k => `${s}_${k}`, H = this.wp(n('Thigh')), K = this.wp(n('Calf')), F = this.wp(n('Foot')), l1 = K.distanceTo(H), l2 = F.distanceTo(K), T = v(x, y, z).sub(this.root.position), HT = T.clone().sub(H), L = Math.min(HT.length(), (l1 + l2) * .995); HT.normalize();
      const pole = v(s === 'L' ? -.16 : .10, 1, 0); pole.addScaledVector(HT, -pole.dot(HT)).normalize(); const c = clamp((l1 * l1 + L * L - l2 * l2) / (2 * l1 * L), -1, 1), E = H.clone().addScaledVector(HT, c * l1).addScaledVector(pole, Math.sqrt(1 - c * c) * l1), A = H.clone().addScaledVector(HT, L);
      const tq = new Q4().setFromUnitVectors(K.clone().sub(H).normalize(), E.clone().sub(H).normalize()).multiply(this.wq(n('Thigh'))), d = A.sub(E).normalize(), cq = new Q4().setFromUnitVectors(F.clone().sub(K).normalize(), d).multiply(this.wq(n('Calf'))), fq = new Q4().setFromAxisAngle(v(1, 0, 0), pitch).multiply(bind(n('Foot')));
      const P = this.b[n('Thigh')].parent, pq = new Q4(); new M4().multiplyMatrices(this.toRoot, P.matrixWorld).decompose(v(), pq, v());
      this.b[n('Thigh')].quaternion.copy(pq.invert()).multiply(tq); this.b[n('Calf')].quaternion.copy(tq.clone().invert()).multiply(cq); this.b[n('Foot')].quaternion.copy(cq.clone().invert()).multiply(fq); }
  }
  /** rot = steering wheel angle, look = where the driver turns the head */
  update(rot, dt, look) {
    this.t += dt; const W = this.wheel, C = v().setFromMatrixPosition(W.matrix), q = W.quaternion, X = v(1, 0, 0).applyQuaternion(q), Y = v(0, 1, 0).applyQuaternion(q), Z = v(0, 0, 1).applyQuaternion(q); C.sub(this.root.position);
    const busy = this.arms.some(a => a.mv < 1);
    for (const a of this.arms) { const lo = a.home - .86, hi = a.home + .86;
      if (a.mv < 1) { a.mv = Math.min(1, a.mv + dt / .24); const e = a.mv * a.mv * (3 - 2 * a.mv); a.phi = lerp(a.p0, a.p1, e); a.lift = Math.sin(Math.PI * a.mv); if (a.mv === 1) a.g = a.phi - rot; }
      else { a.phi = a.g + rot; a.lift = 0; if (a.phi < lo || a.phi > hi) { const over = a.phi > hi ? 1 : -1; if (!busy || Math.abs(a.phi - a.home) > 1.05) { a.p0 = clamp(a.phi, lo, hi); a.p1 = a.home - over * .45; a.mv = 0; a.phi = a.p0; } else { a.phi = clamp(a.phi, lo, hi); a.g = a.phi - rot; } } }
      const c = Math.cos(a.phi), s = Math.sin(a.phi), P = C.clone().addScaledVector(X, c * .205).addScaledVector(Y, s * .205), In = v().addScaledVector(X, -c).addScaledVector(Y, -s), T = v().addScaledVector(X, s * a.s * -1).addScaledVector(Y, c * a.s); // tangent, thumb side up
      P.addScaledVector(Z, a.lift * .055).addScaledVector(In, -a.lift * .03); const D0 = v().addScaledVector(Z, -Math.cos(ROLL)).addScaledVector(In, -Math.sin(ROLL)), D = D0.clone().multiplyScalar(Math.cos(LEAN)).addScaledVector(T, Math.sin(LEAN)), N0 = v().crossVectors(D0, T).multiplyScalar(-a.s * HEEL), hq = new Q4(), w = v(), E = v(), S = v(), SW = v(), fd = v(); D.add(N0).normalize();
      // the hand follows the forearm: solve the arm, turn the hand towards it, solve again
      for (let k = 0; k < 3; k++) {
        if (k) D.lerp(fd, FOLLOW).normalize(); const t = T.clone().addScaledVector(D, -T.dot(D)).normalize(); hq.copy(basis(D, t, v().crossVectors(D, t))).multiply(a.iF).multiply(a.hq);
        w.copy(P).sub(a.grip.clone().applyQuaternion(hq)); S.copy(a.S); SW.copy(w).sub(S); let L = SW.length(); const mx = (a.l1 + a.l2) * .995; if (L > mx) { S.addScaledVector(SW, (L - mx) / L); L = mx; } SW.normalize();
        const pole = v(a.s * ELBOW, -1, .15); pole.addScaledVector(SW, -pole.dot(SW)).normalize(); const ca = clamp((a.l1 * a.l1 + L * L - a.l2 * a.l2) / (2 * a.l1 * L), -1, 1); E.copy(S).addScaledVector(SW, ca * a.l1).addScaledVector(pole, Math.sqrt(1 - ca * ca) * a.l1); fd.copy(w).sub(E).normalize();
      }
      const ud = E.clone().sub(S).normalize(), uq = new Q4().setFromUnitVectors(a.ud, ud).multiply(a.uq), rel = uq.clone().multiply(a.uq.clone().invert()), fq = new Q4().setFromUnitVectors(a.fd.clone().applyQuaternion(rel), fd).multiply(rel).multiply(a.fq);
      // the twist is spread along the whole arm, so the skin at the wrist is never wrung
      const dq = hq.clone().multiply(a.hq.clone().invert()).multiply(fq.clone().multiply(a.fq.clone().invert()).invert()), tw = 2 * Math.atan2(dq.x * fd.x + dq.y * fd.y + dq.z * fd.z, dq.w), th = Math.atan2(Math.sin(tw), Math.cos(tw)); fq.premultiply(new Q4().setFromAxisAngle(fd, th * .92)); uq.premultiply(new Q4().setFromAxisAngle(ud, th * .4)); a.tw = th; a.bend = a.fd.clone().applyQuaternion(a.hq.clone().invert()).applyQuaternion(hq).angleTo(fd);
      { const h = a.th, back = a.hq.clone().multiply(hq.clone().invert()), at = (f, z) => P.clone().addScaledVector(T, f).addScaledVector(Z, z).addScaledVector(In, f * f / .41 - TIP[4]).sub(w).applyQuaternion(back).add(h.W), aim = (o, f, z) => { const q = at(f, z).sub(o).normalize(); return q.lerp(h.C, clamp((Math.acos(clamp(q.dot(h.C), -1, 1)) - .75) * 1.2, 0, .8)).normalize(); };
        const c1 = aim(h.j, TIP[0], TIP[1]), c2 = aim(h.j.clone().addScaledVector(c1, h.l), TIP[2], TIP[3]), q1 = new Q4().setFromUnitVectors(v(1, 0, 0).applyQuaternion(h.r[0]), c1).multiply(h.r[0]), q2 = new Q4().setFromUnitVectors(v(1, 0, 0).applyQuaternion(h.r[1]), c2).multiply(h.r[1]);
        a.fingers[h.i][1].copy(h.q0).invert().multiply(q1); a.fingers[h.i + 1][1].copy(q1).invert().multiply(q2); }
      const pi = a.pq.clone().invert(); a.up.quaternion.copy(pi).multiply(uq); a.up.position.copy(S).sub(a.cp).applyQuaternion(pi); a.fo.quaternion.copy(uq.clone().invert()).multiply(fq); a.ha.quaternion.copy(fq.clone().invert()).multiply(hq); const o = Math.min(1, a.lift * 1.3); for (const [B, qc, qo] of a.fingers) B.quaternion.slerpQuaternions(qc, qo, o); a.err = w.distanceTo(E) - a.l2; }
    this.b.Head.quaternion.copy(this.hq).premultiply(new Q4().setFromAxisAngle(v(1, 0, 0), 0)); const hp = this.b.Head.parent; hp.getWorldQuaternion(q0); this.root.getWorldQuaternion(q1); const up = v(0, 1, 0).applyQuaternion(q1).applyQuaternion(q0.invert()); this.b.Head.quaternion.premultiply(new Q4().setFromAxisAngle(up, look + Math.sin(this.t * .37) * .05));
  }
  /** from the driver's own eyes everything around the camera is left out, the mirrors still show all of him */
  inside(on) { this.near.value = on ? .31 : 0; }
}
const q0 = new Q4(), q1 = new Q4();

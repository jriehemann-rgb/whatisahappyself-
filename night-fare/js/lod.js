// Level-of-detail helpers: simplified copies of a mesh, and instance counts that depend on who is looking.
// The same scene is drawn for the windscreen, the mirrors, the paint reflection and two shadow maps;
// only the first needs every detail.
import * as THREE from 'three';

/** vertex clustering: one vertex per cell, material and facing; keeps all attributes, returns a smaller geometry. The cell may depend on the material */
export function simplify(g, cell, mat = 'aMat') {
  const P = g.attributes.position, N = g.attributes.normal, M = g.attributes[mat], I = g.index, seen = new Map(), to = new Uint32Array(P.count), src = [], out = [];
  for (let i = 0; i < P.count; i++) { const x = N.getX(i), y = N.getY(i), z = N.getZ(i), s = cell.call ? cell(M.getX(i)) : cell, a = Math.abs(x), b = Math.abs(y), c = Math.abs(z), f = a > b && a > c ? (x > 0 ? 0 : 1) : b > c ? (y > 0 ? 2 : 3) : (z > 0 ? 4 : 5), k = Math.round(P.getX(i) / s) + ',' + Math.round(P.getY(i) / s) + ',' + Math.round(P.getZ(i) / s) + ',' + f + ',' + (M ? M.getX(i) : 0); let n = seen.get(k); if (n === undefined) { n = src.length; seen.set(k, n); src.push(i); } to[i] = n; }
  for (let i = 0; i < I.count; i += 3) { const a = to[I.getX(i)], b = to[I.getX(i + 1)], c = to[I.getX(i + 2)]; if (a !== b && b !== c && a !== c) out.push(a, b, c); }
  const o = new THREE.BufferGeometry(); for (const k in g.attributes) { const A = g.attributes[k]; if (A.isInstancedBufferAttribute) continue; const s = A.itemSize, T = new A.array.constructor(src.length * s); src.forEach((i, n) => { for (let j = 0; j < s; j++) T[n * s + j] = A.array[i * s + j]; }); o.setAttribute(k, new THREE.BufferAttribute(T, s, A.normalized)); } o.setIndex(new THREE.BufferAttribute(new (src.length > 65535 ? Uint32Array : Uint16Array)(out), 1)); return o;
}
/** who draws: 0 windscreen, 1 mirrors, 2 paint reflection; cube faces carry a field of view of +-90 */
const who = c => Math.abs(c.fov) === 90 ? 2 : c.far < 1000 ? 1 : 0;
/** n(view) gives the instance count for each view, s(far) for the near and the far shadow map */
export function counts(m, n, s) { m.onBeforeRender = (r, sc, c) => { m.count = n(who(c)); }; m.onBeforeShadow = (r, o, c, sc) => { m.count = s(sc.right > 100); }; return m; }

const FR = new THREE.Frustum(), FM = new THREE.Matrix4(), SP = new THREE.Sphere();
/** the picture about to be drawn: sees(x, y, z, radius) says whether anything there can be on it */
export function aim(cam) { cam.updateMatrixWorld(); FR.setFromProjectionMatrix(FM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); return (x, y, z, r) => { SP.center.set(x, y, z); SP.radius = r; return FR.intersectsSphere(SP); }; }
/** moves the instances in sight to the front of the buffers and returns how many there are; the rest stays available for the other views */
export function front(me, n, attrs, sees, r, up = 1) {
  const A = me.instanceMatrix.array; let k = 0, moved = false;
  for (let i = 0; i < n; i++) { const o = i * 16; if (!sees(A[o + 12], A[o + 13] + up, A[o + 14], r)) continue; if (i !== k) { moved = true; swap(A, 16, i, k); for (const a of attrs) swap(a.array, a.itemSize, i, k); } k++; }
  if (moved) { me.instanceMatrix.needsUpdate = true; for (const a of attrs) a.needsUpdate = true; } return k;
}
function swap(A, s, i, k) { for (let j = 0; j < s; j++) { const t = A[i * s + j]; A[i * s + j] = A[k * s + j]; A[k * s + j] = t; } }
/** nearest first, whatever the material: what stands behind something is then rejected before it is shaded. o.zs overrides the distance */
export const nearFirst = (a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || (a.object.zs ?? a.z) - (b.object.zs ?? b.z) || a.material.id - b.material.id || a.id - b.id;

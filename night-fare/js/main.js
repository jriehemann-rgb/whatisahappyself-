// Boot, main loop, input, cameras.
import * as THREE from 'three';
import { U, LightGrid, patch } from './gfx.js';
import { Sky, env } from './sky.js';
import { Post } from './post.js';
import * as TX from './textures.js';
import { City } from './city.js';
import { Physics, Player, PropView, STEP } from './physics.js';
import { CabModel } from './cab.js';
import { Traffic } from './traffic.js';
import { Peds } from './peds.js';
import { FX } from './fx.js';
import { Ruts } from './ruts.js';
import { Audio } from './audio.js';
import { Radio, STATIONS } from './radio.js';
import { Game } from './game.js';
import { Marquee } from './marquee.js';
import { loadReal, Dress } from './real.js';
import { UI } from './ui.js';
import { aim, nearFirst } from './lod.js';
import { PRESETS, S, save, detect } from './settings.js';
import { ave, street, CYCLE, mod, ground, nearStreet, nearAve } from './layout.js';
import { where, instruction } from './nav.js';

const $ = q => document.querySelector(q), clamp = (x, a, b) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), frame = () => new Promise(r => requestAnimationFrame(r));
const load = (k, t) => { $('#load').style.setProperty('--p', k * 100 + '%'); if (t != null) $('#load p').textContent = t; };
const fail = t => { $('#load').classList.remove('off'); $('#load p').textContent = t; };

let r, marquee, scene, sky, city, post, cam, phys, pl, car, traf, peds, fx, ruts, props, dress, game, ui, q, qName, cubeRT, cubeCam, dummy, cubeFace = 0, tex, sunC = new THREE.Color();
const audio = new Audio(), radio = new Radio(); audio.radio = radio; let sig = 0, eco = 0; let state = 'boot', time = 20, last = 0, fps = 60, lowT = 0, hiT = 0, autoQ = null, camMode = 0, shake = 0, tunnel = 0, menuT = 0, frames = 0, shift = null, look = { x: 0, y: 0, t: 9 }, expA = 1;
const TITLE = [0, 7, 20 * 84 + 24, 1]; // where the cab waits on the title screen
const cs = { yaw: 0, p: V(), q: new THREE.Quaternion(), ax: 0, ay: 0, fov: 72 };

/* ---------- input ---------- */
const keys = new Set(), pad = { thr: 0, brk: 0, st: 0, hand: 0, prev: [] };
const GAME = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyC', 'KeyR', 'KeyH', 'KeyT', 'KeyN', 'KeyV', 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Escape']);
addEventListener('keydown', e => { if (state !== 'drive') return; if (GAME.has(e.code)) e.preventDefault(); if (e.repeat) return; keys.add(e.code); if (e.code === 'Escape') e.stopImmediatePropagation(); act(e.code); });
addEventListener('keyup', e => keys.delete(e.code)); for (const k of ['keydown', 'pointerdown']) addEventListener(k, () => { if (state === 'drive' && audio.ctx?.state === 'suspended') audio.ctx.resume(); }); addEventListener('blur', () => { keys.clear(); if (state === 'drive' && !window.__test) pause(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'drive') pause(); });
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && state === 'drive') pause(); }); addEventListener('beforeunload', e => { if (state === 'drive' && !window.__test) e.preventDefault(); }); addEventListener('contextmenu', e => e.preventDefault());
addEventListener('pointermove', e => { if (state === 'drive' && e.buttons & 1) { look.x = clamp(look.x - e.movementX * .004, -2.6, 2.6); look.y = clamp(look.y - e.movementY * .003, -.5, .5); look.t = 0; } });
function act(c) { if (c === 'Escape') return pause(); if (game.state === 'done') return; if (c === 'KeyC') { camMode = (camMode + 1) % 3; cs.snap = 1; } else if (c === 'KeyR') restart(); else if (c === 'KeyT') recover(); else if (c === 'KeyN') tune(radio.i + 1); else if (c === 'KeyV') { S.rain = !S.rain; save(); apply('rain'); ui.toast(S.rain ? 'Rain on' : 'Rain off'); } }
function pads() { const g = [...(navigator.getGamepads?.() || [])].find(x => x && x.mapping === 'standard'); pad.on = !!g; if (!g) return; const b = i => g.buttons[i]?.value || 0, dz = x => Math.abs(x) < .1 ? 0 : (x - Math.sign(x) * .1) / .9; pad.thr = b(7); pad.brk = b(6); pad.st = -dz(g.axes[0]); pad.st = Math.sign(pad.st) * Math.abs(pad.st) ** 1.4; pad.hand = b(0) > .5; pad.horn = b(10) > .5; const rx = dz(g.axes[2] || 0); if (rx) { look.x = -rx * 2.4; look.t = .6; } for (const [i, k] of [[3, 'KeyC'], [9, 'Escape'], [15, 'KeyN'], [14, 'KeyV'], [2, 'KeyT']]) { const d = b(i) > .5; if (d && !pad.prev[i] && state === 'drive') act(k); pad.prev[i] = d; } }
/** gamepads shake with hard hits and sliding tyres */
function rumble(a, ms) { const g = pad.on && [...navigator.getGamepads()].find(x => x && x.mapping === 'standard'); g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: a, weakMagnitude: a * .7 })?.catch?.(() => {}); }
function input(dt) { const I = pl.in, k = c => keys.has(c); let st = (k('KeyA') || k('ArrowLeft') ? 1 : 0) - (k('KeyD') || k('ArrowRight') ? 1 : 0), th = k('KeyW') || k('ArrowUp') ? 1 : 0, br = k('KeyS') || k('ArrowDown') ? 1 : 0; pads(); I.analog = pad.on && Math.abs(pad.st) > .02 && !st; const live = state === 'drive' && game.state !== 'done'; if (!live) { I.thr = 0; const mv = pl.speed > 1; I.brk = state === 'drive' && mv ? .6 : 0; I.steer = 0; I.hand = state === 'drive' && !mv ? 1 : 0; return; } I.thr = Math.max(th, pad.thr); I.brk = Math.max(br, pad.brk); I.steer = -(st || pad.st) * 1; I.hand = k('Space') || pad.hand ? 1 : 0; void dt; }
function recover() { const w = where(pl.pos.x, pl.pos.z), h = w.ax ? pl.fwd.x : pl.fwd.z, R = w.ax ? street(w.i) : ave(w.i), d = R.two ? (h >= 0 ? 1 : -1) : R.dir, a = game.lane(w.ax, w.i, w.p, d); pl.place(a.x, a.z, a.yaw, pl.pos.y < -1 ? ground(a.x, a.z, pl.pos.y).h : undefined); cs.snap = 1; }

/* ---------- flow ---------- */
function tune(i) { const s = radio.tune(i); S.tuned = radio.off() ? -1 : Math.min(radio.i, STATIONS.length - 1); save(); ui.toast(s.n, radio.off() ? '' : s.f); }
function pause() { if (state !== 'drive') return; if (game.state === 'done') return; state = 'pause'; keys.clear(); audio.pause(true); ui.pause(); }
function resume() { state = 'drive'; last = 0; ui.close(); audio.pause(false); full(); }
const full = () => { if (window.__test || document.fullscreenElement) return; document.documentElement.requestFullscreen?.().then(() => navigator.keyboard?.lock?.(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyT', 'KeyH', 'KeyC', 'KeyN', 'KeyV', 'Escape'])).catch(() => {}); };
const fade = async on => { $('#fade').classList.toggle('on', on); await new Promise(f => setTimeout(f, on ? 310 : 40)); };
async function travel(x, z) { let n = 0, t = performance.now(); for (const _ of city.loadSteps(x, z)) { n++; if (performance.now() - t > 24) { await frame(); t = performance.now(); } } city.sync(x, z); traf.reset(); peds.reset(); fx.clearSkids(); ruts.clear(); void n; }
function rainyNight() { env.flow = 3; sky.setWeather('rain', true); sky.setRain(S.rain, true); }
async function start(k) { shift = k; audio.start(S.volume); if (!radio.c) { radio.attach(audio); if (radio.own.length) radio.tune(STATIONS.length); else radio.tune(S.tuned < 0 ? radio.list.length - 1 : S.tuned); } full(); state = 'busy'; await fade(true); ui.close(); rainyNight(); marquee.hide(); assist(); const a = game.prepare(k); pl.frozen = false; pl.place(a.x, a.z, a.yaw); await travel(a.x, a.z); sky.key = -99; cs.snap = 1; camMode = camMode > 2 ? 0 : camMode; pl.odo = 0; car.repair(); expA = 1; state = 'drive'; last = 0; ui.hud(true); game.begin(); audio.pause(false); await frame(); await fade(false); }
async function restart() { if (!shift || state === 'busy') return; await start(shift); }
async function menu(first) { state = 'busy'; if (!first) await fade(true); ui.hud(false); game.clear(); audio.pause(true); const a = game.lane(...TITLE); pl.place(a.x, a.z, a.yaw); pl.frozen = true; rainyNight(); car.roof(1); marquee.show(a.x, a.z, a.yaw); assist(); if (!first) await travel(a.x, a.z); state = 'menu'; menuT = 0; last = 0; document.exitFullscreen && document.fullscreenElement && document.exitFullscreen().catch(() => {}); ui.main(); if (!first) marquee.t = 0; await fade(false); }
function setQ(n) { qName = n; eco = 0; q = { ...PRESETS[n] }; post.scale = q.scale; post.setQuality(q); sky.setQuality(q, n); city.setQuality(q); U.uMaxL.value = q.maxL; U.uInterior.value = q.interior; traf.level = q.traffic; peds.level = q.peds; fx.rainK = n === 'low' ? .4 : n === 'medium' ? .7 : 1; cubeRT?.dispose(); cubeRT = null; if (q.cube) { cubeRT = new THREE.WebGLCubeRenderTarget(q.cube, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); cubeCam = new THREE.CubeCamera(.6, 900, cubeRT); cubeFace = -6; } if (r.domElement.width && Math.abs(r.domElement.width - Math.round(innerWidth * ratio())) > 1) size(); }
function apply(k) { if (k === 'rain') sky.setRain(S.rain); if (k === 'quality') { autoQ = null; Object.assign(gov, { mark: null, vain: 0, hold: 0, rest: 45, up: 9, since: 99 }); setQ(S.quality === 'auto' ? detect(r.getContext()) : S.quality); } if (k === 'volume') audio.set(state === 'drive' ? S.volume : 0), audio.vol = S.volume; if (k === 'dynres' && !S.dynres && (eco || post.scale !== q.scale)) setQ(qName); assist(); }
function assist() { pl.assist = S.assist; traf.density = marquee.g.visible ? 0 : S.traffic; } // nothing drives through the title

/* ---------- camera ---------- */
const tq = new THREE.Quaternion(), te = new THREE.Euler(0, 0, 0, 'YXZ'), t1 = V(), t2 = V(), ip = V(), iq = new THREE.Quaternion();
function camera(dt) {
  look.t += dt; if (look.t > .8) { look.x *= Math.exp(-dt * 4); look.y *= Math.exp(-dt * 4); } const sp = pl.speed, sk = S.shake; shake *= Math.exp(-dt * 5); const n = (f, o) => Math.sin(time * f + o) * .6 + Math.sin(time * f * 1.73 + o * 2.1) * .4;
  if (state === 'menu' || (state === 'busy' && !shift)) { // head-on: cab in front, neon sign above, both kept in frame at any aspect
    menuT += dt; const as = innerWidth / innerHeight, fit = marquee.w * .5 * 1.16, D = 15.2, th = Math.max(.344, fit / (D * as)), a = Math.sin(menuT * .11) * .055; t1.set(Math.sin(a) * (D - 8.5), .74 + Math.sin(menuT * .07) * .06, -Math.cos(a) * (D - 8.5)).applyQuaternion(iq).add(ip); cam.position.copy(t1); t2.set(0, 0, 8.5).applyQuaternion(iq).add(ip); t2.y = t1.y; cam.lookAt(t2); cam.fov = Math.atan(th) * 2 * 57.2958; cam.setViewOffset(innerWidth, innerHeight, 0, -innerHeight * .03, innerWidth, innerHeight); post.opts.dof = S.dof ? .006 : 0; post.opts.maxC = .004; post.opts.focus = 7; cam.near = .1; return cam.updateProjectionMatrix(); } cam.clearViewOffset();
  const rough = (pl.w[0].surf?.rough || .003) * 55 * clamp(sp / 20, 0, 1), vib = (rough * .0035 + clamp(sp / 85, 0, 1) ** 2 * .0022 + shake * .03) * sk; let fov = S.fov;
  if (camMode) { const far = camMode === 2 ? 1 : 0, vy = sp > 4 && pl.vf > 1 ? Math.atan2(-pl.vel.x, -pl.vel.z) : Math.atan2(-pl.fwd.x, -pl.fwd.z); if (cs.snap) cs.yaw = Math.atan2(-pl.fwd.x, -pl.fwd.z); let d = vy - cs.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); cs.yaw += d * (1 - Math.exp(-dt * 5.5)); const ya = cs.yaw + look.x, D = car.chase[0] + far * 4.4 + clamp(sp / 80, 0, 1) * .9 + clamp(pl.lonG, -1, 1) * .22 * sk, H = car.chase[1] + far * 1.15 - look.y * 2; t1.set(Math.sin(ya) * D, 0, Math.cos(ya) * D).add(ip); t1.y = Math.max(ground(t1.x, t1.z, ip.y).h + .35, ip.y + H); if (tunnel > .5) t1.y = Math.min(t1.y, ip.y + 2.6); cam.position.copy(t1); cam.position.x += n(31, 1) * vib * 4; cam.position.y += n(37, 2) * vib * 4; t2.set(ip.x - Math.sin(ya) * 5, ip.y + .95, ip.z - Math.cos(ya) * 5); cam.lookAt(t2); fov = S.fov - 10 + clamp(sp / 75, 0, 1) * 14; cam.near = .2; }
  else { const e = 1 - Math.exp(-dt * 7); cs.ax += (clamp(pl.latG, -1.5, 1.5) - cs.ax) * e; cs.ay += (clamp(pl.lonG, -1.5, 1.5) - cs.ay) * e; const E = car.eye; t1.set(E[0] - cs.ax * .022 * sk, E[1] + n(43, 0) * vib, E[2] + cs.ay * .035 * sk).applyQuaternion(iq); cam.position.copy(t1).add(ip); const lk = look.x + pl.steer * -.26 * clamp(1 - sp / 50, .25, 1); te.set(-.075 + look.y - cs.ay * .012 * sk + n(39, 3) * vib * .8, lk, cs.ax * -.012 * sk + n(29, 5) * vib * .5); cam.quaternion.copy(iq).multiply(tq.setFromEuler(te)); fov = S.fov - 2 + clamp(sp / 80, 0, 1) * 9; cam.near = .05; }
  cs.fov = cs.snap ? fov : lerp(cs.fov, fov, 1 - Math.exp(-dt * 3)); cam.fov = cs.fov; cs.snap = 0; cam.updateProjectionMatrix(); post.opts.dof = S.dof ? (camMode ? .004 : .0011) : 0; post.opts.focus = camMode ? camMode === 2 ? 11 : 7 : 30; post.opts.maxC = .0028;
}

/* ---------- frame ---------- */
function tick(dt) {
  time += dt; U.uTime.value = time % 3600; U.uSig.value = mod(time, CYCLE); input(dt); pl.wet = env.wet; phys.step(dt);
  const a = phys.acc / STEP; ip.lerpVectors(pl.ppos, pl.pos, a); iq.slerpQuaternions(pl.pquat, pl.quat, a); const g = ground(ip.x, ip.z, ip.y), cov = g.tunnel; tunnel += ((cov ? 1 : 0) - tunnel) * Math.min(1, dt * 2.5);
  traf.night = U.uNight.value; traf.rain = env.rain; traf.update(dt, time); peds.rain = env.rain; peds.busy = state === 'drive' && game.fare?.ph === 'ride'; peds.update(dt, pl, time); props.update(); dress.update(ip.x, ip.z);
  { const n = state === 'drive' && game.state === 'run' && game.fare && game.R ? instruction(game.R, ip, pl.fwd) : null; sig = n && Math.abs(n.t) === 1 && n.d < 48 ? n.t : 0; }
  const ne = { cockpit: camMode === 0, wet: env.wet, rain: env.rain, covered: cov, tunnel, horn: state === 'drive' && (keys.has('KeyH') || pad.horn), near: traf.near, x: ip.x, z: ip.z, rx: pl.right.x, rz: pl.right.z, night: U.uNight.value, wipe: car.wipeDir, wiping: env.rain > .05 && state === 'drive', blink: !!sig && state === 'drive' && time % .74 < .37 };
  for (const e of pl.events) audio.event(e); pl.events.length = 0;
  for (const e of traf.events) { const dx = e[1] - ip.x, dz = e[2] - ip.z, d = Math.hypot(dx, dz) + 1, pan = clamp((dx * pl.right.x + dz * pl.right.z) / d, -1, 1); if (e[0] === 'horn') audio.carHorn(pan, clamp(7 / d, 0, 1) * .7, /truck|bus/.test(e[3])); if (e[0] === 'hit' && state === 'drive') { const t = performance.now(); game.hit(e[3], e[4]); if (e[5] && e[3] > 12000 && Math.abs(time - (tick.d || 0)) > .3) { tick.d = time; t2.set(e[5].x, e[5].y, e[5].z); car.dent(car.root.worldToLocal(t2), clamp(Math.sqrt(e[3] / 1e5) * .085, .02, .17)); } rumble(Math.min(1, e[3] / 90000), 160); if (t - (tick.h || 0) > 110 && e[3] > 3500) { tick.h = t; audio.hit(e[3], e[4]); shake = Math.min(2, shake + e[3] / 60000); if (e[4] !== 'prop') fx.sparks(ip.x + pl.vel.x * .03 + pl.fwd.x * 1.6, ip.y + .5, ip.z + pl.vel.z * .03 + pl.fwd.z * 1.6, Math.min(40, e[3] / 2500 | 0), pl.vel.x, pl.vel.z); } } } traf.events.length = 0; peds.screams.length = 0; traf.downs = peds.p.filter(p => p.down != null); if (state === 'drive') for (const k of peds.knocks) { audio.hit(14000, 'prop'); shake = Math.min(1.2, shake + .5); const m = -60 * Math.min(1, k[2] / 10); pl.body.applyImpulse({ x: pl.vel.x * m, y: 0, z: pl.vel.z * m }, true); game.down(); } peds.knocks.length = 0;
  game.update(dt); marquee.update(dt); camera(dt); if (env.thunder) { env.thunder = false; audio.thunder(); } audio.update(dt, pl, ne); radio.update(S.radio, camMode === 0, state === 'drive', dt); car.radio = radio.off() ? null : radio;
  const f = t1.set(0, 0, -1).applyQuaternion(cam.quaternion).clone(); f.y = 0; f.normalize(); sky.update(dt, ip, f); city.update(ip.x, ip.z, state === 'drive' ? 3 : 6); sunC.copy(sky.near.color).multiplyScalar(sky.near.intensity);
  if (frames % 20 === 0) { const v = []; for (const c of city.nearCells) for (const w of c.C.vents) { const d = Math.hypot(w[0] - ip.x, w[2] - ip.z); if (d < 190) v.push([d, w]); } v.sort((x, y) => x[0] - y[0]); fx.vents(v.slice(0, qName === 'low' ? 14 : 34).map(x => x[1])); } fx.traffic(dt, traf.cars, ip.x, ip.z, cov); fx.update(dt, pl, cam, sunC, cov); ruts.track(dt, pl, traf);
  const night = U.uNight.value, lit = night > .25 || env.rain > .3 || tunnel > .3; LightGrid.begin(ip.x + f.x * 90, ip.z + f.z * 90); if (lit) { for (const s of [-.72, .72]) { t2.set(s, .62, -2.15).applyQuaternion(iq).add(ip); const d = V(s * .03, -.075, -1).applyQuaternion(iq).normalize(); LightGrid.add(t2.x, t2.y, t2.z, 75, 130, 122, 108, d.x, d.y, d.z, .86, .985); } t2.set(0, .7, 2.5).applyQuaternion(iq).add(ip); const bk = pl.in.brk > .05 && pl.gear > 0 ? 5 : 1.1; LightGrid.add(t2.x, t2.y, t2.z, 7, bk, bk * .04, bk * .025); } game.lights(LightGrid); marquee.lights(LightGrid); traf.lights(LightGrid, Math.max(night, env.rain * .5)); city.lights(LightGrid, ip.x, ip.z, f.x, f.z, night, time); LightGrid.end();
  car.root.updateMatrixWorld(); car.update(pl, dt, ip, iq, { time, lights: lit, blink: sig, shake: S.shake, inside: state === 'drive' && camMode === 0 || (window.__test && camMode === 0 && shift), look: clamp(pl.steer * -1.6, -.5, .5) }); car.root.updateMatrixWorld(true); if (game.fare?.who.seat) peds.ride(game.fare.who, car.body.matrixWorld); { const f = game.fare; car.hired = f && f.ph === 'ride' ? 1 : 0; car.fare = car.hired ? game.meter() : car.fare * (shift ? 1 : 0); car.mi = car.hired ? f.dist : car.mi; } if (due('dials', 2, dt)) car.drawCluster(pl, S, ''); post.opts.carInv.copy(car.root.matrixWorld).invert(); post.opts.mb = S.mb; post.opts.expMul = expA = lerp(expA, 1 + tunnel * (1 - night) * 1.6, Math.min(1, dt * 1.3)); post.opts.fade = 1;
  cam.updateMatrixWorld();
}
/** everything that moves, sorted for the one picture about to be drawn: windscreen, a mirror or a side of the paint reflection */
function sight(c) { const sees = aim(c); peds.cull(sees); traf.view?.cull(sees); dress.cull(sees, c === cam); return sees; }
/** work that is refreshed every n pictures at 60 a second keeps that pace on faster screens instead of growing with them */
const clock = {}; function due(k, n, dt) { const c = clock[k] ||= [n, 1]; c[0]++; c[1] += dt; if (c[0] < n || c[1] < n / 60 * .9) return false; c[0] = c[1] = 0; return true; }
function draw(dt) {
  ruts.flush(cam.position);
  city.aim(cam.position.x, cam.position.z, sight(cam));
  if (cubeRT && cubeFace >= 0) U.uCube.value = cubeRT.texture; else U.uCube.value = dummy.texture; post.render(scene, cam, sky, env.exposure, dt);
  if (camMode === 0 && state !== 'menu') car.renderMirror(r, scene, q.mirror, cam, qName === 'low' || eco > 2, sight, post.H);
  if (cubeRT && due('cube', q.cubeEvery, dt)) { U.uCube.value = dummy.texture; if (cubeCam.coordinateSystem !== r.coordinateSystem) { cubeCam.coordinateSystem = r.coordinateSystem; cubeCam.updateCoordinateSystem(); } cubeCam.position.copy(ip); cubeCam.position.y += 1.0; cubeCam.updateMatrixWorld(true); let n = cubeFace < 0 ? 6 : 1; while (n--) { const k = mod(cubeFace, 6); cubeRT.texture.generateMipmaps = k === 5; sight(cubeCam.children[k]); r.setRenderTarget(cubeRT, k); r.clear(); r.render(scene, cubeCam.children[k]); cubeFace = cubeFace < 0 ? cubeFace + 1 : (cubeFace + 1) % 6; } r.setRenderTarget(null); }
  frames++;
}
/** too slow: first save where nobody looks (reflection rate, fog, sampling), then a little resolution, and only on "Auto" a whole level. The picture never gets visibly soft. */
function thin() { const e = eco, Q = PRESETS[qName]; q = { ...Q, cubeEvery: Q.cubeEvery * (e > 0 ? 2 : 1), vol: e > 0 ? Math.ceil(Q.vol * .6) : Q.vol, dof: e > 0 ? Math.ceil(Q.dof * .6) : Q.dof, ssrSteps: e > 1 ? Math.min(Q.ssrSteps, 26) : Q.ssrSteps, ssr: e > 1 ? Math.min(Q.ssr, .5) : Q.ssr, ao: e > 1 ? Math.min(Q.ao, 8) : Q.ao, msaa: e > 2 ? Math.min(Q.msaa, 2) : Q.msaa }; sky.farEvery = (q.shadow >= 2048 ? 6 : 14) * (e > 0 ? 2 : 1); post.setQuality(q); }
const floorOf = () => qName === 'cinema' ? .6 : .8;
/** aims for 60 pictures a second. If saving brings nothing (a slow screen, a busy processor), the picture goes back to where it was and is left alone for a while */
const gov = { mark: null, vain: 0, hold: 0, rest: 45, up: 9, since: 99 };
function adapt(raw) {
  if (state !== 'drive' || raw > .5 || window.__test) return; fps = lerp(fps, 1 / raw, .04); gov.hold -= raw; gov.since += raw;
  if (fps < 56) { lowT += raw; hiT = 0; } else { lowT = 0; gov.vain = 0; gov.mark = null; hiT = fps > 58 ? hiT + raw : 0; } if (!S.dynres) return;
  if (lowT > 1.6 && gov.hold <= 0) {
    lowT = 0; if (gov.since < 20) { gov.up = Math.min(120, gov.up * 2); gov.since = 99; }
    if (!gov.mark || fps > gov.mark.fps * 1.05) { gov.mark = { fps, eco, scale: post.scale }; gov.vain = 0; } else if (++gov.vain > 4) { eco = gov.mark.eco; post.scale = gov.mark.scale; thin(); gov.mark = null; gov.vain = 0; gov.hold = gov.rest; gov.rest *= 2; return; }
    const min = q.scale * floorOf(); if (eco < 3) { eco++; thin(); } else if (post.scale > min + .005) { post.scale = Math.max(min, post.scale * clamp(Math.sqrt(fps / 60), .82, .95)); post.build(); } else if (S.quality === 'auto') { const L = ['low', 'medium', 'high', 'ultra'], i = L.indexOf(qName); if (i > 0) { autoQ = L[i - 1]; gov.mark = null; setQ(autoQ); } }
  } else if (hiT > gov.up && post.scale < q.scale - .001) { hiT = 0; gov.since = 0; post.scale = Math.min(q.scale, post.scale + .05); post.build(); }
}
function loop(t) { requestAnimationFrame(loop); ui.gamepad(Math.min(.05, (t - (loop.t || t)) / 1000)); loop.t = t; if (state === 'busy' || state === 'boot' || state === 'pause') { last = 0; return; } const raw = last ? (t - last) / 1000 : 1 / 60; last = t; const dt = Math.min(.05, Math.max(.001, raw)); adapt(raw); tick(dt); draw(dt); if (state === 'drive') ui.update(dt, game.hud(), pl, game, `${Math.round(fps)} fps · ${qName} · ${Math.round(post.scale * 100)} %`); }
const ratio = () => { const d = devicePixelRatio || 1; return q.px ? Math.min(q.px, Math.max(1.5, d)) : Math.min(d, 1.5); };
function size() { const w = innerWidth, h = innerHeight, pr = ratio(); r.setPixelRatio(1); r.setSize(Math.round(w * pr), Math.round(h * pr), false); cam.aspect = w / h; cam.updateProjectionMatrix(); post.size(Math.round(w * pr), Math.round(h * pr)); post.hasPrev = false; if (state === 'pause') { draw(.016); } }

async function boot() {
  const el = $('#c'); load(.02, 'Graphics'); try { r = new THREE.WebGLRenderer({ canvas: el, antialias: false, powerPreference: 'high-performance', stencil: false }); r.setOpaqueSort(nearFirst); } catch { return fail('This browser has no WebGL 2. Please turn on hardware acceleration.'); }
  r.autoClear = false; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = true; el.addEventListener('webglcontextlost', e => { e.preventDefault(); state = 'boot'; fail('The graphics card lost its connection. Please reload the page.'); });
  if (window.__test) r.debug.onShaderError = (gl, p, v, f) => console.error('SHADERERR', gl.getShaderInfoLog(f) || gl.getShaderInfoLog(v)); else r.debug.checkShaderErrors = false;
  if (!r.getContext().getExtension('EXT_color_buffer_float')) return fail('Sorry, this graphics card is not supported.'); r.getContext().getExtension('OES_texture_float_linear');
  qName = S.quality === 'auto' || !PRESETS[S.quality] ? detect(r.getContext()) : S.quality; if (window.__test) qName = window.__test.q || qName; q = { ...PRESETS[qName] };
  for (const f of ['500 20px', '600 20px', '700 20px']) await document.fonts.load(f + ' "Barlow Condensed"'); await document.fonts.load('700 20px Overpass'); load(.08, 'Facades'); await frame(); await frame();
  const real = await loadReal(r, q.tex); tex = TX.bakeGPU(r, q.tex, real.ph); load(.2, 'Signs'); await frame(); tex.shop = TX.shopAtlas(); await frame(); const names = []; for (let i = 0; i < 20; i++) names.push(ave(i).n); for (let n = -22; n <= 150; n++) names.push(street(42 - n).n); tex.label = TX.streetAtlas([...new Set(names)]); tex.ads = TX.adAtlas(q.cube > 256 ? 4096 : q.cube ? 3072 : 2048); tex.leaf = TX.leafTexture(); load(.3, 'Physics'); await frame();
  phys = await new Physics().init(); scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, .1, 3000); cam.layers.enable(1); cam.layers.enable(2); dummy = new THREE.WebGLCubeRenderTarget(4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); for (let i = 0; i < 6; i++) { r.setRenderTarget(dummy, i); r.clear(); } r.setRenderTarget(null); U.uCube.value = dummy.texture;
  pl = new Player(phys); sky = new Sky(r, scene, q); city = new City(scene, tex, q, phys); post = new Post(r); load(.36, 'Cab'); car = await new CabModel().load(real); scene.add(car.root); traf = new Traffic(scene, phys, pl, real, car); peds = new Peds(scene, real); fx = new FX(scene); ruts = new Ruts(r, qName === 'low' ? 1024 : 2048); marquee = new Marquee(scene); props = new PropView(scene, city); dress = new Dress(scene, city, real, patch); ui = new UI({ audio, radio, tune, start: k => state !== 'busy' && start(k), resume, restart, menu: () => state !== 'busy' && menu(), apply, ended: () => state === 'drive' && game.state === 'done' }); game = new Game({ scene, player: pl, traf, radio, peds, audio, ui, car });
  setQ(qName); assist(); size(); addEventListener('resize', size); const a = game.lane(...TITLE); load(.58, 'Manhattan'); await frame(); let n = 0, t = performance.now(); for (const _ of city.loadSteps(a.x, a.z)) { n++; if (performance.now() - t > 30) { load(.58 + .34 * Math.min(1, n / 420)); await frame(); t = performance.now(); } void _; } city.sync(a.x, a.z); load(.95, 'Lights'); await frame();
  await menu(true); tick(1 / 60); draw(1 / 60); tick(1 / 60); draw(1 / 60); load(1, ''); requestAnimationFrame(loop); $('#load').classList.add('off'); window.__ready = 1;
}
if (window.__test) window.__g = { get s() { return { state, game, pl, car, traf, peds, fx, city, cam, post, sky, env, q, qName, phys, r, scene, ui, cs, audio, ip, radio, cab: car, marquee }; }, keys, tick, draw, start, act, setQ, cam: m => { camMode = m; cs.snap = 1; }, look, stop: () => { state = 'busy'; }, set state(v) { state = v; }, size, recover };
boot().catch(e => { console.error(e); fail('Something went wrong at start-up: ' + e.message); }); void nearStreet; void nearAve;

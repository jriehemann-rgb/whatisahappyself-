// Time of day and weather. Every light colour, the fog and the clouds derive from one scattering model (atmos.js).
import * as THREE from 'three';
import { U, NOISE } from './gfx.js';
import { ave } from './layout.js';
import { Atmosphere, scatter, sunT, DOME, skyUV } from './atmos.js';

const C = (r, g, b) => new THREE.Color(r, g, b), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// keyed by sun elevation (sin): zenith, horizon, sun/moon light, light intensity, exposure, ambient
const KEYS = [
  { e: -0.30, s: C(.32, .42, .70), i: .10, x: 1.45, env: .9 },
  { e: -0.12, s: C(.35, .40, .65), i: .05, x: 1.4, env: 1 },
  { e: 0.00, i: 1.9, x: 1.12, env: 1.1 },
  { e: 0.10, i: 4.4, x: .98, env: 1.1 },
  { e: 0.30, i: 5.8, x: .84, env: 1.1 },
  { e: 0.75, i: 6.8, x: .76, env: 1.1 },
];

// cov coverage, den density, base/top of the low clouds in metres, mid altocumulus, cir cirrus, haze aerosol, occ how much of the sun is hidden
export const WEATHER = {
  rain: { n: 'Rainy Night', time: 23.2, cov: .74, den: 1, base: 620, top: 2500, mid: .2, cir: 0, haze: 2.4, occ: 1, rain: 1, wet: 1, storm: .30, bolts: 0 },
  night: { n: 'Clear Night', time: 23.2, cov: .36, den: .8, base: 1100, top: 2400, mid: .3, cir: .5, haze: 1.3, occ: .2, rain: 0, wet: .6, storm: 0, bolts: 0 },
  clear: { n: 'Clear Day', time: 15.1, cov: .50, den: 1, base: 1250, top: 3000, mid: .12, cir: .55, haze: .7, occ: .06, rain: 0, wet: 0, storm: 0, bolts: 0 },
  overcast: { n: 'Overcast', time: 13.4, cov: .95, den: .8, base: 800, top: 2100, mid: .8, cir: 0, haze: 3, occ: .93, rain: 0, wet: .3, storm: 0, bolts: 0 },
  sunset: { n: 'Sunset', time: 18.52, cov: .46, den: .9, base: 1500, top: 3300, mid: .60, cir: .85, haze: 1.15, occ: .12, rain: 0, wet: .4, storm: 0, bolts: 0 },
  storm: { n: 'Thunderstorm', time: 17.2, cov: .93, den: 1.5, base: 560, top: 5200, mid: .5, cir: 0, haze: 3, occ: .96, rain: 1, wet: 1, storm: 1, bolts: 1 },
};
export const env = { time: 23.2, flow: 0, exposure: 1, elev: 0, lightning: 0, weather: 'rain', ...WEATHER.rain }, to = { ...WEATHER.rain };
const EASE = ['cov', 'den', 'base', 'top', 'mid', 'cir', 'haze', 'occ', 'rain', 'storm'];

const MOON = new THREE.Vector3(.35, .62, -.7).normalize();
const su = { tA: { value: null }, tB: { value: null }, tSky: { value: null }, uF: { value: 1 }, uTrueSun: { value: new THREE.Vector3() }, uDisc: { value: C(0, 0, 0) }, uNightK: { value: 0 }, uStars: { value: 0 }, uGlow: { value: C(0, 0, 0) }, uFogB: { value: C(0, 0, 0) }, uTone: { value: 0 }, uBolt: { value: new THREE.Vector4() }, uTime: U.uTime };
const mat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: su,
  vertexShader: 'varying vec3 vD; void main(){vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; gl_Position.z=p.w*.99999;}',
  fragmentShader: `layout(location=1) out highp vec4 gAux; varying vec3 vD; uniform sampler2D tA,tB,tSky; uniform vec3 uTrueSun,uDisc,uGlow,uFogB; uniform vec4 uBolt; uniform float uTone,uF,uNightK,uStars,uTime; ${NOISE} ${DOME} ${skyUV}
  void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=textureLod(tSky,skyUV(d),0.).rgb;
    c+=uGlow*(exp(-y*9.)*.75+exp(-y*2.6)*.40+.07);
    float mu=max(dot(d,uTrueSun),0.); c+=uDisc*(pow(mu,1400.)*.22+pow(mu,160.)*.03); { float r=acos(min(mu,1.))/.0050; if(r<1.)c+=uDisc*26.*(1.-.55*(1.-sqrt(max(0.,1.-r*r)))); }
    if(uNightK>.01&&d.y>0.){ for(int k=0;k<2;k++){ vec2 q=d.xz/(d.y+.35)*(k==0?210.:360.); vec3 h=h23(floor(q)+float(k)*57.); float s=step(k==0?.990:.985,h.x)*smoothstep(.36,.0,length(fract(q)-.3-.4*h.yz)); c+=s*mix(vec3(1.,.82,.62),vec3(.72,.84,1.2),h.y)*(k==0?.42:.15)*(.55+.9*h.z*h.z)*(.8+.2*sin(uTime*(3.+h.z*5.)+h.y*40.))*uStars*smoothstep(.06,.5,d.y); }
      float mm=dot(d,vec3(${MOON.x.toFixed(5)},${MOON.y.toFixed(5)},${MOON.z.toFixed(5)})); if(mm>.9){ float r=acos(min(mm,1.))/.0078; c+=vec3(.05,.06,.085)*(pow(mm,90.)*.5+pow(mm,1500.)*1.6)*uNightK; if(r<1.){ vec2 m=vec2(dot(d,normalize(vec3(.7,0.,.35))),d.y)*260.; c+=vec3(1.,.97,.90)*(1.3-.75*smoothstep(.42,.62,fbm(m)))*uNightK*(.4+.6*sqrt(1.-r*r))*1.5; } } }
    vec2 du=domeUV(vec3(d.x,y,d.z)); vec4 cl=mix(textureLod(tA,du,0.),textureLod(tB,du,0.),uF); c=c*cl.a+cl.rgb;
    if(uBolt.x>.002){ float az=atan(d.z,d.x)-uBolt.y; az=atan(sin(az),cos(az)); float g=exp(-(az*az*2.6+(d.y-.16)*(d.y-.16)*7.)); float l=dot(cl.rgb,vec3(.34)); c+=vec3(.66,.74,1.)*uBolt.x*(g*2.6+.10)*(1.-cl.a)*(.35+l*9.);
      float yy=d.y; if(yy>0.&&yy<.24&&uBolt.w>.5){ float s=uBolt.z*91.,x=(vn(vec2(yy*26.,s))-.5)*.10+(vn(vec2(yy*90.,s+3.))-.5)*.028+(vn(vec2(yy*300.,s+7.))-.5)*.008,b=x+(.15-yy)*(.35+.4*vn(vec2(yy*60.,s+9.)))*step(yy,.15); float w=.0007/(abs(az-x)+.0004)+.0003/(abs(az-b)+.0004)*step(yy,.15)*smoothstep(.02,.10,yy); c+=vec3(.75,.82,1.)*w*uBolt.x*6.*smoothstep(.24,.20,yy); } }
    c=mix(c,uFogB,smoothstep(.0,-.05,d.y)); c+=(h21(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.0016;
    c=mix(c,dot(c,vec3(.25,.6,.15))*vec3(1.,.98,1.02),uTone);
    gl_FragColor=vec4(c,1.); gAux=vec4(0.); }`,
});
export const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
skyMesh.frustumCulled = false; skyMesh.renderOrder = 5;
const envScene = new THREE.Scene(), envSky = new THREE.Mesh(skyMesh.geometry, mat); envSky.frustumCulled = false; envScene.add(envSky);

export class Sky {
  constructor(renderer, scene, quality) {
    this.r = renderer; this.scene = scene; this.pm = new THREE.PMREMGenerator(renderer);
    scene.add(skyMesh); this.at = new Atmosphere(renderer); Object.assign(su, this.at.out); mat.uniforms.tA = su.tA; mat.uniforms.tB = su.tB; mat.uniforms.tSky = su.tSky; mat.uniforms.uF = su.uF; this.at.u.uSq.value.set(ave(4).x, -330); this.lk = -9; this.wind = new THREE.Vector2(); this.hue = {};
    this.near = new THREE.DirectionalLight(0xffffff, 1); this.far = new THREE.DirectionalLight(0xffffff, 1);
    for (const [l, half] of [[this.near, 46], [this.far, 260]]) {
      l.castShadow = true; const c = l.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 900;
      l.shadow.autoUpdate = false; l.half = half; scene.add(l, l.target);
    }
    this.near.shadow.bias = -0.00022; this.near.shadow.normalBias = 0.035; this.far.shadow.bias = -0.0006; this.far.shadow.normalBias = 0.35;
    this.setQuality(quality); this.envAge = 1e9; this.frame = 0; this.key = -9;
  }
  setQuality(q, n) {
    if (n) this.at.setQuality(n);
    const s = q.shadow;
    this.near.shadow.mapSize.set(s, s); this.far.shadow.mapSize.set(Math.min(s, 2048), Math.min(s, 2048));
    this.near.shadow.radius = s > 2048 ? 2.2 : 1.4; this.far.shadow.radius = 1.3;
    for (const l of [this.near, this.far]) { l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.needsUpdate = true; }
    this.farEvery = q.shadow >= 2048 ? 6 : 14;
  }
  setWeather(w, instant) {
    const p = WEATHER[w] || WEATHER.rain; env.weather = w; Object.assign(to, p); if (!instant) { this.shift = 1; this.from = env.time; let d = to.time - env.time; if (d < -12) d += 24; if (d > 12) d -= 24; this.span = d; return; } this.shift = 0;
    Object.assign(env, p); env.lightning = 0; this.lk = -9; this.at.fresh = true; this.envAge = 1e9; this.key = -99;
  }
  /** the next mood, reached in a few seconds of time lapse; returns its name */
  next() { const k = Object.keys(WEATHER), w = k[(k.indexOf(env.weather) + 1) % k.length]; this.setWeather(w); return WEATHER[w].n; }
  /** colours that only change with the sun or the haze */
  relight(sd, e) {
    const hz = env.haze, D = (x, y, z) => new THREE.Vector3(x, y, z).normalize(), f = Math.hypot(sd.x, sd.z) || 1, sx = sd.x / f, sz = sd.z / f, c = v => C(...v), H = this.hue;
    this.at.light(sd, hz); H.to = c(scatter(D(sx, .05, sz), sd, hz)); H.off = c(scatter(D(-sx, .05, -sz), sd, hz)); H.side = c(scatter(D(-sz, .05, sx), sd, hz)); H.zen = c(scatter(D(0, 1, 0), sd, hz)); H.mid = c(scatter(D(-sz, .7, sx), sd, hz));
    H.sun = c(sunT(20, sd.y, hz)); H.high = c(sunT(1900, sd.y, hz));
  }
  update(dt, focus, fwd) {
    env.time = (env.time + env.flow * dt / 3600 + 24) % 24;
    const fast = this.shift > 0; if (fast) { this.shift = Math.max(0, this.shift - dt / 7); env.time = (this.from + this.span * ss(0, 1, 1 - this.shift) + 24) % 24; }
    const k = 1 - Math.exp(-dt / (fast ? 1.5 : 9)); for (const q of EASE) env[q] += (to[q] - env[q]) * k; env.wet += (to.wet - env.wet) * (1 - Math.exp(-dt / (to.wet > env.wet ? (fast ? 3 : 12) : fast ? 4 : 45)));
    // sun path: rises in the east (+x), culminates south (+z), sets along the cross streets (Manhattanhenge)
    const a = (env.time - 6) / 12.9 * Math.PI, sd = su.uTrueSun.value.set(Math.cos(a), Math.sin(a) * .86, Math.max(.12, Math.sin(a)) * .5 + .02).normalize();
    const e = env.elev = sd.y; let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].e < e) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = Math.min(1, Math.max(0, (e - A.e) / (B.e - A.e))), night = ss(.05, -.12, e), o = env.occ, H = this.hue;
    const lk = e * 60 + env.haze; if (Math.abs(lk - this.lk) > .03) { this.lk = lk; this.relight(sd, e); }
    // the sun itself: brightness by elevation, colour by the air it has crossed; the moon takes over after dusk
    const moon = e < -.02, sc = moon ? C(.34, .43, .70) : H.sun.clone().multiplyScalar(1 / Math.max(.02, Math.max(H.sun.r, H.sun.g, H.sun.b))).lerp(C(1, 1, 1), .06), int = lerp(A.i, B.i, t) * (1 - o * .97) * (moon ? ss(-.02, -.1, e) : ss(-.02, .05, e));
    U.uSunDir.value.copy(moon ? MOON : sd); const L = U.uSunDir.value; for (const l of [this.near, this.far]) { l.color.copy(sc); l.intensity = Math.max(1e-4, int); }
    // overcast: the whole dome turns into one soft grey light
    const day = 1 - night, lum = q => q.r * .25 + q.g * .6 + q.b * .15, grey = (q, g, m = 1) => { const l = lum(q) * m; return q.clone().lerp(C(l * .97, l, l * 1.05), g); };
    const slow = .94 + .06 * Math.sin(this.frame * .0021) * Math.sin(this.frame * .00083 + 1.3); // passing thin cloud
    const dim = 1 - env.storm * .55 * day, glow = C(.0270, .0205, .0188).multiplyScalar(night * (.55 + .45 * Math.min(1, env.haze / 2)));
    const low = day * ss(.42, .10, e); this.tone = low * .62; // streets in the shade of a low sun are lit by half the sky at once: nearly neutral, not violet
    const fogA = grey(H.off.clone().lerp(H.side, .5), Math.max(o * .9, low * .45), lerp(1, .42, o)).multiplyScalar(dim * lerp(.62, 1, o)).add(glow), fogS = grey(H.to, o * .95, lerp(1, .36, o)).multiplyScalar(dim * lerp(lerp(.55, .36, low), 1, o)).add(glow);
    U.uFogCol.value.copy(fogA).add(C(.004, .004, .007).multiplyScalar(night)); U.uFogSun.value.copy(fogS).add(C(.004, .004, .007).multiplyScalar(night));
    U.uFogD.value = lerp(.00016, .00046, Math.min(1, env.haze / 3)) + env.rain * .0015 + env.storm * .0004 + night * .0003; su.uFogB.value.copy(U.uFogCol.value).multiplyScalar(lerp(.55, .8, o));
    su.uGlow.value.copy(C(.046, .034, .031)).multiplyScalar(night * (.45 + .35 * Math.min(1.6, env.haze / 2))); su.uNightK.value = night; su.uStars.value = night * (1 - o) * 1.1; su.uDisc.value.copy(H.sun).multiplyScalar(ss(-.03, 0, e) * (1 - o * .9) * 3.2);
    const u = this.at.u; this.at.next = () => { u.uSd.value.copy(L); u.uSunC.value.copy(moon ? C(.34, .43, .70).multiplyScalar(.13) : H.high.clone().multiplyScalar(5.4 * (1 - env.storm * .55) * (1 - o * .35))); u.uAmbT.value.copy(H.zen).lerp(H.mid, .5).multiplyScalar(1.25 * (1 - env.storm * .45) * (1 - o * .30 * day)).add(C(.006, .007, .012).multiplyScalar(night)); u.uAmbB.value.copy(H.side).multiplyScalar(.55).add(H.sun.clone().multiplyScalar(.25 * (1 - o))).multiplyScalar(1 - env.storm * .5); u.uHaze.value.copy(su.uGlow.value).multiplyScalar(.75); u.uCity.value.set(.098, .070, .058).multiplyScalar(night);
      u.uL.value.set(env.base, env.top, env.cov, env.den); u.uM.value.set(env.mid, env.cir, env.storm, env.haze); u.uOff.value.set(focus.x, focus.z); u.uWind.value.copy(this.wind); u.uT.value = U.uTime.value; };
    this.wind.x += dt * (9 + env.storm * 12); this.wind.y += dt * (4 + env.storm * 5); this.at.step();
    // lightning somewhere behind the clouds, sometimes with a visible channel
    if (to.bolts && Math.random() < dt / 7) { env.lightning = 1; env.thunder = true; su.uBolt.value.set(1, Math.random() * 6.283, Math.random(), Math.random() < .6 ? 1 : 0); } if (env.lightning > 0) env.lightning = Math.max(0, env.lightning - dt * 2.4); const fl = env.lightning > 0 ? env.lightning * env.lightning * (.55 + .45 * Math.sin(env.lightning * 47)) : 0; su.uBolt.value.x = fl;
    env.exposure = lerp(1.12, 1, night) * lerp(A.x, B.x, t) * (1 + o * .30 * day) * slow;
    U.uNight.value = Math.min(1, night + o * .25 * ss(.3, .05, e) + env.storm * .55 * day); U.uWet.value = env.wet; U.uRain.value = env.rain; U.uCloudSh.value.set(this.wind.x * 2.2, this.wind.y * 2.2, (1 - o) * ss(.1, .6, env.cov) * (moon ? 0 : .8), 0);
    U.uBounce.value.copy(sc).multiplyScalar(int * .016).add(C(.026, .0205, .0185).multiplyScalar(night)); U.uCanyon.value = lerp(.80, .62, night);
    // shadow cascades follow the player, snapped to texels; the far one refreshes every few frames
    this.frame++;
    for (const [l, ahead, every] of [[this.near, 26, 1], [this.far, 120, this.farEvery]]) {
      if (this.frame % every && this.frame > 3) continue;
      const tx = focus.x + fwd.x * ahead, tz = focus.z + fwd.z * ahead, step = l.half * 2 / l.shadow.mapSize.x * 4;
      const T = l.target.position.set(Math.round(tx / step) * step, 0, Math.round(tz / step) * step);
      l.position.copy(T).addScaledVector(L, 450); l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.shadow.needsUpdate = int > .01 || !l.shadow.map;
    }
    this.envAge += dt; const key = e * 40 + o * 6 + env.cov * 3;
    if (this.envAge > (fast ? .7 : 2.5) && Math.abs(key - this.key) > .35 || this.envAge > 45) { this.envAge = 0; this.key = key; this.bakeEnv(); }
    this.scene.environmentIntensity = lerp(A.env, B.env, t) * (1 + fl * 2.2);
  }
  bakeEnv() {
    const b = su.uBolt.value.x, q = su.uDisc.value.clone(); su.uBolt.value.x = 0; su.uTone.value = this.tone || 0; su.uDisc.value.multiplyScalar(.04); const rt = this.pm.fromScene(envScene, 0, .1, 10); su.uBolt.value.x = b; su.uTone.value = 0; su.uDisc.value.copy(q); this.rt?.dispose(); this.rt = rt; this.scene.environment = rt.texture;
  }
}

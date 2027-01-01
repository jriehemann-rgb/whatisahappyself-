// Time of day, weather state and the procedural sky. All light colours derive from sun elevation.
import * as THREE from 'three';
import { U, NOISE } from './gfx.js';

const C = (r, g, b) => new THREE.Color(r, g, b), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
// keyed by sun elevation (sin): zenith, horizon, sun/moon light, light intensity, exposure, ambient
const KEYS = [
  { e: -0.30, z: C(.0035, .006, .016), h: C(.030, .027, .036), s: C(.32, .42, .70), i: .10, x: 1.45, env: .9 },
  { e: -0.12, z: C(.014, .024, .070), h: C(.16, .095, .11), s: C(.35, .40, .65), i: .05, x: 1.4, env: 1 },
  { e: 0.00, z: C(.07, .11, .26), h: C(.90, .42, .22), s: C(1, .34, .11), i: 1.1, x: 1.3, env: 1.1 },
  { e: 0.10, z: C(.11, .20, .43), h: C(1.05, .62, .36), s: C(1, .52, .24), i: 3.6, x: 1.15, env: 1.15 },
  { e: 0.30, z: C(.12, .27, .60), h: C(.72, .78, .86), s: C(1, .83, .62), i: 5.6, x: 1.02, env: 1.15 },
  { e: 0.75, z: C(.10, .26, .62), h: C(.60, .74, .92), s: C(1, .94, .84), i: 6.6, x: .92, env: 1.15 },
];

export const env = { time: 17.9, flow: 0, wet: 0, rain: 0, cloud: .25, tWet: 0, tRain: 0, tCloud: .25, exposure: 1, elev: 0, lightning: 0, weather: 'clear', dynamic: false, nextWx: 90, puddle: 0 };
export const WEATHER = { clear: { cloud: .22, rain: 0, wet: 0 }, cloudy: { cloud: .78, rain: 0, wet: 0 }, rain: { cloud: 1, rain: 1, wet: 1 }, damp: { cloud: .5, rain: 0, wet: .8 } };

const su = { uZen: { value: C(0, 0, 0) }, uHor: { value: C(0, 0, 0) }, uSunC: { value: C(0, 0, 0) }, uCloud: { value: 0 }, uTrueSun: { value: new THREE.Vector3() }, uElev: { value: 0 }, uTime: U.uTime, uBoost: { value: 1 } };
const mat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: su,
  vertexShader: 'varying vec3 vD; void main(){vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; gl_Position.z=p.w*.99999;}',
  fragmentShader: `layout(location=1) out highp vec4 gAux; varying vec3 vD; uniform vec3 uZen,uHor,uSunC,uTrueSun; uniform float uCloud,uElev,uTime,uBoost; ${NOISE}
  void main(){ vec3 d=normalize(vD); float y=max(d.y,0.);
    float night=smoothstep(.02,-.18,uElev), dusk=smoothstep(.32,.02,abs(uElev-.03));
    float az=dot(normalize(d.xz+1e-5),normalize(uTrueSun.xz+1e-5))*.5+.5;
    vec3 hor=mix(uHor,uHor*mix(vec3(.55,.62,.9),vec3(1.25,1.,.85),az),dusk);
    vec3 c=mix(hor,uZen,1.-pow(1.-y,mix(3.2,5.5,dusk)));
    float mu=max(dot(d,uTrueSun),0.);
    c+=uSunC*(pow(mu,9.)*.10+pow(mu,90.)*.32)*(1.-uCloud*.85)*(1.-night);
    c+=uSunC*smoothstep(.99955,.99985,mu)*55.*(1.-uCloud)*(1.-night);
    // stars + moon
    if(night>0.){ vec2 q=d.xz/(d.y+.35)*130.; float st=step(.9965,h21(floor(q)))*smoothstep(.45,.0,length(fract(q)-.5)); c+=st*night*.55*(1.-uCloud)*smoothstep(.1,.5,d.y);
      vec3 md=normalize(vec3(.35,.62,-.7)); float mm=dot(d,md); c+=vec3(.9,.95,1.1)*smoothstep(.99975,.99982,mm)*3.*night*(1.-uCloud)+vec3(.05,.06,.09)*pow(max(mm,0.),60.)*night; }
    // two-layer clouds with a cheap self-shadow sample toward the sun
    if(d.y>.015){ vec2 p=d.xz/(d.y+.12)*1.15+uTime*.0035; float cov=mix(.62,.12,uCloud);
      float n=fbm(p*1.5+fbm(p*3.)*.35), a=smoothstep(cov,cov+.32,n)*smoothstep(.015,.16,d.y);
      float n2=fbm((p+uTrueSun.xz*.10)*1.5+fbm(p*3.)*.35); float lit=clamp(.62+(n-n2)*2.6,0.,1.);
      vec3 lum=mix(hor*.62+uZen*.35,uSunC*.20+hor*.75+uZen*.3,lit); lum=mix(lum,vec3(dot(hor+uZen,vec3(.17))),uCloud*.72);
      lum+=vec3(.045,.034,.030)*night*(1.-y*.6)*(.4+.6*n);
      c=mix(c,lum,a*mix(.82,.985,uCloud)); }
    c=mix(c,hor*mix(.34,.5,uCloud),smoothstep(0.,-.12,d.y));
    gl_FragColor=vec4(c*uBoost,1.); gAux=vec4(0.); }`,
});
export const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), mat);
skyMesh.frustumCulled = false; skyMesh.renderOrder = 5;
const envScene = new THREE.Scene(), envSky = new THREE.Mesh(skyMesh.geometry, mat); envSky.frustumCulled = false; envScene.add(envSky);

export class Sky {
  constructor(renderer, scene, quality) {
    this.r = renderer; this.scene = scene; this.pm = new THREE.PMREMGenerator(renderer);
    scene.add(skyMesh);
    this.near = new THREE.DirectionalLight(0xffffff, 1); this.far = new THREE.DirectionalLight(0xffffff, 1);
    for (const [l, half] of [[this.near, 46], [this.far, 260]]) {
      l.castShadow = true; const c = l.shadow.camera; c.left = c.bottom = -half; c.right = c.top = half; c.near = 1; c.far = 900;
      l.shadow.autoUpdate = false; l.half = half; scene.add(l, l.target);
    }
    this.near.shadow.bias = -0.00022; this.near.shadow.normalBias = 0.035; this.far.shadow.bias = -0.0006; this.far.shadow.normalBias = 0.35;
    this.setQuality(quality); this.envAge = 1e9; this.frame = 0; this.key = -9;
  }
  setQuality(q) {
    const s = q.shadow;
    this.near.shadow.mapSize.set(s, s); this.far.shadow.mapSize.set(Math.min(s, 2048), Math.min(s, 2048));
    this.near.shadow.radius = s > 2048 ? 2.2 : 1.4; this.far.shadow.radius = 1.3;
    for (const l of [this.near, this.far]) { l.shadow.map?.dispose(); l.shadow.map = null; l.shadow.needsUpdate = true; }
    this.farEvery = q.shadow >= 2048 ? 6 : 14;
  }
  setWeather(w, instant) {
    env.weather = w; const p = WEATHER[w]; env.tCloud = p.cloud; env.tRain = p.rain; env.tWet = p.wet;
    if (instant) { env.cloud = p.cloud; env.rain = p.rain; env.wet = p.wet; this.envAge = 1e9; }
  }
  update(dt, focus, fwd) {
    env.time = (env.time + env.flow * dt / 3600 + 24) % 24;
    if (env.dynamic && (env.nextWx -= dt) < 0) { env.nextWx = 70 + Math.random() * 90; this.setWeather(['clear', 'cloudy', 'rain', 'damp', 'clear', 'rain'][Math.random() * 6 | 0]); }
    const k = 1 - Math.exp(-dt / 9); env.cloud += (env.tCloud - env.cloud) * k; env.rain += (env.tRain - env.rain) * k;
    env.wet += (env.tWet - env.wet) * (1 - Math.exp(-dt / (env.tWet > env.wet ? 12 : 45)));
    // sun path: rises in the east (+x), culminates south (+z), sets along the cross streets (Manhattanhenge)
    const a = (env.time - 6) / 12.9 * Math.PI, sd = su.uTrueSun.value.set(Math.cos(a), Math.sin(a) * .86, Math.max(.12, Math.sin(a)) * .5 + .02).normalize();
    const e = env.elev = sd.y; su.uElev.value = e;
    let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].e < e) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = Math.min(1, Math.max(0, (e - A.e) / (B.e - A.e))), night = ss(.06, -.10, e);
    const c = env.cloud, grey = (o, g) => { const l = (o.r + o.g + o.b) / 3; o.lerp(C(l, l * 1.02, l * 1.06), g); };
    su.uZen.value.copy(A.z).lerp(B.z, t); su.uHor.value.copy(A.h).lerp(B.h, t); su.uSunC.value.copy(A.s).lerp(B.s, t).multiplyScalar(lerp(A.i, B.i, t));
    grey(su.uZen.value, c * .8); grey(su.uHor.value, c * .75); su.uZen.value.multiplyScalar(1 - c * .15); su.uHor.value.multiplyScalar(1 - c * .42); su.uCloud.value = c;
    if (env.rain > .8 && Math.random() < dt / 38) { env.lightning = 1; env.thunder = true; }
    if (env.lightning > 0) env.lightning = Math.max(0, env.lightning - dt * 3.2);
    su.uBoost.value = 1 + env.lightning * 5 * (Math.random() * .6 + .4);
    env.exposure = lerp(1.32, 1, night) * lerp(A.x, B.x, t) * (1 + c * .22 * (1 - night));
    U.uNight.value = Math.min(1, night + c * .25 * ss(.3, .05, e)); U.uWet.value = env.wet; U.uRain.value = env.rain;
    U.uSunDir.value.copy(sd); if (e < -.02) U.uSunDir.value.set(.35, .62, -.7).normalize();
    const L = U.uSunDir.value, int = lerp(A.i, B.i, t) * (1 - c * .93) * (e > -.02 ? ss(-.02, .05, e) : ss(-.02, -.1, e));
    const sc = C(0, 0, 0).copy(A.s).lerp(B.s, t);
    for (const l of [this.near, this.far]) { l.color.copy(sc); l.intensity = Math.max(1e-4, int); }
    U.uFogCol.value.copy(su.uHor.value).multiplyScalar(.82).add(C(.012, .009, .008).multiplyScalar(night)); U.uFogSun.value.copy(U.uFogCol.value).add(sc.clone().multiplyScalar(int * .055 * (1 - c)));
    U.uFogD.value = lerp(.00042, .00125, c) + env.rain * .0011 + night * .0002;
    U.uBounce.value.copy(sc).multiplyScalar(int * .016).add(C(.0035, .0031, .0036).multiplyScalar(night));
    U.uCanyon.value = lerp(.80, .62, night);
    // shadow cascades follow the player, snapped to texels; the far one refreshes every few frames
    this.frame++;
    for (const [l, ahead, every] of [[this.near, 26, 1], [this.far, 120, this.farEvery]]) {
      if (this.frame % every && this.frame > 3) continue;
      const tx = focus.x + fwd.x * ahead, tz = focus.z + fwd.z * ahead, step = l.half * 2 / l.shadow.mapSize.x * 4;
      const T = l.target.position.set(Math.round(tx / step) * step, 0, Math.round(tz / step) * step);
      l.position.copy(T).addScaledVector(L, 450); l.target.updateMatrixWorld(); l.updateMatrixWorld(); l.shadow.needsUpdate = int > .01;
    }
    this.envAge += dt; const key = e * 40 + c * 6;
    if (this.envAge > 2.5 && Math.abs(key - this.key) > .35) { this.envAge = 0; this.key = key; this.bakeEnv(); }
    this.scene.environmentIntensity = lerp(A.env, B.env, t);
  }
  bakeEnv() {
    const b = su.uBoost.value; su.uBoost.value = 1;
    const rt = this.pm.fromScene(envScene, 0, .1, 10); su.uBoost.value = b; this.rt?.dispose(); this.rt = rt; this.scene.environment = rt.texture;
  }
}

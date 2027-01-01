// Shared render core: global uniforms, material patching (MRT aux buffer, two-cascade sun
// shadows, clustered local lights, atmospheric fog, wetness) and the world-space light grid.
import * as THREE from 'three';

export const GRID_N = 64, GRID_S = 8, MAX_LIGHTS = 512;
const lightData = new Float32Array(MAX_LIGHTS * 3 * 4), gridData = new Float32Array(GRID_N * 2 * GRID_N * 4);
const ftex = (d, w, h) => { const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return t; };
const lightTex = ftex(lightData, MAX_LIGHTS, 3), gridTex = ftex(gridData, GRID_N * 2, GRID_N);

/** value noise by table: a texel holds the random values of the four corners of its cell, so one fetch replaces four hashes. The road alone asks for fifty of them per pixel */
const noiseTex = (() => {
  const N = 256, h = new Float32Array(N * N), d = new Uint8Array(N * N * 4), fr = x => x - Math.floor(x);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let a = fr(x * .1031), b = fr(y * .1031), c = a; const k = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += k; b += k; c += k; h[y * N + x] = fr((a + b) * c); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const o = (y * N + x) * 4, X = (x + 1) % N, Y = (y + 1) % N; d[o] = h[y * N + x] * 255; d[o + 1] = h[y * N + X] * 255; d[o + 2] = h[Y * N + x] * 255; d[o + 3] = h[Y * N + X] * 255; }
  const t = new THREE.DataTexture(d, N, N); t.needsUpdate = true; return t;
})();

/** Uniforms shared by reference across every material in the game. */
export const U = {
  uTime: { value: 0 }, uWet: { value: 0 }, uRain: { value: 0 }, uNight: { value: 0 },
  uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uFogCol: { value: new THREE.Color() }, uFogSun: { value: new THREE.Color() },
  uFogD: { value: 0.0006 }, uCanyon: { value: 0.55 }, uBounce: { value: new THREE.Color() },
  uLights: { value: lightTex }, uGrid: { value: gridTex }, uGridO: { value: new THREE.Vector2() },
  uNz: { value: noiseTex }, uCloudSh: { value: new THREE.Vector4() }, uCube: { value: null }, uCubeI: { value: 1 }, uMaxL: { value: 8 }, uSig: { value: 0 }, uInterior: { value: 1 },
};

export const NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h23(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yxz+33.33);return fract((q.xxy+q.yzz)*q.zyx);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
`;

const PARS = /* glsl */`
layout(location = 1) out highp vec4 gAux;
varying vec3 vWPos;
uniform float uTime,uWet,uRain,uNight,uFogD,uCanyon,uCubeI,uSig,uInterior; uniform int uMaxL;
uniform vec4 uCloudSh; uniform vec3 uSunDir,uFogCol,uFogSun,uBounce; uniform vec2 uGridO;
uniform highp sampler2D uLights,uGrid; uniform samplerCube uCube;
uniform sampler2D uNz;
${NOISE.replace(/float vn\(.*\n/, 'float vn(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);vec4 h=texelFetch(uNz,ivec2(i)&255,0);return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);}\n')}
vec3 applyFog(vec3 c,vec3 wp){
  vec3 d=wp-cameraPosition; float L=length(d); d/=max(L,1e-3);
  float h=max(wp.y+cameraPosition.y,0.)*.5; float k=uFogD*exp(-h*.0065);
  float f=1.-exp(-pow(L*k,1.25));
  vec3 fc=mix(uFogCol,uFogSun,pow(max(dot(d,uSunDir),0.),6.));
  return mix(c,fc,clamp(f,0.,1.)*step(-.4,wp.y));
}
`;

const DIRLIGHT = /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
{ DirectionalLight dl=directionalLights[0]; getDirectionalLightInfo(dl,directLight);
  if(max(dl.color.r,max(dl.color.g,dl.color.b))>.008){ // behind thick cloud the moon adds nothing anyone could see: no shadow lookups, no shading
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
  if(receiveShadow){
    vec3 a=abs(vDirectionalShadowCoord[0].xyz*2.-1.); float m=max(max(a.x,a.y),a.z); float s=1.;
    float w=smoothstep(.82,.97,m);
    if(w<1.) s=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,1.,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
    if(w>0.) s=mix(s,getShadow(directionalShadowMap[1],directionalLightShadows[1].shadowMapSize,1.,directionalLightShadows[1].shadowBias,directionalLightShadows[1].shadowRadius,vDirectionalShadowCoord[1]),w);
    directLight.color*=s;
  }
  #endif
  if(uCloudSh.z>.01){ vec2 cs=(vWPos.xz+uSunDir.xz/max(uSunDir.y,.15)*900.+uCloudSh.xy)/620.; directLight.color*=1.-uCloudSh.z*smoothstep(.46,.66,vn(cs)*.7+vn(cs*2.7+5.)*.3); }
  directLight.color*=smoothstep(-1.2,-.1,vWPos.y);
  RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
  }
}
#endif
#if defined( RE_Direct ) && !defined( NO_CLUSTER )
{ vec2 gp=fract(floor(vWPos.xz*90.)*vec2(.1031,.1030)); gp+=dot(gp,gp.yx+33.33); float gj=fract((gp.x+gp.y)*gp.x); // the seam between two cells is scattered, so a light never ends in a straight line
  ivec2 gc=ivec2(floor((vWPos.xz+(vec2(gj,fract(gj*7.31+.37))-.5)*3.6-uGridO)/${GRID_S}.));
  if(uMaxL>0&&all(greaterThanEqual(gc,ivec2(0)))&&all(lessThan(gc,ivec2(${GRID_N})))){
    vec4 ga=texelFetch(uGrid,ivec2(gc.x*2,gc.y),0),gb=texelFetch(uGrid,ivec2(gc.x*2+1,gc.y),0);
    for(int i=0;i<uMaxL;i++){
      float id=i<4?ga[i]:gb[i-4]; if(id<0.)break; int li=int(id);
      vec4 l0=texelFetch(uLights,ivec2(li,0),0),l1=texelFetch(uLights,ivec2(li,1),0),l2=texelFetch(uLights,ivec2(li,2),0);
      vec3 lv=l0.xyz-vWPos; float d2=dot(lv,lv),r=l0.w; if(d2>r*r)continue;
      float q=d2/(r*r); float att=(1.-q*q); att=att*att/(d2+.9);
      vec3 ld=lv*inversesqrt(d2);
      if(l1.w>-1.) att*=smoothstep(l1.w,l2.w,dot(-ld,l2.xyz));
      if(att<1e-4)continue;
      directLight.direction=normalize((viewMatrix*vec4(ld,0.)).xyz);
      #ifdef USE_CLEARCOAT
      if(max(dot(geometryNormal,directLight.direction),dot(geometryClearcoatNormal,directLight.direction))<=0.)continue;
      #else
      if(dot(geometryNormal,directLight.direction)<=0.)continue; // shines on the back
      #endif
      directLight.color=l1.rgb*att; directLight.visible=true;
      RE_Direct(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
    }
  }
}
#endif
`;
const SC = THREE.ShaderChunk;
const LIGHTS_BEGIN = (() => {
  const s = SC.lights_fragment_begin, a = s.indexOf('#if ( NUM_DIR_LIGHTS > 0 )'), b = s.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
  return s.slice(0, a) + DIRLIGHT + s.slice(b);
})();
// "dyn": sharp reflections from the continuously re-rendered street cubemap instead of the blurry sky PMREM.
const MAPS_DYN = SC.lights_fragment_maps.replaceAll('getIBLRadiance(', 'dynRad(');
const DYNRAD = /* glsl */`
vec3 dynRad(const in vec3 v,const in vec3 n,const in float r){
  vec3 R=reflect(-v,n); R=normalize(mix(R,n,r*r)); R=inverseTransformDirection(R,viewMatrix);
  return textureLod(uCube,vec3(R.x,R.y,R.z),sqrt(r)*6.5).rgb*uCubeI;
}`;
const LIGHTS_END = SC.lights_fragment_end + /* glsl */`
{ float amb=mix(uCanyon,1.,smoothstep(0.,70.,vWPos.y))*mix(.035,1.,smoothstep(-2.5,0.,vWPos.y));
  #ifdef AMB_SCALE
  amb*=AMB_SCALE;
  #endif
  reflectedLight.indirectDiffuse*=amb;
  #ifndef DYN
  reflectedLight.indirectSpecular*=amb;
  #endif
  reflectedLight.indirectDiffuse+=material.diffuseColor*uBounce*smoothstep(-2.,0.,vWPos.y)*(1.+uNight*.75*exp(-max(vWPos.y,0.)*.10)); // lamps and shopfronts light the street canyon from below
}`;

let uid = 0;
/** Patch any built-in three material so it takes part in the custom pipeline. */
export function patch(m, o = {}) {
  const id = 'p' + (o.key || uid++);
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, o.uniforms || {});
    let v = s.vertexShader, f = s.fragmentShader;
    v = v.replace('#include <common>', '#include <common>\nvarying vec3 vWPos;\nuniform float uTime,uWet,uNight,uRain;\n' + (o.vpars || ''));
    if (o.vNormal) v = v.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + o.vNormal);
    v = v.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (o.vBegin || ''));
    v = v.replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      wp=instanceMatrix*wp;
      #endif
      vWPos=(modelMatrix*wp).xyz; }\n` + (o.vEnd || ''));
    const std = f.includes('#include <lights_fragment_begin>');
    f = f.replace('#include <common>', `#include <common>\n${o.dyn ? '#define DYN\n' : ''}${o.defs || ''}\n` + PARS);
    const hook = (inc, code) => { if (code) f = f.replace(`#include <${inc}>`, `#include <${inc}>\n${code}`); };
    hook(std ? 'shadowmap_pars_fragment' : 'fog_pars_fragment', o.fpars);
    hook('color_fragment', o.map); hook('metalnessmap_fragment', o.rough); hook('normal_fragment_maps', o.normal); hook('emissivemap_fragment', o.emis);
    if (std) {
      f = f.replace('#include <lights_fragment_begin>', LIGHTS_BEGIN).replace('#include <lights_fragment_end>', LIGHTS_END);
      if (o.dyn) f = f.replace('#include <envmap_physical_pars_fragment>', '#include <envmap_physical_pars_fragment>\n' + DYNRAD).replace('#include <lights_fragment_maps>', MAPS_DYN);
    }
    if (o.post) f = f.replace('#include <opaque_fragment>', o.post + '\n#include <opaque_fragment>');
    const aux = (m.transparent || !std) ? 'gAux=vec4(0.);' : `gAux=vec4(normal.xy*.5+.5,roughnessFactor,${o.refl || '0.'});`;
    // keep specular spikes finite: one infinite texel would spread through bloom and indirect light
    f = f.replace('#include <fog_fragment>', `if(any(isnan(gl_FragColor.rgb)))gl_FragColor.rgb=vec3(0.); gl_FragColor.rgb=clamp(gl_FragColor.rgb,0.,${o.refl ? '9.' : '40.'}); ${o.nofog ? '' : 'gl_FragColor.rgb=applyFog(gl_FragColor.rgb,vWPos);'}\n${aux}`);
    s.vertexShader = v; s.fragmentShader = f;
    if (o.onShader) o.onShader(s);
  };
  m.customProgramCacheKey = () => id;
  return m;
}
patch.U = U;
/** standing rain beads on paint: perturbs the view-space normal and the clear coat */
export const BEADS = 'vec3 beads(vec2 p){ vec3 r=vec3(0.); for(int k=0;k<2;k++){ vec2 q=p*(k==0?46.:88.),c=floor(q); vec3 h=h23(c+float(k)*19.); vec2 d=fract(q)-.5-(h.xy-.5)*.5; float R=.12+.26*h.z,l=length(d); if(h.x+h.y>1.02&&l<R)r=vec3(d/R,smoothstep(R,R*.7,l)); } return r; }';
/** a film of water on the lacquer mirrors the street more strongly than dry clear coat */
export const wetCoat = s => { s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoatF0=vec3(mix(.04,.075,min(1.,uWet)));'); };
/** shut lines of hood and trunk lid (0 inside the groove), and the pressed glass of round head and tail lamps, in car space */
export const PANELS = `float seams(vec3 p,vec3 n){ float w=max(fwidth(p.x),max(fwidth(p.y),fwidth(p.z)))*.8,d=1.; vec2 a=abs(p.xz);
  if(abs(n.y)>.45&&p.y<1.14){ vec2 q=p.z<0.?vec2(a.x-.672,abs(p.z+1.70)-.735):vec2(a.x-.636,abs(p.z-2.27)-.40); q+=.05; d=abs(length(max(q,0.))+min(max(q.x,q.y),0.)-.05); }
  else if(abs(n.z)>.6&&p.z>0.&&p.y>.5){ vec2 q=vec2(a.x-.636,abs(p.y-.9)-.335)+.03; d=abs(length(max(q,0.))+min(max(q.x,q.y),0.)-.03); }
  return 1.-(1.-smoothstep(.0032,.0036+w,d))*min(1.,.008/w); }
float lensHead(vec3 p){ float x=abs(p.x); vec2 q=vec2(x-(x<.65?.545:.755),p.y-.735)/.085; float l=dot(q,q),fl=.70+.30*cos(q.x*30.)*smoothstep(1.,.7,abs(q.y)); fl*=.86+.14*cos(q.y*13.); return (exp(-l*6.)*1.5+.045+.10*smoothstep(.45,.95,l))*fl; }
float lensTail(vec3 p){ vec2 q=vec2(abs(p.x)-.735,p.y-(p.y>.7225?.80:.645))/.060; float l=length(q); return (.10+.42*smoothstep(.2,1.,cos(l*24.)))*(.8+.2*cos(atan(q.y,q.x)*24.))+1.5*exp(-l*l*9.); }`;
export const beadN = (o, n) => `{ float bw=min(1.,uWet*1.2)*smoothstep(9.,3.,length(vWPos-cameraPosition)); if(bw>.01){ vec3 bn=beads(abs(${n}.y)>.6?${o}.xz:abs(${n}.x)>.6?${o}.zy:${o}.xy); vec3 dv=vec3(bn.xy*bn.z*bw*.55,0.); normal=normalize(normal+dv); nonPerturbedNormal=normalize(nonPerturbedNormal+dv); } }`;

/* ---------- clustered lights ---------- */
const counts = new Uint8Array(GRID_N * GRID_N);
let n = 0;
const weights = new Float32Array(GRID_N * GRID_N * 8);
export const LightGrid = {
  begin(cx, cz) {
    n = 0; counts.fill(0); gridData.fill(-1);
    U.uGridO.value.set((Math.floor(cx / GRID_S) - GRID_N / 2) * GRID_S, (Math.floor(cz / GRID_S) - GRID_N / 2) * GRID_S);
  },
  /** Add a point light, or a spot when cosOuter > -1. Each cell keeps its eight strongest lights, brightest first. */
  add(x, y, z, radius, r, g, b, dx = 0, dy = -1, dz = 0, cosOuter = -2, cosInner = -2) {
    if (n >= MAX_LIGHTS) return;
    const ox = U.uGridO.value.x, oz = U.uGridO.value.y;
    let bx = x, bz = z, br = radius;
    if (cosOuter > 0) { const k = radius * 0.5; bx += dx * k; bz += dz * k; br = k * 1.15; }
    const x0 = Math.max(0, Math.floor((bx - br - ox) / GRID_S)), x1 = Math.min(GRID_N - 1, Math.floor((bx + br - ox) / GRID_S));
    const z0 = Math.max(0, Math.floor((bz - br - oz) / GRID_S)), z1 = Math.min(GRID_N - 1, Math.floor((bz + br - oz) / GRID_S));
    if (x1 < x0 || z1 < z0) return;
    let used = false; const lum = r * .3 + g * .6 + b * .1, r2 = br * br, yy = Math.max(0, y - 1.5) ** 2;
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) {
      const c = j * GRID_N + i, k = counts[c];
      const px = Math.max(ox + i * GRID_S, Math.min(bx, ox + (i + 1) * GRID_S)) - bx, pz = Math.max(oz + j * GRID_S, Math.min(bz, oz + (j + 1) * GRID_S)) - bz;
      const d2 = px * px + pz * pz; if (d2 > r2) continue;
      const q = d2 / r2, w = lum * (1 - q * q) ** 2 / (d2 + yy + .9), o = c * 8; let p = Math.min(k, 8); while (p > 0 && weights[o + p - 1] < w) p--; if (p > 7) continue;
      for (let m = Math.min(k, 7); m > p; m--) { gridData[o + m] = gridData[o + m - 1]; weights[o + m] = weights[o + m - 1]; }
      gridData[o + p] = n; weights[o + p] = w; if (k < 8) counts[c] = k + 1; used = true;
    }
    if (!used) return;
    const o = n * 4, W = MAX_LIGHTS * 4;
    lightData[o] = x; lightData[o + 1] = y; lightData[o + 2] = z; lightData[o + 3] = radius;
    lightData[W + o] = r; lightData[W + o + 1] = g; lightData[W + o + 2] = b; lightData[W + o + 3] = cosOuter;
    lightData[2 * W + o] = dx; lightData[2 * W + o + 1] = dy; lightData[2 * W + o + 2] = dz; lightData[2 * W + o + 3] = cosInner;
    n++;
  },
  end() { lightTex.needsUpdate = true; gridTex.needsUpdate = true; return n; },
};

/* ---------- full-screen pass helper ---------- */
const tri = new THREE.BufferGeometry();
tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const fsCam = new THREE.Camera(), fsMesh = new THREE.Mesh(tri), fsScene = new THREE.Scene();
fsMesh.frustumCulled = false; fsScene.add(fsMesh);
export function fsMaterial(frag, uniforms, defines = {}) {
  return new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, defines,
    vertexShader: 'in vec3 position; out vec2 uv; void main(){uv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'precision highp float; precision highp int; precision highp sampler2DArray; in vec2 uv; layout(location=0) out highp vec4 O;\n' + frag,
  });
}
export function fsRender(renderer, mat, target, layer) {
  fsMesh.material = mat; renderer.setRenderTarget(target, layer || 0); renderer.render(fsScene, fsCam);
}

// The atmosphere: Rayleigh, Mie and ozone scattering into a sky map, and a volumetric cloud field that is
// ray-marched into a dome map. The dome is built tile by tile over many frames and cross-faded, so the sky,
// the mirrors and every reflection read the same clouds for the price of one texture fetch.
import * as THREE from 'three';

/* ---- scattering, once for the GPU and once for the handful of colours the lights need on the CPU ---- */
const RG = 6360e3, RT = 6420e3, BR = [5.8e-6, 13.5e-6, 33.1e-6], BM = 4e-6, OZ = [.65e-6, 1.88e-6, .085e-6], HR = 8000, HM = 1200, GAIN = 18;
const SCATTER = /* glsl */`
const vec3 BR=vec3(5.8e-6,13.5e-6,33.1e-6),OZ=vec3(.65e-6,1.88e-6,.085e-6); const float BM=4e-6,RG=6360e3;
float shell(float h0,float y,float h){ float r=RG+h0,b=r*y,c=(h-h0)*(2.*RG+h+h0); return c/(b+sqrt(max(b*b+c,0.))); }
float hAt(float h0,float y,float t){ float r=RG+h0; return h0+t*y+t*t*(1.-y*y)/(2.*r); }
vec3 dens(float h){ return vec3(exp(-h/8000.),exp(-h/1200.),max(0.,1.-abs(h-25000.)/15000.)); }
vec3 ext(vec3 d,float hz){ return BR*d.x+BM*1.11*hz*d.y+OZ*d.z; }
vec3 sunT(float h,float y,float hz){ if(y<-.12)return vec3(0.); float L=shell(h,max(y,-.06),60000.),s=L/6.; vec3 o=vec3(0.); for(int i=0;i<6;i++){ float q=(float(i)+.5)/6.; q*=q; float w=2.*(float(i)+.5)/6.*s; o+=ext(dens(max(hAt(h,y,q*L),0.)),hz)*w; } return exp(-o)*smoothstep(-.10,-.005,y+h*4e-6); }
vec3 scatter(vec3 d,vec3 sd,float hz){ float y=max(d.y,.0008),L=min(shell(20.,y,60000.),9e5),mu=dot(d,sd); vec3 o=vec3(0.),s=vec3(0.); float pr=.0597*(1.+mu*mu),g=.78,pm=.0796*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5); float a=0.;
  for(int i=0;i<22;i++){ float b=(float(i)+1.)/22.; b*=b; float t=(a+b)*.5*L,w=(b-a)*L; a=b; float h=hAt(20.,y,t); vec3 dn=dens(h); vec3 e=ext(dn,hz); vec3 T=exp(-o-e*w*.5); vec3 up=normalize(vec3(d.x*t,RG+h,d.z*t)); float sy=dot(up,sd); vec3 st=sunT(h,sy,hz);
    vec3 ms=pow(max(st,1e-5),vec3(.4))*smoothstep(-.14,.08,sy)*.085; s+=T*w*((BR*dn.x*pr+BM*hz*dn.y*pm)*st+(BR*dn.x+BM*hz*dn.y)*ms); o+=e*w; } s*=${GAIN}.; s/=1.+.42*max(s.r,max(s.g,s.b)); return max(mix(vec3(dot(s,vec3(.25,.6,.15))),s,1.+.55*smoothstep(.22,.03,sd.y)),0.); }`;
const shell = (h0, y, h) => { const b = (RG + h0) * y, c = (h - h0) * (2 * RG + h + h0); return c / (b + Math.sqrt(Math.max(b * b + c, 0))); }, hAt = (h0, y, t) => h0 + t * y + t * t * (1 - y * y) / (2 * (RG + h0)), sst = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
const ext = (h, hz) => { const r = Math.exp(-h / HR), m = Math.exp(-h / HM), o = Math.max(0, 1 - Math.abs(h - 25000) / 15000); return [0, 1, 2].map(i => BR[i] * r + BM * 1.11 * hz * m + OZ[i] * o); };
export function sunT(h, y, hz) { if (y < -.12) return [0, 0, 0]; const L = shell(h, Math.max(y, -.06), 6e4), o = [0, 0, 0]; for (let i = 0; i < 6; i++) { let q = (i + .5) / 6; const w = 2 * q * L / 6; q *= q; const e = ext(Math.max(hAt(h, y, q * L), 0), hz); for (let k = 0; k < 3; k++) o[k] += e[k] * w; } const f = sst(-.10, -.005, y + h * 4e-6); return o.map(v => Math.exp(-v) * f); }
export function scatter(d, sd, hz) {
  const y = Math.max(d.y, .0008), L = Math.min(shell(20, y, 6e4), 9e5), mu = d.dot(sd), pr = .0597 * (1 + mu * mu), g = .78, pm = .0796 * (1 - g * g) / Math.pow(1 + g * g - 2 * g * mu, 1.5), o = [0, 0, 0], s = [0, 0, 0]; let a = 0;
  for (let i = 0; i < 22; i++) { let b = (i + 1) / 22; b *= b; const t = (a + b) * .5 * L, w = (b - a) * L; a = b; const h = hAt(20, y, t), r = Math.exp(-h / HR), m = Math.exp(-h / HM) * hz, e = ext(h, hz), ux = d.x * t, uz = d.z * t, uy = RG + h, l = Math.hypot(ux, uy, uz), sy = (ux * sd.x + uy * sd.y + uz * sd.z) / l, st = sunT(h, sy, hz), q = sst(-.14, .08, sy) * .085;
    for (let k = 0; k < 3; k++) { s[k] += Math.exp(-o[k] - e[k] * w * .5) * w * ((BR[k] * r * pr + BM * m * pm) * st[k] + (BR[k] * r + BM * m) * Math.pow(Math.max(st[k], 1e-5), .4) * q); o[k] += e[k] * w; } }
  const m = 1 + .42 * GAIN * Math.max(...s), q = s.map(v => v * GAIN / m), l = q[0] * .25 + q[1] * .6 + q[2] * .15, k = 1 + .55 * sst(.22, .03, sd.y); return q.map(v => Math.max(0, l + (v - l) * k));
}

/* ---- tiling Perlin-Worley volume ---- */
const NOISE3 = /* glsl */`uniform float uZ; vec3 h33(vec3 p){ p=fract(p*vec3(.1031,.1030,.0973)); p+=dot(p,p.yxz+33.33); return fract((p.xxy+p.yxx)*p.zyx); }
float wo(vec3 p,float f){ p*=f; vec3 i=floor(p),q=fract(p); float m=1.; for(int x=-1;x<2;x++)for(int y=-1;y<2;y++)for(int z=-1;z<2;z++){ vec3 o=vec3(x,y,z),r=o+h33(mod(i+o,f)+f*3.1)-q; m=min(m,dot(r,r)); } return 1.-sqrt(m); }
float gr(vec3 i,vec3 q,vec3 o,float f){ return dot(h33(mod(i+o,f)+f*1.7)*2.-1.,q-o); }
float pe(vec3 p,float f){ p*=f; vec3 i=floor(p),q=fract(p),u=q*q*q*(q*(q*6.-15.)+10.); vec2 e=vec2(0.,1.); return mix(mix(mix(gr(i,q,e.xxx,f),gr(i,q,e.yxx,f),u.x),mix(gr(i,q,e.xyx,f),gr(i,q,e.yyx,f),u.x),u.y),mix(mix(gr(i,q,e.xxy,f),gr(i,q,e.yxy,f),u.x),mix(gr(i,q,e.xyy,f),gr(i,q,e.yyy,f),u.x),u.y),u.z); }
void main(){ vec3 p=vec3(u,uZ); float pn=0.,a=1.,f=4.; for(int i=0;i<4;i++){ pn+=a*pe(p,f); f*=2.; a*=.55; } pn=clamp(pn*.62+.5,0.,1.); float w1=wo(p,4.),w2=wo(p,8.),w3=wo(p,16.),w4=wo(p,32.); float wf=w1*.6+w2*.27+w3*.13; float pw=clamp((pn-(wf-1.)*.9)/(1.-(wf-1.)*.9),0.,1.); o=vec4(mix(pn*wf*1.55,pw,.35),wf,w2*.6+w3*.28+w4*.12,pn); }`;

/* ---- clouds ---- */
export const DOME = /* glsl */`vec2 domeUV(vec3 d){ float l=length(d.xz); float e=acos(clamp(d.y,0.,1.))*.63662; return d.xz/max(l,1e-5)*min(e,.996)*.5+.5; }`;
export const skyUV = /* glsl */`vec2 skyUV(vec3 d){ return vec2(atan(d.z,d.x)*.1591549+.5,sqrt(clamp(asin(clamp(d.y,0.,1.))*.63662,0.,1.))*.985+.0075); }`;
export const CITY = /* glsl */`uniform vec3 uCity; uniform vec2 uSq; vec3 cityAt(vec2 w){ vec2 q=(w-uSq)/vec2(1500.,1300.); float k=exp(-dot(q,q)); return uCity*(1.+k*vec3(1.1,.95,1.9)); }`;
const CLOUD = /* glsl */`precision highp sampler3D; uniform sampler3D tN; uniform sampler2D tS,tP; uniform vec3 uSd,uSunC,uAmbT,uAmbB,uHaze; uniform vec4 uL,uM; uniform vec2 uOff,uWind; uniform float uSize,uSeed,uKeep,uT; ${SCATTER} ${skyUV} ${CITY}
// uL: base, top, coverage, density   uM: middle layer, cirrus, storm, haze
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
float rm(float x,float a,float b){ return clamp((x-a)/(b-a),0.,1.); }
vec2 field(vec2 w){ float a=texture(tN,vec3(w/31000.,.31)).a,b=texture(tN,vec3(w.yx/11700.+.37,.73)).r; float c=rm(a*.62+b*.55,.25,.85); return vec2(clamp(uL.z*1.18-.18+(c-.5)*(1.25-uL.z*.72),0.,1.),texture(tN,vec3(w/17000.+.6,.12)).g); }
// c: coverage, kind and ragged base at this place, shared by all light samples taken around it
vec3 place(vec2 w){ vec2 c=field(w); return vec3(c,c.x<.02?0.:(texture(tN,vec3(w/5200.,.45)).g-.45)*(.05+.22*uL.z*uL.z)); }
float cloud(vec3 p,float h,float t,vec3 c,bool fine){ float f=(h-uL.x)/(uL.y-uL.x)-c.z; if(c.x<.02||f<0.||f>1.)return 0.; vec2 w=p.xz+uWind*(1.+f*.35); float top=mix(.34,1.,c.y*c.y*.6+c.x*.4); float pr=smoothstep(0.,.07,f)*smoothstep(top,top*.42,f); vec3 q=vec3(w.x,h*1.25,w.y);
  float s=texture(tN,q/6300.).r*.68+texture(tN,q.zyx/2350.+.21).r*.32; float d=rm(s*pr,1.-c.x*.86,1.)*c.x; if(d<=0.)return 0.;
  if(fine){ float far=exp(-t/26000.); vec3 e=texture(tN,q/820.+vec3(0.,uT*.0006,0.)).rgb; float er=mix(e.b,1.-e.b,clamp(f*5.,0.,1.)); d=rm(d,er*.34*far+.02,1.); if(far>.5){ float e2=texture(tN,q.yzx/235.+.5).g; d=rm(d,(1.-e2)*.16*(far-.5)*2.,1.); } }
  return d*mix(.55,1.5,f)*uL.w; }
float hg(float m,float g){ return .0796*(1.-g*g)/pow(1.+g*g-2.*g*m,1.5); }
void main(){ vec2 P=gl_FragCoord.xy/uSize*2.-1.; float r=length(P); if(r>1.01){ o=vec4(0.,0.,0.,1.); return; } float th=min(r,.9995)*1.570796; vec3 d=vec3(P.x/max(r,1e-5)*sin(th),cos(th),P.y/max(r,1e-5)*sin(th)); float y=max(d.y,.001);
  float mu=dot(d,uSd),T=1.; vec3 C=vec3(0.); float ph=mix(hg(mu,.78),hg(mu,-.18),.42)+.02,ph1=mix(hg(mu,.4),hg(mu,-.1),.4); vec3 sky=textureLod(tS,skyUV(d),0.).rgb+uHaze*exp(-y*4.);
  float j=fract(ign(gl_FragCoord.xy)+uSeed*.618034);
  // curtains of rain under the base
  if(uM.z>.01&&y<.5){ float tb=min(shell(30.,y,uL.x),16000.); for(int i=0;i<5;i++){ float t=1800.+(float(i)+j)*2900.; if(t>tb)break; vec2 w=uOff+d.xz*t+uWind*.8; float c=smoothstep(.50,.70,texture(tN,vec3(w/9000.,.55)).a)*uM.z; float st=.72+.5*(texture(tN,vec3(atan(d.z,d.x)*5.+float(i)*.3,y*.35,.2)).b-.4); float a=c*st*.34*smoothstep(.0,.25,1.-t*y/uL.x+.2); C+=T*a*(uAmbT*.34+sky*.22+cityAt(w)*.5); T*=1.-a; } }
  float t0=shell(30.,y,uL.x),t1=min(shell(30.,y,uL.y),t0+mix(26000.,9000.,smoothstep(0.,.35,y))); float n=float(NS),dt=(t1-t0)/n,t=t0+dt*j,tc=0.,wc=0.;
  if(t0<95000.)for(int i=0;i<NS;i++){ if(T<.012)break; vec3 p=vec3(uOff.x+d.x*t,0.,uOff.y+d.z*t); float h=hAt(30.,y,t); vec3 pl=place(p.xz+uWind); float de=cloud(p,h,t,pl,true);
    if(de>.001){ float f=(h-uL.x)/(uL.y-uL.x),od=0.,ls=70.; vec3 q=p; float qh=h; for(int k=0;k<5;k++){ float m=ls*.5; q+=uSd*m; qh+=uSd.y*m; od+=cloud(vec3(q.x,0.,q.z),qh,t,pl,k<2&&t<16000.)*ls; q+=uSd*m; qh+=uSd.y*m; ls*=2.; }
      float s=de*.034,tau=od*.034; vec3 L=uSunC*(ph*exp(-tau)+ph1*.55*exp(-tau*.32)+.030*exp(-tau*.09))*(1.-.55*exp(-de*9.)*max(0.,.5-mu*.5)); float dn=cloud(p,h-130.,t,pl,false)*1.5,upw=cloud(p,h+380.,t,pl,false)*2.; float ao=mix(.22,1.,f*f*.5+f*.5)*(.35+.65*exp(-upw*1.5)); L+=uAmbT*ao*.17*(1.-.5*de)+uAmbB*(1.-f)*.07; L+=cityAt(p.xz)*(.10+.90*exp(-f*6.))*exp(-dn*3.4)*(.45+.55*exp(-de*3.))*.80;
      if(uL.z>.8){ vec2 mw=p.xz+uWind; float ma=texture(tN,vec3(mw/5200.,.45)).g*.55+texture(tN,vec3(mw/1900.+.3,.62)).r*.50+texture(tN,vec3(mw.yx/12500.,.2)).a*.35; L*=mix(1.,clamp(1.95-2.3*smoothstep(.38,.98,ma),.22,1.9),(.55+.45*uM.z)*smoothstep(.8,.92,uL.z)); } // thick and thin places of a closed deck
      float a=exp(-s*dt); vec3 S=L*(1.-a)*4.6; C+=T*S; tc+=t*T*(1.-a); wc+=T*(1.-a); T*=a; }
    t+=dt; }
  // the air between here and the cloud
  if(wc>.001){ float aer=1.-exp(-(tc/wc)/mix(42000.,13000.,clamp(uM.w*.25,0.,1.))); C=mix(C,sky*(1.-T),aer); }
  // altocumulus and cirrus, far above and thin
  if(T>.02)for(int k=0;k<2;k++){ float am=k==0?uM.x:uM.y; if(am<.01)continue; float hh=k==0?4600.:9200.,tt=shell(30.,y,hh); vec2 w=uOff+d.xz*tt+uWind*(k==0?1.5:2.4); float n1,n2; vec2 sh=uSd.xz*(k==0?260.:500.);
    if(k==0){ float c=texture(tN,vec3(w/26000.,.9)).a; n1=texture(tN,vec3(w/3600.,.2)).b*.6+texture(tN,vec3(w.yx/9000.,.5)).r*.6; n2=texture(tN,vec3((w+sh)/3600.,.2)).b*.6+texture(tN,vec3((w+sh).yx/9000.,.5)).r*.6; float th0=1.12-am*.62-(c-.5)*.9; n1=rm(n1,th0,th0+.42); n2=rm(n2,th0,th0+.42); }
    else { vec2 v=vec2(dot(w,vec2(.83,.56)),dot(w,vec2(-.56,.83))); v.y+=(texture(tN,vec3(w/64000.,.4)).a-.5)*7000.; float c=texture(tN,vec3(w/41000.,.15)).a; n1=texture(tN,vec3(v.x/34000.,v.y/9500.,.6)).a*.62+texture(tN,vec3(v.x/12000.,v.y/2600.,.8)).a*.28+texture(tN,vec3(v.x/4300.,v.y/900.,.3)).a*.14; n1=rm(n1,.50-(c-.5)*.9,1.15); n1*=n1*1.5; n2=n1*.6; }
    float a=(1.-exp(-n1*(k==0?3.2:1.5)))*min(1.,am*1.4)*smoothstep(.0,.06,y); float li=exp(-n2*2.2); vec3 L=uSunC*(ph*1.5*li+ph1*.9*li+.05)*(k==0?1.5:1.1)+uAmbT*.34+cityAt(w)*.10; float aer=1.-exp(-tt/mix(90000.,26000.,clamp(uM.w*.25,0.,1.))); L=mix(L,sky,aer); C+=T*a*L; T*=1.-a; }
  vec4 R=vec4(C,T); if(uKeep>0.)R=mix(R,texelFetch(tP,ivec2(gl_FragCoord.xy),0),uKeep); o=any(isnan(R))?vec4(0.,0.,0.,1.):R; }`;

const V = 'out vec2 u; void main(){ u=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.); gl_Position=vec4(u*2.-1.,0.,1.); }';
const mk = (f, uniforms, defines = {}) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: 'precision highp float; ' + V, fragmentShader: 'precision highp float; precision highp int; in vec2 u; out vec4 o; ' + f, uniforms, defines, depthTest: false, depthWrite: false });
const LV = { low: [512, 8, 30, 48], medium: [768, 6, 44, 64], high: [1024, 8, 60, 96], ultra: [1536, 12, 76, 128], cinema: [1536, 12, 88, 128] };

export class Atmosphere {
  constructor(r) {
    this.r = r; this.cam = new THREE.Camera(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)); this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.mesh);
    const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.sky = new THREE.WebGLRenderTarget(256, 128, { ...o, wrapS: THREE.RepeatWrapping });
    this.u = { tN: { value: null }, tS: { value: this.sky.texture }, tP: { value: null }, uSd: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uAmbT: { value: new THREE.Color() }, uAmbB: { value: new THREE.Color() }, uHaze: { value: new THREE.Color() }, uCity: { value: new THREE.Color() }, uSq: { value: new THREE.Vector2() }, uL: { value: new THREE.Vector4(1200, 2800, .4, 1) }, uM: { value: new THREE.Vector4() }, uOff: { value: new THREE.Vector2() }, uWind: { value: new THREE.Vector2() }, uSize: { value: 1 }, uSeed: { value: 0 }, uKeep: { value: 0 }, uT: { value: 0 } };
    this.skyM = mk(SCATTER + ' uniform vec3 uS; uniform float uH; void main(){ float a=(u.x-.5)*6.2831853,v=clamp((u.y-.0075)/.985,0.,1.),e=v*v*1.570796; o=vec4(scatter(vec3(cos(e)*cos(a),sin(e),cos(e)*sin(a)),uS,uH),1.); }', { uS: { value: new THREE.Vector3() }, uH: { value: 1 } });
    this.out = { tA: { value: null }, tB: { value: null }, uF: { value: 1 }, tSky: { value: this.sky.texture } }; this.k = 0; this.seed = 0;
  }
  draw(m, t, layer) { this.mesh.material = m; this.r.setRenderTarget(t, layer); this.r.render(this.sc, this.cam); }
  setQuality(n) {
    const [S, N, NS, V3] = LV[n] || LV.medium; if (this.N === N && this.S === S) return; const r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.S = S; this.N = N; const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.d?.forEach(t => t.dispose()); this.d = [0, 1, 2].map(() => new THREE.WebGLRenderTarget(S, S, o)); this.cm?.dispose(); this.cm = mk(CLOUD, this.u, { NS }); this.u.uSize.value = S;
    if (!this.vol || this.vol.width !== V3) { this.vol?.dispose(); const v = this.vol = new THREE.WebGL3DRenderTarget(V3, V3, V3, { depthBuffer: false }); const t = v.texture; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; const m = mk(NOISE3, { uZ: { value: 0 } }); for (let z = 0; z < V3; z++) { m.uniforms.uZ.value = (z + .5) / V3; this.draw(m, v, z); } m.dispose(); this.u.tN.value = t; }
    this.k = 0; this.fresh = true; r.setRenderTarget(old); r.autoClear = ac;
  }
  /** new sun or new air: refresh the scattering map */
  light(sd, hz) { const r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; this.skyM.uniforms.uS.value.copy(sd); this.skyM.uniforms.uH.value = hz; this.draw(this.skyM, this.sky); r.setRenderTarget(old); r.autoClear = ac; }
  /** d[0] is the older dome, d[1] the newer one, d[2] is being built */
  step() {
    if (this.fresh) { this.fresh = false; this.whole(2); return; }
    const n = this.N * this.N, i = this.k++, T = this.d[2], s = this.S / this.N, r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; if (i === 0) this.begin(.55);
    const x = Math.floor(i % this.N * s), y = Math.floor((i / this.N | 0) * s); T.scissorTest = true; T.scissor.set(x, y, Math.ceil(s) + 1, Math.ceil(s) + 1); this.draw(this.cm, T); T.scissorTest = false; this.out.uF.value = Math.min(1, (i + 1) / n);
    if (this.k >= n) { this.k = 0; this.d.push(this.d.shift()); this.show(); this.out.uF.value = 0; } r.setRenderTarget(old); r.autoClear = ac;
  }
  begin(keep) { this.u.uSeed.value = ++this.seed % 64; this.u.uKeep.value = keep; this.u.tP.value = this.d[1].texture; this.next?.(); }
  show() { this.out.tA.value = this.d[0].texture; this.out.tB.value = this.d[1].texture; }
  whole(n) { const r = this.r, old = r.getRenderTarget(), ac = r.autoClear; r.autoClear = false; for (let i = 0; i < n; i++) { this.begin(i ? i / (i + 1) : 0); this.d[2].scissorTest = false; this.draw(this.cm, this.d[2]); this.d.push(this.d.shift()); } this.show(); this.out.uF.value = 1; this.k = 0; r.setRenderTarget(old); r.autoClear = ac; }
}

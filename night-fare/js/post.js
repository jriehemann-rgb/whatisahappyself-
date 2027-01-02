// HDR post pipeline: main pass (colour + aux MRT, MSAA) -> AO + one-bounce indirect light -> SSR ->
// volumetric light -> composite -> motion blur -> depth of field -> bloom -> tonemap/grade -> FXAA.
import * as THREE from 'three';
import { U, NOISE, fsMaterial, fsRender, GRID_N, GRID_S } from './gfx.js';

const HF = THREE.HalfFloatType, LENS = .13; // how strongly the lens bends the picture
const COMMON = /* glsl */`
uniform sampler2D tC,tA; uniform highp sampler2D tD; uniform vec4 uPj; uniform vec2 uPx; uniform mat4 uCamW; uniform float uF;
float vz(vec2 q){return -uPj.w/(textureLod(tD,q,0.).r*2.-1.+uPj.z);}
vec3 vp(vec2 q,float z){return vec3((q*2.-1.)*-z/uPj.xy,z);}
vec3 nrm(vec2 q){vec2 n=textureLod(tA,q,0.).xy*2.-1.;return vec3(n,sqrt(max(0.,1.-dot(n,n))));}
float ign(vec2 p){return fract(52.9829189*fract(dot(p+uF*vec2(5.588,3.17),vec2(.06711056,.00583715))));}
`;
const AO = COMMON + /* glsl */`
void main(){ float z=vz(uv); if(z<-420.){O=vec4(0,0,0,1);return;}
  vec3 p=vp(uv,z),n=nrm(uv); float R=min(2.4,.16+-z*.28), rs=min(R*uPj.y*.5/-z,.16); float a0=ign(gl_FragCoord.xy)*6.2832, occ=0.; vec3 gi=vec3(0.); float asp=uPj.x/uPj.y;
  for(int i=0;i<NS;i++){ float k=(float(i)+.5)/float(NS),a=a0+k*6.2832*2.4; vec2 o=vec2(cos(a)*asp,sin(a))*rs*k*(.4+.6*k)*1.25; vec2 q=uv+o; if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)continue;
    vec3 v=vp(q,vz(q))-p; float d=length(v)+1e-4,c=max(dot(n,v)/d-.06,0.),f=1.-clamp(d/R,0.,1.); occ+=c*f*(2.-f);
    #ifdef GI
    gi+=min(textureLod(tC,q,0.).rgb,vec3(6.))*c*f*max(dot(nrm(q),-v/d)+.15,0.);
    #endif
  }
  O=vec4(gi*(2.2/float(NS)),clamp(1.-occ*2.1/float(NS),0.,1.)); }`;
const BLUR = COMMON + /* glsl */`uniform sampler2D tS; uniform vec2 uDir; uniform float uDep;
void main(){ float z=vz(uv); vec4 s=vec4(0.); float w=0.; for(int i=-3;i<=3;i++){ vec2 q=uv+uDir*float(i); float k=exp(-float(i*i)*.16)*max(0.,1.-abs(vz(q)-z)/(uDep*-z+.02)); s+=textureLod(tS,q,0.)*k; w+=k; } O=w>0.?s/w:textureLod(tS,uv,0.); }`;
const SSR = COMMON + /* glsl */`uniform samplerCube uCube;
void main(){ vec4 a=textureLod(tA,uv,0.); O=vec4(0.); if(a.w<.012)return; float z=vz(uv); if(z<-260.)return;
  vec3 p=vp(uv,z),n=nrm(uv),v=normalize(p); float j=ign(gl_FragCoord.xy), j2=fract(j*7.13+.37); n=normalize(n+vec3(j-.5,0.,0.)*a.z*.10+vec3(0.,(j2-.5),0.)*a.z*.38);
  vec3 r=reflect(v,n); if(dot(r,v)<-.35)return; p+=n*(.02-z*.0012);
  float t=0.,st=.10-z*.010; vec2 hq=vec2(-1.); float ph=0.,pt=0.;
  for(int i=0;i<NS;i++){ pt=t; t+=st*(i==0?j+.2:1.); st*=GR; vec3 q=p+r*t; if(q.z>-.1)break; vec2 s=(q.xy*uPj.xy/-q.z)*.5+.5; if(s.x<0.||s.y<0.||s.x>1.||s.y>1.)break;
    float dz=vz(s)-q.z; if(dz>0.&&dz<st*1.15+.35){ float lo=pt,hi=t; for(int k=0;k<5;k++){ float m=(lo+hi)*.5; vec3 qq=p+r*m; vec2 ss=(qq.xy*uPj.xy/-qq.z)*.5+.5; if(vz(ss)-qq.z>0.)hi=m; else lo=m; hq=ss; } t=hi; break; } }
  if(hq.x<0.)return; vec2 e=smoothstep(vec2(0.),vec2(.12,.08),hq)*smoothstep(vec2(0.),vec2(.12,.04),1.-hq); float c=e.x*e.y*smoothstep(190.,70.,t);
  vec3 rw=mat3(uCamW)*r; vec3 fb=textureLod(uCube,rw,sqrt(a.z)*6.5).rgb; vec3 h=min(textureLod(tC,hq,0.).rgb,vec3(7.));
  O=vec4((h-fb)*c,c); }`;
const VOL = COMMON + /* glsl */`#include <packing>
uniform sampler2D tS0,tS1; uniform mat4 uM0,uM1; uniform vec3 uSunDir,uSunCol; uniform float uDen; uniform highp sampler2D uLights,uGrid; uniform vec2 uGridO; uniform float uLoc;
float sh(vec3 w){ vec4 c=uM0*vec4(w,1.); vec3 q=abs(c.xyz*2.-1.); if(max(q.x,max(q.y,q.z))<.99)return step(c.z-.0004,unpackRGBAToDepth(textureLod(tS0,c.xy,0.))); c=uM1*vec4(w,1.); q=abs(c.xyz*2.-1.); if(max(q.x,max(q.y,q.z))<.99)return step(c.z-.001,unpackRGBAToDepth(textureLod(tS1,c.xy,0.))); return 1.; }
void main(){ float z=vz(uv); vec3 ro=uCamW[3].xyz, p=vp(uv,z); float L=min(length(p),170.); vec3 rd=normalize(mat3(uCamW)*p); float dt=L/float(NS),t=dt*ign(gl_FragCoord.xy); float mu=dot(rd,uSunDir),g=.72; float ph=.035+.14*(1.-g*g)/pow(1.+g*g-2.*g*mu,1.5); vec3 s=vec3(0.);
  for(int i=0;i<NS;i++){ vec3 w=ro+rd*t; if(w.y>-.3){ float d=exp(-max(w.y,0.)*.022)*dt*uDen; if(uSunCol.r+uSunCol.g>.016)s+=uSunCol*sh(w)*ph*d;
      if(uLoc>0.&&t<90.){ ivec2 gc=ivec2(floor((w.xz-uGridO)/${GRID_S}.)); if(all(greaterThanEqual(gc,ivec2(0)))&&all(lessThan(gc,ivec2(${GRID_N})))){ vec4 ga=texelFetch(uGrid,ivec2(gc.x*2,gc.y),0);
        for(int k=0;k<3;k++){ float id=ga[k]; if(id<0.)break; vec4 a=texelFetch(uLights,ivec2(int(id),0),0),b=texelFetch(uLights,ivec2(int(id),1),0),c=texelFetch(uLights,ivec2(int(id),2),0); vec3 l=a.xyz-w; float d2=dot(l,l); float q=d2/(a.w*a.w); if(q>1.)continue; float at=(1.-q)*(1.-q)/(d2+1.5); if(b.w>-1.)at*=smoothstep(b.w,c.w,dot(-normalize(l),c.xyz)); s+=b.rgb*at*d*uLoc; } } } }
    t+=dt; } O=vec4(s,1.); }`;
const COMP = COMMON + /* glsl */`uniform sampler2D tAO,tR,tV; uniform float uAO,uR,uV;
void main(){ vec3 c=min(textureLod(tC,uv,0.).rgb,vec3(60.)); if(any(isnan(c)))c=vec3(0.); vec4 a=textureLod(tA,uv,0.); float z=vz(uv);
  if(uAO>0.){ vec4 o=textureLod(tAO,uv,0.); float l=dot(c,vec3(.33)); float k=mix(o.a,1.,clamp(l*.16,0.,.75)); k=mix(1.,k,smoothstep(400.,180.,-z)); c=c*mix(1.,k,uAO)+o.rgb*.20*smoothstep(200.,60.,-z); }
  if(uR>0.&&a.w>.01){ vec3 r=vec3(0.); float w=0.; float ja=ign(gl_FragCoord.xy); for(int i=0;i<22;i++){ float fi=(float(i)+.5)/22.,an=(float(i)+ja)*2.39996; vec2 q=uv+vec2(cos(an),sin(an)*2.3)*sqrt(fi)*uPx*(2.1+a.z*7.); vec3 s=textureLod(tR,q,0.).rgb; float k=step(.01,textureLod(tA,q,0.).w)/((1.+abs(vz(q)-z))*(1.+.35*max(0.,max(s.r,max(s.g,s.b))))); r+=s*k; w+=k; } c+=max(r/max(w,1e-3),-c)*a.w; }
  if(uV>0.){ vec3 v=vec3(0.); float w=0.; for(int i=0;i<4;i++){ vec2 q=uv+(vec2(i&1,i>>1)*2.-1.)*uPx*1.6; float k=1./(.04+abs(vz(q)-z)/-z); v+=textureLod(tV,q,0.).rgb*k; w+=k; } c+=v/w; }
  O=vec4(max(c,0.),1.); if(any(isnan(O))||any(isinf(O)))O=vec4(0.,0.,0.,1.); }`;
const MB = COMMON + /* glsl */`uniform mat4 uPrev,uCar; uniform float uS;
void main(){ float z=vz(uv); vec3 w=(uCamW*vec4(vp(uv,z),1.)).xyz; vec3 k=(uCar*vec4(w,1.)).xyz; float own=step(abs(k.x),1.25)*step(abs(k.z),2.72)*step(.05,k.y)*step(k.y,1.78); vec3 c=textureLod(tC,uv,0.).rgb; if(own>.5){O=vec4(c,1.);return;}
  vec4 q=uPrev*vec4(w,1.); vec2 v=(uv-(q.xy/q.w*.5+.5))*uS; if(q.w<=0.)v=vec2(0.); float l=length(v); if(l>.055)v*=.055/l; if(l<.0008){O=vec4(c,1.);return;} float j=ign(gl_FragCoord.xy)-.5; vec3 s=c; float n=1.;
  for(int i=0;i<NS;i++){ vec2 p=uv+v*((float(i)+.5+j)/float(NS)-.5); float zz=vz(p); float ok=step(-z*.35,-zz)*step(-zz>2.2?0.:1.,0.); s+=min(textureLod(tC,p,0.).rgb,vec3(20.))*ok; n+=ok; } O=vec4(s/n,1.); }`;
/** how far out of focus anything gets inside a block of 8 x 8 pixels; where that stays below the nearest sample, blurring would return the pixel unchanged */
const TILE = COMMON + /* glsl */`uniform float uFoc,uAp,uMaxC; void main(){ ivec2 b=ivec2(gl_FragCoord.xy)*8,m=textureSize(tD,0)-1; float a=0.; for(int y=0;y<8;y++)for(int x=0;x<8;x++){ float z=-uPj.w/(texelFetch(tD,min(b+ivec2(x,y),m),0).r*2.-1.+uPj.z); a=max(a,clamp(abs(1./-z-1./uFoc)*uAp,0.,uMaxC)); } O=vec4(a/uMaxC); }`;
const DOF = COMMON + /* glsl */`uniform sampler2D tT; uniform float uFoc,uAp,uMaxC; float coc(float z){return clamp(abs(1./-z-1./uFoc)*uAp,0.,uMaxC);}
void main(){ float z=vz(uv),c=coc(z); vec3 s=textureLod(tC,uv,0.).rgb; { ivec2 b=ivec2(gl_FragCoord.xy)/8,e=textureSize(tT,0)-1; float k=0.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++)k=max(k,texelFetch(tT,clamp(b+ivec2(x,y),ivec2(0),e),0).r); if(k<.79*sqrt(.5/float(NS))){ O=vec4(s,1.); return; } } float w=1.; float a=ign(gl_FragCoord.xy)*6.28; for(int i=0;i<NS;i++){ float r=sqrt((float(i)+.5)/float(NS)); a+=2.39996; vec2 q=uv+vec2(cos(a)*uPj.x/uPj.y,sin(a))*r*uMaxC; float cz=vz(q),cq=coc(cz); float k=smoothstep(r*uMaxC*.8,r*uMaxC*1.1+1e-5,cz<z-.05?min(c,cq):cq)*smoothstep(0.,.0006,max(c,cq)); s+=min(textureLod(tC,q,0.).rgb,vec3(18.))*k; w+=k; } O=vec4(s/w,1.); }`;
const DOWN = /* glsl */`uniform sampler2D tS; uniform vec2 uPx; uniform float uK; vec3 s(float x,float y){vec3 c=min(textureLod(tS,uv+vec2(x,y)*uPx,0.).rgb,vec3(60.)); return uK>0.?c*max(0.,1.-uK/max(1e-3,max(c.r,max(c.g,c.b))))/(1.+.09*max(c.r,max(c.g,c.b))):c;}
void main(){ O=vec4(s(0.,0.)*.125+(s(-2.,2.)+s(2.,2.)+s(-2.,-2.)+s(2.,-2.))*.03125+(s(0.,2.)+s(-2.,0.)+s(2.,0.)+s(0.,-2.))*.0625+(s(-1.,1.)+s(1.,1.)+s(-1.,-1.)+s(1.,-1.))*.125,1.); }`;
const UP = /* glsl */`uniform sampler2D tS,tB; uniform vec2 uPx; uniform float uK; vec3 s(float x,float y){return textureLod(tS,uv+vec2(x,y)*uPx,0.).rgb;}
void main(){ vec3 c=(s(0.,0.)*4.+(s(-1.,0.)+s(1.,0.)+s(0.,-1.)+s(0.,1.))*2.+s(-1.,-1.)+s(1.,-1.)+s(-1.,1.)+s(1.,1.))/16.; O=vec4(textureLod(tB,uv,0.).rgb+c*uK,1.); }`;
/** eye adaptation: one pixel that follows the mean luminance of the picture */
const EYE = /* glsl */`uniform sampler2D tC,tP; uniform float uExp,uDt,uCut; void main(){ float s=0.,w=0.; for(int y=0;y<9;y++)for(int x=0;x<14;x++){ vec2 p=(vec2(x,y)+.5)/vec2(14.,9.),d=p-vec2(.5,.45); float k=exp(-dot(d,d)*3.); s+=log2(max(dot(min(textureLod(tC,p,0.).rgb*uExp,vec3(6.)),vec3(.2126,.7152,.0722)),.002))*k; w+=k; } float L=exp2(s/w),T=clamp(pow(.105/L,.34),.78,1.34),P=texelFetch(tP,ivec2(0),0).r; if(!(P>.1&&P<4.)||uCut>.5)P=T; O=vec4(mix(P,T,1.-exp(-uDt*(T>P?1.1:2.6))),0.,0.,1.); }`;
const FINAL = NOISE + /* glsl */`uniform sampler2D tE; uniform sampler2D tC,tB; uniform float uExp,uBl,uT,uNight,uVig,uCA,uLens,uFade,uFlash; uniform vec2 uRes;
vec3 gt(vec3 x){ const float P=1.,a=1.05,m=.22,l=.4,c=1.28,b=0.; float l0=((P-m)*l)/a,S0=m+l0,S1=m+a*l0,C2=(a*P)/(P-S1),CP=-C2/P; vec3 w0=1.-smoothstep(vec3(0.),vec3(m),x),w2=step(vec3(m+l0),x),w1=1.-w0-w2; vec3 T=m*pow(x/m,vec3(c))+b,S=P-(P-S1)*exp(CP*(x-S0)),L=m+a*(x-m); return T*w0+L*w1+S*w2; }
/** a wide lens: lines bow outwards towards the rim, the corners stay where they are so nothing empty shows, and the colours part a little there */
void main(){ vec2 d=uv-.5; float r2=dot(d,d),as=uRes.x/uRes.y,rr=(d.x*d.x*as*as+d.y*d.y)/(.25*as*as+.25); vec2 q=.5+d*(1.+uLens*rr)/(1.+uLens),o=d*r2*uCA; vec3 c=vec3(textureLod(tC,q+o,0.).r,textureLod(tC,q,0.).g,textureLod(tC,q-o,0.).b); c+=textureLod(tB,q,0.).rgb*uBl; c*=uExp*texelFetch(tE,ivec2(0),0).r;
  float l=dot(c,vec3(.2126,.7152,.0722)); c=mix(vec3(l),c,1.07); c=mix(c,c*vec3(.93,.985,1.10),smoothstep(.35,0.,l)*.55*uNight); 
  c*=1.-uVig*smoothstep(.12,.62,r2*1.15); c=max(c,0.); vec3 t=gt(c); t=mix(t,vec3(1.)-exp(-c*1.1),.15); c=pow(clamp(t,0.,1.),vec3(1./2.2)); c=mix(c,c*c*(3.-2.*c),.18);
  c+=(h21(uv*uRes+fract(uT)*97.)-.5)*.009; O=vec4(mix(c,vec3(1.),uFlash)*uFade,1.); }`;
const FXAA = /* glsl */`uniform sampler2D tC; uniform vec2 uPx; uniform float uSh; float L(vec2 p){return dot(textureLod(tC,p,0.).rgb,vec3(.299,.587,.114));}
/** contrast-adaptive sharpening: brings back what scaling to the screen softens; quiet on hard edges, so no halos */
vec3 sharp(vec3 c,float mn,float mx){ vec3 n=textureLod(tC,uv+vec2(0.,-1.)*uPx,0.).rgb,s=textureLod(tC,uv+vec2(0.,1.)*uPx,0.).rgb,e=textureLod(tC,uv+vec2(1.,0.)*uPx,0.).rgb,w=textureLod(tC,uv+vec2(-1.,0.)*uPx,0.).rgb; vec3 lo=min(min(n,s),min(e,w)),hi=max(max(n,s),max(e,w)); float k=uSh*(1.-.7*smoothstep(.12,.55,mx-mn)); return clamp(c+(c-(n+s+e+w)*.25)*k,min(lo,c)-.02,max(hi,c)+.02); }
void main(){ vec3 m=textureLod(tC,uv,0.).rgb; float lm=dot(m,vec3(.299,.587,.114)),a=L(uv+vec2(-.5,-.5)*uPx),b=L(uv+vec2(.5,-.5)*uPx),c=L(uv+vec2(-.5,.5)*uPx),d=L(uv+vec2(.5,.5)*uPx); float mn=min(lm,min(min(a,b),min(c,d))),mx=max(lm,max(max(a,b),max(c,d))); if(mx-mn<max(.035,mx*.10)){O=vec4(sharp(m,mn,mx),1.);return;}
  vec2 dr=vec2(-((a+b)-(c+d)),((a+c)-(b+d))); float red=max((a+b+c+d)*.03125,.0078); dr=clamp(dr/(min(abs(dr.x),abs(dr.y))+red),-8.,8.)*uPx; vec3 A=.5*(textureLod(tC,uv+dr*(1./3.-.5),0.).rgb+textureLod(tC,uv+dr*(2./3.-.5),0.).rgb),B=A*.5+.25*(textureLod(tC,uv-dr*.5,0.).rgb+textureLod(tC,uv+dr*.5,0.).rgb); float lb=dot(B,vec3(.299,.587,.114)); O=vec4(sharp(lb<mn||lb>mx?A:B,mn,mx),1.); }`;

export class Post {
  constructor(renderer) {
    this.r = renderer; this.scale = 1; this.prev = new THREE.Matrix4(); this.hasPrev = false; this.frame = 0;
    this.opts = { dof: 0, focus: 20, fade: 1, flash: 0, expMul: 1, carInv: new THREE.Matrix4(), mb: 1 };
  }
  setQuality(q) { this.q = q; this.build(); }
  size(w, h) { this.w = w; this.h = h; this.build(); }
  build() {
    if (!this.w || !this.q) return; this.dispose();
    const q = this.q, W = Math.max(2, Math.round(this.w * this.scale)), H = Math.max(2, Math.round(this.h * this.scale)); this.W = W; this.H = H;
    const rt = (w, h, t = HF, f = THREE.LinearFilter) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: t, minFilter: f, magFilter: f, depthBuffer: false });
    this.main = new THREE.WebGLRenderTarget(W, H, { count: 2, type: HF, samples: q.msaa, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.main.textures[1].type = THREE.UnsignedByteType; this.main.textures[1].minFilter = this.main.textures[1].magFilter = THREE.NearestFilter;
    this.main.depthTexture = new THREE.DepthTexture(W, H, THREE.FloatType); this.main.depthTexture.minFilter = this.main.depthTexture.magFilter = THREE.NearestFilter;
    const h2 = [W / 2, H / 2]; this.rts = [this.a = rt(W, H), this.b = rt(W, H), this.ldr = rt(W, H, THREE.UnsignedByteType)];
    this.rts.push(this.e0 = rt(1, 1), this.e1 = rt(1, 1)); this.cut = 1; if (q.ao) this.rts.push(this.ao0 = rt(...h2), this.ao1 = rt(...h2));
    if (q.ssr) this.rts.push(this.sr = rt(W * q.ssr, H * q.ssr));
    if (q.vol) this.rts.push(this.vo = rt(W / 2.5, H / 2.5), this.vo1 = rt(W / 2.5, H / 2.5));
    if (q.dof) this.rts.push(this.ti = rt(Math.ceil(W / 8), Math.ceil(H / 8), HF, THREE.NearestFilter));
    this.mips = []; let w = W / 2, h = H / 2; for (let i = 0; i < 6 && h > 6; i++) { this.mips.push({ d: rt(w, h), u: rt(w, h) }); w /= 2; h /= 2; } this.mips.forEach(m => this.rts.push(m.d, m.u));
    const u = this.u = { tC: { value: null }, tA: { value: this.main.textures[1] }, tD: { value: this.main.depthTexture }, uPj: { value: new THREE.Vector4() }, uPx: { value: new THREE.Vector2(1 / W, 1 / H) }, uCamW: { value: new THREE.Matrix4() }, uF: { value: 0 } };
    const M = (f, x = {}, d = {}) => fsMaterial(f, { ...u, tC: { value: null }, ...x }, d);
    this.m = {
      ao: q.ao && M(AO, {}, { NS: q.ao, ...(q.gi ? { GI: 1 } : {}) }), blur: M(BLUR, { tS: { value: null }, uDir: { value: new THREE.Vector2() }, uDep: { value: .05 } }),
      ssr: q.ssr && M(SSR, { uCube: U.uCube }, { NS: q.ssrSteps, GR: q.ssrSteps > 50 ? '1.08' : q.ssrSteps > 30 ? '1.13' : '1.22' }),
      vol: q.vol && M(VOL, { tS0: { value: null }, tS1: { value: null }, uM0: { value: null }, uM1: { value: null }, uSunDir: U.uSunDir, uSunCol: { value: new THREE.Color() }, uDen: { value: 0 }, uLights: U.uLights, uGrid: U.uGrid, uGridO: U.uGridO, uLoc: { value: 0 } }, { NS: q.vol }),
      comp: M(COMP, { tAO: { value: null }, tR: { value: null }, tV: { value: null }, uAO: { value: 0 }, uR: { value: 0 }, uV: { value: 0 } }),
      mb: M(MB, { uPrev: { value: this.prev }, uCar: { value: this.opts.carInv }, uS: { value: 1 } }, { NS: q.mb || 6 }), tile: M(TILE, { uFoc: { value: 10 }, uAp: { value: 0 }, uMaxC: { value: .006 } }), dof: M(DOF, { tT: { value: null }, uFoc: { value: 10 }, uAp: { value: 0 }, uMaxC: { value: .006 } }, { NS: q.dof || 10 }),
      down: fsMaterial(DOWN, { tS: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: 0 } }), up: fsMaterial(UP, { tS: { value: null }, tB: { value: null }, uPx: { value: new THREE.Vector2() }, uK: { value: .8 } }),
      eye: fsMaterial(EYE, { tC: { value: null }, tP: { value: null }, uExp: { value: 1 }, uDt: { value: 0 }, uCut: { value: 1 } }), fin: fsMaterial(FINAL, { tE: { value: null }, tC: { value: null }, tB: { value: null }, uExp: { value: 1 }, uBl: { value: .05 }, uT: U.uTime, uNight: U.uNight, uVig: { value: .42 }, uCA: { value: .010 }, uLens: { value: LENS }, uFade: { value: 1 }, uFlash: { value: 0 }, uRes: { value: new THREE.Vector2(W, H) } }),
      fxaa: fsMaterial(FXAA, { tC: { value: null }, uPx: { value: new THREE.Vector2(1 / W, 1 / H) }, uSh: { value: .55 + 1.6 * (1 - Math.min(1, this.scale)) } }),
    };
  }
  dispose() { this.main?.depthTexture?.dispose(); this.main?.dispose(); this.rts?.forEach(r => r.dispose()); if (this.m) Object.values(this.m).forEach(m => m && m.dispose()); }
  render(scene, cam, sky, exposure, dt) {
    const r = this.r, q = this.q, m = this.m, u = this.u, o = this.opts; this.frame++;
    r.setRenderTarget(this.main); r.clear(); r.render(scene, cam);
    const e = cam.projectionMatrix.elements; u.uPj.value.set(e[0], e[5], e[10], e[14]); u.uCamW.value.copy(cam.matrixWorld); u.uF.value = this.frame % 8;
    const col = this.main.textures[0], F = (mat, t) => fsRender(r, mat, t);
    if (m.ao) { m.blur.uniforms.uDep.value = .05; m.ao.uniforms.tC.value = col; F(m.ao, this.ao0); const b = m.blur.uniforms; b.tS.value = this.ao0.texture; b.uDir.value.set(2 / this.W, 0); F(m.blur, this.ao1); b.tS.value = this.ao1.texture; b.uDir.value.set(0, 2 / this.H); F(m.blur, this.ao0); }
    const wetOn = U.uWet.value > .03 || q.ssrDry; if (m.ssr && wetOn) { m.ssr.uniforms.tC.value = col; F(m.ssr, this.sr); }
    const ready = sky.near.shadow.map && sky.far.shadow.map;
    if (m.vol && ready) { const v = m.vol.uniforms; v.tS0.value = sky.near.shadow.map.texture; v.tS1.value = sky.far.shadow.map.texture; v.uM0.value = sky.near.shadow.matrix; v.uM1.value = sky.far.shadow.matrix; v.uSunCol.value.copy(sky.near.color).multiplyScalar(sky.near.intensity); v.uDen.value = .0026 + U.uNight.value * .0016 + U.uRain.value * .006 + U.uWet.value * .001; v.uLoc.value = U.uNight.value * .09; F(m.vol, this.vo); const b = m.blur.uniforms; b.uDep.value = .25; for (const k of [1, 2]) { b.tS.value = this.vo.texture; b.uDir.value.set(k * 2.5 / this.W, 0); F(m.blur, this.vo1); b.tS.value = this.vo1.texture; b.uDir.value.set(0, k * 2.5 / this.H); F(m.blur, this.vo); } }
    const c = m.comp.uniforms; c.tC.value = col; c.tAO.value = this.ao0?.texture; c.uAO.value = m.ao ? 1 : 0; c.tR.value = this.sr?.texture; c.uR.value = m.ssr && wetOn ? 1 : 0; c.tV.value = this.vo?.texture; c.uV.value = m.vol && ready ? 1 : 0; F(m.comp, this.a);
    let src = this.a, dst = this.b; const swap = () => { const t = src; src = dst; dst = t; };
    if (q.mb && o.mb > 0 && this.hasPrev) { m.mb.uniforms.tC.value = src.texture; m.mb.uniforms.uS.value = o.mb * Math.min(1.2, (1 / 60) / Math.max(dt, 1 / 240)) * .62; F(m.mb, dst); swap(); }
    if (q.dof && o.dof > 0) { const d = m.dof.uniforms; d.tC.value = src.texture; d.uFoc.value = o.focus; d.uAp.value = o.dof; d.uMaxC.value = o.maxC || .006; const t = m.tile.uniforms; t.uFoc.value = o.focus; t.uAp.value = o.dof; t.uMaxC.value = d.uMaxC.value; F(m.tile, this.ti); d.tT.value = this.ti.texture; F(m.dof, dst); swap(); }
    this.prev.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); this.hadPrev = this.hasPrev; this.hasPrev = true;
    let s = src; const d = m.down.uniforms; this.mips.forEach((mp, i) => { d.tS.value = s.texture; d.uPx.value.set(1 / s.width, 1 / s.height); d.uK.value = i ? 0 : .55 / exposure; F(m.down, mp.d); s = mp.d; });
    const up = m.up.uniforms; for (let i = this.mips.length - 2; i >= 0; i--) { up.tS.value = s.texture; up.tB.value = this.mips[i].d.texture; up.uPx.value.set(1 / s.width, 1 / s.height); F(m.up, this.mips[i].u); s = this.mips[i].u; }
    const f = m.fin.uniforms; f.tC.value = src.texture; f.tB.value = s.texture; f.uExp.value = exposure * o.expMul; f.uBl.value = .050 + U.uRain.value * .022 + U.uNight.value * .012; { const y = m.eye.uniforms; y.tC.value = src.texture; y.tP.value = this.e0.texture; y.uExp.value = exposure; y.uDt.value = dt; y.uCut.value = this.cut || !this.hadPrev ? 1 : 0; F(m.eye, this.e1); const t = this.e0; this.e0 = this.e1; this.e1 = t; this.cut = 0; f.tE.value = this.e0.texture; } f.uFade.value = o.fade; f.uFlash.value = o.flash; f.uCA.value = q.ca ? .006 : 0;
    F(m.fin, this.ldr); m.fxaa.uniforms.tC.value = this.ldr.texture; F(m.fxaa, null);
  }
}

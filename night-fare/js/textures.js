// All textures are generated at start-up: facades and asphalt on the GPU, signs and billboards on a 2D canvas.
import * as THREE from 'three';
import { NOISE, fsMaterial, fsRender } from './gfx.js';
import { PHOTO, FPH, MEAN } from './real.js';

/** Facade styles: bay width, floor height (m) and the window rectangle inside one bay. Order = texture array layer. */
export const FACADES = [
  { k: 'tenement', bw: 2.7, fh: 3.3, r: [.27, .2, .73, .8], ro: .1 }, { k: 'prewar', bw: 3.1, fh: 3.3, r: [.2, .2, .8, .79], ro: .1 },
  { k: 'limestone', bw: 2.7, fh: 3.7, r: [.2, .2, .8, .86], ro: .08 }, { k: 'deco', bw: 2.3, fh: 3.6, r: [.24, .26, .76, .9], ro: .08 },
  { k: 'blueglass', bw: 1.55, fh: 3.9, r: [.035, .25, .965, .985], ro: .03 }, { k: 'bronze', bw: 1.6, fh: 3.9, r: [.07, .22, .93, .97], ro: .05 },
  { k: 'ribbon', bw: 3.4, fh: 3.0, r: [.02, .33, .98, .83], ro: .07 }, { k: 'concrete', bw: 3.2, fh: 3.6, r: [.14, .17, .86, .87], ro: .07 },
  { k: 'castiron', bw: 2.7, fh: 4.1, r: [.17, .1, .83, .84], ro: .08 }, { k: 'silver', bw: 1.7, fh: 4.0, r: [.05, .05, .95, .97], ro: .03 },
  { k: 'party', bw: 4, fh: 4, r: [0, 0, 0, 0], ro: 1 }, { k: 'brownstone', bw: 2.5, fh: 3.5, r: [.25, .14, .75, .82], ro: .1 },
];

const FAC = NOISE + PHOTO + /* glsl */`
uniform vec4 uFP; uniform vec3 uFM; vec3 phot(vec2 p){ vec2 q=p*.25*uFP.xy; return phA(q,uFP.z,dFdx(uv)*uFP.xy,dFdy(uv)*uFP.xy)/uFM; }
uniform int uSt,uOut; uniform vec4 uR; uniform vec2 uSz;
float pv(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(mod(i,n)),h21(mod(i+vec2(1,0),n)),f.x),mix(h21(mod(i+vec2(0,1),n)),h21(mod(i+vec2(1,1),n)),f.x),f.y);}
float pf(vec2 p,float n){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*pv(p,n);p*=2.;n*=2.;a*=.5;}return s;}
float bx(vec2 p,vec4 r,float e){vec2 a=smoothstep(r.xy-e,r.xy+e,p)*(1.-smoothstep(r.zw-e,r.zw+e,p));return a.x*a.y;}
struct S{float h;vec3 c;float r;float m;};
void brick(inout S s,vec2 q,vec2 cnt,vec3 a,vec3 b,vec3 mo){ vec2 g=q*cnt; float row=floor(g.y); g.x+=.5*mod(row,2.); vec2 id=vec2(mod(floor(g.x),cnt.x*4.),mod(row,cnt.y*4.)),f=fract(g); float e=min(min(f.x,1.-f.x)*uSz.x/cnt.x,min(f.y,1.-f.y)*uSz.y/cnt.y); float k=smoothstep(.003,.009,e); float n=h21(id+3.1); s.c=mix(mo,mix(a,b,n)*(.82+.36*h21(id+9.)),k); s.h=0.; s.c=mix(a,b,.45)*mix(vec3(1.),phot(q),1.); s.r=.86; }
void win(inout S s,vec2 f,vec4 r,float dep,vec3 fr,float fw,int kind){ // recessed window with frame, sash and sill
  float in0=bx(f,r,.004); if(in0<=0.)return; vec2 q=(f-r.xy)/(r.zw-r.xy); vec2 sz=(r.zw-r.xy)*uSz; vec2 e=min(q,1.-q)*sz; float ed=min(e.x,e.y); float g=smoothstep(fw,fw+.012,ed);
  if(kind==1){g*=smoothstep(.02,.034,abs(q.y-.5)*sz.y);} if(kind==2){g*=smoothstep(.02,.034,abs(q.y-.5)*sz.y)*smoothstep(.03,.045,abs(q.x-.5)*sz.x);} if(kind==3){g*=smoothstep(.018,.03,abs(q.x-.5)*sz.x)*smoothstep(.018,.03,abs(q.y-.72)*sz.y);} if(kind==4){g*=smoothstep(.02,.03,abs(fract(q.x*2.)-.5)*sz.x*.5);}
  s.h=mix(s.h,-dep+(1.-g)*.05,in0); s.c=mix(s.c,mix(fr,vec3(.03),g),in0); s.r=mix(s.r,mix(.45,.06,g),in0); s.m=g*in0; }
S sty(vec2 p){ vec2 q=p,f=fract(p),c=floor(p); S s; s.h=0.;s.c=vec3(.5);s.r=.85;s.m=0.; float n=pf(p*3.,12.),fine=pf(p*40.,160.);
  if(uSt==0){ brick(s,p,vec2(13.,44.),vec3(.34,.115,.075),vec3(.46,.19,.12),vec3(.36,.31,.27)); vec4 l=vec4(uR.x-.05,uR.w,uR.z+.05,uR.w+.075); float k=bx(f,l,.004)+bx(f,vec4(uR.x-.06,uR.y-.045,uR.z+.06,uR.y),.004); s.c=mix(s.c,vec3(.52,.47,.40)*(.8+.3*n),min(k,1.)); s.h=mix(s.h,.07,min(k,1.)); win(s,f,uR,.16,vec3(.20,.21,.20),.05,1); }
  else if(uSt==1){ brick(s,p,vec2(15.,44.),vec3(.50,.38,.25),vec3(.62,.50,.35),vec3(.50,.45,.38)); float k=bx(f,vec4(uR.x-.03,uR.y-.05,uR.z+.03,uR.y),.004); float band=bx(f,vec4(-1.,.93,2.,.985),.004)*step(c.y,.5); s.c=mix(s.c,vec3(.66,.60,.50),max(k,band)); s.h=mix(s.h,.06,max(k,band)); win(s,f,uR,.15,vec3(.10,.13,.11),.05,2); }
  else if(uSt==2){ vec2 g=p*vec2(2.,5.); g.x+=.5*mod(floor(g.y),2.); vec2 e=min(fract(g),1.-fract(g))*uSz/vec2(2.,5.); float j=smoothstep(.004,.012,min(e.x,e.y)); s.c=vec3(.60,.555,.475)*phot(p)*(.84+.3*n)*(.93+.1*h21(mod(floor(g),vec2(8.,20.))))*mix(.7,1.,j); s.h=j*.01; float sp=bx(f,vec4(uR.x,-.02,uR.z,uR.y),.006)+bx(f,vec4(uR.x,uR.w,uR.z,1.02),.006); s.h-=sp*.12; s.c=mix(s.c,vec3(.20,.215,.20)*(.8+.4*n),sp*.9); win(s,f,uR,.28,vec3(.13,.14,.13),.05,1); }
  else if(uSt==3){ float pier=1.-bx(f,vec4(uR.x,-1.,uR.z,2.),.01); float fl=.5+.5*cos((f.x)*6.2832*5.); s.c=vec3(.57,.52,.44)*phot(p)*(.82+.32*n); s.h=pier*(.10+.022*fl); s.c*=.86+.14*fl; vec2 z=(f-vec2(.5,.08))*vec2(1.,1.5); float zig=step(.5,fract((abs(z.x)+f.y)*7.)); s.c=mix(mix(vec3(.16,.13,.11),vec3(.33,.25,.15),zig),s.c,pier); s.h-=(1.-pier)*(.12-.02*zig); win(s,f,uR,.26,vec3(.17,.13,.09),.04,1); }
  else if(uSt==4){ s.c=vec3(.055,.095,.125)*(.9+.2*h21(c)); s.r=.12; s.h=0.; vec2 e=min(f,1.-f)*uSz; float mu=1.-smoothstep(.028,.036,min(e.x,abs(f.y-uR.y)*uSz.y)); win(s,f,uR,.0,vec3(.36,.40,.43),.012,0); s.c=mix(s.c,vec3(.42,.46,.50),mu); s.h+=mu*.07; s.r=mix(s.r,.32,mu); s.m*=1.-mu; }
  else if(uSt==5){ vec2 e=min(f,1.-f)*uSz; s.c=vec3(.030,.024,.019); s.r=.25; win(s,f,uR,.02,vec3(.055,.042,.03),.03,0); float mu=1.-smoothstep(.05,.06,e.x); s.c=mix(s.c,vec3(.085,.062,.042),mu); s.h+=mu*.16; s.r=mix(s.r,.38,mu); s.m*=1.-mu; }
  else if(uSt==6){ brick(s,p,vec2(17.,40.),vec3(.66,.65,.62),vec3(.74,.73,.70),vec3(.55,.54,.52)); float k=bx(f,vec4(-1.,uR.y-.05,2.,uR.y),.004); s.c=mix(s.c,vec3(.6,.6,.58),k); s.h=mix(s.h,.05,k); win(s,f,uR,.11,vec3(.50,.51,.52),.045,4); }
  else if(uSt==7){ s.c=vec3(.42,.405,.38)*phot(p)*(.72+.45*n); float fr=1.-bx(f,vec4(uR.x-.05,uR.y-.05,uR.z+.05,uR.w+.05),.012); s.h=fr*.20; s.c*=mix(.72,1.,fr); float tie=length(fract(f*vec2(4.,4.))-.5); s.h-=.01*(1.-smoothstep(.03,.05,tie))*fr; win(s,f,uR,.18,vec3(.09,.09,.09),.05,4); }
  else if(uSt==8){ s.c=vec3(.66,.645,.60)*(.85+.25*n); float cx=abs(f.x-.5)*2.; float col=smoothstep(.72,.74,cx)*(1.-smoothstep(.97,.99,cx)); float rd=sqrt(max(0.,1.-pow((cx-.855)/.125,2.))); s.h=col*rd*.20*step(.08,f.y)*step(f.y,.84); float cap=bx(f,vec4(-1.,.82,2.,.88),.006)+bx(f,vec4(-1.,.0,2.,.05),.006); s.h=max(s.h,cap*.24); float cor=bx(f,vec4(-1.,.93,2.,1.01),.005); s.h=max(s.h,cor*.30); vec4 r=uR; vec2 w=(f-vec2(.5,r.w-.17))*uSz; float arch=step(length(vec2(w.x,max(w.y,0.)*1.5)),(r.z-r.x)*.5*uSz.x); S t=s; win(t,f,r,.22,vec3(.56,.54,.5),.06,2); if(arch>.5)s=t; }
  else if(uSt==9){ vec2 e=min(f,1.-f)*uSz; s.c=vec3(.46,.48,.50); s.r=.3; win(s,f,uR,.01,vec3(.55,.57,.6),.015,0); float fin=1.-smoothstep(.035,.045,e.x); s.h+=fin*.24; s.c=mix(s.c,vec3(.66,.68,.70),fin); s.m*=1.-fin; float fr=smoothstep(.0,.35,f.y-uR.y); s.c=mix(s.c,vec3(.35,.40,.44),(1.-fr)*s.m*.5); s.m*=mix(.35,1.,fr); }
  else if(uSt==10){ brick(s,p,vec2(20.,54.),vec3(.30,.13,.09),vec3(.40,.21,.15),vec3(.36,.33,.30)); float pt=smoothstep(.45,.62,pf(p*1.,4.)); s.c=mix(s.c,vec3(.42,.38,.34)*(.8+.4*n),pt*.55); s.c*=.75+.4*pf(vec2(p.x*6.,p.y*.5+3.),24.); }
  else { s.c=vec3(.235,.13,.09)*phot(p)*(.8+.4*n); vec2 g=p*vec2(1.5,6.); float j=smoothstep(.01,.03,min(fract(g.y),1.-fract(g.y))); s.h=j*.004; float hood=bx(f,vec4(uR.x-.09,uR.w+.01,uR.z+.09,uR.w+.09),.005); float sur=bx(f,vec4(uR.x-.05,uR.y-.05,uR.z+.05,uR.w+.01),.005); s.h=max(s.h,sur*.05); s.h=max(s.h,hood*.17); s.c*=1.+.25*max(hood,sur); win(s,f,uR,.15,vec3(.07,.05,.04),.055,1); }
  // grime: streaks below sills and general soot
  float st=pf(vec2(p.x*22.,p.y*1.2),88.); if(s.m<.5)s.c*=mix(1.,.62+.5*st,.40*smoothstep(.9,.1,f.y))*(.86+.24*pf(p*1.5+4.,6.));
  return s; }
void main(){ vec2 p=uv*4.; S s=sty(p); if(uOut==0){O=vec4(sqrt(clamp(s.c,0.,1.)),s.m);return;} vec2 e=vec2(4./1024.,0.); float hx=sty(p+e.xy).h-sty(p-e.xy).h,hy=sty(p+e.yx).h-sty(p-e.yx).h; vec2 g=vec2(hx/(2.*e.x*uSz.x),hy/(2.*e.x*uSz.y))*.9; vec3 n=normalize(vec3(-g,1.)); float ao=clamp(1.-(max(sty(p+vec2(0.,.03)).h,max(sty(p+vec2(.03,0.)).h,sty(p-vec2(.03,0.)).h))-s.h)*2.2,.35,1.); O=vec4(n.xy*.5+.5,s.r,ao); }`;

const ASPH = NOISE + /* glsl */`
float pv(vec2 p,float n){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(mod(i,n)),h21(mod(i+vec2(1,0),n)),f.x),mix(h21(mod(i+vec2(0,1),n)),h21(mod(i+vec2(1,1),n)),f.x),f.y);}
vec2 vo(vec2 p,float n){vec2 i=floor(p),f=fract(p);float d=9.;float id=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),c=mod(i+g,n);vec2 o=h23(c).xy;float q=length(g+o-f);if(q<d){d=q;id=h21(c+7.);}}return vec2(d,id);}
float ht(vec2 p){vec2 a=vo(p*110.,110.),b=vo(p*220.,220.);return (1.-a.x)*.75*(.4+.6*a.y)+(1.-b.x)*.35;}
void main(){ vec2 e=vec2(1./1024.,0.); float h=ht(uv); vec2 g=vec2(ht(uv+e.xy)-ht(uv-e.xy),ht(uv+e.yx)-ht(uv-e.yx)); vec3 n=normalize(vec3(-g*1.1,1.)); vec2 a=vo(uv*110.,110.); float al=.5+.5*(a.y-.5)*smoothstep(.55,.2,a.x)+.25*(pv(uv*16.,16.)-.5)+.2*(pv(uv*400.,400.)-.5); O=vec4(n.xy*.5+.5,al,clamp(h,0.,1.)); }`;

export function bakeGPU(r, size, ph) {
  const mk = () => { const t = new THREE.WebGLArrayRenderTarget(size, size, FACADES.length, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 8 }); return t; };
  const A = mk(), B = mk(), m = fsMaterial(FAC, { uSt: { value: 0 }, uOut: { value: 0 }, uR: { value: new THREE.Vector4() }, uSz: { value: new THREE.Vector2() }, uFP: { value: new THREE.Vector4() }, uFM: { value: new THREE.Vector3() }, ...ph });
  [A, B].forEach((t, o) => FACADES.forEach((f, i) => { t.texture.generateMipmaps = i === FACADES.length - 1; m.uniforms.uSt.value = i; m.uniforms.uOut.value = o; m.uniforms.uR.value.set(...f.r); m.uniforms.uSz.value.set(f.bw, f.fh); m.uniforms.uFP.value.set(FPH[i][1], FPH[i][2], FPH[i][0], 0); m.uniforms.uFM.value.set(...MEAN[FPH[i][0]]); fsRender(r, m, t, i); }));
  const asph = new THREE.WebGLRenderTarget(1024, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 16 });
  const am = fsMaterial(ASPH, {}); fsRender(r, am, asph); m.dispose(); am.dispose(); r.setRenderTarget(null);
  return { ph, facA: A.texture, facB: B.texture, asphalt: asph.texture };
}

/* ---------- canvas atlases ---------- */
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
const tex = (c, srgb = true) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; return t; };
const fit = (g, s, x, y, w, px, font) => { g.font = font.replace('$', px); const m = g.measureText(s).width; g.save(); g.translate(x, y); if (m > w) g.scale(w / m, 1); g.fillText(s, 0, 0); g.restore(); };

export const SHOPS = ['LUCKY SLICE PIZZA', 'GOLDEN WOK', 'HALAL CORNER', 'MOE\'S BAGELS', '24 HR DELI GROCERY', 'NAILS & SPA', 'CHECKS CASHED', 'LAUNDROMAT', 'IRISH PUB', 'RAMEN HOUSE', 'CITY PHARMACY', 'VINTAGE RECORDS', 'FLOWERS', 'TATTOO', 'STEAK HOUSE', 'PAWN & LOAN', 'ESPRESSO BAR', 'DINER', 'LIQUORS', 'SHOE REPAIR', 'COMEDY CELLAR', 'JAZZ CLUB', 'TACOS EL REY', 'BARBER SHOP', 'BOOKS', 'DUMPLING BAR', 'PARKING', 'HARDWARE', 'OPTICAL', 'DONUTS', 'SUSHI KAI', 'HOTEL', 'THEATRE', 'CURRY ROW', 'CIGARS', 'BOXING GYM', 'FRESH JUICE', 'ELECTRONICS', 'SOUVENIRS', 'CAMERA SHOP', 'TAILOR', 'BURGER STAND', 'BODEGA', 'PSYCHIC', 'DRY CLEANERS', 'GALLERY', 'BROADWAY GIFTS', 'FALAFEL', 'BAKERY', 'WINE & SPIRITS', 'KARAOKE', 'NOODLE SHOP', 'DENIM CO', 'SHOE SHINE', 'PET SUPPLY', 'GREEN GROCER', 'BIKE SHOP', 'HOT DOGS', 'CREPES', 'SANDWICHES', 'ICE CREAM', 'SMOKE SHOP', 'RADIO REPAIR', 'THE OYSTER ROOM'];
export function shopAtlas() {
  const [c, g] = canvas(2048, 2048), pal = [['#b3121d', '#fff'], ['#0d0d0f', '#ffd9a0'], ['#f2efe6', '#b3121d'], ['#0e3b2e', '#f4e9c8'], ['#f5c518', '#111'], ['#16325c', '#fff'], ['#1a1a1a', '#ff3b30'], ['#fff', '#111'], ['#3a1f14', '#f3dcb4'], ['#0b0b0e', '#7fe3ff'], ['#c8102e', '#ffe08a'], ['#0b0b0e', '#ff6fae']];
  const fonts = ['700 $px "Barlow Condensed"', 'italic 700 $px Georgia,serif', '700 $px "Overpass"', '700 $px Georgia,serif', '600 $px "Barlow Condensed"'];
  g.textAlign = 'center'; g.textBaseline = 'middle';
  SHOPS.forEach((s, i) => { const x = (i % 4) * 512, y = (i >> 2) * 128, [b, f] = pal[(i * 7) % pal.length]; const gr = g.createLinearGradient(0, y, 0, y + 128); gr.addColorStop(0, b); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(x, y, 512, 128); g.strokeStyle = f; g.globalAlpha = .5; g.lineWidth = 3; g.strokeRect(x + 9, y + 9, 494, 110); g.globalAlpha = 1; g.fillStyle = f; fit(g, s, x + 256, y + 68, 440, 82, fonts[i % fonts.length]); });
  return tex(c);
}
/** Street-name and traffic-sign atlas: 8 x 32 cells of 256x64. */
export const streetLabels = new Map();
export function streetAtlas(names) {
  const [c, g] = canvas(2048, 2048); g.textAlign = 'center'; g.textBaseline = 'middle';
  const all = [...names, '>ONE WAY', '<ONE WAY', 'NO STANDING', 'BUS LANE', 'SPEED LIMIT 25', 'SUBWAY', 'TAXI', 'DO NOT BLOCK', 'BRIDGE', 'TUNNEL', 'NO PARKING', 'STOP HERE', 'BQE', 'FDR DRIVE', 'PRESS', 'CONSTRUCTION'];
  all.slice(0, 256).forEach((s, i) => {
    const x = (i % 8) * 256, y = (i >> 3) * 64, sp = i >= names.length; streetLabels.set(s, i); let bg = '#0b6b3a', fg = '#fff';
    if (/ONE WAY/.test(s)) { bg = '#111'; } else if (/NO |STOP/.test(s)) { bg = '#fff'; fg = '#c1121f'; } else if (/SPEED|BUS/.test(s)) { bg = '#fff'; fg = '#111'; } else if (/SUBWAY|PRESS/.test(s)) bg = '#111'; else if (/TAXI/.test(s)) { bg = '#fff3b0'; fg = '#111'; } else if (/CONSTR|BLOCK/.test(s)) { bg = '#ff7a00'; fg = '#111'; }
    g.fillStyle = bg; g.fillRect(x, y, 256, 64); g.fillStyle = fg; g.strokeStyle = fg; g.lineWidth = 2.5; g.strokeRect(x + 4, y + 4, 248, 56);
    if (/ONE WAY/.test(s)) { const d = s[0] === '>' ? 1 : -1, m = x + 128; g.beginPath(); g.moveTo(m - 112 * d, y + 20); g.lineTo(m + 78 * d, y + 20); g.lineTo(m + 78 * d, y + 9); g.lineTo(m + 116 * d, y + 32); g.lineTo(m + 78 * d, y + 55); g.lineTo(m + 78 * d, y + 44); g.lineTo(m - 112 * d, y + 44); g.fill(); g.fillStyle = '#111'; fit(g, 'ONE WAY', m - 12 * d, y + 34, 150, 27, '700 $px "Overpass"'); }
    else fit(g, s, x + 128, y + 36, 226, sp ? 36 : 44, '700 $px "Overpass"');
  });
  return tex(c);
}
/** Sixteen fictional full-colour campaigns for the LED walls. */
export function adAtlas() {
  const [c, g] = canvas(2048, 2048); g.textAlign = 'center'; g.textBaseline = 'middle';
  const A = [['VOLTA', 'DRIVE THE NIGHT', '#ff2a1f', '#1a0205', 'car'], ['AURELLE', 'eau de minuit', '#f6c77d', '#3a1420', 'bottle'], ['NORTH&PINE', 'MADE FOR WEATHER', '#dfe9ee', '#1e4a63', 'peaks'], ['KOLA 9', 'ICE COLD SINCE NINE', '#fff', '#d10a1b', 'dots'], ['ECLIPSE', 'THE MUSICAL', '#ffdf8f', '#08060f', 'sun'], ['MONO', 'sound, reduced.', '#111', '#f1efe9', 'rings'], ['HALCYON AIR', 'NEW YORK TO EVERYWHERE', '#fff', '#1266d6', 'plane'], ['PULSE', 'RUN THE GRID', '#111', '#f7ff3c', 'bars'], ['LUMEN PHONE 5', 'SEE IN THE DARK', '#c9f6ff', '#06121c', 'phone'], ['THE LAST FERRY', 'IN CINEMAS FRIDAY', '#ffb199', '#141b3a', 'moon'], ['SAINT MERCER', 'AUTUMN', '#f7f3ee', '#8a2f2b', 'bars'], ['GOOD EGG', 'BREAKFAST ALL DAY', '#2b1600', '#ffc629', 'egg'], ['ORBIT TV', 'EVERYTHING. ON.', '#fff', '#7a1fff', 'rings'], ['CITY BALLET', 'WINTER SEASON', '#fff', '#c03a5b', 'sun'], ['METRO NEWS', 'LIVE FROM THE SQUARE', '#fff', '#b00d17', 'news'], ['NIGHT FARE', 'NEW YORK RUNS ALL NIGHT', '#fff', '#0a0a0c', 'car']];
  A.forEach(([t, s, fg, bg, k], i) => {
    const X = (i % 4) * 512, Y = (i >> 2) * 512; g.save(); g.beginPath(); g.rect(X, Y, 512, 512); g.clip(); g.translate(X, Y); const mix = (a, h) => { g.globalAlpha = a; g.fillStyle = h; };
    let q = g.createLinearGradient(0, 0, 512, 512); q.addColorStop(0, bg); q.addColorStop(1, bg); g.fillStyle = q; g.fillRect(0, 0, 512, 512); q = g.createRadialGradient(256, 200, 10, 256, 230, 380); q.addColorStop(0, 'rgba(255,255,255,.30)'); q.addColorStop(1, 'rgba(0,0,0,.38)'); g.fillStyle = q; g.fillRect(0, 0, 512, 512); g.fillStyle = g.strokeStyle = fg;
    if (k === 'car') { q = g.createLinearGradient(0, 210, 0, 300); q.addColorStop(0, '#ff5a48'); q.addColorStop(1, '#4a0505'); g.fillStyle = q; g.beginPath(); g.moveTo(30, 292); g.bezierCurveTo(44, 236, 120, 240, 172, 226); g.bezierCurveTo(214, 176, 300, 174, 352, 212); g.bezierCurveTo(420, 222, 478, 236, 484, 292); g.fill(); g.fillStyle = '#050507'; for (const x of [122, 396]) { g.beginPath(); g.arc(x, 290, 38, 0, 7); g.fill(); } g.fillStyle = '#9cc'; g.globalAlpha = .6; g.beginPath(); g.moveTo(196, 224); g.bezierCurveTo(226, 188, 296, 186, 334, 214); g.fill(); g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(452, 246, 26, 5); q = g.createLinearGradient(0, 300, 0, 360); q.addColorStop(0, 'rgba(255,60,40,.5)'); q.addColorStop(1, 'rgba(255,60,40,0)'); g.fillStyle = q; g.fillRect(40, 326, 430, 40); }
    if (k === 'bottle') { q = g.createLinearGradient(170, 0, 342, 0); q.addColorStop(0, '#7a4a1e'); q.addColorStop(.35, '#ffe9bd'); q.addColorStop(.6, '#d99a4a'); q.addColorStop(1, '#5a2e10'); g.fillStyle = q; g.beginPath(); g.roundRect(172, 140, 168, 180, 22); g.fill(); g.fillRect(226, 84, 60, 50); }
    if (k === 'peaks') { for (const [x, h, a] of [[140, 210, .5], [340, 250, .8], [240, 170, 1]]) { mix(a, '#fff'); g.beginPath(); g.moveTo(x - 190, 340); g.lineTo(x, 340 - h); g.lineTo(x + 190, 340); g.fill(); } g.globalAlpha = 1; }
    if (k === 'dots') { for (let j = 0; j < 70; j++) { mix(.25 + (j % 5) * .15, '#fff'); g.beginPath(); g.arc((j * 137) % 512, (j * 89) % 350, 4 + (j * 7) % 20, 0, 7); g.fill(); } g.globalAlpha = 1; }
    if (k === 'sun') { g.beginPath(); g.arc(256, 190, 112, 0, 7); g.fill(); g.fillStyle = bg; g.beginPath(); g.arc(276, 176, 104, 0, 7); g.fill(); }
    if (k === 'rings') { g.lineWidth = 15; for (let j = 1; j < 6; j++) { g.globalAlpha = 1 - j * .14; g.beginPath(); g.arc(256, 190, j * 31, 0, 7); g.stroke(); } g.globalAlpha = 1; }
    if (k === 'plane') { g.beginPath(); g.moveTo(90, 250); g.lineTo(420, 110); g.lineTo(330, 300); g.lineTo(270, 236); g.fill(); mix(.5, '#fff'); for (let j = 0; j < 5; j++) g.fillRect(40 + j * 30, 280 + j * 14, 150, 5); g.globalAlpha = 1; }
    if (k === 'bars') { for (let j = 0; j < 15; j++) { const h = 60 + 190 * Math.abs(Math.sin(j * 1.7)); g.globalAlpha = .35 + (j % 4) * .2; g.fillRect(36 + j * 30, 330 - h, 20, h); } g.globalAlpha = 1; }
    if (k === 'phone') { q = g.createLinearGradient(160, 40, 360, 340); q.addColorStop(0, '#39e5ff'); q.addColorStop(.5, '#4a47ff'); q.addColorStop(1, '#ff4fb1'); g.fillStyle = '#dfe7ea'; g.beginPath(); g.roundRect(176, 48, 160, 290, 26); g.fill(); g.fillStyle = q; g.beginPath(); g.roundRect(184, 56, 144, 274, 20); g.fill(); }
    if (k === 'moon') { g.beginPath(); g.arc(256, 180, 92, 0, 7); g.fill(); g.fillStyle = '#0b1024'; for (let j = 0; j < 17; j++) { const h = 40 + ((j * 53) % 90); g.fillRect(j * 31, 340 - h, 29, h); } }
    if (k === 'egg') { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(256, 200, 170, 118, .2, 0, 7); g.fill(); g.fillStyle = '#ff9d00'; g.beginPath(); g.arc(250, 190, 62, 0, 7); g.fill(); }
    if (k === 'news') { mix(.2, '#000'); for (let j = 0; j < 9; j++) g.fillRect(0, 40 + j * 34, 512, 15); g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(40, 70, 432, 220); g.fillStyle = '#b00d17'; fit(g, 'LIVE', 256, 190, 380, 210, '700 $px "Barlow Condensed"'); }
    g.fillStyle = fg; fit(g, t, 256, 402, 464, 104, i % 3 === 1 ? '700 $px Georgia,serif' : '700 $px "Barlow Condensed"'); g.globalAlpha = .9; fit(g, s, 256, 468, 430, 36, '500 $px "Barlow Condensed"'); g.restore();
  });
  return tex(c);
}
export function leafTexture() {
  const [c, g] = canvas(256, 256); let s = 7; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 150; i++) { const a = R() * 6.283, d = Math.pow(R(), .7) * 112, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, l = 26 + R() * 40 | 0; g.save(); g.translate(x, y); g.rotate(R() * 6.28); g.fillStyle = `hsl(${74 + R() * 30},${26 + R() * 18}%,${l * .5}%)`; g.beginPath(); g.ellipse(0, 0, 13 + R() * 6, 5.6 + R() * 2.6, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(190,200,120,.22)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-13, 0); g.lineTo(13, 0); g.stroke(); g.restore(); }
  const t = tex(c); t.premultiplyAlpha = false; return t;
}
export function puffTexture() {
  const [c, g] = canvas(128, 128); let s = 3; const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 60; i++) { const a = R() * 6.28, d = R() * 34, r = 12 + R() * 20, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.11)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 128, 128); }
  return tex(c);
}

// City surface shaders: one uber-material for everything built (facades with interior mapping, shops,
// LED walls, signals, lamps ...) plus the road and water materials.
import * as THREE from 'three';
import { patch, U } from './gfx.js';
import { RUT } from './ruts.js';
import { FACADES } from './textures.js';
import { PHOTO, FPH, MEAN, ROOM0 } from './real.js';

const v3 = k => `vec3(${MEAN[k].map(x => x.toFixed(4)).join()})`;

export const ST = { PLAIN: 20, SIGN: 21, LED: 22, LABEL: 23, SIGNAL: 24, LAMP: 25, NEON: 26, SHOP: 27, SHUTTER: 28, AWNING: 29, GRASS: 30, WALKSIG: 31, LOBBY: 32, WALK: 33, STONE: 34, TILE: 35, STRIP: 36, RUST: 38, GLASS: 39, FAR: 40 };

const V = { vpars: 'attribute vec2 aUv; attribute vec3 aCol; attribute vec4 aMat; varying vec2 vU; varying vec3 vT,vWN; flat varying vec4 vM;', vBegin: `vU=aUv; vT=aCol; vM=aMat; vWN=normalize(mat3(modelMatrix)*normal);
#ifdef USE_INSTANCING
vWN=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*normal);
#endif
` };

export function cityMaterial(T, q) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 1 }); m.shadowSide = THREE.DoubleSide;
  return patch(m, {
    key: 'city' + (q.interior ? 1 : 0), dyn: q.cube > 0, ...V, defs: q.interior ? '#define INTERIOR' : '',
    uniforms: { uFA: { value: T.facA }, uFB: { value: T.facB }, uShop: { value: T.shop }, uLab: { value: T.label }, uAd: { value: T.ads }, uFR: { value: FACADES.map(f => new THREE.Vector4(...f.r)) }, uFZ: { value: FACADES.map(f => new THREE.Vector3(f.bw, f.fh, f.ro)) }, uFP: { value: FPH.map(f => new THREE.Vector4(...f)) }, ...T.ph },
    fpars: /* glsl */`
    varying vec2 vU; varying vec3 vT,vWN; flat varying vec4 vM;
    ${PHOTO} uniform vec4 uFP[12];
    uniform highp sampler2DArray uFA,uFB; uniform sampler2D uShop,uLab,uAd; uniform vec4 uFR[12]; uniform vec3 uFZ[12];
    float cRough,cMetal,cAO; vec3 cN,cEm; 
    vec3 room(vec2 f,vec2 sz,float dep,vec3 rd,vec3 rn,float on,vec3 lamp){
      vec3 ro=vec3(f*sz,0.),iv=1./(abs(rd)+1e-4); float tx=(rd.x>0.?sz.x-ro.x:ro.x)*iv.x,ty=(rd.y>0.?sz.y-ro.y:ro.y)*iv.y,tz=dep*iv.z,t=min(tx,min(ty,tz)); vec3 p=ro+rd*t;
      vec3 wall=mix(vec3(.62,.56,.46),mix(vec3(.50,.52,.53),vec3(.52,.42,.36),step(.6,rn.z)),rn.y*.7); vec3 c=wall; float em=0.;
      if(t==ty){ if(rd.y>0.){ c=vec3(.7); vec2 g=abs(fract(p.xz/vec2(1.6,1.9))-.5); em=step(g.x,.13)*step(g.y,.33); } else c=mix(vec3(.16,.10,.06),vec3(.20,.20,.22),step(.5,rn.x)); }
      else if(t==tz){ vec2 g=vec2(p.x/sz.x,p.y/sz.y); c*=1.-.55*step(abs(g.x-.3-.4*rn.y),.13)*step(abs(g.y-.58),.14); }
      c*=1.-.42*p.z/dep; c*=.62+.38*smoothstep(0.,.5,min(p.x,sz.x-p.x)+.15);
      vec3 h=ro+rd*(dep*.5*iv.z); if(h.x>0.&&h.x<sz.x&&h.z<p.z){ float s=.35+.65*vn(vec2(h.x*1.7+rn.x*50.,1.)); if(h.y<s*1.15)c=mix(vec3(.05,.04,.04),vec3(.18,.10,.07),rn.y)*(1.-.3*step(.8,h21(floor(h.xy*6.)))); }
      return c*(on*lamp*1.15+uInterior*.05*(1.-uNight))+em*on*lamp*3.2; }
    `,
    map: /* glsl */`
    int st=int(vM.x+.5); float sd=vM.y/255.; vec3 tint=vT*vT; cRough=vM.z/255.; cMetal=vM.w/255.; cN=vec3(0.,0.,1.); cEm=vec3(0.); cAO=1.;
    vec2 dX=dFdx(vU),dY=dFdy(vU); float fw=max(length(dX),length(dY)); vec3 wn=normalize(vWN),vd=vWPos-cameraPosition; float vdist=length(vd); vd/=vdist; vec3 tT=abs(wn.y)>.9?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),wn)),tB=cross(wn,tT);
    diffuseColor.rgb=tint;
    if(st<12){
      vec4 A=textureGrad(uFA,vec3(vU*.25,float(st)),dX*.25,dY*.25),B=textureGrad(uFB,vec3(vU*.25,float(st)),dX*.25,dY*.25); vec3 w=A.rgb*A.rgb*tint*1.9; w*=.86+.28*vn(vWPos.xy*.21+vWPos.z*.17+sd*40.); cRough=B.z; cMetal=0.; cAO=B.w; cN=vec3(B.xy*2.-1.,0.); cN.z=sqrt(max(.05,1.-dot(cN.xy,cN.xy)));
      { vec4 fp=uFP[st]; float cl=(1.-smoothstep(25.,70.,vdist))*(1.-A.a); if(cl>.01){ vec2 k=fp.yz*.25; vec3 s0=phA(vU*k,fp.x,dX*k,dY*k),s1=pow(textureLod(uPA,vec3(vU*k,fp.x),max(log2(fp.y)+.6,log2(fw*k.x*1024.))).rgb,vec3(2.2)); w*=mix(vec3(1.),clamp(s0/max(s1,vec3(.01)),.35,2.4),cl); vec3 pn=phB(vU*k,fp.x,dX*k,dY*k); cN=normalize(cN+vec3(pn.xy*fp.w*cl*1.3,0.)); cRough=mix(cRough,pn.z,cl*.8); } }
      vec2 cell=floor(vU),f=fract(vU); vec4 R=uFR[st]; vec3 Z=uFZ[st]; float off=st==4||st==5||st==9||st==2||st==7?1.:0.; float gm=A.a; vec3 gi=vec3(0.),gF=off>.5&&st!=2&&st!=7?mix(vec3(.16,.21,.25),vec3(.20,.13,.07),float(st==5)):vec3(.055);
      vec3 rn=h23(cell+sd*171.3+float(st)*13.); float band=h21(vec2(cell.y,sd*91.)); float lit=mix(.34,mix(.16,.85,step(.55,band)),off); float on=step(rn.x,lit)*smoothstep(.12+.5*rn.y,.2+.5*rn.y+.1,uNight); vec3 lamp=mix(mix(vec3(1.5,.86,.42),vec3(1.35,1.05,.72),rn.z),vec3(1.0,1.08,1.12),off*step(.35,rn.y)); lamp*=.55+.8*rn.y;
      float det=1.-smoothstep(.22,.6,fw);
      vec3 avg=vec3(.23,.19,.14)*lit*uNight*1.15;
      #ifdef INTERIOR
      if(det>0.&&gm>.02){ vec3 rd=vec3(dot(vd,tT),vd.y,max(-dot(vd,wn),.02)); vec2 sz=Z.xy; vec2 rf=f; if(off>.5){ float k=3.; rf.x=(mod(cell.x,k)+f.x)/k; sz.x*=k; vec3 r2=h23(vec2(floor(cell.x/k),cell.y)+sd*57.7); rn=r2; on=step(r2.x,lit)*smoothstep(.1+.5*r2.y,.3+.5*r2.y,uNight); }
        gi=room(rf,sz,off>.5?6.5:4.2,rd,rn,on,lamp);
        vec2 wq=(f-R.xy)/(R.zw-R.xy); vec2 cq=wq+rd.xy/rd.z*.12/((R.zw-R.xy)*Z.xy);
        if(off<.5){ vec3 cl=mix(vec3(.72,.68,.60),vec3(.50,.28,.24),step(.75,rn.y)); float cu=step(.38,rn.y)*step(.5-.34*rn.z,abs(cq.x-.5)); float bl=step(.45,rn.z)*step(1.-rn.y*.75,cq.y); float fold=.72+.28*sin(cq.x*70.); vec3 cc=bl>.5?cl*(.75+.25*step(.3,fract(cq.y*26.))):cl*fold; gi=mix(gi,cc*(on*lamp*.42+uInterior*.10*(1.-uNight)+.006),max(cu,bl)); }
        else { float bl=step(.5,h21(cell+3.))*step(1.-h21(cell+9.)*.6,cq.y); gi=mix(gi,vec3(.55)*(on*lamp*.38+uInterior*.07*(1.-uNight)),bl); }
        cN.xy+=(h23(cell+5.).xy-.5)*.030*gm; }
      #endif
      gi=mix(avg,gi,det);
      float NV=max(-dot(vd,wn),0.); float fr=pow(1.-NV,5.); diffuseColor.rgb=mix(w,gF,gm); cMetal=gm; cRough=mix(cRough,Z.z,gm); cEm=gi*gm*(1.-max(gF.g,fr)); cAO=mix(cAO,1.,gm);
    } else if(st==${ST.PLAIN}||st==${ST.RUST}||st==${ST.STONE}){ float n=vn(vU*1.7)+.5*vn(vU*7.); diffuseColor.rgb*=.78+.30*n; if(vdist<60.&&cMetal<.5&&st!=${ST.RUST}){ float pl=st==${ST.STONE}?4.:8.; vec2 pk=st==${ST.STONE}?vec2(.33):vec2(.5); vec3 pc=phA(vU*pk,pl,dX*pk,dY*pk)/(st==${ST.STONE}?${v3(4)}:${v3(8)}); float pf=(1.-smoothstep(30.,60.,vdist))*(st==${ST.STONE}?1.:.45)*step(.02,max(tint.r,tint.b)); diffuseColor.rgb*=mix(vec3(1.),pc,pf); cN=normalize(vec3(phB(vU*pk,pl,dX*pk,dY*pk).xy*pf,1.)); }
      if(st==${ST.RUST}){ float r=smoothstep(.62,.95,fbm(vU*1.1)+.25*vn(vU*9.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.050,.022)*phA(vU*.45,7.,dX*.45,dY*.45)/${v3(7)},r); cRough=mix(cRough,.95,r); cMetal*=1.-r; }
      if(st==-1){ vec2 g=vU/vec2(1.9,.95); g.x+=.5*mod(floor(g.y),2.); vec2 e=min(fract(g),1.-fract(g))*vec2(1.9,.95); float j=smoothstep(.015,.06,min(e.x,e.y)); diffuseColor.rgb*=mix(.5,1.,j)*(.78+.4*h21(floor(g))); diffuseColor.rgb*=.7+.5*fbm(vU*.35); } }
    else if(st==${ST.SIGN}){ vec4 c=textureGrad(uShop,vU,dX,dY); diffuseColor.rgb=c.rgb*.8; cRough=.45; cMetal=0.; float fl=sd>.93?step(.25,fract(sin(floor(uTime*11.)+sd*99.)*43.)):1.; cEm=c.rgb*(uNight*2.1*fl+.03)*(sd>.3?1.:.25); }
    else if(st==${ST.LED}){ float asp=vT.x*4.,tt=uTime/8.+sd*7.; float id=floor(tt),ph=fract(tt); vec2 q=vU; vec2 g=q; if(asp>1.)g.y=(g.y-.5)/min(asp,1.9)+.5; else g.x=(g.x-.5)*max(asp,.55)+.5; float sw=smoothstep(.0,.09,ph); if(q.y>sw*1.02)id-=1.; float k=mod(floor(sd*255.)*5.+id*3.,16.); g=clamp(g,.004,.996); g.y=1.-g.y; g+=vec2(sin(uTime*.31+sd*9.)*.004,0.); vec2 a=(vec2(mod(k,4.),floor(k/4.))+g)/4.; a.y=1.-a.y; vec3 c=textureGrad(uAd,a,dX*.25,dY*.25).rgb; float px=vT.y*255.*9.; vec2 pq=fract(vU*vec2(px*asp,px))-.5; float gr=1.-smoothstep(.1,.45,fw*px*max(asp,1.)); c*=mix(1.,smoothstep(.5,.18,length(pq))*1.9,gr*.75); c*=.94+.06*sin(vU.y*40.+uTime*9.); diffuseColor.rgb=vec3(.02); cRough=.35; cMetal=0.; cEm=c*mix(1.15,1.75,uNight); }
    else if(st==${ST.LABEL}){ vec3 c=textureGrad(uLab,vU,dX,dY).rgb; diffuseColor.rgb=c*.75; cRough=.5; cMetal=0.; cEm=c*.10*uNight; }
    else if(st==${ST.SIGNAL}){ float ax=step(2.5,vM.y),co=vM.y-ax*3.; float s=floor(vWPos.z/84.+.5); float p=mod(uSig+mod(s,16.)*3.1,50.); float cs=ax<.5?(p<25.?0.:p<28.?1.:2.):(p<29.5?2.:p<45.5?0.:p<48.5?1.:2.); float on=step(abs(cs-co),.1); vec3 lc=co<.5?vec3(.03,1.,.42):co<1.5?vec3(1.,.55,.03):vec3(1.,.045,.03); diffuseColor.rgb=lc*.06; cRough=.3; cMetal=0.; cEm=lc*on*7.; }
    else if(st==${ST.WALKSIG}){ float ax=step(.5,vM.y); float s=floor(vWPos.z/84.+.5),p=mod(uSig+mod(s,16.)*3.1,50.); float go=ax<.5?step(p,18.):step(29.5,p)*step(p,39.); float fl=ax<.5?step(18.,p)*step(p,25.):step(39.,p)*step(p,45.); vec2 q=vU*2.-1.; float man=max(1.-smoothstep(.13,.2,length(q-vec2(.05,.62))),(1.-smoothstep(.1,.18,abs(q.x-q.y*.12)))*step(abs(q.y+.05),.5)); man=max(man,1.-smoothstep(.08,.15,abs(abs(q.x)-.35*max(0.,-q.y)-.05))*step(-.9,q.y)*step(q.y,-.3)*1.); float hand=step(abs(q.x),.42)*step(abs(q.y+.25),.45)+step(.2,q.y)*step(q.y,.85)*step(fract(q.x*2.4+.1),.62)*step(abs(q.x),.42); vec3 c=go>.5?vec3(1.)*man:vec3(1.,.25,.06)*min(hand,1.)*(fl>.5?step(.5,fract(uTime*1.2)):1.); diffuseColor.rgb=vec3(.02); cEm=c*2.6; }
    else if(st==${ST.LAMP}){ diffuseColor.rgb=vec3(.7); cRough=.4; cMetal=0.; cEm=tint*uNight*14.; }
    else if(st==${ST.NEON}){ cRough=.4; cMetal=0.; cEm=tint*mix(.25,5.5,uNight); diffuseColor.rgb*=.4; }
    else if(st==${ST.STRIP}){ cEm=tint*3.4; cMetal=0.; }
    else if(st==${ST.SHOP}||st==${ST.LOBBY}){ bool lob=st==${ST.LOBBY}; vec3 rd=vec3(dot(vd,tT),vd.y,max(-dot(vd,wn),.02)); float W=lob?9.:6.; vec2 rs=vec2(W,lob?4.3:3.); float ci=floor(vU.x/W); vec3 rn=h23(vec2(ci,sd*77.+floor(vM.y))); vec2 f=vec2(fract(vU.x/W),vU.y/rs.y); float open=lob?1.:step(.22,rn.x); vec3 lamp=mix(vec3(1.4,1.0,.62),vec3(1.05,1.1,1.12),step(.55,rn.y))*(lob?.95:1.25); float on=open*mix(.42,1.,uNight); vec3 c=vec3(0.);
      float det=1.-smoothstep(.25,.9,fw);
      if(det>0.){ // box-projected panorama: the ray is intersected with the room, the hit point looked up from where the photo was taken
        float D=lob?8.:5.5; vec3 o=vec3(f.x*W,vU.y,0.); vec3 bmx=vec3(W,rs.y+.25,D),t3=(mix(vec3(0.,-.05,D),bmx,step(vec3(0.),rd))-o)/(rd+vec3(1e-5)); float tr=min(min(t3.x,t3.y),t3.z); vec3 h=o+rd*tr-vec3(W*.5,1.5,.7); h.z=max(h.z,.02); h=normalize(h); h.x*=rn.y>.5?1.:-1.;
        float ly=${ROOM0}.+(lob?6.+step(.5,rn.z):floor(rn.z*5.99)); vec2 pu=clamp(vec2(atan(h.x,h.z),asin(h.y))/3.14159+.5,.004,.996); float lod=log2(fw*(1.+tr/max(vdist,1.))*330./max(tr,2.)*float(textureSize(uPA,0).x)/1024.); vec3 pc=pow(textureLod(uPA,vec3(pu,ly),max(lod,0.)).rgb,vec3(2.2)); c=pc*mix(vec3(1.),lamp,.35)*on*1.55; }
      c=mix(vec3(.34,.28,.20)*on*lamp,c,det); float mw=lob?1.5:2.; vec2 mm=vec2(min(fract(vU.x/mw),1.-fract(vU.x/mw))*mw,min(vU.y,min(abs(vU.y-2.35),rs.y-vU.y))); float fr=1.-smoothstep(.03,.03+fw*1.5+.004,min(mm.x,mm.y)); float F=pow(1.-max(-dot(vd,wn),0.),5.); diffuseColor.rgb=mix(vec3(.07),tint*.25,fr); cMetal=1.; cRough=mix(.03,.35,fr); cEm=c*(1.-fr)*(1.-F)*.9; cN.xy+=(h21(vec2(floor(vU.x/mw),sd))-.5)*.012; }
    else if(st==${ST.SHUTTER}){ vec2 sk2=vec2(.5); vec3 sp=phA(vU*sk2,6.,dX*sk2,dY*sk2)/${v3(6)},sq=phB(vU*sk2,6.,dX*sk2,dY*sk2); cN=normalize(vec3(sq.xy*1.6,1.)); float gf=smoothstep(.55,.75,fbm(vU*.9+sd*50.)); vec3 gc=h23(floor(vU*.45+sd*9.)+sd); diffuseColor.rgb=mix(tint,gc*gc*.8,gf*step(.4,sd)*.8)*sp; cRough=sq.z; cMetal=.4; }
    else if(st==${ST.AWNING}){ float s=step(.5,fract(vU.x*1.6)); diffuseColor.rgb=mix(tint,sd>.5?vec3(.72,.70,.64):tint,s); cRough=.9; cMetal=0.; }
    else if(st==${ST.GRASS}){ float n=fbm(vU*.6); diffuseColor.rgb=mix(vec3(.045,.085,.018),vec3(.10,.115,.035),n)*(.6+.7*vn(vU*9.)); cRough=1.; cMetal=0.; }
    else if(st==${ST.WALK}){ vec2 g=vU/1.52,e=min(fract(g),1.-fract(g))*1.52; float j=smoothstep(.006,.02+fw,min(e.x,e.y)); j=mix(j,.96,smoothstep(.1,.6,fw)); float s=h21(floor(g)); float n=fbm(vU*.9); vec2 wk=vec2(.42),wo=h23(floor(g)).xy; vec3 pw=phA(vU*wk+wo,1.,dX*wk,dY*wk)/${v3(1)},qw=phB(vU*wk+wo,1.,dX*wk,dY*wk); pw=mix(pw,vec3(dot(pw,vec3(.33))),.6); diffuseColor.rgb=vec3(.25,.24,.225)*pw*(.78+.24*s)*(.72+.5*n)*mix(.38,1.,j); float gum=smoothstep(.045,.03,length(fract(vU*1.3)-.5+(h23(floor(vU*1.3)).xy-.5)*.8))*step(.55,h21(floor(vU*1.3)+2.)); diffuseColor.rgb*=1.-.55*gum*step(fw,.05); cRough=qw.z; cMetal=0.; cN=normalize(vec3(qw.xy*.9,1.)); }
    else if(st==${ST.TILE}){ vec2 g=vU/vec2(.30,.15); g.x+=.5*mod(floor(g.y),2.); vec2 e=min(fract(g),1.-fract(g))*vec2(.3,.15); float j=mix(smoothstep(.002,.008,min(e.x,e.y)),.93,smoothstep(.02,.12,fw)); float str=step(2.0,vU.y)*step(vU.y,2.3); diffuseColor.rgb=mix(vec3(.55,.54,.47),vec3(.10,.22,.16),str)*(.82+.18*h21(floor(g)))*mix(.45,1.,j)*(.55+.55*fbm(vU*.4)); cRough=.22; cMetal=0.; }
    else if(st==${ST.GLASS}){ diffuseColor.rgb=vec3(.10); cRough=.05; cMetal=1.; }
    float rainW=uWet*smoothstep(.55,.95,wn.y)*smoothstep(-.4,.0,vWPos.y); if(rainW>0.){ float pd=smoothstep(.50,.66,fbm(vWPos.xz*.35)); diffuseColor.rgb*=mix(1.,.55,rainW); cRough=mix(cRough,mix(.38,.05,pd),rainW); cN=mix(cN,vec3(0.,0.,1.),rainW*pd); } else diffuseColor.rgb*=1.-.22*uWet*step(.0,vWPos.y);
    diffuseColor.rgb*=mix(1.,cAO,.8);
    `,
    rough: 'roughnessFactor=clamp(cRough,.03,1.); metalnessFactor=cMetal;',
    normal: 'normal=normalize((viewMatrix*vec4(tT*cN.x+tB*cN.y+wn*cN.z,0.)).xyz);',
    emis: 'totalEmissiveRadiance=cEm;',
    refl: 'rainW*mix(.03,.9,pow(1.-max(-dot(vd,wn),0.),5.))',
  });
}

/** Road surface with analytic lane markings. aR: (offset, along, length, halfWidth) aS: (parking, lanes, median, flags) */
export const RF = { TWO: 1, BUSP: 2, COBBLE: 4, CROSS: 8, CONC: 16, NOX: 32, BUSN: 64, DIRP: 128, BOX: 256 };
export function roadMaterial(T, q) {
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }); m.shadowSide = THREE.DoubleSide;
  return patch(m, {
    key: 'road', dyn: q.cube > 0,
    vpars: 'attribute vec4 aR; flat varying vec4 vS; attribute vec4 aS; varying vec4 vR; varying vec3 vWN;', vBegin: 'vR=aR; vS=aS; vWN=normal;',
    uniforms: { uAs: { value: T.asphalt }, ...T.ph, ...RUT },
    fpars: PHOTO + /* glsl */`uniform sampler2D uRt; uniform vec3 uRo; varying vec4 vR; flat varying vec4 vS; varying vec3 vWN; uniform sampler2D uAs; float rR,rWet,rPd; vec3 rN;
    float aa(float d,float w,float f){return clamp((w+f*.5-d)/max(f,1e-4),0.,1.)*min(1.,w*2./max(f,1e-4)*1.2);}
    vec2 ripple(vec2 p,float t){ vec2 s=vec2(0.); for(int i=0;i<2;i++){ vec2 q=p*(2.6+float(i)*1.7)+float(i)*7.; vec2 c=floor(q); vec3 h=h23(c); vec2 d=fract(q)-.5-(h.xy-.5)*.5; float r=length(d),k=fract(t*1.5+h.z),w=sin((r-k*.5)*48.)*smoothstep(.09,.0,abs(r-k*.5))*(1.-k); s+=d/max(r,.01)*w; } return s; }`,
    map: /* glsl */`
    vec2 wp=vWPos.xz; float o=vR.x,v=vR.y,len=vR.z,hw=vR.w,pk=vS.x,nl=vS.y,med=vS.z; int fl=int(vS.w+.5); float fo=fwidth(o)+1e-4,fv=fwidth(v)+1e-4; float dist=length(vWPos-cameraPosition);
    vec4 a1=texture2D(uAs,wp*.36),a2=texture2D(uAs,wp*.083+.3); float big=fbm(wp*.045),mid=fbm(wp*.5); rN=vec3(a1.xy*2.-1.,1.)*vec3(vec2(mix(.9,.25,smoothstep(8.,60.,dist))),1.);
    bool conc=(fl&16)!=0,cob=(fl&4)!=0,cross_=(fl&8)!=0; float w=(2.*hw-2.*pk-2.*med)/nl; vec3 c=vec3(.060,.058,.057)*(.62+.55*a1.z+.25*a2.z)*(.72+.55*big); rR=.86-.1*a1.w;
    { vec2 gx=dFdx(wp),gy=dFdy(wp); mat2 rt=mat2(.8,.6,-.6,.8); vec2 k0=vec2(.34),k1=vec2(.30); vec3 p0=phA(wp*k0,0.,gx*k0,gy*k0)/${v3(0)},p1=phA(rt*wp*k1,9.,rt*gx*k1,rt*gy*k1)/${v3(9)},q0=phB(wp*k0,0.,gx*k0,gy*k0),q1=phB(rt*wp*k1,9.,rt*gx*k1,rt*gy*k1); q1.xy=q1.xy*rt; float pm=smoothstep(.44,.56,big*.7+mid*.3); vec3 pp=mix(p0,p1,pm),qq=mix(q0,q1,pm); float ne=1.-smoothstep(25.,70.,dist); c=vec3(.056,.055,.055)*mix(vec3(1.),pow(pp,vec3(1.15)),mix(.5,1.,ne))*(.62+.25*a1.z+.22*a2.z)*(.78+.5*big); rN=normalize(vec3(qq.x*1.25*ne+rN.x*.35,-qq.y*1.25*ne+rN.y*.35,1.)); rR=mix(.86,clamp(qq.z,.5,1.),.8); }
    float u=med>0.?(abs(o)-med)/w:(o+hw-pk)/w; float inL=step(0.,u)*step(u,med>0.?nl*.5:nl);
    if(conc){ c=vec3(.20,.195,.18)*(.66+.3*a1.z)*(.7+.5*mid); float jt=min(fract(v/6.),1.-fract(v/6.))*6.; c*=mix(.4,1.,smoothstep(.01,.03+fv,jt)); }
    if(cob){ vec2 g=vec2(o/.19,v/.12); g.x+=.5*mod(floor(g.y),2.); vec2 f=fract(g)-.5; float h=h21(floor(g)); float e=smoothstep(.5,.34,max(abs(f.x),abs(f.y))); float fd=smoothstep(.35,1.,max(fo/.19,fv/.12)); e=mix(e,.75,fd); c=mix(vec3(.03),mix(vec3(.13,.125,.13),vec3(.20,.17,.145),h)*(.7+.6*mid),e); rN=normalize(vec3(f*mix(1.5,.1,fd)*step(.1,e),1.)); rR=.62; }
    else if(!conc){ // wheel tracks, oil line, repairs, cracks, manholes, steel plates
      if(!cross_){ float lp=fract(u)-.5; c*=1.-inL*(.17*exp(-pow((abs(lp)*w-.82)/.34,2.))+.22*exp(-pow(lp*w/.28,2.))*mid); }
      vec2 pc=floor(wp/vec2(5.3,7.1)); vec3 ph=h23(pc); vec2 pf=abs(fract(wp/vec2(5.3,7.1))-.5-(ph.xy-.5)*.3)*vec2(5.3,7.1),ps=vec2(.6,.9)+ph.yz*vec2(1.3,1.7); float pe=max(pf.x-ps.x,pf.y-ps.y); if(ph.x>.68){ float in_=step(pe,0.); c*=mix(1.,ph.y>.5?.62:1.32,in_); c*=1.-.6*aa(abs(pe),.03,fo); rR=mix(rR,rR-.12,in_); }
      float cr=abs(fbm(wp*.42+vec2(mid,-mid)*.5)-.47); c*=1.-.5*smoothstep(.0035+fo*.03,.0,cr)*smoothstep(.5,.6,big)*smoothstep(50.,20.,dist); float tar=abs(fbm(wp*.16+9.)-.5); c*=1.-.38*smoothstep(.0028,.0012,tar)*smoothstep(.47,.40,big);
      vec2 mc=floor(wp/23.); vec3 mh=h23(mc+11.); vec2 mp=(fract(wp/23.)-.2-.6*mh.xy)*23.; float mr=length(mp); if(mr<.5&&mh.z>.25){ float ring=step(mr,.42)*step(.05,abs(mr-.36)); vec2 gp=abs(fract(mp*14.)-.5); float st=step(.27,max(gp.x,gp.y)); c=mix(vec3(.045,.04,.037),vec3(.10,.09,.08),ring*st)*step(mr,.44)+c*.5*step(.44,mr); rR=.48; rN=vec3((gp-.25)*.5*step(mr,.4),1.); }
      if(mh.z<.10){ vec2 sp=abs((fract(wp/23.)-.5)*23.)-vec2(1.1,1.5); float se=max(sp.x,sp.y); if(se<0.){ c=vec3(.13,.095,.075)*(.5+.9*mid); rR=.4; rN=vec3(0.,0.,1.); } c*=1.-.6*aa(abs(se),.05,fo); } }
    float pw=smoothstep(.20,.62,mid*.75+a1.z*.35+.12); // paint wear
    vec3 wht=vec3(.60,.60,.57),yel=vec3(.62,.36,.035); float P=0.; vec3 pc2=wht;
    if(!cross_&&!cob){
      bool two=(fl&1)!=0; bool bn=(fl&64)!=0,bp=(fl&2)!=0; float e0=v,e1=len-v,e=min(e0,e1); bool nox=(fl&32)!=0; float open=nox?1.:step(5.2,e);
      if((bn&&u>0.&&u<1.)||(bp&&u>nl-1.&&u<nl)){ c=mix(c,vec3(.19,.042,.033)*(.7+.5*a1.z),open*mix(.45,.95,pw)); }
      float k=round(u),du=abs(u-k)*w; float lim=med>0.?nl*.5:nl; bool isB=(bn&&k==1.)||(bp&&k==nl-1.); if(k>.5&&k<lim-.5&&!(two&&med==0.&&k==nl*.5)){ float ds=isB?1.:smoothstep(0.,fv,mod(v,12.)-1.)*smoothstep(0.,fv,4.-mod(v,12.)); if(fv>3.)ds=.25; P=max(P,aa(du,isB?.09:.065,fo)*ds*open); }
      if(pk>2.)P=max(P,aa(abs(abs(o)-(hw-pk)),.05,fo)*open*.9); else P=max(P,aa(abs(abs(o)-(hw-pk)),.07,fo)*open);
      float Y=0.; if(two){ float m=med>0.?abs(abs(o)-med+.05):abs(abs(o)-.13); Y=aa(m,.055,fo)*open; }
      if(!nox){ float cw=smoothstep(0.,fv,e-.9)*smoothstep(0.,fv,3.9-e); float bar=abs(fract(o/1.25)-.5)*1.25; P=max(P,cw*aa(bar,.31,fo)*step(abs(o),hw-.4)); bool pos=(fl&128)!=0; float sl=0.; if(two){ sl=o>0.?0.:1.; } float s0=two?(o>0.?1.:0.):(pos?0.:1.); float es=s0>.5?e0:e1; if(vR.w>0.){ P=max(P,aa(abs(es-4.75),.2,fv)*step(abs(o),hw-pk)*step(med,abs(o))); } }
      c=mix(c,yel,Y*mix(.35,.95,pw)); }
    if((fl&256)!=0){ float h1=abs(fract((o+v)/2.4)-.5)*2.4,h2=abs(fract((o-v)/2.4)-.5)*2.4; vec2 b=vec2(hw-.8-abs(o),min(v,len-v)-.8); float in_=step(0.,min(b.x,b.y)); P=max(P,max(aa(h1,.06,fo*1.4),aa(h2,.06,fo*1.4))*in_*.8); P=max(P,aa(abs(min(b.x,b.y)),.08,fo)); }
    c=mix(c,pc2*(.75+.3*a1.z),P*mix(.16,.93,pw)); rR=mix(rR,.62,P*.7);
    float gut=cross_?0.:smoothstep(1.5,.2,hw-abs(o)); float out_=smoothstep(-1.5,-.2,vWPos.y); rWet=uWet*out_; float ru=0.,rg=0.; { vec2 q=(wp-uRo.xy)/uRo.z+.5; vec2 b=abs(q-.5); if(max(b.x,b.y)<.49&&rWet>.05){ float r=texture2D(uRt,q).r; ru=smoothstep(.02,.45,r)*smoothstep(.49,.40,max(b.x,b.y)); rg=ru*(1.-ru)*4.; } } rPd=smoothstep(.545,.60,fbm(wp*.16+4.)*.78+fbm(wp*.9)*.22+gut*.13+(cob?.03:0.)-(1.-uWet)*.25)*step(.02,rWet);
    rPd*=1.-.92*ru; rPd=max(rPd,rg*.55*rWet); rWet*=1.-.42*ru; // the tyre has pressed the water aside, it stands in a bead along both edges
    c*=mix(1.,.44,rWet); rR=mix(rR,mix(.34-.12*a1.w+.20*ru,.025,rPd),rWet); rN=normalize(mix(rN,vec3(0.,0.,1.),max(rPd,rWet*.35))); if(uRain>.02&&dist<45.){ rN.xy+=ripple(wp,uTime)*(.09+.16*rPd)*uRain*smoothstep(45.,12.,dist)*out_; rN=normalize(rN); }
    diffuseColor.rgb=c; float rF=.028+.972*pow(1.-max(dot(normalize(cameraPosition-vWPos),vWN),0.),5.);
    `,
    rough: 'roughnessFactor=rR;', normal: 'normal=normalize((viewMatrix*vec4(normalize(vWN*rN.z+vec3(1.,0.,0.)*rN.x+vec3(0.,0.,1.)*rN.y),0.)).xyz);',
    refl: 'rF*rWet*mix(.55,1.,rPd)',
  });
}
export function waterMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: 0x03080a, roughness: .09, metalness: 0 });
  return patch(m, { key: 'water', dyn: true, fpars: 'vec2 wg(vec2 p){ vec2 s=vec2(0.); float a=1.; for(int i=0;i<4;i++){ vec2 e=vec2(.1,0.); float t=uTime*(.5+.2*float(i)); s+=a*vec2(vn(p+e.xy+t)-vn(p-e.xy+t),vn(p+e.yx+t)-vn(p-e.yx+t)); p=mat2(1.5,1.1,-1.1,1.5)*p+3.; a*=.62; } return s; }',
    normal: 'float wd=length(vWPos-cameraPosition); vec2 wv=wg(vWPos.xz*.22)*mix(.75,.14,smoothstep(20.,400.,wd)); normal=normalize((viewMatrix*vec4(normalize(vec3(-wv.x,1.,-wv.y)),0.)).xyz);', refl: '.0' });
}
export function leafMaterial(tex) {
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: .42, side: THREE.DoubleSide, roughness: .8, metalness: 0 });
  patch(m, { key: 'leaf', vpars: 'attribute vec3 aC;', vNormal: 'objectNormal=normalize(position-vec3(0.,1.2,0.)+normal*.25);', vBegin: 'transformed+=vec3(sin(uTime*1.3+position.y*2.+instanceMatrix[3].x),0.,cos(uTime*1.1+position.x*2.+instanceMatrix[3].z))*.045*max(position.y-.4,0.);',
    map: 'diffuseColor.rgb*=.85+.4*h21(floor(vWPos.xz*.1)); diffuseColor.rgb*=smoothstep(-.1,1.4,fract(vWPos.y*.13))*.35+.75;', emis: 'totalEmissiveRadiance+=diffuseColor.rgb*uFogSun*.10;' });
  return m;
}

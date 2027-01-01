// City surface shaders: one uber-material for everything built (facades with interior mapping, shops,
// LED walls, signals, lamps ...) plus the road and water materials.
import * as THREE from 'three';
import { patch, U } from './gfx.js';
import { RUT } from './ruts.js';
import { FACADES } from './textures.js';
import { PHOTO, FPH, MEAN, ROOM0 } from './real.js';

const v3 = k => `vec3(${MEAN[k].map(x => x.toFixed(4)).join()})`;

export const ST = { PLAIN: 20, SIGN: 21, LED: 22, LABEL: 23, SIGNAL: 24, LAMP: 25, NEON: 26, SHOP: 27, SHUTTER: 28, AWNING: 29, GRASS: 30, WALKSIG: 31, LOBBY: 32, WALK: 33, STONE: 34, TILE: 35, STRIP: 36, RUST: 38, GLASS: 39, FAR: 40, FLAG: 41, GLOW: 42 };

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
      vec3 lp=vec3(sz.x*(.3+.4*rn.z),sz.y*.80,dep*.45); float pool=.16+1.05/(1.+1.5*dot(p-lp,p-lp)); vec2 q=ro.xy+rd.xy*(lp.z*iv.z); float bulb=smoothstep(.17,.11,length((q-lp.xy)*vec2(1.,1.25)))*step(lp.z,p.z+.02)*step(.35,rn.y); float cord=step(abs(q.x-lp.x),.012)*step(lp.y,q.y)*step(lp.z,p.z+.02)*step(.35,rn.y); c*=1.-cord*.8; return c*(on*lamp*1.45*pool+uInterior*.05*(1.-uNight))+(em*1.9+bulb*2.4)*on*lamp; }
    `,
    map: /* glsl */`
    int st=int(vM.x+.5); float sd=vM.y/255.; vec3 tint=vT*vT; cRough=vM.z/255.; cMetal=vM.w/255.; cN=vec3(0.,0.,1.); cEm=vec3(0.); cAO=1.;
    vec2 dX=dFdx(vU),dY=dFdy(vU); float fw=max(length(dX),length(dY)); vec3 wn=normalize(vWN),vd=vWPos-cameraPosition; float vdist=length(vd); vd/=vdist; vec3 tT=abs(wn.y)>.9?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),wn)),tB=cross(wn,tT);
    diffuseColor.rgb=tint;
    if(st<12){
      // windows sit behind the wall: follow the view ray to the recessed plane, or onto the reveal around it
      vec2 uS=vU; vec4 R=uFR[st]; vec3 Z=uFZ[st]; float rv=1.; vec3 h0=h23(vec2(sd*255.,7.)),h1=h23(vec2(sd*255.,19.)); { float dp=st==0?.17:st==1?.16:st==2?.30:st==3?.26:st==6?.10:st==7?.22:st==8?.26:st==11?.17:0.; vec2 f0=fract(vU); if(dp>0.&&vdist<120.&&all(greaterThan(f0,R.xy))&&all(lessThan(f0,R.zw))){ vec2 o=vec2(dot(vd,tT),vd.y)/max(-dot(vd,wn),.05)*dp/Z.xy*smoothstep(120.,70.,vdist),f1=f0+o; if(all(greaterThan(f1,R.xy))&&all(lessThan(f1,R.zw)))uS+=o; else { vec2 e=vec2(o.x>0.?(R.z-f0.x)/max(o.x,1e-4):(f0.x-R.x)/max(-o.x,1e-4),o.y>0.?(R.w-f0.y)/max(o.y,1e-4):(f0.y-R.y)/max(-o.y,1e-4)); bool sx=e.x<e.y; rv=sx?.55:o.y>0.?.30:.95; rv*=.55+.45*min(e.x,e.y)<.0?1.:mix(1.,.6,min(e.x,e.y)); uS=floor(vU)+(sx?vec2(o.x>0.?R.z+.03:R.x-.03,f0.y):vec2(f0.x,o.y>0.?R.w+.03:R.y-.03)); } } }
      vec4 A=textureGrad(uFA,vec3(uS*.25,float(st)),dX*.25,dY*.25),B=textureGrad(uFB,vec3(uS*.25,float(st)),dX*.25,dY*.25); vec3 w=A.rgb*A.rgb*tint*1.9*rv;
      if(st<2||st==6||st==8||st==10||st==11){ // every house its own brick, paint, repairs and weather
        float lu=dot(w,vec3(.3,.55,.15)); w*=mix(vec3(1.18,.90,.78),vec3(.86,1.02,1.10),h0.y)*(.72+.55*h0.z); float pn=step(.80,h0.x)*step(A.a,.5); vec3 pc=h1.x<.35?vec3(.62,.60,.54):h1.x<.55?vec3(.10,.105,.11):h1.x<.70?vec3(.34,.10,.07):h1.x<.85?vec3(.22,.29,.31):vec3(.52,.44,.30); w=mix(w,pc*clamp(lu*3.2,.25,1.5)*mix(.75,1.1,vn(vU*3.)),pn*(1.-.75*smoothstep(.60,.72,fbm(vU*.8+sd*30.))));
        vec2 wm=vec2(dot(vWPos,tT),vWPos.y); vec2 pq=wm/vec2(3.7,2.9)+h1.yz*9.; vec3 ph=h23(floor(pq)); vec2 pd=abs(fract(pq)-.5-(ph.xy-.5)*.4)-.12-.16*ph.yz; w*=ph.z>.80&&max(pd.x,pd.y)<0.?mix(.78,1.28,ph.x):1.;
        w=mix(w,vec3(.36,.35,.33),smoothstep(.64,.80,fbm(wm*vec2(.35,.22)+h1.xy*20.))*.35*(1.-A.a)); }
      if(st==10){ vec2 q=vec2(mod(vU.x,16.)-1.,vU.y-.4)/vec2(2.3,2.1); if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.&&h1.y>.45){ float k=floor(h1.z*15.99); vec2 a=(vec2(mod(k,4.),floor(k/4.))+vec2(q.x,1.-q.y)*.98+.01)/4.; a.y=1.-a.y; vec3 ad=textureGrad(uAd,a,dX*.11,dY*.12).rgb; float wr=smoothstep(.30,.62,fbm(vU*2.3+sd*9.)*.7+vn(vU*vec2(9.,1.3))*.35); w=mix(w,(ad*.34+.05)*clamp(dot(w,vec3(.33))*6.,.4,1.4),.62*(1.-wr*.85)); } } // painted advertisement, half gone
      { float rn=vn(vec2(dot(vWPos,tT)*1.9,vWPos.y*.045+sd*60.))*vn(vec2(dot(vWPos,tT)*.33,sd*33.)); w*=1.-.55*smoothstep(.28,.72,rn)*(1.-A.a); w*=mix(.62,1.,smoothstep(0.,2.6,vWPos.y)); } w*=.86+.28*vn(vWPos.xy*.21+vWPos.z*.17+sd*40.); cRough=B.z; cMetal=0.; cAO=B.w; cN=vec3(B.xy*2.-1.,0.); cN.z=sqrt(max(.05,1.-dot(cN.xy,cN.xy)));
      { vec4 fp=uFP[st]; float cl=(1.-smoothstep(25.,70.,vdist))*(1.-A.a); if(cl>.01){ vec2 k=fp.yz*.25; vec3 s0=phA(uS*k,fp.x,dX*k,dY*k),s1=pow(textureLod(uPA,vec3(uS*k,fp.x),max(log2(fp.y)+.6,log2(fw*k.x*1024.))).rgb,vec3(2.2)); w*=mix(vec3(1.),clamp(s0/max(s1,vec3(.01)),.35,2.4),cl); vec3 pn=phB(vU*k,fp.x,dX*k,dY*k); cN=normalize(cN+vec3(pn.xy*fp.w*cl*1.3,0.)); cRough=mix(cRough,pn.z,cl*.8); } }
      vec2 cell=floor(uS),f=fract(uS); float off=st==4||st==5||st==9||st==2||st==7?1.:0.; float gm=A.a; vec3 gi=vec3(0.),gF=off>.5&&st!=2&&st!=7?mix(vec3(.16,.21,.25),vec3(.20,.13,.07),float(st==5)):vec3(.055);
      vec3 rn=h23(cell+sd*171.3+float(st)*13.); float band=h21(vec2(cell.y,sd*91.)); float lit=mix(.34,mix(.16,.85,step(.55,band)),off); float on=step(rn.x,lit)*smoothstep(.12+.5*rn.y,.2+.5*rn.y+.1,uNight); vec3 lamp=mix(mix(vec3(1.5,.86,.42),vec3(1.35,1.05,.72),rn.z),vec3(1.0,1.08,1.12),off*step(.35,rn.y)); lamp*=.35+.75*rn.y; if(off<.5&&rn.z>.80&&rn.z<.9){ float tv=.55+.45*vn(vec2(uTime*3.1+rn.x*90.,rn.y*40.)); lamp=vec3(.35,.55,1.1)*tv*.7; }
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
    } else if(st==${ST.PLAIN}||st==${ST.RUST}||st==${ST.STONE}){ float n=vn(vU*1.7)+.5*vn(vU*7.); diffuseColor.rgb*=.78+.30*n;
      if(st==${ST.PLAIN}&&cMetal>.1&&vdist<40.&&vWPos.y<2.7){ // painted street metal: chips down to rust, splashed grime, the odd sticker
        float nf=1.-smoothstep(22.,40.,vdist),lo=smoothstep(1.3,.1,vWPos.y),ow=h21(floor(vWPos.xz*.5)),ch=vn(vU*13.+ow*40.)*.5+vn(vU*41.)*.5,cp=smoothstep(.79-.09*ow-.08*lo,.83-.09*ow-.08*lo,ch)*nf; vec3 ru=mix(vec3(.10,.035,.014),vec3(.19,.085,.035),vn(vU*23.));
        diffuseColor.rgb=mix(diffuseColor.rgb,ru,cp*.85); cRough=mix(cRough,.85,cp); cMetal*=1.-cp; float gr=lo*(.35+.65*vn(vec2(vU.x*6.,vU.y*1.3)))*nf; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.045,.040,.034),gr*.6); cRough=mix(cRough,.8,gr*.5);
        if(vWPos.y>.95&&vWPos.y<2.1){ vec2 sq=vU*vec2(5.5,6.5),sc=floor(sq),sf=fract(sq)-.5; vec3 sh=h23(sc+ow*71.); if(sh.x>.90){ float sa=(sh.y-.5)*.5; sf=mat2(cos(sa),sin(sa),-sin(sa),cos(sa))*sf; float sm=step(abs(sf.x),.20+.16*sh.z)*step(abs(sf.y),.16+.12*sh.y)*step(vn(sq*4.+9.),.74)*nf; vec3 sk=mix(vec3(.52,.50,.44),sh.y>.6?vec3(.42,.03,.02):vec3(.04),step(.62,sh.z)); sk*=1.-.75*step(.55,vn(sf*vec2(26.,40.)))*step(abs(sf.y),.07); diffuseColor.rgb=mix(diffuseColor.rgb,sk,sm*.9); cRough=mix(cRough,.6,sm); cMetal*=1.-sm; } } } if(vdist<60.&&cMetal<.5&&st!=${ST.RUST}){ float pl=st==${ST.STONE}?4.:8.; vec2 pk=st==${ST.STONE}?vec2(.33):vec2(.5); vec3 pc=phA(vU*pk,pl,dX*pk,dY*pk)/(st==${ST.STONE}?${v3(4)}:${v3(8)}); float pf=(1.-smoothstep(30.,60.,vdist))*(st==${ST.STONE}?1.:.45)*step(.02,max(tint.r,tint.b)); diffuseColor.rgb*=mix(vec3(1.),pc,pf); cN=normalize(vec3(phB(vU*pk,pl,dX*pk,dY*pk).xy*pf,1.)); }
      if(st==${ST.RUST}){ float r=smoothstep(.62,.95,fbm(vU*1.1)+.25*vn(vU*9.)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.050,.022)*phA(vU*.45,7.,dX*.45,dY*.45)/${v3(7)},r); cRough=mix(cRough,.95,r); cMetal*=1.-r; }
      if(st==-1){ vec2 g=vU/vec2(1.9,.95); g.x+=.5*mod(floor(g.y),2.); vec2 e=min(fract(g),1.-fract(g))*vec2(1.9,.95); float j=smoothstep(.015,.06,min(e.x,e.y)); diffuseColor.rgb*=mix(.5,1.,j)*(.78+.4*h21(floor(g))); diffuseColor.rgb*=.7+.5*fbm(vU*.35); } }
    else if(st==${ST.SIGN}){ vec4 c=textureGrad(uShop,vU,dX,dY); diffuseColor.rgb=c.rgb*.8; cRough=.45; cMetal=0.; float fl=sd>.93?step(.25,fract(sin(floor(uTime*11.)+sd*99.)*43.)):1.; cEm=c.rgb*(uNight*2.1*fl+.03)*(sd>.3?1.:.25); }
    else if(st==${ST.LED}){ float asp=vT.x*4.,sq=floor(sd*255.+.5),tt=uTime/8.+fract(sq*.377),id=floor(tt),ph=fract(tt); if(vU.y>smoothstep(0.,.09,ph)*1.02)id-=1.; float k=mod(sq*11.+id*3.,32.); vec2 q=vU-.5,cs,co; bool wide=asp>1.5; if(wide){ k=mod(k,16.); cs=vec2(.25,.125); co=vec2(.5+mod(k,2.)*.25,floor(k/2.)*.125); q.x*=max(asp/2.,1.); } else { cs=vec2(.125); co=vec2(mod(k,4.),floor(k/4.))*.125; if(asp>1.)q.x*=asp; else q.y*=min(1./max(asp,.1),1.9); } q=clamp(q+.5+vec2(sin(uTime*.31+sd*9.)*.003,0.),.012,.988); vec2 a=co+vec2(q.x,1.-q.y)*cs; a.y=1.-a.y; cs*=wide?vec2(max(asp/2.,1.),1.):asp>1.?vec2(asp,1.):vec2(1.,min(1./max(asp,.1),1.9)); vec3 c=textureGrad(uAd,a,dX*cs,dY*cs).rgb; float px=vT.y*255.*9.; vec2 pq=fract(vU*vec2(px*asp,px))-.5; float gr=1.-smoothstep(.1,.45,fw*px*max(asp,1.)); c*=mix(1.,smoothstep(.5,.18,length(pq))*1.9,gr*.75); c*=.94+.06*sin(vU.y*40.+uTime*9.); diffuseColor.rgb=vec3(.02); cRough=.35; cMetal=0.; cEm=c*mix(1.15,1.75,uNight); }
    else if(st==${ST.LABEL}){ vec3 c=textureGrad(uLab,vU,dX,dY).rgb; diffuseColor.rgb=c*.75; cRough=.5; cMetal=0.; cEm=c*.10*uNight; }
    else if(st==${ST.SIGNAL}){ float ax=step(2.5,vM.y),co=vM.y-ax*3.; float s=floor(vWPos.z/84.+.5); float p=mod(uSig+mod(s,16.)*3.1,50.); float cs=ax<.5?(p<25.?0.:p<28.?1.:2.):(p<29.5?2.:p<45.5?0.:p<48.5?1.:2.); float on=step(abs(cs-co),.1); vec3 lc=co<.5?vec3(.03,1.,.42):co<1.5?vec3(1.,.55,.03):vec3(1.,.045,.03); diffuseColor.rgb=lc*.06; cRough=.3; cMetal=0.; cEm=lc*on*7.; }
    else if(st==${ST.WALKSIG}){ float ax=step(.5,vM.y); float s=floor(vWPos.z/84.+.5),p=mod(uSig+mod(s,16.)*3.1,50.); float go=ax<.5?step(p,18.):step(29.5,p)*step(p,39.); float fl=ax<.5?step(18.,p)*step(p,25.):step(39.,p)*step(p,45.); vec2 q=vU*2.-1.; float man=max(1.-smoothstep(.13,.2,length(q-vec2(.05,.62))),(1.-smoothstep(.1,.18,abs(q.x-q.y*.12)))*step(abs(q.y+.05),.5)); man=max(man,1.-smoothstep(.08,.15,abs(abs(q.x)-.35*max(0.,-q.y)-.05))*step(-.9,q.y)*step(q.y,-.3)*1.); float hand=step(abs(q.x),.42)*step(abs(q.y+.25),.45)+step(.2,q.y)*step(q.y,.85)*step(fract(q.x*2.4+.1),.62)*step(abs(q.x),.42); vec3 c=go>.5?vec3(1.)*man:vec3(1.,.25,.06)*min(hand,1.)*(fl>.5?step(.5,fract(uTime*1.2)):1.); diffuseColor.rgb=vec3(.02); cEm=c*2.6; }
    else if(st==${ST.LAMP}){ diffuseColor.rgb=vec3(.7); cRough=.4; cMetal=0.; cEm=tint*uNight*14.; }
    else if(st==${ST.NEON}){ cRough=.4; cMetal=0.; cEm=tint*mix(.25,5.5,uNight); diffuseColor.rgb*=.4; }
    else if(st==${ST.STRIP}){ cEm=tint*3.4; cMetal=0.; }
    else if(st==${ST.SHOP}||st==${ST.LOBBY}){ bool lob=st==${ST.LOBBY}; vec3 rd=vec3(dot(vd,tT),vd.y,max(-dot(vd,wn),.02)); bool own=!lob&&vM.w>20.; float W=lob?9.:own?vM.w/20.:6.; vec2 rs=vec2(W,lob?4.3:3.); float ci=own?0.:floor(vU.x/W); vec3 rn=h23(vec2(ci,sd*77.+floor(vM.y))); vec2 f=vec2(own?clamp(vU.x/W,0.,1.):fract(vU.x/W),vU.y/rs.y); float open=lob?1.:mix(.16,1.,step(.14,rn.x)); vec3 lamp=mix(vec3(1.4,1.0,.62),vec3(1.05,1.1,1.12),step(.55,rn.y))*(lob?.95:1.25); float on=open*mix(.42,1.,uNight); vec3 c=vec3(0.);
      float det=1.-smoothstep(.25,.9,fw);
      if(det>0.){ // box-projected panorama: the ray is intersected with the room, the hit point looked up from where the photo was taken
        float D=lob?8.:4.8+2.*rn.z; vec3 o=vec3(f.x*W,vU.y,0.); vec3 bmx=vec3(W,rs.y+.25,D),t3=(mix(vec3(0.,-.05,D),bmx,step(vec3(0.),rd))-o)/(rd+vec3(1e-5)); float tr=min(min(t3.x,t3.y),t3.z); vec3 h=o+rd*tr-vec3(W*.5,1.5,lob?.7:-.15); h.z=max(h.z,.02); h=normalize(h); h.x*=rn.y>.5?1.:-1.;
        float ly=${ROOM0}.+(lob?6.+step(.5,rn.z):(own?floor(vM.z/20.):floor(rn.z*5.99))); vec2 pu=clamp(vec2(atan(h.x,h.z),asin(h.y))/3.14159+.5,.004,.996); float lod=log2(fw*(1.+tr/max(vdist,1.))*330./max(tr,2.)*float(textureSize(uPA,0).x)/1024.); vec3 pc=pow(textureLod(uPA,vec3(pu,ly),max(lod,0.)).rgb,vec3(2.2)); c=pc*mix(vec3(1.),lamp,.35)*on*(.74+.5*pc); }
      c=mix(vec3(.25,.205,.15)*on*lamp,c,det); float mw=lob?1.5:own?W/floor(W*.5+.5):2.; vec2 mm=vec2(min(fract(vU.x/mw),1.-fract(vU.x/mw))*mw,min(vU.y,min(abs(vU.y-2.35),rs.y-vU.y))); float fr=1.-smoothstep(.03,.03+fw*1.5+.004,min(mm.x,mm.y)); float F=pow(1.-max(-dot(vd,wn),0.),5.); diffuseColor.rgb=mix(vec3(.07),tint*.25,fr); cMetal=1.; cRough=mix(.03,.35,fr); cEm=c*(1.-fr)*(1.-F)*.9; cN.xy+=(h21(vec2(floor(vU.x/mw),sd))-.5)*.012; }
    else if(st==${ST.SHUTTER}){ vec2 sk2=vec2(.5); vec3 sp=phA(vU*sk2,6.,dX*sk2,dY*sk2)/${v3(6)},sq=phB(vU*sk2,6.,dX*sk2,dY*sk2); cN=normalize(vec3(sq.xy*1.6,1.)); diffuseColor.rgb=tint*sp; cRough=sq.z; cMetal=.4; }
    else if(st==${ST.AWNING}){ float s=step(.5,fract(vU.x*1.6)); diffuseColor.rgb=mix(tint,sd>.5?vec3(.72,.70,.64):tint,s); cRough=.9; cMetal=0.; }
    else if(st==${ST.GRASS}){ float n=fbm(vU*.6); diffuseColor.rgb=mix(vec3(.045,.085,.018),vec3(.10,.115,.035),n)*(.6+.7*vn(vU*9.)); cRough=1.; cMetal=0.; }
    else if(st==${ST.WALK}){ vec2 g=vU/1.52,e=min(fract(g),1.-fract(g))*1.52; float j=smoothstep(.006,.02+fw,min(e.x,e.y)); j=mix(j,.96,smoothstep(.1,.6,fw)); float s=h21(floor(g)); float n=fbm(vU*.9); vec2 wk=vec2(.42),wo=h23(floor(g)).xy; vec3 pw=phA(vU*wk+wo,1.,dX*wk,dY*wk)/${v3(1)},qw=phB(vU*wk+wo,1.,dX*wk,dY*wk); pw=mix(pw,vec3(dot(pw,vec3(.33))),.6); diffuseColor.rgb=vec3(.25,.24,.225)*pw*(.78+.24*s)*(.72+.5*n)*mix(.38,1.,j); float gum=smoothstep(.045,.03,length(fract(vU*1.3)-.5+(h23(floor(vU*1.3)).xy-.5)*.8))*step(.55,h21(floor(vU*1.3)+2.)); diffuseColor.rgb*=1.-.55*gum*step(fw,.05); cRough=qw.z; cMetal=0.; cN=normalize(vec3(qw.xy*.9,1.)); }
    else if(st==${ST.TILE}){ vec2 g=vU/vec2(.30,.15); g.x+=.5*mod(floor(g.y),2.); vec2 e=min(fract(g),1.-fract(g))*vec2(.3,.15); float j=mix(smoothstep(.002,.008,min(e.x,e.y)),.93,smoothstep(.02,.12,fw)); float str=step(2.0,vU.y)*step(vU.y,2.3); diffuseColor.rgb=mix(vec3(.55,.54,.47),vec3(.10,.22,.16),str)*(.82+.18*h21(floor(g)))*mix(.45,1.,j)*(.55+.55*fbm(vU*.4)); cRough=.22; cMetal=0.; }
    else if(st==${ST.FLAG}){ float s=step(.5,fract(vU.y*6.5)); vec3 c=mix(vec3(.50,.02,.03),vec3(.62,.60,.56),1.-s); if(vU.x<.42&&vU.y>.46){ vec2 q=vec2(vU.x/.42*6.,(vU.y-.46)/.54*5.); c=mix(vec3(.02,.03,.14),vec3(.62),smoothstep(.26,.2,length(fract(q)-.5))); } diffuseColor.rgb=c*(.75+.3*sin(vU.x*22.)); cRough=.9; cMetal=0.; }
    else if(st==${ST.GLOW}){ diffuseColor.rgb=vec3(.3); cMetal=0.; cEm=tint*uNight*mix(1.15,.30,smoothstep(0.,1.,vU.y))*(.72+.28*step(.35,fract(vU.x*.37))); }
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
    float hole=0.,drain=0.; bool conc=(fl&16)!=0,cob=(fl&4)!=0,cross_=(fl&8)!=0; float w=(2.*hw-2.*pk-2.*med)/nl; vec3 c=vec3(.060,.058,.057)*(.62+.55*a1.z+.25*a2.z)*(.72+.55*big); rR=.86-.1*a1.w;
    { vec2 gx=dFdx(wp),gy=dFdy(wp); mat2 rt=mat2(.8,.6,-.6,.8); vec2 k0=vec2(.34),k1=vec2(.30); float pm=smoothstep(.44,.56,big*.7+mid*.3); vec3 pp=vec3(0.),qq=vec3(0.); if(pm<1.){ pp=phA(wp*k0,0.,gx*k0,gy*k0)/${v3(0)}*(1.-pm); qq=phB(wp*k0,0.,gx*k0,gy*k0)*(1.-pm); } if(pm>0.){ vec3 q1=phB(rt*wp*k1,9.,rt*gx*k1,rt*gy*k1); q1.xy=q1.xy*rt; pp+=phA(rt*wp*k1,9.,rt*gx*k1,rt*gy*k1)/${v3(9)}*pm; qq+=q1*pm; } /* two kinds of asphalt; mostly only one is there */ float ne=1.-smoothstep(25.,70.,dist); c=vec3(.056,.055,.055)*mix(vec3(1.),pow(pp,vec3(1.15)),mix(.5,1.,ne))*(.62+.25*a1.z+.22*a2.z)*(.78+.5*big); rN=normalize(vec3(qq.x*1.25*ne+rN.x*.35,-qq.y*1.25*ne+rN.y*.35,1.)); rR=mix(.86,clamp(qq.z,.5,1.),.8); }
    float u=med>0.?(abs(o)-med)/w:(o+hw-pk)/w; float inL=step(0.,u)*step(u,med>0.?nl*.5:nl);
    if(conc){ c=vec3(.20,.195,.18)*(.66+.3*a1.z)*(.7+.5*mid); float jt=min(fract(v/6.),1.-fract(v/6.))*6.; c*=mix(.4,1.,smoothstep(.01,.03+fv,jt)); }
    if(cob){ vec2 g=vec2(o/.19,v/.12); g.x+=.5*mod(floor(g.y),2.); vec2 f=fract(g)-.5; float h=h21(floor(g)); float e=smoothstep(.5,.34,max(abs(f.x),abs(f.y))); float fd=smoothstep(.35,1.,max(fo/.19,fv/.12)); e=mix(e,.75,fd); c=mix(vec3(.03),mix(vec3(.13,.125,.13),vec3(.20,.17,.145),h)*(.7+.6*mid),e); rN=normalize(vec3(f*mix(1.5,.1,fd)*step(.1,e),1.)); rR=.62; }
    else if(!conc){ // wheel tracks, oil line, repairs, cracks, manholes, steel plates
      if(!cross_){ float lp=fract(u)-.5; c*=1.-inL*(.17*exp(-pow((abs(lp)*w-.82)/.34,2.))+.22*exp(-pow(lp*w/.28,2.))*mid); }
      vec2 pc=floor(wp/vec2(5.3,7.1)); vec3 ph=h23(pc); vec2 pf=abs(fract(wp/vec2(5.3,7.1))-.5-(ph.xy-.5)*.3)*vec2(5.3,7.1),ps=vec2(.6,.9)+ph.yz*vec2(1.3,1.7); float pe=max(pf.x-ps.x,pf.y-ps.y); if(ph.x>.68){ float in_=step(pe,0.); c*=mix(1.,ph.y>.5?.62:1.32,in_); c*=1.-.6*aa(abs(pe),.03,fo); rR=mix(rR,rR-.12,in_); }
      if(dist<50.&&big>.5){ float cr=abs(fbm(wp*.42+vec2(mid,-mid)*.5)-.47); c*=1.-.5*smoothstep(.0035+fo*.03,.0,cr)*smoothstep(.5,.6,big)*smoothstep(50.,20.,dist); } float tar=abs(fbm(wp*.16+9.)-.5); c*=1.-.38*smoothstep(.0028,.0012,tar)*smoothstep(.47,.40,big);
      vec2 mc=floor(wp/23.); vec3 mh=h23(mc+11.); vec2 mp=(fract(wp/23.)-.2-.6*mh.xy)*23.; float mr=length(mp); if(mr<.5&&mh.z>.25){ float ring=step(mr,.42)*step(.05,abs(mr-.36)); vec2 gp=abs(fract(mp*14.)-.5); float st=step(.27,max(gp.x,gp.y)); c=mix(vec3(.045,.04,.037),vec3(.10,.09,.08),ring*st)*step(mr,.44)+c*.5*step(.44,mr); rR=.48; rN=vec3((gp-.25)*.5*step(mr,.4),1.); }
      if(mh.z<.10){ vec2 sp=abs((fract(wp/23.)-.5)*23.)-vec2(1.1,1.5); float se=max(sp.x,sp.y); if(se<0.){ c=vec3(.13,.095,.075)*(.5+.9*mid); rR=.4; rN=vec3(0.,0.,1.); } c*=1.-.6*aa(abs(se),.05,fo); } }
    if(!conc&&!cob){ // trench repairs along the lane, potholes with a broken edge, drains at the kerb, survey marks
      float tl=floor(v/31.+h21(vec2(vR.z,hw))*7.),th=h21(vec2(tl,floor(wp.x*.01)+floor(wp.y/84.)*3.)); if(!cross_&&th>.55){ float to=(th-.775)*3.4*(hw-pk-1.),e=abs(o-to)-.42; float tv=min(fract(v/31.),1.-fract(v/31.))*31.-4.*th; if(tv>0.){ float in_=step(e,0.); c*=mix(1.,.70+.25*a2.z,in_); rR=mix(rR,rR-.10,in_); c*=1.-.55*aa(abs(e),.035,fo); } }
      vec2 hc=floor(wp/17.); vec3 hh=h23(hc+31.); if(hh.z>.72){ vec2 hp=(fract(wp/17.)-.2-.6*hh.xy)*17.; float ang=vn(hp*3.1+hc*7.)*.22+vn(hp*9.)*.07,hr=length(hp*vec2(1.,1.25))-.34-.3*hh.y+ang; if(hr<.3){ float d=smoothstep(.06,-.16,hr); hole=d; c=mix(c,vec3(.075,.068,.060)*(.5+.9*a1.z),d); rR=mix(rR,.92,d); vec2 gn=normalize(hp+1e-3)*smoothstep(.12,.0,abs(hr+.03)); rN=normalize(rN+vec3(-gn*.9,0.)); c*=1.-.45*smoothstep(.10,.0,abs(hr)); c*=1.-.35*smoothstep(.30,.0,hr)*step(.45,fbm(wp*5.)); } }
      float ko=hw-abs(o); if(!cross_&&ko<.62&&(fl&32)==0){ float dv=abs(min(v,len-v)-7.6); if(dv<.5&&ko>.06){ vec2 b=vec2(.5-dv,min(ko-.06,.62-ko)); float ed=min(b.x,b.y); float bar=step(.45,fract(v*11.)); hole=step(.05,ed)*(1.-bar); c=mix(vec3(.10,.095,.09),vec3(.004),hole); rR=mix(.45,.9,hole); rN=vec3(0.,0.,1.); drain=1.; } }
      if(!cross_){ vec2 sc=floor(wp/13.); vec3 sh=h23(sc+77.); if(sh.z>.80){ vec2 q=(fract(wp/13.)-.3-.4*sh.xy)*13.; float a=min(abs(q.x+.15*sin(q.y*3.)),abs(q.y-.4*step(0.,q.x)*q.x)),in_=step(max(abs(q.x),abs(q.y)),.75); float sp=smoothstep(.055,.02,a)*in_*smoothstep(.35,.6,vn(wp*7.)); c=mix(c,sh.x>.5?vec3(.55,.16,.04):vec3(.05,.22,.45),sp*.55); } } }
    float pw=smoothstep(.20,.62,mid*.75+a1.z*.35+.12); if(!cob){ float lp=fract(u)-.5,tw=exp(-pow((abs(lp)*w-.82)/.36,2.)); pw*=mix(1.,.42,tw*inL); pw*=smoothstep(.24,.44,fbm(wp*3.1)*.7+a2.z*.25+.06); float cz=abs(fbm(wp*1.9+40.)-.5); pw*=1.-.75*smoothstep(.020,.006,cz); } // paint wears where tyres run and flakes along cracks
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
    P*=1.-max(hole,drain); c=mix(c,pc2*(.66+.3*a1.z)*(.82+.3*mid),P*mix(.10,.90,pw)); rR=mix(rR,.62,P*.7*pw);
    float gut=cross_?0.:smoothstep(1.5,.2,hw-abs(o)); float out_=smoothstep(-1.5,-.2,vWPos.y); rWet=uWet*out_; float ru=0.,rg=0.; { vec2 q=(wp-uRo.xy)/uRo.z+.5; vec2 b=abs(q-.5); if(max(b.x,b.y)<.49&&rWet>.05){ float r=texture2D(uRt,q).r; ru=smoothstep(.02,.45,r)*smoothstep(.49,.40,max(b.x,b.y)); rg=ru*(1.-ru)*4.; } } rPd=smoothstep(.545,.60,fbm(wp*.16+4.)*.78+fbm(wp*.9)*.22+gut*.13+(cob?.03:0.)-(1.-uWet)*.25)*step(.02,rWet); rPd=max(rPd*(1.-drain),hole*step(.1,rWet)*(1.-drain));
    rPd*=1.-.92*ru; rPd=max(rPd,rg*.55*rWet); rWet*=1.-.42*ru; // the tyre has pressed the water aside, it stands in a bead along both edges
    c*=mix(1.,.44,rWet); rR=mix(rR,mix(.34-.12*a1.w+.20*ru,.025,rPd),rWet); rN=normalize(mix(rN,vec3(0.,0.,1.),max(rPd,rWet*.35))); if(uRain>.02&&dist<45.){ rN.xy+=ripple(wp,uTime)*(.09+.16*rPd)*uRain*smoothstep(45.,12.,dist)*out_; rN=normalize(rN); }
    { // leaves, paper and grit washed towards the kerb; a film of oil where cars stand
      vec2 q=wp*2.3; vec2 i=floor(q); vec3 h=h23(i+5.); float near=smoothstep(3.2,.3,hw-abs(o))*(cross_?.0:1.); if(h.z>mix(.985,.72,near)&&dist<45.){ vec2 f=fract(q)-.5-(h.xy-.5)*.6; float a=h.x*6.28; f=mat2(cos(a),sin(a),-sin(a),cos(a))*f; float lf=h.y>.75?step(max(abs(f.x)*.7,abs(f.y)),.10):step(length(f*vec2(1.,2.1)),.13*(1.-abs(f.x)*3.)); vec3 lc=h.y>.75?vec3(.36,.35,.31):mix(vec3(.16,.075,.02),vec3(.20,.14,.03),h.x); c=mix(c,lc*(.5+.5*uWet*.2+.4*a1.z),lf); rR=mix(rR,.4,lf); rPd*=1.-lf*.8; }
      float of=smoothstep(.60,.78,fbm(wp*.55+60.))*rPd*(cross_?1.:inL); if(of>.01){ float t=fbm(wp*1.7+vec2(uTime*.02,0.))*9.; c+=(.5+.5*cos(t+vec3(0.,2.1,4.2)))*of*.035; } }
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
  patch(m, { key: 'leaf', vpars: 'attribute vec3 aC;', vNormal: 'objectNormal=normalize(normal+(position-vec3(0.,1.2,0.))*.5);', vBegin: 'transformed+=vec3(sin(uTime*1.3+position.y*2.+instanceMatrix[3].x),0.,cos(uTime*1.1+position.x*2.+instanceMatrix[3].z))*.045*max(position.y-.4,0.);',
    map: 'diffuseColor.rgb*=.85+.4*h21(floor(vWPos.xz*.1)); diffuseColor.rgb*=smoothstep(-.1,1.4,fract(vWPos.y*.13))*.35+.75;', emis: 'totalEmissiveRadiance+=diffuseColor.rgb*(uFogSun*.10+uBounce*1.6);' });
  return m;
}

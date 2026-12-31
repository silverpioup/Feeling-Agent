import { roundSleeve, knitBend, underCuff } from "./vrm-knit.js";
import { MathUtils, Vector2 } from "three";
import { Tailor, frame, lift, offset, steps, stitch } from "./vrm-tailoring.js";

const TAU=Math.PI*2;
const {smoothstep,lerp}=MathUtils;
const gold=0xffcd77, silver=0xd7e5ee;

// Keep the source garment's cutout, but retire the painted trims beneath
// their replacements. Preserve the original mip chain and MToon light path.
const dyes={
  nuanSkirt:`
    vec2 atlas=mapUv*720.;
    float belt=step(239.,atlas.y)*(1.-step(281.,atlas.y))*step(abs(atlas.x-360.),147.);
    vec3 leather=vec3(.54,.221,.285)*(.85+.13*smoothstep(244.,272.,atlas.y));
    sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,leather,belt);
  `,
  chengInner:`
    vec2 cloth=mapUv*580.;
    float x=cloth.x-290.;
    float seam=cloth.y-max(86.,113.-.016*x*x);
    float strap=min(cloth.x,580.-cloth.x);
    if(strap<122. && cloth.y<51.) {
      float boundary=9.+.015*pow(abs(strap-68.),2.);
      float cover=smoothstep(boundary-.3,boundary+.3,cloth.y);
      sampledDiffuseColor.rgb=mix(vec3(.971,.734,.556),vec3(.025,.053,.05),cover);
    }
    if(abs(x)<65. && cloth.y<233. && seam>0.) {
      float yarn=.95+.073*cos(x*2.8)+.031*cos(x*7.9+seam*.31);
      sampledDiffuseColor.rgb=vec3(.024,.052,.049)*yarn;
      if(seam<3.2)sampledDiffuseColor.rgb*=.56;
    }
  `,
  nuanInner:`
    vec2 cloth=mapUv*580.;
    float x=cloth.x-290.;
    float seam=cloth.y-max(85.,99.3-.0088*x*x);
    // Retire the buckle and chain printed on the original body. Sample
    // the unadorned skin on this row, leaving the shoulder straps and
    // the little stars to the inside of the chain intact.
    float ax=abs(x);
    if(ax<33.8 && cloth.y>37. && cloth.y<55.6) {
      float gap=abs(cloth.y-50.+.009*x*x);
      vec3 under=textureLod(map,vec2(.5,58./580.),0.).rgb;
      sampledDiffuseColor.rgb=under*(.784+.216*smoothstep(2.2,5.75,gap));
    }
    float nape=min(cloth.x,580.-cloth.x);
    if(nape>=140.6 && nape<179. && cloth.y>51. && cloth.y<78.){
      float span=nape-141.;
      float line=73.8-.0042*span*span;
      float top=1.-smoothstep(25.,28.,span);
      float lower=smoothstep(70.,77.,cloth.y);
      float band=(1.-smoothstep(2.1,3.1,abs(cloth.y-line)))*(1.-smoothstep(36.8,38.,span));
      float cuff=top*(1.-smoothstep(3.7,4.8,abs(cloth.y-56.6)));
      vec3 base=mix(textureLod(map,vec2(.5,.1),0.).rgb,textureLod(map,vec2(.5,.16),0.).rgb,lower*.81);
      sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,base,max(cuff,band));
    }
    if(ax>18. && ax<43. && cloth.y>=55.6 && seam<=0.){
      float below=cloth.y-56.;
      float at=40.-.55*min(below,12.)-.304*max(0.,below-12.);
      float cover=1.-smoothstep(1.88,2.57,abs(ax-at));
      vec3 skinRow=textureLod(map,vec2(.5,min(cloth.y,94.)/580.),0.).rgb;
      sampledDiffuseColor.rgb=mix(sampledDiffuseColor.rgb,skinRow,cover);
    }
    if(abs(x)<68. && cloth.y<194. && seam>0.){
      float stitch=.92+.091*cos(x*3.2)+.048*cos(x*7.9+seam*.31);
      vec3 night=vec3(.032,.019,.062);
      float swoop=cloth.y-128.+.26*abs(x);
      float edge=1.-smoothstep(6.5,7.2,abs(swoop));
      vec3 rose=vec3(.64,.155,.265);
      rose=mix(rose,vec3(.875,.486,.288),smoothstep(2.6,3.4,swoop));
      rose=mix(rose,vec3(.349,.103,.301),1.-smoothstep(-4.9,-4.2,swoop));
      night=mix(night,rose,edge);
      float stitchLine=abs(abs(swoop)-10.);
      night=mix(night,vec3(.968,.711,.556),1.-smoothstep(.28,.86,stitchLine));
      sampledDiffuseColor.rgb=night*stitch;
    }
    if(min(cloth.x,580.-cloth.x)<113. && cloth.y<22. && sampledDiffuseColor.g>.52)
      sampledDiffuseColor.rgb=vec3(.023,.014,.044);
  `,

  cheng:`
    vec2 cut=mapUv*720.;
    bool sleeve=cut.y<354. && abs(cut.x-360.)>128.;
    vec3 wool=vec3(.976,.825,.635);
    float shade=mix(1.,clamp(sampledDiffuseColor.r, .56,1.),step(.41,sampledDiffuseColor.r));
    if(!sleeve) {
      vec2 seam=vec2(abs(cut.x-360.),cut.y);
      float underArm=smoothstep(62.,136.,seam.x)*(1.-smoothstep(450.,480.,cut.y));
      shade=1.-underArm*.12;
      shade-=.18*exp(-.004*dot(seam-vec2(75.,398.),seam-vec2(75.,398.)));
      shade-=.19*exp(-.005*dot(seam-vec2(11.,546.),seam-vec2(11.,546.)));
    }
    if(sleeve){
      float hem=smoothstep(286.,295.,cut.y);
      float yo=cut.y+.78*sin(cut.x*.18);
      float band=1.-smoothstep(1.3,2.,abs(yo-306.));
      band+=1.-smoothstep(.6,1.15,abs(yo-313.));
      wool*=1.+hem*.081*cos(cut.x*1.53);
      wool=mix(wool,vec3(.043,.207,.206),band*.75);
      vec2 loopPt=cut*vec2(.28,.32);
      float knit=cos(loopPt.x*1.72+.9*cos(loopPt.y*.8))*.5+.5;
      shade*=.965+.058*knit;
    }
    sampledDiffuseColor.rgb=wool*shade;
  `,
  lin:`
    vec2 cut=mapUv*720.;
    float src=sampledDiffuseColor.g;
    bool sleeve=cut.y<150. && abs(cut.x-360.)>78.;
    bool front=abs(cut.x-360.)<97. && cut.y>148.;
    vec3 shell=vec3(.039,.079,.112)*(.78+smoothstep(.004,.048,src)*.38);
    if(front){
      float side=abs(cut.x-360.)-clamp((cut.y-200.)*.066,0.,15.);
      float panel=1.-smoothstep(62.,65.,side);
      float top=smoothstep(221.,223.,cut.y+side*.38);
      vec3 twill=vec3(.358,.456,.426)*(.85+.27*smoothstep(.1,.57,src));
      shell=mix(shell,twill,panel*top);
      shell=mix(shell,vec3(.79,.354,.143),1.-smoothstep(.8,1.7,abs(cut.y+side*.38-224.)));
    }
    if(sleeve){
      shell*=1.+.51*max(0.,src-.08);
      shell=mix(shell,vec3(.61,.697,.608),1.-smoothstep(1.8,2.6,abs(cut.y-72.)));
      shell=mix(shell,vec3(.97,.461,.139),1.-smoothstep(.55,1.22,abs(cut.y-78.)));
    }
    sampledDiffuseColor.rgb=shell;
  `,
  nuan:`
    vec2 cut=mapUv*720.;
    if(cut.y<151.){
      float cuff=1.-smoothstep(48.,71.,min(cut.x,720.-cut.x));
      vec3 satin=sampledDiffuseColor.rgb;
      satin=mix(satin,vec3(.756,.42,.537),.2*smoothstep(.06,.61,satin.r));
      satin*=1.+.13*cuff*cos(cut.x*1.36);
      sampledDiffuseColor.rgb=satin;
    }
  `
};
function dye(material,id) {
  const before=material.onBeforeCompile;
  const key=material.customProgramCacheKey();
  material.customProgramCacheKey=()=>key+",tailored-"+id;
  material.onBeforeCompile=function(shader,renderer){
    before.call(this,shader,renderer);
    // VRM uses the same material (and overlapping UV islands) for hands,
    // upper arms, boots and the undershirt. Limit the new bodice to the
    // torso in bind space, even when a hand is resting on the chest.
    let dyeCode=dyes[id];
    if(id.endsWith("Inner")){
      shader.vertexShader="varying float bindSpan;\n"+shader.vertexShader.replace(
        "#include <begin_vertex>","#include <begin_vertex>\nbindSpan=position.x;");
      shader.fragmentShader="varying float bindSpan;\n"+shader.fragmentShader;
      dyeCode="if(abs(bindSpan)<.191){"+dyeCode+"}";
    }
    shader.fragmentShader=shader.fragmentShader
      .replace("diffuseColor *= sampledDiffuseColor;",dyeCode+"\n$&")
      .replace(/material\.shadeColor \*= texture2D\( shadeMultiplyTexture[^;]+;/,
        "material.shadeColor *= sampledDiffuseColor.rgb;");
  };
  material.needsUpdate=true;
}

// Folds are in model space, so they travel with both sides of the UV seam.
// Gather the sleeve at the cuff and inside the elbow. Preserve the neckline.
function gather(mesh,id){
  const g=mesh.geometry;
  const {position:p,normal:n}=g.attributes;
  const maxX=id==="cheng"?.565:id==="lin"?.622:.55;
  const elbow=id==="cheng"?.351:id==="lin"?.398:.367;
  const h=id==="cheng"?1.219:id==="lin"?1.361:1.171;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),u=Math.abs(x);
    const sleeve=smoothstep(u,.172,.255)*smoothstep(y,h-.151,h-.081);
    const folds=s=>Math.exp(-s*s);
    let push=0;
    if(sleeve>0){
      const r=u-elbow,tip=maxX-u;
      const theta=Math.atan2(z,y-h);
      const t=89*r+.89*Math.sin(theta*2+.46)+.74*Math.cos(34*r-theta);
      const volume=folds(r/.099)*.76+folds((tip-.079)/.056);
      const tuck=Math.sin(t)+.36*Math.sin(1.88*t+1.27*theta)+.17*Math.sin(theta*5.);
      push=sleeve*(.0015+.0049*volume*tuck+.0013*Math.sin(theta*4+r*25))*smoothstep(tip,.021,.063);
    } else if(u<.166){
      const waist=smoothstep(y,.82,1.)*(1-smoothstep(y,1.04,1.22));
      push=waist*(.0038*Math.sin(u*107.+y*21.)+.0027*Math.sin(y*71.-u*35.+.8*Math.sin(u*49.)))
        *smoothstep(u,.018,.124);
    }
    p.setXYZ(i,x+n.getX(i)*push,y+n.getY(i)*push,z+n.getZ(i)*push);
  }
  p.needsUpdate=true;
  roundSleeve(g);
}

function button(t,q,r,wood=0xcd8951) {
  // Align the wood grain differently on each hand-sewn button.
  if(t.inset("Boxwood",q,r/.0104,.21*Math.sin(q.o.y*87.5))){
    t.bead(lift(q,-.0029),r*1.068,r*1.034,.0017,0x754631);
    return;
  }
  const {pos}=frame(q);
  t.bead(q,r*1.17,r*1.17,.0024,0x925633);
  t.metal(()=>{
    t.bead(lift(q,.0018),r,r,.0039,wood);
    t.rim(lift(q,.0049),r*.815,r*.815,.00124,gold);
  });
  for(const k of [-1,1]){
    const a=pos(k*r*.25,-r*.24,.0055),b=pos(-k*r*.25,r*.24,.0055);
    t.bead(a,.00165,.00165,.0007,0x593123);
    t.bead(b,.00165,.00165,.0007,0x593123);
    t.thread([a,lift(q,.007),b],.00073,0xffedc6);
  }
}

function blossom(t,q,r) {
  if(t.inset("Jasmine",q,r/.0109,.17))return;
  const {pos}=frame(q);
  t.metal(()=>{
    for(let j=0;j<5;j++){
      const theta=TAU*j/5;
      const c=pos(.52*r*Math.cos(theta),.52*r*Math.sin(theta),.002);
      t.bead(c,.54*r,.305*r,.0025,0xffebc0,theta);
    }
    t.bead(lift(q,.005),r*.315,r*.315,.0029,gold);
  });
}

function bow(t,x,y,sign) {
  const anchor=t.on(x,y,.0148),{pos,up,side}=frame(anchor);
  const teal=0x22615f,edge=0x4e9885;
  // Two hollow loops meet under a gathered knot. Their ends cant backwards.
  for(const sideSign of [-1,1]){
    const tilt=sideSign===sign?.46:.29;
    const curve=steps(28,a=>{
      const theta=TAU*a;
      const w=(.5-.5*Math.cos(theta));
      const q=pos(sideSign*(.003+.034*w),.001+w*.009+Math.sin(theta)*.002,.003+.008*Math.sin(theta)+w*.009);
      q.cross=up.clone().multiplyScalar(.96).addScaledVector(side,-sideSign*tilt*.55);
      q.width=.38+.74*w;
      q.light=.73+.27*Math.sin(theta);
      return q;
    });
    t.silk(curve,.012,teal,edge);
  }
  for(const direction of [-1,1]){
    const length=direction===sign?53:41;
    const path=steps(24,a=>{
      const hor=direction*(4+8*a)+sign*(10*a+2*Math.sin(a*7.));
      const q=t.on(x+hor,y+length*a,.008+.005*Math.sin(a*7.-.2)*a+.008*a*a);
      q.cross=side.clone().multiplyScalar(direction).addScaledVector(up,.11+.23*Math.sin(a*8.));
      q.o.addScaledVector(anchor.n,.011*(1-a));
      q.o.lerp(anchor.o,.29*(1-a));
      q.width=.68+.29*Math.sin(a*3.85)+.21*a;
      q.swing=a*a;
      return q;
    });
    t.silk(path,.0094,teal,edge);
    t.thread([lift(path.at(-2),.0009),lift(path.at(-1),.0009)],.00124,gold);
  }
  t.bead(lift(anchor,.007),.012,.013,.0088,0x164749);
  blossom(t,lift(anchor,.014),.0095);
}

const line=(t,n,from,to,h=.002)=>steps(n,s=>t.on(lerp(from[0],to[0],s),lerp(from[1],to[1],s),h));
const shape=(keys,x)=>{
  let j=1;
  while(j<keys.length-1 && keys[j][0]<x)j++;
  const [x0,y0]=keys[j-1],[x1,y1]=keys[j];
  return lerp(y0,y1,MathUtils.clamp((x-x0)/(x1-x0),0,1));
};

function cardigan(t,b){
  const border=[[335,294],[361,300],[389,306],[420,317],[450,329],[483,343],
    [507,354],[530,360],[552,360],[569,357],[599,345],[629,337],[653,334]];
  const tint=0xf3dcb2, trim=0x316762;
  for(const sign of [-1,1]){
    const neck=(y,ofst,l)=>t.on(360+sign*(360-shape(border,y)+ofst),y,l);
    const layer=(x,z)=>steps(108,f=>neck(345+f*307,x,z));
    t.band(layer(7,.001),.0115,.0037,tint,12);
    t.thread(layer(2.1,.0033),.00156,0xffedce);
    t.thread(layer(13.4,.0023),.00153,0x99663e);
    t.thread(layer(15.3,.0028),.00155,trim);
    // Interlocked cable rows, with alternating over/under crossings.
    for(const k of [-1,1]){
      const cable=steps(137,f=>{
        const y=387+f*261;
        const a=f*TAU*7;
        return neck(y,23.5+k*3.08*Math.cos(a),.003+.0014*k*Math.sin(a));
      });
      t.thread(cable,.00298,0xe8c79c,7);
    }
    for(let j=0;j<47;j++){
      const y=357+j*6.2;
      t.thread([neck(y,9,.004),neck(y+3.,9,.004)],.00057,0xfff7de,5);
    }
    bow(t,360+sign*63,399,sign);
  }
  for(const [x,y] of [[389,475],[375,505],[360,543],[375,583],[387,619],[393,651]]){
    button(t,t.on(x,y,.0049),.0104);
  }
  // A small camellia pendant follows the inner garment, independently of
  // the cardigan panels as they move with the upper arms.
  for(const s of [-1,1]){
    const path=steps(31,x=>b.on(290+s*39*x,109.2-44.2*x*x,.0037));
    path.push(lift(path.at(-1),-.006));
    b.metal(()=>b.thread(path,.00096,gold,6));
  }
  const center=b.on(290,111,.010);
  b.metal(()=>{
    b.rim(lift(center,.001),.008,.009,.00135,gold);
    b.bead(center,.0078,.0087,.0044,0x15655e);
  });
  blossom(b,lift(center,.004),.0054);
}
function binding(t,id){
  const cheng=id==="cheng";
  const edge=cheng?0x295952:0x342545;
  const shade=cheng?0x153c39:0x211532;
  const width=cheng?42:43;
  const at=(x,h,offsetY=0)=>t.on(290+x,(cheng?113.-.016*x*x:99.3-.0088*x*x)+offsetY,h);
  const welt=steps(71,a=>at((2*a-1)*width,.0028,1));
  t.band(welt,.0053,.0028,shade);
  t.thread(welt.map(q=>lift(q,.0029)),.00135,edge);
  if(cheng) {
    // A tiny scalloped thread follows the facing, including the valley of
    // the V between the two sides. The scallops shade the knit underneath.
    for(let i=0;i<17;i++){
      const x0=width*(-1+2*i/17);
      const next=steps(8,v=>{
        const x=x0+2*width*v/17;
        return at(x,.005,1+2.76*Math.sin(v*Math.PI));
      });
      t.thread(next,.00111,0x407766,6);
    }
  }
}

function heartBuckle(t) {
  const {pos}=frame(t.on(360,259,.006));
  const path=steps(72,s=>{
    const a=s*TAU;
    const u=16*Math.sin(a)**3;
    const v=13*Math.cos(a)-5*Math.cos(2*a)-2*Math.cos(3*a)-Math.cos(4*a);
    return pos(.00149*u,.00118*v,-.000016*u*u);
  });
  t.metal(()=>{
    t.thread(path,.0025,0xeaa366,8);
    star(t,pos(0,-.004,.001),.0062,0xffc980);
    for(const j of [226,263,301,419]) {
      const q=t.on(j,261,.0049);
      t.rim(q,.0047,.0034,.0011,gold,15);
      t.bead(q,.004,.0024,.0015,0x873839);
    }
    for(let i=0;i<6;i++) {
      const q=t.on(413,325+i*56,.0049);
      t.bead(q,.0043,.0043,.0021,0xeea782);
    }
  });
  const trim=steps(68,t0=>t.on(202+316*t0,282,.004));
  t.thread(trim,.0019,0x863952);
}


function parka(t){
  const ink=0x172f42,twine=0xd88752, ivory=0xf1e7d4;
  let center=line(t,102,[360,200],[360,432],.003);
  center.unshift(...line(t,24,[360,107],[360,140],.003));
  center=stitch(center,.00346,3);
  t.band(center,.0118,.0033,ink,10);
  for(const s of [-1,1]){
    const side=center.map(q=>frame(q).pos(s*.0106,0,.0019));
    t.thread(side,.00129,0x627c86);
    t.thread(line(t,58,[360+s*2,108],[360+s*52,108],.0027),.0024,ink);
    // The tapes are attached to the collar. The loose cord below the brass
    // eyelet drifts independently of the shell.
    const anchor=t.on(360+s*19,136,.005);
    t.metal(()=>{
      t.rim(anchor,.0063,.0063,.0016,0xc5b299);
      t.bead(anchor,.0049,.0049,.0021,0x353231);
    });
    const cord=[lift(anchor,.002)];
    const length=s>0?51:64;
    for(const q of steps(21,f=>{
      const x=360+s*(21.3+.86*Math.sin(6.*f)+.67*f);
      const point=t.on(x,201+f*length,.0115-.004*Math.sin(5*f));
      point.swing=f;
      return point;
    }))cord.push(q);
    const tip=cord[5];
    const bend=steps(7,f=>{
      const o=cord[0].o.clone().lerp(tip.o,f);
      o.addScaledVector(anchor.n,.0047*Math.sin(Math.PI*f));
      return {...(f<.45 ? anchor : tip),o,swing:f*.19};
    });
    cord.splice(0,6,...bend);
    const braid=stitch(cord,.00108,6);
    t.thread(braid,.00355,twine,10);
    // Fine overhand strands trail the same longitudinal bend as the cord.
    for(const [phase,tint] of [[0,0xf0aa71],[Math.PI,0xb5653e]]){
      const strand=braid.map((q,i)=>{
        const a=phase+TAU*i/9.2;
        return frame(q).pos(.00336*Math.sin(a),0,.00336*Math.cos(a));
      });
      t.thread(strand,.00041,tint,5);
    }
    t.metal(()=>{
      t.thread(braid.slice(-17),.004,0xb97f5d);
      t.thread(braid.slice(-6),.00422,silver);
      t.thread(braid.slice(-16,-14),.0043,0xf6bb87);
      t.thread(braid.slice(-13,-11),.00429,0x6e4a3d);
      t.bead(braid.at(-1),.00413,.00129,.00413,silver);
    });
    // Welted raglan panel and the two lower pockets.
    t.thread(line(t,25,[360+s*66.,204],[360+s*79.,405],.001),.0026,0x294354);
    const lower=line(t,16,[360+s*54,323],[360+s*76,382],.0032);
    t.band(lower,.009,.0032,ink);
    t.thread(lower.map(p=>lift(p,.0035)),.001,0xa2b7b2);
  }
  // Individually alternating metal teeth with a double pull on the top.
  t.metal(()=>{
    for(let i=2;i<center.length;i++){
      const q=center[i];
      const j=i%2===0?1:-1;
      const {pos}=frame(q);
      t.thread([pos(-j*.0016,0,.0036),pos(j*.005,.0002,.0036)],.0014,i%2?0xb2b7b9:0x738590,5);
    }
    const runner=lift(t.on(360,111,.006),.002);
    if(t.inset("Traveller",runner,1.14,.018,.56))return;
    t.bead(runner,.0087,.011,.005,silver);
    const {pos}=frame(runner);
    t.band([pos(0,-.004,.005),pos(.003,-.024,.010)],.0055,.0021,0xb3c0c7);
    t.rim(pos(.004,-.027,.011),.005,.006,.0017,silver);
  });
  // Narrow breast pocket, contrasting zip and orange cloth pull.
  const pocket=line(t,20,[391,258],[393,316],.0038);
  t.band(pocket,.0108,.0038,ink,10);
  t.thread(pocket.map(q=>lift(q,.0036)),.0014,silver);
  const tab=lift(pocket[2],.0055);
  t.metal(()=>t.bead(tab,.006,.009,.004,silver));
  t.band([lift(tab,.0035),frame(tab).pos(.006,-.027,.01)],.0043,.0018,twine);
  const badge=t.on(317,245,.006);
  const {pos}=frame(badge);
  t.bead(badge,.024,.024,.0039,0x203e4a);
  t.rim(lift(badge,.004),.021,.021,.0013,ivory);
  for(let i=0;i<22;i++){
    const p=a=>pos(Math.sin(a)*.018,Math.cos(a)*.018,.0035);
    t.thread([p(TAU*i/22),p(TAU*(i+.45)/22)],.00047,0xadbcb2,5);
  }
  t.thread([pos(-.014,-.006,.0042),pos(-.006,.005,.0046),pos(-.002,-.001,.005),
    pos(.006,.011,.005),pos(.014,-.006,.004)],.0017,ivory);
  t.bead(pos(-.007,.01,.0046),.0037,.0037,.0014,twine);
  t.thread([pos(-.010,-.010,.004),pos(.011,-.010,.004)],.00125,0x759c96);
}

function star(t,q,r,tint) {
  const {pos}=frame(q);
  const path=steps(10,(_,i)=>{
    const a=i*Math.PI/5;
    const radius=i%2===0?r:r*.51;
    return pos(Math.sin(a)*radius,Math.cos(a)*radius);
  });
  t.thread(path,.0017,tint);
  t.bead(lift(q,.001),r*.29,r*.29,.0019,tint);
}

// A chain follows the cut of the top, including the raised neck binding.
// Arc-length spacing and alternating planes keep the links interlocked
// around the turn over the collarbone.
function silverChain(t,path) {
  const rings=stitch(path,.00462,1);
  for (let i=1; i+1<rings.length; i++) {
    const q=rings[i],u=rings[i-1],v=rings[i+1];
    const forward=v.o.clone().sub(u.o);
    const reach=forward.length()*.329;
    forward.normalize();
    const right=forward.clone().cross(q.n).normalize();
    right.applyAxisAngle(forward,i%2?.615:-.894);
    const normal=right.clone().cross(forward).normalize();
    const anchor={...q,n:normal,swing:Math.sin(Math.PI*i/rings.length)*.243};
    const loop=steps(14,f=>offset(anchor,
      right.clone().multiplyScalar(.00155*Math.cos(TAU*f)).addScaledVector(forward,reach*Math.sin(TAU*f))));
    t.thread(loop,.00056,i%2?0xe2e7f6:0xb1bed1,6);
  }
}

function stadium(t,b){
  const navy=0x201b37,cream=0xffebd6,rose=0xf497a7;
  const contours=[
    [[184,277],[214,299],[237,308],[261,311],[290,314],[333,319],[389,325],[442,332]],
    [[221,445],[232,435],[254,417],[275,411],[300,406],[319,403],[365,396],[402,391],[439,387]]
  ];
  for(let j=0;j<2;j++){
    const sign=j?1:-1;
    const c=contours[j];
    const path=(x,z)=>steps(83,f=>{
      const y=lerp(c[0][0],c.at(-1)[0],f);
      return t.on(shape(c,y)+sign*x,y,z);
    });
    t.band(path(3.9,.0021),.0093,.0038,navy,9);
    t.thread(path(2.1,.0054),.002,cream);
    t.thread(path(8.6,.0031),.0018,rose);
    for(let k=0;k<4;k++) {
      const h=275+k*43;
      const q=t.on(shape(c,h)+sign*5,h,.0063);
      t.metal(()=>{
        t.bead(q,.0065,.0065,.0026,0x786083);
        t.rim(lift(q,.0018),.0053,.0053,.0011,silver,16);
      });
    }
    const x=j?720-179:179;
    const patch=t.on(x,111,.0053);
    t.bead(patch,.034,.034,.0057,0x2c2943);
    t.rim(lift(patch,.0032),.032,.032,.0019,rose);
    star(t,lift(patch,.006),.022,cream);
    // A stack of pins rests on one front facing.
    if(j){
      const pin=t.on(427,269,.0065);
      t.bead(pin,.014,.014,.0042,0xcb5895);
      t.metal(()=>star(t,lift(pin,.0039),.0087,gold));
      const lo=t.on(430,287,.0063);
      t.bead(lo,.009,.009,.0032,0x388da9);
      t.metal(()=>t.rim(lift(lo,.0029),.007,.007,.0014,silver));
    }
  }

  for(const s of [-1,1]){
    // The back of the neck uses a second mirrored island. Turn across
    // the shoulder seam and meet the other half at the nape.
    const back=(x,y,h)=>b.on(s>0?x:580-x,y,h);
    const choker=steps(29,f=>b.on(290+s*28*f,50-4.7*f*f,.0027));
    choker.push(...steps(22,f=>back(414+25*f,55.3+3*f,.00275)));
    b.band(choker,.0073,.0022,0x221d2d);
    for(let i=9;i<22;i+=7)b.metal(()=>b.bead(lift(choker[i],.0026),.0022,.0022,.0015,silver));
    const chain=steps(56,a=>{
      const x=s*(39.4*a+2*Math.sin(a*3.2)),y=150-92*a;
      const edge=y-(99.3-.0088*x*x);
      // Clear the welt, sink into the shoulder and join the bail.
      const h=.0041+.00585*Math.exp(-.012*(edge-1)**2)+
        .0029*Math.exp(-78*a*a)-.00251*smoothstep(a,.78,1);
      return b.on(290+x,y,h);
    });
    chain.push(...steps(22,f=>back(409+30*f,72-1.7*f,.00164)));
    b.metal(()=>silverChain(b,chain));
    if(s>0) {
      const clasp=back(439,70.3,.0025);
      b.metal(()=>{
        b.bead(clasp,.0058,.0021,.0019,silver);
        b.rim(lift(choker.at(-1),.002),.0062,.0046,.00086,silver);
      });
    }
  }
  const pendant=b.on(290,151,.0067);
  b.metal(()=>{
    b.rim(b.on(290,50,.005),.0078,.0055,.0016,silver);
    b.bead(pendant,.0127,.0127,.0043,0xa85a72,0,32);
    b.rim(lift(pendant,.0026),.012,.012,.0016,gold);
    if(!b.inset("EveningStar",lift(pendant,.005),.956))star(b,lift(pendant,.0054),.0088,0xffffde);
  });
}

export function dressAvatar(d) {
  const id=d.persona;
  if(!(id in dyes)) return ()=>{};
  let top,body,skirt;
  const first=m=>Array.isArray(m.material)?m.material[0]:m.material;
  d.vrm.scene.traverse(m=>{
    if(!m.isSkinnedMesh) return;
    const name=first(m).name;
    if(/Bottoms_\d+_CLOTH/.test(name))skirt=m;
    if(/Tops_\d+_CLOTH/.test(name))top=m;
    else if(!body && /Body_\d+_SKIN/.test(name))body=m;
  });
  if(!top||!body) return ()=>{};
  const flow={value:new Vector2()};
  gather(top,id);
  dye(first(top),id);
  const wrinkle=knitBend(d,first(top));
  const outer=new Tailor(top), inner=new Tailor(body,580);
  if(id!=="lin"){
    dye(first(body),id+"Inner");
    binding(inner,id);
  }
  if(id==="cheng")cardigan(outer,inner);
  if(id==="lin")parka(outer);
  if(id==="nuan")stadium(outer,inner);
  const triangles=outer.finish(flow)+inner.finish(flow);
  d.detail.tailoring=triangles+underCuff(top,id);
  if(id==="nuan"&&skirt){
    dye(first(skirt),"nuanSkirt");
    const belt=new Tailor(skirt);
    heartBuckle(belt);
    d.detail.tailoring+=belt.finish(flow);
  }
  return dt=>{wrinkle(dt);flow.value.set(d.elapsed,d.air?.draft||0);};
}

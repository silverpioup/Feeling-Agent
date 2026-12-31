import * as T from "three";
import { beacon,pineGrove } from "./world-beacon.js";
import { handliner } from "./world-fisher.js";
import { paint, ink, mirrorOf, brushSeed } from "./world-atelier.js";

// The branch line follows a coastal shelf, disappears through a short tunnel
// and crosses a riveted girder viaduct on its way back to town.
export function coastLine(scene,renderer,clock,air) {
  const root=new T.Group();
  scene.add(root);
  const r=brushSeed(11057),tint=[.034,.052,.108,.00195];
  const village=paint(root,clock,air,tint);
  const {beam,block,lathe,tri,quad,mesh}=village;
  const pine=pineGrove(village,89719);
  const basalt=[.014,.022,.035], iron=[.062,.018,.041], cream=[.68,.37,.18];
  const teal=[.031,.079,.097], dark=[.017,.013,.029], rust=[.47,.044,.019];
  const z=-127, track=4.22, length=9.8;
  const gold=[1.604,.643,.136],orange=[1.63,.34,.075];
  // The masonry footing is wider at sea level and has a copper drip cap.
  for(const x of [-72,-59,-46,-33,-20,-7]){
    lathe(x,-.69,z,[[0,1.33],[.76,1.27],[.87,.89],[3.65,.73],[3.95,1.12]],basalt,8);
    block(x,3.25,z,2.21,.32,2.94,iron);
    for(const side of [-1,1]) {
      beam([x,2.52,z+side*.74],[x+2,3.75,z+side*.95],.22,.24,iron);
      beam([x,2.52,z+side*.74],[x-2,3.75,z+side*.95],.22,.24,iron);
    }
  }
  for(const s of [-1,1]) {
    const q=z+s*1.085;
    for(const h of [3.41,3.95]) block(-39.5,h,q,81.6,.194,.31,iron);
    for(let i=0;i<70;i++){
      const x=-80+i*1.17;
      beam([x,3.92,q],[x+.61,3.4,q],.091,.11,ink(iron,1.4));
      beam([x+.61,3.4,q],[x+1.17,3.92,q],.085,.11,iron);
    }
  }
  block(-39.5,4.104,z,82,.212,2.72,basalt);
  block(-39.5,4.22,z+1.33,82,.03,.031,cream);
  for(let i=0;i<9;i++){
    const x=-76+9*i;
    const q=z-1.24;
    block(x,5.68,q,.097,3.46,.114,dark);
    block(x,7.14,z, .095,.10,2.91,dark);
    beam([x,6.83,q],[x,7.14,z+.4],.049,.046,dark);
    for(const off of [-.58,.54]) {
      let prev;
      for(let j=0;j<=9;j++) {
        const t=j/9;
        const p=[x+t*9,7.16-.197*Math.sin(t*3.14),z+off];
        if(i!==8&&j)beam(prev,p,.027,.027,iron);
        prev=p;
      }
    }
  }
  // Small slate-roof houses and shuttered windows on irregular terraces.
  function home(x,y,depth,w,h,tone) {
    const d=w*.61;
    const front=depth+d*.5;
    block(x,y+h*.5,depth,w,h,d,tone);
    const roof=ink([.035,.027,.066],.54+.82*r());
    for(const s of [-1,1]){
      const a=[x-w*.593,y+h-.073,depth+s*d*.644],
        b=[x+w*.593,y+h-.073,depth+s*d*.644],
        c=[x+w*.468,y+h+.251*w,depth],
        e=[x-w*.468,y+h+.251*w,depth];
      quad(a,b,c,e,roof,roof,ink(roof,1.62),ink(roof,1.42));
      beam(a,b,.071,.094,iron);
      
      tri([x+.5*w*s,y+h,depth-.5*d],[x+.5*w*s,y+h,front],
        [x+.467*w*s,y+h+.251*w,depth],ink(tone,.87));
    }
    block(x,y+h+.251*w,depth,w*1.02,.094,.116,basalt);
    if(r()<.43) {
      const a=x+w*.31;
      block(a,y+h+w*.31,depth,.034,.78,.034,iron);
      block(a,y+h+w*.31+.28,depth,.46,.025,.025,iron);
    }
    const panes=2+Math.floor(3*r());
    for(let k=0;k<panes;k++) {
      const px=x+((k+.5)/panes-.5)*w*.89;
      const glow=r()>.49?ink(gold,.36+1.25*r()):ink(teal,.7+r()*.83);
      block(px,y+h*.61,front+.017,w*.51/panes,h*.287,.035,glow);
      block(px,y+h*.61,front+.037,.036,h*.31,.031,iron);
      block(px,y+h*.792,front+.076,w*.83/panes,.052,.23,iron);
    }
  }
  function outcrop(x,depth,w,h) {
    const levels=[[-1.,1.07],[.49,1.],[.29*h,.91],[.63*h,.74],[.91*h,.46],[h,.033]];
    let prev;
    for(const [y,size] of levels) {
      const pts=[];
      for(let j=0;j<41;j++){
        const a=j*6.283/41;
        const scale=size*w*(.89+r()*.23);
        pts.push([x+Math.cos(a)*scale,y+(.71*r()-.4)*h*.14,depth+Math.sin(a)*scale*.46]);
      }
      if(prev) for(let j=0;j<pts.length;j++){
        const k=(j+1)%pts.length;
        const stone=ink(basalt,.4+r()+.3*y/h+.53*Math.cos(j*.153));
        const high=ink(stone,1.8);
        quad(prev[j],prev[k],pts[k],pts[j],stone,stone,high,high);
      }
      prev=pts;
    }
  }
  outcrop(-69,z+4,22,11.8);
  outcrop(-3.48,z+3,17.2,8.64);
  for(const [start,depth,w,peak] of [[-68,z+6,15,9.8],[-2,z+6,11,7.1]]){
    for(let j=0;j<83;j++){
      const a=(r()-.5)*1.94, y=peak*(1-a*a)*(.88+.17*r());
      const x=start+w*a;
      const h=.47+r()*2.35;
      const tint=ink([.017,.044,.029],.46+.98*r());
      for(let k=0;k<3;k++){
        const span=h*(.23-.036*k), base=y-.42+k*h*.203;
        tri([x-span,base,depth],[x+span,base,depth],[x-.083*h,base+.67*h,depth],tint);
      }
    }
  }
  const colours=[[.084,.068,.047],[.045,.044,.067],[.086,.061,.047],[.071,.068,.058]];
  for(const [x0,depth,n] of [[-72,-110,8],[-64,-106,5],[-65,-99,5],[1.5,-116,6],[-2.5,-111,4]]){
    const foot=.54+r()*.36;
    const width=n*1.78;
    const y=n>=6?3.8:n===4?1.34:depth===-99?.35:1.71;
    outcrop(x0,depth,width*1.17,y+foot);
    for(let k=0;k<n;k++){
      const x=x0-width+(k+.51)*3.41;
      const d=depth+width*(.25+.15*r());
      home(x,y-.18,d,2.16+r()*.96,1.23+1.21*r(),colours[Math.floor(r()*colours.length)]);
      block(x,.15,d,3.82,2*y-.18,2.9,basalt);
    }
  }
  // Wind-shaped scrub softens the rocky silhouettes. Plants overlap the
  // foundations, with a few tiled eaves and rails showing between them.
  for(const [x0,depth,w,h] of [[-2.93,-121,16.7,8.48],[-66,-119,23.21,10.1]]){
    for(let j=0;j<134;j++){
      const a=.949*(r()-.5)*2, x=x0+w*a;
      const level=h*Math.pow(1.-a*a,1.36);
      const y=level+.81*Math.sin(x*.63)-.56*Math.cos(.33*x)+r()*1.41;
      const colour=ink([.022,.053,.036],.66+.45*r());
      const size=.58+1.214*r();
      for(let n=0;n<27;n++){
        const off=r()*2.-1.,k=x+off*size;
        const q=depth+r()*.43+.32;
        const H=y+size*(1.-off*off)*.77+r()*.72;
        const s=size*(.063+r()*.23);
        tri([k-s,H-1.66,q],[k+s,H-1.08,q],[k,H,q],basalt,colour,ink(colour,1.3));
      }
    }
  }
  for(const [x0,z0,w] of [[-64,-92,18.6],[.13,-106,12.49]]) {
    for(let j=0;j<46;j++) {
      const x=x0+w*(r()-.5)*2;
      const q=z0+r()*2.;
      const h=.35+r()*.81;
      outcrop(x,q,.49+1.44*r(),h);
    }
    // A low harbour wall, electric poles and draped service lines.
    block(x0,.06,z0-.74,w*1.82,1.01,.81,basalt);
    block(x0,.609,z0-.74,w*1.82,.12,.95,ink(cream,.31));
    const step=.38*w;
    for(let j=0;j<=4;j++){
      const x=x0+(j-2)*step,q=z0-1.77;
      block(x,2.373,q,.093,4.13,.137,iron);
      block(x+.047,4.241,q,.54,.087,.117,basalt);
      block(x+.26,4.116,q,.209,.141,.179,gold);
      if(j===4)continue;
      for(const height of [3.57,4.271])for(let k=0;k<8;k++){
        const cable=t=>[x+t*step,height-.411*Math.sin(Math.PI*t),q];
        beam(cable(k/8),cable((k+1)/8),.024,.022,basalt);
      }
    }
  }
  for(let j=0;j<24;j++){
    const f=j/23;
    pine(-81+f*24,6.4+2.1*Math.sin(f*Math.PI),-111+r()*2,2.91+r()*4.17+.91*(1.-f),-.16);
  }
  for(let j=0;j<16;j++){
    const f=j/15;
    pine(-15+f*23,4.07+2.17*Math.sin(f*Math.PI),-111+r()*2,1.83+r()*1.9,.21);
  }
  mesh();
  beacon(root,clock,air);

  // Two cars share a rigid sill but have separate axle, vent and window
  // silhouettes. Their colour is held below the contrast of the character.
  const train=paint(root,clock,air,tint);
  for(const side of [-1,1]) {
    const cx=side*length*.5,w=length-.135;
    const box=(x,y,depth,b,h,d,colour)=>train.block(x+cx,y,depth,b,h,d,colour);
    box(0,1.18,0,w,1.59,1.46,[.752,.446,.202]);
    box(0,.559,0,w+.027,.46,1.498,rust);
    box(0,1.824,0,w+.047,.18,1.501,rust);
    box(0,2.03,0,w-.077,.175,1.47,[.15,.103,.11]);
    box(0,.264,0,w-.03,.22,1.3,basalt);
    for(const sign of [-1,1]){
      box(sign*3.46,.153,0,1.29,.32,1.33,dark);
      box(sign*1.92,2.17,-.09,2.03,.187,.86,ink(cream,.48));
      const x=sign*3.56;
      box(x,1.127,.749,.781,1.338,.041,teal);
      for(const k of [-1,1])box(x+k*.18,1.36,.778,.255,.53,.037,ink(gold,.81));
    }
    for(let j=0;j<8;j++){
      const x=(j-3.5)*.756;
      box(x,1.346,.747,.686,.69,.039,dark);
      const glass=r()>.19?ink(gold,.78+r()):[.5,.34,.266];
      box(x,1.383,.775,.588,.527,.032,glass);
      if(r()>.36)box(x-.116,1.212,.803,.178,.201,.03,basalt);
    }
    box(side*4.32,1.364,.763,.43,.67,.046,dark);
    box(side*4.73,.695,.758,.213,.191,.06,side===1?ink(gold,2.6):orange);
    box(-side*4.74,1.,.746,.11,1.4,.036,teal);
    for(const s of [-1,1])train.beam([cx+s*.66,2.17,-.2],[cx,2.76,-.2],.053,.054,dark);
    box(.0,2.795,0,.49,.066,.64,basalt);
  }
  const cars=train.mesh();
  // Clip only inside the two physical tunnels. The return journey starts
  // beyond the western portal after the tail has fully disappeared.
  cars.material.fragmentShader=cars.material.fragmentShader.replace("float h=length",`
    if(wp.x< -71. || wp.x> -3.) discard;
    float h=length`);
  const skiff=handliner(root,clock,air);
  const reflection=mirrorOf(root,renderer,-.264);
  return {
    uniforms:{...reflection.uniforms,floatPose:skiff.floatPose},
    notice(pt){
      const boat=skiff.floatPose.value;
      if(boat.y> -48 && Math.abs(boat.x)<16.86) {
        pt.set(boat.x,1.27,boat.y);
        return "boat";
      }
      if(cars.position.x> -49&&cars.position.x< -11){
        pt.copy(cars.position);pt.y+=1.49;
        return "train";
      }
    },
    event(){
      const boat=skiff.floatPose.value;
      if(boat.y> -48 && Math.abs(boat.x)<18)return "boat";
      if(cars.position.x> -49&&cars.position.x< -11)return "train";
      return "";
    },
    update(t,camera){
      cars.position.set(-86+((t*4.47+48)%104),track+.034,z);
      skiff.update(t);
      reflection.update(camera);
    },
    dispose:reflection.dispose
  };
}

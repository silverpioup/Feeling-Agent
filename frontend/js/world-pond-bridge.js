import * as T from "three";
import { paint, ink, mix, mirrorOf, brushSeed } from "./world-atelier.js";

// A short drum bridge rises out of the moss to the right of the veranda.
// Rails, piers and arch ribs all sample the same rise and plan curvature.
export function pondBridge(scene,renderer,clock,air) {
  const root=new T.Group();
  scene.add(root);
  const r=brushSeed(76954), tint=[.109,.233,.267,.0111];
  const {tri,quad,beam,block,lathe,mesh}=paint(root,clock,air,tint);
  const lacquer=[.51,.052,.025], rail=[.77,.096,.041], sill=[.237,.021,.019];
  const bronze=[.124,.119,.069],gold=[.98,.585,.151],timber=[.201,.093,.041];
  const x0=3.34,z0=-15.4,span=4.87;
  const rise=u=>.117+.914*(1-u*u)-.08*u;
  const arch=(u,z=0,y=0)=>[x0+span*u,rise(u)+y,z0+z-.9*u-.51*u*u];
  function ribbon(side,height,thick,depth,color,top=1.43){
    for(let j=0;j<44;j++){
      const a=j/22-1,b=a+.0464;
      beam(arch(a,side,height),arch(b,side,height),thick,depth,color,top);
    }
  }
  // Multiple thin plank shadows keep the near parapet distinct at a distance.
  ribbon(0,-.10,.21,1.46,sill);
  for(let i=0;i<70;i++){
    const t=(i+.5)/35-1;
    beam(arch(t,-.83),arch(t,.83),.078,.15,ink(timber,.81+r()*.37),1.66);
  }
  for(const s of [-1,1]){
    ribbon(.76*s,-.103,.163,.109,lacquer);
    ribbon(.763*s,-.038,.023,.121,ink(rail,1.19));
    ribbon(.69*s,.22,.063,.064,lacquer);
    ribbon(.69*s,.709,.053,.067,lacquer);
    ribbon(.69*s,.79,.059,.106,rail,1.92);
    for(let j=0;j<=42;j++){
      const u=j/21-1, major=j%6===0;
      const [x,y,z]=arch(u,s*.687);
      const d=major?.111:.036;
      block(x,y+.416,z,d,major?.90:.723,d,major?rail:lacquer);
      if(major) {
        block(x,y+.122,z,.152,.13,.156,ink(lacquer,.85));
        block(x,y+.166,z,.16,.019,.168,gold);
        lathe(x,y+.828,z,[[0,.071],[.062,.073],[.087,.084,gold],[.104,.062],
          [.165,.037],[.193,.057],[.229,.048],[.279,0]],bronze);
      }
    }
    // Triangular supports and footings. Hide the verticals in the cast shade.
    for(const t of [-.825,-.506,.512,.819]){
      const [x,y,z]=arch(t,s*.58);
      block(x,(y-.43)/2,z,.189,y+.29,.216,ink(sill,.82));
      block(x,-.112,z,.27,.39,.29,bronze);
      for(const k of [-1,1]) beam([x,y-.75,z],arch(t+k*.112,s*.58,-.175),.103,.112,sill);
      block(x,y-.243,z,.524,.077,.39,timber);
    }
    for(let j=0;j<36;j++){
      const low=t=>arch(t,s*.58,-.30-.624*t*t);
      beam(low(j/18-1),low((j+1)/18-1),.145,.14,ink(lacquer,.71));
    }
  }
  for(const t of [-.985,.985]){
    const [x,y,z]=arch(t,.68);
    lathe(x,y+.74,z,[[0,.064],[.29,.054],[.396,.13],[.43,.214]],bronze);
    block(x,y+1.29,z,.277,.28,.273,[1.21,.81,.49]);
    for(const a of [-.14,.14]) for(const b of [-.14,.14])
      block(x+a,y+1.29,z+b,.023,.29,.023,bronze);
    for(const dy of [1.17,1.415]) block(x,y+dy,z,.318,.043,.318,bronze);
    lathe(x,y+1.42,z,[[0,.354],[.071,.263],[.206,.057],[.26,0]],bronze,4);
  }
  // Group stones into layered banks. A pale bevel catches sun above the moss.
  function rock(x,z,w,h){
    const k=.66+r()*.33,levels=[[-.34,.88],[-.08,1.04],[.08+h*.73,.84],[.11+h,.58],[.14+h,.14]];
    const stone=ink([.095,.142,.114],k),moss=ink([.225,.302,.057],k);
    let prev;
    for(let i=0;i<levels.length;i++){
      const [y,rad]=levels[i],points=[];
      for(let j=0;j<13;j++){
        const a=j*Math.PI/6.5;
        const jitter=.88+r()*.21;
        points.push([x+w*rad*jitter*Math.cos(a), y+.109*r(),z+w*rad*jitter*Math.sin(a)*.73]);
      }
      if(i) for(let j=0;j<13;j++) {
        const n=(j+1)%13;
        const color=ink(i>=3?moss:stone, (.57+.33*Math.cos(j*.42))*(.83+r()*.44)*(.51+i*.19));
        quad(prev[j],points[j],points[n],prev[n],ink(color,.67),color,color,ink(color,.62));
      }
      prev=points;
    }
  }
  for(const side of [-1,1]){
    const [x,y,z]=arch(side);
    for(const off of [-.54,.46]){
      rock(x-.12*side,z+off,.539,.048);
      rock(x+.44*side,z+off,.95,.09);
      rock(x+1.45*side,z+off,.98,.13);
    }
  }
  for(let j=0;j<41;j++) {
    const x=j<24?-1.61-r()*12:8.274+r()*8.1;
    rock(x,z0-.622-x*.154+r()*2.29,.32+r()*.9,.06+r()*.48);
  }
  // A windswept pine shelters the entrance. Bend each fan of short needles
  // from its own attachment point. Lower tiers are cooler and in deeper shade.
  function pine(x,y,z,scale){
    const point=(a,b,c)=>[x+a*scale,y+b*scale,z+c*scale];
    const tree=[.038,.028,.025];
    let last=point(0,0,0);
    for(let k=1;k<=9;k++){
      const t=k/9;
      const here=point(Math.sin(5*t)*.38-t*.36,t*3.81,.06*t);
      beam(last,here,(.241-.164*t)*scale,(.191-.14*t)*scale,tree);
      last=here;
      if(k<3)continue;
      for(let j=0;j<3;j++){
        const a=k*1.86+j*2.1,s=(1.98-1.46*t)*scale;
        const bud=[here[0]+Math.cos(a)*s,here[1]+(.24+.27*r())*scale,here[2]+Math.sin(a)*s];
        const joint=mix(here,bud,.69);joint[1]-=.12*scale;
        beam(here,joint,.067*scale,.058*scale,tree);
        beam(joint,bud,.035*scale,.041*scale,tree);
        for(let n=0;n<350;n++){
          const theta=r()*6.28,rr=Math.sqrt(r());
          const dx=Math.cos(theta)*rr*scale,dz=Math.sin(theta)*rr*scale;
          const base=[bud[0]+dx*.88,bud[1]+scale*(.292*(1-rr)+r()*.221),bud[2]+dz*.55];
          const width=(.048+r()*.081)*(1.21-rr*.65)*scale,h=(.033+r()*.077)*scale;
          const color=mix([.008,.048,.038],[.215,.395,.056],Math.min(1,(1-rr)*.85+.31*r()+.14*dx));
          // Broad volumes at the branch and ragged sun flecks on the fringe.
          const top=[base[0]+dx*.14,base[1]+h,base[2]+dz*.15];
          tri([base[0]-width,base[1],base[2]],top,[base[0]+width,base[1]+.03,base[2]+.035],
            ink(color,.64),ink(color,1.31),ink(color,.81),.019*scale);
        }
      }
    }
  }
  pine(-8.34,.32,-15.18,1.183);pine(-12.57,.23,-14.66,1.52);pine(11.18,.21,-17.1,1.15);
  // Broken rings of sedge and azalea leave gaps for the two stone landings.
  for(const side of [-1,1]){
    for(let i=0;i<41;i++){
      const x=side===-1 ? -1.66-r()*8.57 : 8.18+r()*7.26;
      const z=side===-1 ? -13.86+r()*1.43 : -15.99+r()*1.41;
      const w=.27+r()*.82,h=.22+r()*.587;
      const tint=r()>.28?[.115,.25,.043] : [.045,.178,.069];
      const florets=r()>.56;
      for(let j=0;j<186;j++){
        const a=r()*6.28,rad=Math.sqrt(r());
        const dx=Math.cos(a)*rad*w,dz=Math.sin(a)*rad*w;
        const top=-.097+h*(Math.sqrt(1.-rad*rad)+r()*.142);
        const head=[x+dx,top,z+dz];
        const s=.028+r()*.082;
        const c=ink(tint,.22+1.64*(top/h+.12)*r());
        const petal=florets&&r()>.92?ink([.82,.087,.194],.4+r()*.83):c;
        const tip=[x+dx*1.19,top+s,z+dz*1.16];
        tri(head,tip,[head[0]+s,top+.028,head[2]],c,ink(petal,1.54),petal,.031);
      }
    }
  }
  mesh();
  swallowtails(scene,clock,air);
  const mirror=mirrorOf(root,renderer,-.28);
  return mirror;
}


// Two pairs of linked wings. The hotter orange pair crosses the water
// and the smaller cabbage white returns periodically to the railing flowers.
function swallowtails(scene,clock,air){
  const geo=new T.BufferGeometry(),p=[],wings=[],hues=[];
  const profiles=[
    [[.01,.04],[.11,.63],[.31,.94],[.62,1.22],[.98,1.26],[1.04,1.09],[.95,.64],[.79,.32],[.32,.06]],
    [[.03,.02],[.62,.35],[.87,.27],[.92,.12],[.86,-.06],[.72,-.2],[.67,-.46],[.55,-.27],[.47,-.35],[.29,-.3]]
  ];
  for(let id=0;id<4;id++)for(let wing=0;wing<2;wing++)for(const s of [-1,1]){
    const points=profiles[wing],body=[.18,.17];
    const add=([x,y],col)=>{p.push(x*s,y,0);wings.push(id,wing,s);hues.push(...col)};
    const tint=id%2?[1.31,1.125,.742]:[1.16,.442,.044];
    const rim=id%2?[.17,.239,.234]:[.027,.021,.019];
    for(let j=0;j<points.length;j++){
      const a=points[j],b=points[(j+1)%points.length],f=mix(a,b,.07),g=mix(a,b,.93);
      const i=mix(body,f,.19),j1=mix(body,f,.84),k=mix(body,g,.84);
      add(i,ink(tint,.45));add(j1,tint);add(k,tint);
      // Adjacent triangles instead of coplanar overlays avoid flickering veins.
      for(const point of [body,a,i,a,i,j1,j1,k,b,j1,a,b,body,i,k,body,k,b])add(point,rim);
    }
  }
  geo.setAttribute("position",new T.Float32BufferAttribute(p,3));
  geo.setAttribute("wing",new T.Float32BufferAttribute(wings,3));
  geo.setAttribute("hue",new T.Float32BufferAttribute(hues,3));
  const m=new T.ShaderMaterial({side:T.DoubleSide,uniforms:{clock,air},vertexShader:`
    attribute vec3 wing,hue;
    varying vec3 colour;
    uniform float clock;
    uniform vec4 air;
    void main(){
      float id=wing.x;
      float side=wing.z;
      float t=clock*(.89+.19*id)+id*2.37;
      float flap=sin(clock*(38.+id*3.7)-.42*wing.y);
      float hold=smoothstep(.37,.91,sin(t*2.18));
      float angle=.49+flap*(.78-.58*hold);
      vec3 p=position;
      p.z=abs(p.x)*sin(angle);
      p.x*=cos(angle);
      p.y-=.22;
      p*=.034;
      vec3 centre;
      if(id<1.5){
        float a=sin(.81*t+id*.43);
        float x=mix(-1.04,.97,id);
        centre=vec3(x+.305*a,1.176+.286*cos(t)+.122*sin(2.31*t),-1.73+.29*sin(.93*t));
      } else {
        centre=vec3(3.33*sin(.43*t),.71+.43*sin(t*1.64),-3.83+.77*sin(t*.66));
      }
      centre.x+=.08*air.x*sin(air.w+t*3.);
      float yaw=.92*sin(.61*t);
      float dip=.89+.51*cos(1.63*t);
      p.xy=mat2(cos(yaw),sin(yaw),-sin(yaw),cos(yaw))*p.xy;
      p.yz=mat2(cos(dip),sin(dip),-sin(dip),cos(dip))*p.yz;
      colour=hue*(.93+.42*cos(angle));
      gl_Position=projectionMatrix*viewMatrix*vec4(p+centre,1.);
    }`,fragmentShader:`
    varying vec3 colour;
    void main(){
      gl_FragColor=vec4(colour,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const wingsMesh=new T.Mesh(geo,m);
  wingsMesh.frustumCulled=false;
  scene.add(wingsMesh);
}

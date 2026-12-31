import * as T from "three";
import {mergeGeometries} from "/vendor/BufferGeometryUtils.js";
import {sleeper} from "./world-sleeper.js";
import {brushSeed} from "./world-atelier.js";

const V=(x,y,z)=>new T.Vector3(x,y,z);
const cloth=(color,map,normalMap,extra={})=>new T.MeshStandardMaterial({
  color,map,normalMap,normalScale:new T.Vector2(.63,.63),roughness:.91,...extra
});
const thread=(color)=>new T.MeshStandardMaterial({color,roughness:.8});

// Rounded corners and uneven pressure at the seams of a tightly filled cover.
function padded(w,h,d,r) {
  const g=new T.BoxGeometry(1,1,1,44,23,25);
  const {position:p,uv}=g.attributes;
  const v=V(0,0,0),q=v.clone(),size=V(w,h,d),limit=V(w/2-r,h/2-r,d/2-r),neg=limit.clone().negate();
  for(let k=0;k<p.count;k++){
    v.fromBufferAttribute(p,k).multiply(size);
    q.copy(v).clamp(neg,limit);
    v.sub(q).normalize().multiplyScalar(r).add(q);
    const wrinkle=Math.sin(113*v.x+6.*v.z)+.57*Math.sin(147*v.z+13.*v.x+.2);
    const crease=Math.exp(-((v.y*2/h)**2)*9)*.009;
    v.z*=1.+.024*Math.cos(v.x*4)+.012*wrinkle-crease*2.;
    v.y*=1.+.092*Math.cos(v.z*5.+.37)*Math.cos(v.x*3.56)+.024*wrinkle;
    p.setXYZ(k,v.x,v.y,v.z);
    const a=uv.getX(k)*w*3.9,b=uv.getY(k)*Math.max(d,h)*4.2;
    uv.setXY(k,a,b);
  }
  g.computeVertexNormals();
  return g;
}

function pipe(mesh,points,r,thread,closed=false){
  const curve=new T.CatmullRomCurve3(points,closed);
  mesh(new T.TubeGeometry(curve,84,r,6,closed),thread);
}

function shawl({mesh,linen,weave}) {
  const mat=cloth(0xffdec0,linen,weave,{side:T.DoubleSide});
  mat.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 q=vMapUv;
      float woven=.5+.5*sin(1162.*q.x+6.*sin(318.*q.y));
      float border=abs(q.y-.112);
      float band=1.-smoothstep(.046,.049,border);
      float edge=1.-smoothstep(.002,.005,abs(border-.061));
      float diamond=abs(fract(q.x*13.7)-.5)+border*7.89;
      float print=1.-smoothstep(.041,.065,abs(diamond-.295));
      float stitch=1.-smoothstep(.012,.025,abs(fract(9.3*q.x)-.5));
      diffuseColor.rgb*=vec3(.93+.14*woven);
      diffuseColor.rgb*=mix(vec3(1.),vec3(.028,.172,.208),max(band*(1.-print),edge));
      diffuseColor.rgb*=1.-.37*stitch;
    `);
  };
  const g=new T.PlaneGeometry(1,1,84,66);
  const {position:p,uv}=g.attributes;
  function at(u,v) {
    const phase=u*26.3+v*2.6+.78*Math.sin(5*u+2*v);
    const fold=Math.sin(phase)+.27*Math.sin(phase*2.4+.47*v)+.15*Math.sin(u*75+v*2);
    const d=.978*(1.-v);
    const angle=T.MathUtils.clamp((d-.421)/.061,0.,Math.PI*.5);
    const down=Math.max(0,d-.421-.061*Math.PI*.5);
    const z=-1.779+Math.min(.421,d)+.061*Math.sin(angle);
    const f=fold*(.022+.019*down)+.018;
    const y=.834-.061*(1.-Math.cos(angle))-down+.027*(1.-v)**6*Math.cos(14*u);
    return V(.963+u*.412+.048*Math.sin(3.3*v+1.)+.017*fold,
        y+f*Math.cos(angle),z+f*Math.sin(angle)+down*.046);
  }
  for(let i=0;i<p.count;i++){
    const q=at(uv.getX(i),uv.getY(i));
    p.setXYZ(i,q.x,q.y,q.z);
  }
  g.computeVertexNormals();
  mesh(g,mat);
  const fringe=[],rand=brushSeed(9334);
  for(let j=0;j<63;j++){
    const p=at(j/62,.001),end=p.clone();
    end.y-=.044+.023*rand();
    end.x+=.015*rand()-.005;
    end.z+=.023*rand()-.013;
    const mid=p.clone().lerp(end,.34);
    mid.z+=.011;mid.x-=.004;
    fringe.push(new T.TubeGeometry(new T.CatmullRomCurve3([p,mid,end]),6,.00181,5));
  }
  mesh(mergeGeometries(fringe),thread(0xd7b187));
  for(const g of fringe)g.dispose();
}

export function readingNook(parts) {
  const {mesh,board,prop,wood,trim,brass,linen,weave,shadeAt}=parts;
  const x=.759,y=.735,z=-1.659;
  shadeAt(x,z,2.26,1.285);
  for(const px of [.073,1.472])for(const pz of [-1.9,-1.376]){
    board(wood,px,.361,pz,.074,.721,.075);
    board(brass,px,.024,pz,.078,.044,.08);
    shadeAt(px,pz,.26,.225);
  }
  board(wood,x,.642,z,1.514,.11,.638);
  board(trim,x,.488,z,1.476,.222,.572);
  board(wood,x,.364,z,1.47,.033,.61);
  for(let j=0;j<3;j++){
    const x0=x+(j-1)*.477;
    board(wood,x0,.494,z+.306,.458,.217,.055);
    board(trim,x0,.49,z+.343,.404,.167,.018);
    for(let i=0;i<19;i++)board(wood,x0+(i-9)*.021,.488,z+.36,.013,.158,.025);
    board(brass,x0,.508,z+.379,.088,.037,.014);
    board(trim,x0,.508,z+.392,.066,.021,.014);
  }
  const duck=cloth(0x689698,linen,weave);
  duck.onBeforeCompile=s=>{
    s.vertexShader="varying vec3 velvet;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvelvet=position;");
    s.fragmentShader="varying vec3 velvet;\n"+s.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 v=(velvet.xz+vec2(.026,-.013))/vec2(.287,.208);
      float contact=1.-.88*exp(-1.36*dot(v,v));
      vec2 edge=(velvet.xz-vec2(.447,.017))/vec2(.178,.49);
      contact*=1.-.79*exp(-dot(edge,edge));
      diffuseColor.rgb*=contact*(.77+.21*smoothstep(-.09,.06,velvet.y));
    `);
  };
  mesh(padded(1.481,.139,.628,.053),duck,x,y,z);
  const ochre=thread(0xaf792d);
  const outline=[];
  for(let i=0;i<104;i++){
    const a=i*Math.PI/52,curve=v=>Math.sign(v)*Math.pow(Math.abs(v),.16);
    const px=.743*curve(Math.cos(a));
    outline.push(V(x+px,y+.026+.004*Math.cos(px*14),z+.319*curve(Math.sin(a))*(1+.018*Math.cos(4*px))));
  }
  pipe(mesh,outline,.0035,ochre,true);
  const small=cloth(0xd38154,linen,weave);
  small.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 q=vMapUv*6.1;
      q.x+=.5*floor(mod(q.y,2.));
      vec2 petal=fract(q)-.5;
      float x=atan(petal.y,petal.x);
      float r=length(petal);
      float line=1.-smoothstep(.014,.039,abs(r-(.188+.074*cos(5.*x))));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.756,.427,.113),.58*line+.51*step(r,.047));
    `);
  };
  const pillow=mesh(padded(.394,.374,.142,.069),small,1.283,.989,-1.711);
  pillow.rotation.set(-.288,-.67,.152);
  shawl(parts);
  let nap=null;
  prop("sleeper",o=>{
    o.position.set(.729,.799,-1.636);
    o.rotation.y=-.093;
    o.scale.setScalar(1.13);
    nap=sleeper(o);
    parts.scene.add(o);
  });
  return {
    update(t){nap?.update(t);},
    locate(...args){return nap?.locate(...args);}
  };
}

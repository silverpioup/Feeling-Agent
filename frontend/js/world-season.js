import * as T from "three";
import { mergeGeometries } from "/vendor/BufferGeometryUtils.js";

// Real cut and bent leaves, flowers and timbers. Colour varies
// from stem to edge and the silhouette stays legible against a bright pane.
const P=(...coords)=>new T.Vector3(...coords);
const tau=2*Math.PI;
export function seasonalWindow(scene,rain=false){
  let value=872;
  const rnd=()=>((value=Math.imul(value,1664525)+1013904223|0)>>>0)/4294967296;
  const group=new T.Group();
  scene.add(group);
  const plant=[],wood=[], floral=[];
  const clock={value:0},field={value:0};
  function stem(pts,w) {
    wood.push(new T.TubeGeometry(new T.CatmullRomCurve3(pts),Math.max(8,pts.length*2),w,6,false));
  }
  function blade(base,axis,side,w,c,petal=false,heart=false) {
    const normal=axis.clone().cross(side).normalize();
    const count=petal?4:10;
    const g=new T.PlaneGeometry(1,1,4,count),{position:p,uv}=g.attributes;
    const rgb=[], point=P(),hue=new T.Color(c);
    for(let i=0;i<p.count;i++){
      const t=uv.getY(i),v=uv.getX(i)*2-1;
      const curve=Math.max(.001,Math.sin(t*Math.PI));
      let section=petal?Math.sqrt(curve)*(.61+.52*t):Math.pow(curve,.67)*(1.44-t);
      if(!petal && i%5===0 && Math.floor(i/5)%2===1) section*=.946;
      const rib=Math.abs(v),curl=petal?(.46*t*t+.32*rib):(.35*rib*curve-.3*t*t+.087*Math.cos(t*9.));
      const dt=heart?.26*(1-t)*rib*curve:petal?.048*Math.exp(-v*v*10.)*t:0;
      point.copy(base).addScaledVector(axis,t-dt).addScaledVector(side,w*v*section).addScaledVector(normal,curl*w);
      p.setXYZ(i,...point.toArray());
      const light=(petal?.41+.84*t:.38+.44*t+.31*rib+.37*(1.-Math.min(rib*4,1)));
      rgb.push(hue.r*light,hue.g*light,hue.b*light);
    }
    g.computeVertexNormals();
    g.setAttribute("color",new T.Float32BufferAttribute(rgb,3));
    (petal?floral:plant).push(g);
  }
  const colors=[0x597336,0x88732d,0x526833,0x8f9c50,0x747f3a,0x375035];
  function trail(x,y,z,length,spread,index) {
    const n=Math.round(length*35);
    function path(t){
      return P(x+spread*(.43*Math.sin(7*t+index)+.19*Math.cos(16*t)+t*.6),
        y-length*t,z+.042*Math.sin(t*11+index));
    }
    stem(Array.from({length:n},(_,i)=>path(i/(n-1))),.00154);
    for(let i=0;i<n;i++){
      const t=i/n,root=path(t),sign=i%2?1:-1;
      const size=(.038+.064*rnd())*(1.-.48*t);
      const aim=P(sign*(.18+.76*rnd()),-.4-rnd(),rnd()*.77).normalize();
      const side=P(-aim.y,aim.x,.61-rnd()).normalize();
      blade(root,aim.multiplyScalar(size),side,size*(.32+.13*rnd()),colors[Math.floor(rnd()*colors.length)],false,true);
    }
  }
  function hydrangea(start,centre,r,tint) {
    const up=P(.03,1,.23).normalize();
    const joint=centre.clone().addScaledVector(up,-r*.48);
    stem([start,start.clone().lerp(joint,.53).add(P(.018,0,0)),joint,centre],.0031);
    for(let j=0;j<9;j++){
      const angle=j*2.4;
      const axis=P(Math.cos(angle),.36+.83*rnd(),Math.sin(angle)).normalize();
      const side=P(-Math.sin(angle),0,Math.cos(angle));
      blade(start.clone().lerp(joint,j*.102+.06),axis.multiplyScalar(.092+.076*rnd()),side,.042,0x24584c);
    }
    for(let i=0;i<54;i++){
      const y=1.-i/50,angle=i*2.399;
      const v=Math.sqrt(1-y*y);
      const normal=P(v*Math.cos(angle),y,v*Math.sin(angle));
      const base=centre.clone().addScaledVector(normal,r*(.83+.09*rnd()));
      const a=normal.clone().cross(P(0,0,1)).normalize();
      const b=normal.clone().cross(a);
      const size=r*(.151+.089*rnd());
      const hue=new T.Color(tint).offsetHSL((rnd()-.5)*.079,-rnd()*.22,(rnd()-.5)*.25);
      for(let k=0;k<4;k++){
        const t=angle+k*tau/4;
        const axis=a.clone().multiplyScalar(Math.sin(t)).addScaledVector(b,Math.cos(t));
        const side=axis.clone().cross(normal);
        blade(base,axis.addScaledVector(normal,.38).multiplyScalar(size),side,size*.645,hue,true);
      }
    }
  }
  if(rain){
    const vase=P(.728,.924,-1.16);
    hydrangea(vase,P(.642,1.286,-1.094),.114,0x7d81e4);
    hydrangea(vase,P(.787,1.354,-1.139),.102,0xad88da);
    hydrangea(vase,P(.692,1.187,-1.023),.09,0x609fe6);
    hydrangea(vase,P(.568,1.208,-1.166),.072,0x849cd2);
  } else {
    trail(-.89,2.27,-1.85,.875,.142,1);
    trail(-.714,2.26,-1.83,.681,.133,5);
    trail(-.205,2.57,-1.81,.985,.159,2);
    trail(-.055,2.54,-1.91,.747,.095,3);
    trail(-1.68,1.89,-1.84,.72,.122,9);
    hydrangea(P(1.023,1.017,-2.15),P(.894,1.293,-2.097),.078,0xebaf96);
    hydrangea(P(1.016,1.017,-2.15),P(1.053,1.244,-2.089),.066,0xffd7a1);
    hydrangea(P(1.016,1.057,-2.15),P(.988,1.317,-2.105),.052,0xe4a1a3);
  }
  function add(parts,m,shift) {
    const g=mergeGeometries(parts);
    for(const k of parts) k.dispose();
    const mesh=new T.Mesh(g,m);
    mesh.receiveShadow=true;
    group.add(mesh);
    m.onBeforeCompile=s=>{
      s.uniforms.wt=clock;s.uniforms.wf=field;
      s.vertexShader="uniform float wt,wf;\n"+s.vertexShader.replace("#include <begin_vertex>",`
        vec3 transformed=position;
        float flutter=sin(wt*1.65+position.x*8.+position.y*5.)+.36*cos(wt*3.8+position.y*12.);
        float flex=${shift}*(.26+.87*wf);
        transformed.x+=flex*flutter;
        transformed.z+=flex*.6*sin(wt*1.12+position.x*6.+position.y*10.);`);
    };
    m.customProgramCacheKey=()=>"window-spray-"+shift;
  }
  const sway=rain?"smoothstep(.962,1.28,position.y)*.011":"(position.x<0.?(1.-smoothstep(1.52,2.31,position.y))*.039:smoothstep(1.,1.36,position.y)*.015)";
  add(wood,new T.MeshStandardMaterial({color:0x5d6025,roughness:.9}),sway);
  add(plant,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.8,emissive:rain?0x041818:0x100c05}),sway);
  add(floral,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.66,emissive:rain?0x1c1d43:0x3b1611}),sway);
  return (t,air)=>{
    clock.value=t;
    field.value=air?.gust||0;
  };
}

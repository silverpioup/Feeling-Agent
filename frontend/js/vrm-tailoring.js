import { fitting } from './vrm-fittings.js';
import {
  BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute, Vector3, Color,
  MeshStandardMaterial, SkinnedMesh, DoubleSide, MathUtils,
} from "three";

const clamp = MathUtils.clamp;
const TAU = Math.PI * 2;
const vertex = (attr,i) => new Vector3().fromBufferAttribute(attr,i);

// Coordinates on the outfit pattern are in a 720-unit square, or 580 for
// the inner garment. Sample the refined, fitted mesh once, in bind space.
// Both the tangent frame and the weights come from the same triangle.
function pattern(mesh,scale) {
  const {position,normal,uv,skinWeight,skinIndex}=mesh.geometry.attributes;
  const cells=new Map(), idx=mesh.geometry.index.array;
  const cell=x=>Math.floor(x/16);
  for(let k=0;k<idx.length;k+=3) {
    const a=idx[k],b=idx[k+1],c=idx[k+2];
    const x=uv.getX(a)*scale,y=uv.getY(a)*scale;
    const u=uv.getX(b)*scale-x,v=uv.getY(b)*scale-y;
    const s=uv.getX(c)*scale-x,t=uv.getY(c)*scale-y;
    const d=u*t-v*s;
    if(Math.abs(d)<1e-7) continue;
    const tri={a,b,c,x,y,u,v,s,t,d};
    const x0=cell(x+Math.min(u,s,0)-10),x1=cell(x+Math.max(u,s,0)+10);
    const y0=cell(y+Math.min(v,t,0)-10),y1=cell(y+Math.max(v,t,0)+10);
    for(let i=x0;i<=x1;i++) for(let j=y0;j<=y1;j++){
      const id=i+64*j;
      if(!cells.has(id)) cells.set(id,[]);
      cells.get(id).push(tri);
    }
  }
  return (x,y,lift=0)=>{
    let best=null,error=Infinity;
    for(const tri of cells.get(cell(x)+64*cell(y))||[]){
      const {u,v,s,t,d}=tri;
      const dx=x-tri.x,dy=y-tri.y;
      let w1=(dx*t-dy*s)/d,w2=(dy*u-dx*v)/d,w0=1-w1-w2;
      w0=Math.max(0,w0);w1=Math.max(0,w1);w2=Math.max(0,w2);
      const sum=w0+w1+w2;
      w0/=sum; w1/=sum; w2/=sum;
      const dist=(dx-w1*u-w2*s)**2+(dy-w1*v-w2*t)**2;
      if(dist<error){best={tri,w0,w1,w2};error=dist;}
      if(error<.000001) break;
    }
    if(!best) throw Error("Costume point outside pattern: "+[x,y]);
    const {tri:{a,b,c},w0,w1,w2}=best;
    const mix=attr=>vertex(attr,a).multiplyScalar(w0).addScaledVector(vertex(attr,b),w1).addScaledVector(vertex(attr,c),w2);
    const n=mix(normal).normalize(),o=mix(position).addScaledVector(n,lift);
    const weights=new Map();
    for(const [id,w] of [[a,w0],[b,w1],[c,w2]]) for(let j=0;j<4;j++) {
      const index=skinIndex.getComponent(id,j);
      weights.set(index,(weights.get(index)||0)+w*skinWeight.getComponent(id,j));
    }
    return {o,n,...binding(weights)};
  };
}

function binding(weights){
    const top=[...weights].sort((l,r)=>r[1]-l[1]).slice(0,4);
    const sum=top.reduce((s,p)=>s+p[1],0);
    const joints=[0,0,0,0],amount=[0,0,0,0];
    top.forEach(([id,value],i)=>{joints[i]=id;amount[i]=value/sum;});
    return {joints,amount};
}

// Pattern coordinates don't have a constant fabric scale, especially across
// the island boundary between the stand collar and the front panel. Use the
// length in garment space for hardware and preserve weights along the way.
function between(a,b,t) {
  const weights=new Map();
  for(const [p,f] of [[a,1-t],[b,t]])for(let k=0;k<4;k++){
    const id=p.joints[k];
    weights.set(id,(weights.get(id)||0)+p.amount[k]*f);
  }
  return {
    o:a.o.clone().lerp(b.o,t), n:a.n.clone().lerp(b.n,t).normalize(),
    swing:MathUtils.lerp(a.swing||0,b.swing||0,t), ...binding(weights)
  };
}

export function stitch(path,pitch,passes=0) {
  if(path.length<2)return path;
  let curve=[path[0]];
  for(let i=1;i<path.length;i++){
    if(curve.at(-1).o.distanceToSquared(path[i].o)>1e-11)curve.push(path[i]);
  }
  if(curve.length<2)return curve;
  for(let i=0;i<passes;i++){
    curve=curve.map((p,j)=>!j||j===curve.length-1?p:
      between(p,between(curve[j-1],curve[j+1],.5),.57));
  }
  const distance=[0];
  for(let j=1;j<curve.length;j++)distance.push(distance[j-1]+curve[j].o.distanceTo(curve[j-1].o));
  const l=distance.at(-1);
  let j=1;
  return steps(Math.max(1,Math.round(l/pitch)),f=>{
    const d=l*f;
    while(distance[j]<d&&j+1<distance.length)j++;
    return between(curve[j-1],curve[j],(d-distance[j-1])/Math.max(1e-10,distance[j]-distance[j-1]));
  });
}

export function offset(point,delta) {
  return {...point,o:point.o.clone().add(delta)};
}
export function lift(point,h) {
  return offset(point,point.n.clone().multiplyScalar(h));
}
export function frame(q) {
  const side=new Vector3(0,1,0).cross(q.n).normalize();
  if(side.lengthSq()<.5) side.set(1,0,0);
  const up=q.n.clone().cross(side).normalize();
  return {
    side,up,
    pos:(x=0,y=0,z=0)=>offset(q,side.clone().multiplyScalar(x).addScaledVector(up,y).addScaledVector(q.n,z))
  };
}
export const steps=(n,f)=>Array.from({length:n+1},(_,i)=>f(i/n,i));

function bundle() {
  return {position:[],colors:[],skin:[],weight:[],index:[],flex:[]};
}
const paint=new Color();

// The strips and hardware are baked into two batched skinned draws. They
// share the original skeleton and are released with the parent avatar.
export class Tailor {
  constructor(mesh,scale=720) {
    this.source=mesh;
    this.on=pattern(mesh,scale);
    this.fabric=bundle();
    this.brass=bundle();
    this.part=this.fabric;
  }
  point(q,p,tint,light=1){
    const data=this.part;
    data.position.push(p.x,p.y,p.z);
    data.skin.push(...q.joints); data.weight.push(...q.amount);
    paint.set(tint).multiplyScalar(light);
    data.colors.push(paint.r,paint.g,paint.b);
    data.flex.push(q.swing||0);
  }
  inset(name,q,scale=1,roll=0,swing=0) {
    const g=fitting(name);
    if(!g)return false;
    // Keep rigid hardware in the tangent frame of its actual stitch.
    // Tangent and weights use the same barycentric sample as the piping.
    const {side,up}=frame(q), {position:p,color:c}=g.attributes;
    const set=this.brass, base=set.position.length/3;
    if(roll){side.applyAxisAngle(q.n,roll);up.applyAxisAngle(q.n,roll);}
    const v=new Vector3();
    for(let i=0;i<p.count;i++){
      v.copy(q.o).addScaledVector(side,p.getX(i)*scale)
        .addScaledVector(up,p.getY(i)*scale).addScaledVector(q.n,p.getZ(i)*scale);
      set.position.push(v.x,v.y,v.z);
      set.skin.push(...q.joints);
      set.weight.push(...q.amount);
      set.colors.push(c.getX(i),c.getY(i),c.getZ(i));
      set.flex.push(swing*MathUtils.smoothstep(-p.getY(i),.004,.032));
    }
    for(let i=0;i<g.index.count;i++)set.index.push(base+g.index.getX(i));
    return true;
  }
  grid(len,width,fn){
    const data=this.part,base=data.position.length/3;
    for(let i=0;i<=len;i++) for(let j=0;j<=width;j++){
      fn(i,j,j/width);
      if(i&&j){
        const a=base+i*(width+1)+j,b=a-width-1;
        data.index.push(b-1,b,a, a,a-1,b-1);
      }
    }
  }
  // The path and its normal define a broad weave, round cord or oval piping.
  band(path,radius,height,tint,sides=8) {
    if(path.length<2) return;
    const across=new Vector3(),last=new Vector3();
    this.grid(path.length-1,sides,(i,j,f)=>{
      const q=path[i];
      if(!j){
        const tangent=path[Math.min(i+1,path.length-1)].o.clone().sub(path[Math.max(0,i-1)].o).normalize();
        across.copy(tangent).cross(q.n).normalize();
        if(across.lengthSq()<.5) across.copy(last);
        if(across.dot(last)<0) across.negate();
        last.copy(across);
      }
      const a=f*TAU;
      const p=q.o.clone().addScaledVector(across,Math.sin(a)*radius*(q.width??1))
        .addScaledVector(q.n,Math.cos(a)*height);
      this.point(q,p,tint,.79+.21*Math.cos(a));
    });
  }
  thread(path,r,tint,sides=7){this.band(path,r,r,tint,sides);}
  bead(q,w,h,d,tint,rot=0,segments=w>.007?32:16){
    const {side,up}=frame(q);
    side.applyAxisAngle(q.n,rot); up.applyAxisAngle(q.n,rot);
    this.grid(9,segments,(i,j,f)=>{
      const phi=(i/9-.5)*Math.PI,r=Math.cos(phi);
      const p=q.o.clone().addScaledVector(q.n,d*Math.sin(phi))
        .addScaledVector(side,w*r*Math.cos(f*TAU)).addScaledVector(up,h*r*Math.sin(f*TAU));
      this.point(q,p,tint,.88+.12*Math.sin(phi));
    });
  }
  rim(q,w,h,r,tint,n=w>.01?44:26){
    const {pos}=frame(q);
    this.thread(steps(n,t=>pos(w*Math.cos(TAU*t),h*Math.sin(TAU*t))),r,tint);
  }
  // Build real geometry for a folded silk strip. Each section is curved
  // across its width and darkens where the fabric pinches into a knot.
  silk(points,width,tint,trim){
    const edge=[[],[]];
    this.grid(points.length-1,10,(i,j,f)=>{
      const q=points[i],v=f*2-1;
      const arch=.0018*(1-v*v)*Math.cos(i*.19)-.0006*Math.cos(6.28*v);
      const p=q.o.clone().addScaledVector(q.cross,width*v*q.width).addScaledVector(q.n,arch);
      this.point(q,p,tint, (.72+.31*(1-v*v)+.135*Math.sin(7*v+i*.25))*(q.light??1));
      if(!j||j===10) edge[j/10].push({...q,o:p});
    });
    if(trim) edge.forEach(path=>this.thread(path,.00057,trim,5));
  }
  metal(fn){
    this.part=this.brass;
    fn();
    this.part=this.fabric;
  }
  finish(uniform){
    const total={triangles:0};
    for(const data of [this.fabric,this.brass]){
      if(!data.index.length) continue;
      const g=new BufferGeometry();
      g.setAttribute("position",new Float32BufferAttribute(data.position,3));
      g.setAttribute("color",new Float32BufferAttribute(data.colors,3));
      g.setAttribute("skinIndex",new Uint16BufferAttribute(data.skin,4));
      g.setAttribute("skinWeight",new Float32BufferAttribute(data.weight,4));
      g.setAttribute("swing",new Float32BufferAttribute(data.flex,1));
      g.setIndex(data.index);
      g.computeVertexNormals();
      // The fabric underneath handles the contact, including its UV mask.
      g.userData.touchIndex=new Uint32Array(0);
      const metal=data===this.brass;
      const mat=new MeshStandardMaterial({
        side:DoubleSide,vertexColors:true,roughness:metal?.26:.79,metalness:metal?.32:0,
      });
      mat.onBeforeCompile=shader=>{
        shader.uniforms.tailorFlow=uniform;
        shader.vertexShader="attribute float swing; uniform vec2 tailorFlow;\n"+shader.vertexShader.replace(
          "#include <begin_vertex>",`#include <begin_vertex>
          float motion=sin(tailorFlow.x*3.3+position.x*9.+position.y*13.);
          transformed.x+=swing*(.00145*motion-.007*tailorFlow.y);
          transformed.z-=swing*(.0015+.0014*motion)*(.24+tailorFlow.y);`);
      };
      const m=new SkinnedMesh(g,mat);
      m.name=metal?"Tailoring_Hardware":"Tailoring_Threads";
      m.frustumCulled=false;
      m.bind(this.source.skeleton,this.source.bindMatrix);
      m.matrixAutoUpdate=false;
      m.matrix.copy(this.source.matrix);
      this.source.parent.add(m);
      total.triangles+=data.index.length/3;
    }
    return total.triangles;
  }
}


import { BufferAttribute, BufferGeometry, Color, DoubleSide, ShaderMaterial, SkinnedMesh, Vector3 } from "three";

// Trace a constant-U cut down a lock. It follows the authored curl and
// supplies the same bone palette as the hair underneath the loose strand.
function trace(g, u) {
  const {position,normal,uv} = g.attributes;
  const ids=g.index.array, points=[], seen=new Set();
  for(let k=0;k<ids.length;k+=3) for(let j=0;j<3;j++){
    const i=ids[k+j], b=ids[k+(j+1)%3];
    const left=uv.getX(i), right=uv.getX(b);
    if((left<u)===(right<u)) continue;
    const factor=(u-left)/(right-left);
    const v=uv.getY(i)+(uv.getY(b)-uv.getY(i))*factor;
    const key=Math.round(v*100000);
    if(seen.has(key)) continue;
    seen.add(key);
    const mix=attr=>new Vector3().fromBufferAttribute(attr,i)
      .lerp(new Vector3().fromBufferAttribute(attr,b),factor);
    points.push({v,i,b,factor,p:mix(position),n:mix(normal).normalize()});
  }
  points.sort((a,b)=>a.v-b.v);
  // Drop slivers at the UV seam and disconnected islands (hair ornaments).
  const path=[];
  for(const point of points){
    const last=path.at(-1);
    if(last){
      const edge=last.p.distanceTo(point.p);
      if(edge<.0022) continue;
      if(edge>.034) return [];
    }
    path.push(point);
  }
  return path;
}

function looseStrands(src,g,id,batch) {
  const {uv,skinIndex,skinWeight}=src.attributes;
  let low=Infinity, high=-Infinity;
  for(const i of src.index.array){
    const u=uv.getX(i);
    low=Math.min(low,u);high=Math.max(high,u);
  }
  const first=batch.index.length;
  const start=g.attributes.position.count;
  let seed=(id+1)*31;
  const random=()=>{seed=Math.imul(seed,1664525)+1013904223|0;return (seed>>>0)/4294967296;};
  const count=start>360 ? 4 : 2;
  for(let j=0;j<count;j++) {
    const u=low+(high-low)*(j+.15+.7*random())/count;
    const path=trace(src,u);
    if(path.length<10) continue;
    const phase=6.28*random(), spread=.0018+.0042*random();
    const width=.00009+random()*.00013;
    const drift=(random()-.5)*.016;
    const previous=new Vector3();
    for(let i=0;i<path.length;i++){
      const {p,n,v,i:a,b,factor}=path[i];
      const t=i/(path.length-1);
      const arc=Math.sin(t*Math.PI);
      const tangent=path[Math.min(i+1,path.length-1)].p.clone().sub(path[Math.max(0,i-1)].p).normalize();
      const side=tangent.clone().cross(n).normalize();
      if(i && previous.dot(side)<0) side.negate();
      previous.copy(side);
      const center=p.clone().addScaledVector(n,spread*(.67*arc+.74*t*t)*(.8+.27*Math.cos(phase+7*t)))
        .addScaledVector(side,t*t*drift+.0015*arc*Math.sin(phase+9*t))
        .addScaledVector(tangent,.003*t**5);
      const half=width*Math.pow(Math.max(0,arc),.51);
      const w=new Map();
      for(let k=0;k<4;k++)for(const q of [a,b]){
        const joint=skinIndex.getComponent(q,k), weight=skinWeight.getComponent(q,k)*(q===a?1-factor:factor);
        if(weight) w.set(joint,(w.get(joint)||0)+weight);
      }
      const bones=[...w].sort((x,y)=>y[1]-x[1]).slice(0,4);
      const total=bones.reduce((sum,item)=>sum+item[1],0);
      const index=batch.position.length/3;
      for(const sign of [-1,1]){
        batch.position.push(center.x,center.y,center.z);
        batch.normal.push(n.x,n.y,n.z);
        batch.strandAxis.push(tangent.x,tangent.y,tangent.z);
        batch.girth.push(sign,half);
        for (let k=0;k<4;k++){
          batch.skinIndex.push(bones[k]?.[0]||0);
          batch.skinWeight.push((bones[k]?.[1]||0)/Math.max(total,1e-8));
        }
      }
      if(i)batch.index.push(index-2,index-1,index,index-1,index+1,index);
    }
  }
  return (batch.index.length-first)/3;
}

// A single transparent draw for all the flyaways bound to a skeleton.
// Keep true widths in metres. Expand only the raster footprint, then
// integrate the coverage of each fibre over the pixel in the fragment.
// Opaque hair, lids and glasses keep depth precedence.
const filamentVertex = `
  #include <common>
  #include <skinning_pars_vertex>
  attribute vec3 strandAxis;
  attribute vec2 girth;
  uniform float pixelHeight;
  varying vec3 ribbon;
  varying float shimmer;
  void main(){
    if(pixelHeight<2.){gl_Position=vec4(2.,2.,2.,1.);return;}
    #include <skinbase_vertex>
    mat4 skin=bindMatrixInverse*(skinWeight.x*boneMatX+skinWeight.y*boneMatY+
      skinWeight.z*boneMatZ+skinWeight.w*boneMatW)*bindMatrix;
    vec4 p=modelViewMatrix*skin*vec4(position,1.);
    vec3 dp=(modelViewMatrix*skin*vec4(strandAxis,0.)).xyz;
    vec3 N=normalize((modelViewMatrix*skin*vec4(normal,0.)).xyz);
    vec2 line=dp.xy*p.z-p.xy*dp.z;
    vec2 side=vec2(-line.y,line.x)*inversesqrt(max(.0000001,dot(line,line)));
    float unit=2.*max(.001,-p.z)/(pixelHeight*projectionMatrix[1][1]);
    float radius=girth.y/unit;
    float halfSpan=radius+1.04;
    p.xy+=side*halfSpan*unit*girth.x;
    gl_Position=projectionMatrix*p;
    ribbon=vec3(halfSpan*girth.x,radius,clamp(dot(N,normalize(vec3(-.38,.92,.46))),.0,1.));
    shimmer=pow(max(0.,1.-abs(N.z)),2.);
  }
`;
const filamentFragment = `
  uniform vec3 baseDye, sunDye;
  varying vec3 ribbon;
  varying float shimmer;
  uniform vec3 roomKey;
  uniform vec3 roomExposure;
  void main(){
    float x=abs(ribbon.x);
    float r=ribbon.y;
    // Pixel-filtered edge, including widths below one pixel.
    float coverage=smoothstep(-.82,.82,x+r)-smoothstep(-.82,.82,x-r);
    vec3 ink=mix(baseDye,sunDye,.44*ribbon.z+.27*shimmer);
    ink*=.56+.47*roomExposure+.173*roomKey;
    gl_FragColor=vec4(ink,.82*coverage);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Wisps {
  batches=[];
  add(src,g,id,mesh){
    let b=this.batches.find(b=>b.source.skeleton===mesh.skeleton && b.source.parent===mesh.parent
      && b.source.matrix.equals(mesh.matrix) && b.source.bindMatrix.equals(mesh.bindMatrix));
    if(!b){
      b={source:mesh,index:[],position:[],normal:[],strandAxis:[],girth:[],skinIndex:[],skinWeight:[]};
      this.batches.push(b);
    }
    return looseStrands(src,g,id,b);
  }
  finish(persona){
    const [base,lit]=({
      lin:[0x192139,0x406185],nuan:[0x421e50,0x995683],cheng:[0x482029,0xa9634c],
    })[persona] || [0x422837,0x825151];
    for(const b of this.batches){
      if(!b.index.length) continue;
      const g=new BufferGeometry(),src=b.source;
      for(const name of ["position","normal","strandAxis","girth","skinIndex","skinWeight"]){
        const n=name==="girth"?2:name.startsWith("skin")?4:3;
        const Typed=name==="skinIndex"?Uint16Array:Float32Array;
        g.setAttribute(name,new BufferAttribute(new Typed(b[name]),n));
      }
      g.setIndex(b.index);
      g.userData.touchIndex=new Uint32Array();
      const uniforms={pixelHeight:{value:900},baseDye:{value:new Color(base)},sunDye:{value:new Color(lit)}};
      const material=new ShaderMaterial({
        name:"Fine hair",uniforms,vertexShader:filamentVertex,fragmentShader:filamentFragment,
        transparent:true,depthWrite:false,side:DoubleSide,forceSinglePass:true,
      });
      const hair=new SkinnedMesh(g,material);
      hair.name="Rooted flyaways";
      hair.bind(src.skeleton,src.bindMatrix);
      hair.renderOrder=src.renderOrder+1;
      hair.matrix.copy(src.matrix);
      hair.matrixAutoUpdate=false;hair.frustumCulled=false;
      hair.onBeforeRender=(renderer,scene,camera)=>{
        // The orthographic shadow projection has no subpixel strand coverage.
        uniforms.pixelHeight.value=camera.isOrthographicCamera?1:(renderer.getRenderTarget()?.height||renderer.domElement.height);
      };
      src.parent.add(hair);
    }
  }
}

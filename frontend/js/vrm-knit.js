import { Vector3, Vector4, MathUtils, Color, SkinnedMesh, MeshStandardMaterial, DoubleSide, BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from "three";

// A continuous surface across the UV cuts. Only average true neighbours,
// never a second piece of fabric even when both pieces touch. The seam
// constraint is baked once and leaves the skeleton and picking IDs intact.
export function roundSleeve(g) {
  const {position:p,normal:n}=g.attributes, triangles=g.index.array;
  const join=g.userData.joinId;
  const count=p.count, ids=new Int32Array(count).fill(-1), points=[], clusters=new Map();
  for(let i=0;i<count;i++){
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    if(Math.abs(x)<.189 || y<1.018)continue;
    const key=join?join[i]:Math.round(x*50000)+"/"+Math.round(y*50000)+"/"+Math.round(z*50000);
    let idx=clusters.get(key);
    if(idx===undefined) {
      clusters.set(key,idx=points.length);
      points.push({value:new Vector3(x,y,z),delta:new Vector3(),normal:new Vector3(),
        base:i,weight:MathUtils.smoothstep(Math.abs(x),.191,.257),neighbors:new Set()});
    }
    ids[i]=idx;
  }
  const link=(a,b)=>{
    if(a<0||b<0||a===b)return;
    points[a].neighbors.add(b);
    points[b].neighbors.add(a);
  };
  for(let j=0;j<triangles.length;j+=3){
    const a=ids[triangles[j]],b=ids[triangles[j+1]],c=ids[triangles[j+2]];
    link(a,b);link(b,c);link(c,a);
  }
  // Opposite signed passes recover the volume after smoothing, especially
  // at the raised ridges of a knit cuff.
  for(const factor of [.58,.41,-.39,.48,-.34]){
    for(const s of points){
      if(!s.neighbors.size)continue;
      s.delta.set(0,0,0);
      for(const k of s.neighbors)s.delta.add(points[k].value);
      s.delta.multiplyScalar(1/s.neighbors.size).sub(s.value)
        .clampLength(0,.00284).multiplyScalar(factor*s.weight);
    }
    for(const s of points)s.value.add(s.delta);
  }
  const {skinIndex,skinWeight}=g.attributes;
  for(let i=0;i<count;i++){
    const s=points[ids[i]];
    if(s) {
      p.setXYZ(i,s.value.x,s.value.y,s.value.z);
      if(s.base!==i) {
        skinIndex.copyAt(i,skinIndex,s.base);
        skinWeight.copyAt(i,skinWeight,s.base);
      }
    }
  }
  delete g.userData.joinId;
  g.computeVertexNormals();
  const norm=new Vector3();
  for(let i=0;i<count;i++) {
    const s=points[ids[i]];
    if(s)s.normal.add(norm.fromBufferAttribute(n,i));
  }
  for(const s of points)s.normal.normalize();
  for(let i=0;i<count;i++) {
    const s=points[ids[i]];
    if(!s)continue;
    norm.fromBufferAttribute(n,i);
    if(norm.dot(s.normal)>.1)norm.lerp(s.normal,.999).normalize();
    n.setXYZ(i,norm.x,norm.y,norm.z);
  }
  p.needsUpdate=n.needsUpdate=true;
}

// The inside of the bend compresses. The back of the elbow stretches smooth
// while the leaves of a fold stack up in front. Use the joint's own measured
// height and radius instead of a fixed UV region shared between costumes.
export function knitBend(d,mat) {
  const before=mat.onBeforeCompile, cache=mat.customProgramCacheKey();
  const arm=d.arms.left.upper.length;
  const node=d.vrm.humanoid.getRawBoneNode("leftLowerArm");
  const elbow=node.getWorldPosition(new Vector3());
  const joint={value:new Vector4(Math.abs(elbow.x),elbow.y,elbow.z,arm)};
  const bend={value:new Vector4()};
  const left=d.bones.get("leftLowerArm").node, right=d.bones.get("rightLowerArm").node;
  mat.customProgramCacheKey=()=>cache+"-gather";
  mat.onBeforeCompile=function(shader,renderer) {
    before.call(this,shader,renderer);
    shader.uniforms.hingePoint=joint;
    shader.uniforms.hingeAngle=bend;
    shader.vertexShader="uniform vec4 hingePoint,hingeAngle; varying float compression;\n"+
      shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        vec3 axis=vec3(abs(position.x)-hingePoint.x,position.y-hingePoint.y,position.z+hingePoint.z);
        float folding=position.x<0.?hingeAngle.x:hingeAngle.y;
        float a=atan(axis.y,axis.z);
        float r=axis.x+.011*cos(a-.33)+.0036*cos(3.*a);
        float weight=exp(-131.*axis.x*axis.x)*smoothstep(-.159,-.079,axis.y);
        float front=1.-smoothstep(-.031,.021,axis.z);
        float pleat=sin((113.+32.*folding)*r+.446*sin(7.*a+r*9.));
        float crease=pleat*.64+.32*sin(r*186.+1.21*a);
        compression=weight*(.124+.834*front)*folding;
        transformed+=normal*compression*(.00617*crease+.0014*cos(a*3.));
        compression*=clamp(.37-.92*crease,0.,1.);
      `);
    shader.fragmentShader="varying float compression;\n"+shader.fragmentShader.replace(
      "col += totalEmissiveRadiance;","col *= vec3(1.)-compression*vec3(.23,.274,.239);\n$&");
  };
  mat.needsUpdate=true;
  let ready=false;
  return dt=>{
    const curve=q=>MathUtils.smoothstep(2*Math.acos(Math.min(1,Math.abs(q.w))),.48,2.37);
    const alpha=!ready||dt<=0?1:1-Math.exp(-24*dt);
    bend.value.x+=(curve(left.quaternion)-bend.value.x)*alpha;
    bend.value.y+=(curve(right.quaternion)-bend.value.y)*alpha;
    ready=true;
  };
}


// Knit lining and elastic cuff. A tapered tube closes the gap between a
// loose jacket and a turning wrist. The narrow edge follows the hand partly,
// while the inner edge remains under the sleeve of the forearm.
export function underCuff(src,id) {
  const {bones,boneInverses}=src.skeleton;
  const p=[],hues=[],joints=[],weights=[],faces=[];
  const N=96;
  const dye=new Color(({cheng:0xffebc7,lin:0x233347,nuan:0x2b243e})[id]);
  const stripe=new Color(({cheng:0x25544e,lin:0xca7741,nuan:0xf4d2c1})[id]);
  const scale=id==="lin"?1.023:.862;
  for(const side of ["L","R"]) {
    const bone=n=>bones.findIndex(b=>b.name==="J_Bip_"+side+"_"+n);
    const hand=bone("Hand"),arm=bone("LowerArm");
    if(hand<0||arm<0)continue;
    const origin=new Vector3().setFromMatrixPosition(boneInverses[hand].clone().invert());
    const sign=Math.sign(origin.x);
    const rows=[[-.021,.0266,.09],[-.013,.03,.12],[-.003,.031,.19],[.002,.0302,.35],
      [.004,.0309,.43],[.0051,.0305,.46],[.006,.0298,.49],[.008,.0294,.52],[.0087,.027,.56],
      [.008,.0246,.61],[-.002,.0214,.32],[-.016,.023,.13]];
    // Where the thumb rotates furthest out of line with the forearm,
    // recess the lining behind the junction between body and hand meshes.
    rows.unshift([-.034,.021,0],[-.03,.023,.019],[-.026,id==="lin"?.027:.025,.05]);
    rows.push([-.032,.019,.014]);
    // The bomber sleeve is hollow and significantly wider under the
    // wrist than above it. Finish the inside with a gathered annulus.
    // Its outer seam stays with the forearm while the elastic can roll.
    if(id==="nuan"){
      const base=p.length/3;
      const inset=[[-.035,.005,-.005,0],[-.024,.017,-.004,.042],
        [-.021,.021,-.005,.084],[-.023,.024,-.005,.081],
        [-.028,.027,-.006,.052],[-.032,.028,-.007,.024],[-.039,.029,-.007,.003]];
      for(let i=0;i<inset.length;i++) {
        const [u,r,cy,k]=inset[i];
        for(let n=0;n<N;n++) {
          const a=n*2*Math.PI/N, rib=Math.cos(a*17+u*22.);
          const radius=r*(1+.034*rib+.036*Math.cos(a*6));
          p.push(origin.x+(u+.00064*rib)*sign,origin.y+cy+radius*Math.cos(a),
            origin.z-.003+1.086*radius*Math.sin(a));
          const dyeLevel=.24+.37*Math.sin(i*Math.PI/6)+.082*rib;
          hues.push(dye.r*dyeLevel,dye.g*dyeLevel,dye.b*dyeLevel);
          joints.push(arm,hand,0,0);weights.push(1-k,k,0,0);
          if(i){
            const prev=base+(i-1)*N, v=prev+n,w=prev+(n+1)%N;
            if(sign>0)faces.push(v,w,v+N,w,w+N,v+N);
            else faces.push(v,v+N,w,w,v+N,w+N);
          }
        }
      }
    }
    const start=p.length/3;
    for(let i=0;i<rows.length;i++){
      const [u,r,k]=rows[i];
      for(let n=0;n<N;n++){
        const a=n*2*Math.PI/N;
        const rib=.5+.5*Math.cos(a*32);
        const rad=(r+.00047*rib+.00067*Math.sin(3*a+u*12.))*scale;
        p.push(origin.x+u*sign*scale,origin.y+.903*rad*Math.cos(a)-.0017,
          origin.z+1.11*rad*Math.sin(a)-.0022);
        const c=(i===7 || i===8?stripe:dye).clone().multiplyScalar((.841+.159*rib)*(i<12?.96:.46));
        hues.push(c.r,c.g,c.b);
        joints.push(arm,hand,0,0);weights.push(1-k,k,0,0);
        if(i){
          const prev=start+(i-1)*N, v=prev+n,w=prev+(n+1)%N;
          if(sign>0)faces.push(v,w,v+N,w,w+N,v+N);
          else faces.push(v,v+N,w,w,v+N,w+N);
        }
      }
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));
  g.setAttribute("color",new Float32BufferAttribute(hues,3));
  g.setAttribute("skinIndex",new Uint16BufferAttribute(joints,4));
  g.setAttribute("skinWeight",new Float32BufferAttribute(weights,4));
  g.setIndex(faces);
  g.computeVertexNormals();g.userData.touchIndex=new Uint32Array();
  const cuff=new SkinnedMesh(g,new MeshStandardMaterial({
    side:DoubleSide,vertexColors:true,roughness:.909,metalness:0,
  }));
  cuff.frustumCulled=false;cuff.name="Wrist lining";
  cuff.bind(src.skeleton,src.bindMatrix);cuff.matrixAutoUpdate=false;
  cuff.matrix.copy(src.matrix);src.parent.add(cuff);
  return faces.length/3;
}

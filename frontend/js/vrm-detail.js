import { Wisps } from "./vrm-wisps.js";
import { BufferGeometry, BufferAttribute, Vector3 } from "three";

// Split indexed edges once per material island. The source GLB shares a single
// attribute pool between primitives. Compact it *before* allocating morphs.
function subdivide(src, curve, seams=false) {
  const dst = new BufferGeometry();
  const ids = src.index.array, size = src.attributes.position.count;
  const vertices = new Map(), edges = new Map(), a = [], b = [];
  function vertex(i, j = i) {
    if (i > j) [i,j] = [j,i];
    const map = i === j ? vertices : edges, key = i*size+j;
    let id = map.get(key);
    if (id === undefined) {
      id = a.length;
      a.push(i); b.push(j);
      map.set(key,id);
    }
    return id;
  }
  const indices = [];
  for(let i=0;i<ids.length;i+=3) {
    const u=ids[i],v=ids[i+1],w=ids[i+2];
    const x=vertex(u),y=vertex(v),z=vertex(w);
    const xy=vertex(u,v),yz=vertex(v,w),zx=vertex(w,u);
    indices.push(x,xy,zx, xy,y,yz, zx,yz,z, xy,yz,zx);
  }
  dst.setIndex(indices);
  if(seams){
    // Preserve original coincident vertices through refinement. Two UVs at
    // a sleeve cut can have different normals and diverge when displaced.
    const rest=src.attributes.position, id=new Map();
    let same=src.userData.joinId;
    if(!same) {
      same=new Uint32Array(size);
      for(const i of ids) {
        const key=Math.round(rest.getX(i)*50000)+","+Math.round(rest.getY(i)*50000)+","+Math.round(rest.getZ(i)*50000);
        if(!id.has(key))id.set(key,i);
        same[i]=id.get(key);
      }
    }
    const pairs=new Map();
    dst.userData.joinId=Uint32Array.from(a,(i,j)=>{
      const x=same[i],y=same[b[j]];
      const key=Math.min(x,y)*size+Math.max(x,y);
      if(!pairs.has(key))pairs.set(key,j);
      return pairs.get(key);
    });
  }
  // Preserve the author's original triangles for picking. They index the
  // refined skinned vertices, so a sleeve adjustment stays in sync but a
  // single hair flying over an eyelid cannot steal its click.
  const touch=src.userData.touchIndex || ids;
  dst.userData.touchIndex=Uint32Array.from(touch,i=>vertices.get(i*size+i));
  for(const {start,count,materialIndex} of src.groups) dst.addGroup(start*4,count*4,materialIndex);
  const count = a.length;
  function interpolate(attr) {
    const k = attr.itemSize, data = new Float32Array(k*count);
    const raw = attr.array;
    if (!attr.isInterleavedBufferAttribute && !attr.normalized) {
      for(let i=0;i<count;i++) {
        const l=a[i]*k,r=b[i]*k;
        for(let j=0;j<k;j++) data[i*k+j]=(raw[l+j]+raw[r+j])*.5;
      }
    } else {
      for(let i=0;i<count;i++) for(let j=0;j<k;j++)
        data[i*k+j]=(attr.getComponent(a[i],j)+attr.getComponent(b[i],j))*.5;
    }
    const next = new BufferAttribute(data,k);
    next.name = attr.name;
    return next;
  }
  const {skinIndex:bone,skinWeight:weight,position:pos,normal:n}=src.attributes;
  for (const [name,attr] of Object.entries(src.attributes)) {
    if (attr!==bone && attr!==weight) dst.setAttribute(name,interpolate(attr));
  }
  dst.morphTargetsRelative = src.morphTargetsRelative;
  for (const [name,attrs] of Object.entries(src.morphAttributes))
    dst.morphAttributes[name] = attrs.map(interpolate);

  const p=dst.attributes.position;
  const one=new Vector3(), two=new Vector3(), delta=new Vector3(), lift=new Vector3();
  const joints=new Uint16Array(count*4), weights=new Float32Array(count*4);
  for(let i=0;i<count;i++) {
    const u=a[i],v=b[i];
    if(u!==v) {
      // Project toward both endpoint tangent planes. Retain sharp folds.
      one.fromBufferAttribute(n,u);
      two.fromBufferAttribute(n,v);
      const align=Math.min(1,Math.max(0,2*one.dot(two)-.69));
      delta.fromBufferAttribute(pos,v).sub(lift.fromBufferAttribute(pos,u));
      lift.copy(two).multiplyScalar(delta.dot(two)).addScaledVector(one,-delta.dot(one));
      lift.multiplyScalar(.25*curve*align).clampLength(0,.0026);
      p.setXYZ(i,p.getX(i)+lift.x,p.getY(i)+lift.y,p.getZ(i)+lift.z);
    }
    // Skin indices are identifiers, never interpolate them numerically.
    const sums = new Map();
    for(const k of [u,v]) for(let j=0;j<4;j++){
      const w=weight.getComponent(k,j);
      if(!w) continue;
      const id=bone.getComponent(k,j);
      sums.set(id,(sums.get(id)||0)+w);
    }
    const top=[...sums].sort((l,r)=>r[1]-l[1]).slice(0,4);
    const total=top.reduce((s,r)=>s+r[1],0);
    for(let j=0;j<top.length;j++) {
      joints[i*4+j]=top[j][0]; weights[i*4+j]=top[j][1]/total;
    }
  }
  dst.setAttribute("skinIndex",new BufferAttribute(joints,4));
  dst.setAttribute("skinWeight",new BufferAttribute(weights,4));
  dst.normalizeNormals();
  return dst;
}

function raisedNails(g,persona) {
  // Each plate has two UV islands with opposing normals. Move both skins
  // together, then taper the free edge instead of pulling them apart.
  const {uv,normal:n,position:p}=g.attributes;
  const trim=persona==="lin"?.00196:persona==="nuan"?.00093:.00131;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),u=Math.min(uv.getX(i),1-uv.getX(i)),v=uv.getY(i);
    if(Math.abs(x)<.562 || u<.315 || u>.341 || v<.793)continue;
    const thumb=v<.833,front=thumb?-n.getZ(i):n.getY(i);
    const f=Math.min(1,Math.max(0,(u-.316)*43));
    const root=f*f*(3-2*f),cut=trim*root;
    const thickness=front>0?.000107:-.000074;
    const pad=(.00042+.000175*Math.sin(f*3.14)-.00039*f*f+thickness)*Math.sign(front);
    p.setXYZ(i,x+n.getX(i)*pad-Math.sign(x)*cut*(thumb?.68:1),
      p.getY(i)+n.getY(i)*pad-.00022*root,
      p.getZ(i)+n.getZ(i)*pad+(thumb?.712*cut:0));
  }
}
export async function refineAvatar(vrm,persona,pause) {
  const stats={source:0,triangles:0,face:0,clothes:0, wisps:0};
  const strands=new Wisps();
  let lock=0;
  const meshes=[];
  vrm.scene.traverse(mesh=>{if(mesh.isSkinnedMesh && mesh.geometry.index)meshes.push(mesh)});
  for(const mesh of meshes){
    const name = (Array.isArray(mesh.material)?mesh.material[0]:mesh.material).name;
    let g = mesh.geometry;
    stats.source += g.index.count/3;
    const face=/Face_\d+_SKIN/.test(name), hair=/_HAIR/.test(name), cloth=/_CLOTH/.test(name);
    if (g.attributes.skinWeight && (hair || cloth || /_SKIN|_EYE|_FACE/.test(name))) {
      const top=/Tops_\d+_CLOTH/.test(name);
      const curve = face ? .43 : hair ? .394 : top ? .691 : cloth ? .38 : /Body/.test(name) ? .56 : .17;
      const original = g;
      g = subdivide(g,curve,top);
      if(hair && !(persona==="nuan" && /HAIR_0[346]/.test(name)) && !g.morphAttributes.position)
        stats.wisps += strands.add(original,g,lock++,mesh);
      if(top || face || (/Body/.test(name) && g.attributes.position.count<5800)) g = subdivide(g,curve,top);
      if(/Body_\d+_SKIN/.test(name))raisedNails(g,persona);
      mesh.geometry = g;
    }
    stats.triangles += g.index.count/3;
    if(face) stats.face += g.index.count/3;
    if(cloth) stats.clothes += g.index.count/3;
    if(pause)await pause();
  }
  strands.finish(persona);
  stats.triangles+=stats.wisps;
  return stats;
}

// Apply lateral acceleration to hair only. The VRM spring solver resolves
// strand inertia, head collisions and drag after avatar pose changes.
export function bindDraft(vrm) {
  const hair = [...(vrm.springBoneManager?.joints || [])]
    .filter(j=>/Hair/i.test(j.bone.name))
    .map(({settings},i)=>({settings, lag:i*1.827, base:settings.gravityDir.clone().multiplyScalar(settings.gravityPower)}));
  let flow = 0;
  return (air,dt)=>{
    if (!air || !hair.length) return;
    flow += (air.draft*air.direction-flow)*(1-Math.exp(-dt*5));
    for (const {settings,lag,base} of hair) {
      const ripple = Math.sin(air.phase*6.5 + lag);
      const dir = settings.gravityDir.copy(base);
      dir.x += flow*(.21 + .048*ripple);
      dir.z += flow*(.035 + .046*Math.sin(air.phase*4.2+lag));
      settings.gravityPower = dir.length();
      if(settings.gravityPower>0) dir.normalize();
    }
  };
}

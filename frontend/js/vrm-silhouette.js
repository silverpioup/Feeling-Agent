import { Vector3, MathUtils } from "three";

import { fitLids } from "./vrm-lids.js";

const rise=(a,b,x)=>MathUtils.smoothstep(x,a,b);
const bell=x=>Math.exp(-x*x);

// Remap neutral positions AND active expression deltas in the same space.
// Distances are millimetres from the eye line of each rig. Leave the skin
// seam at the nape and the jaw attachment alone.
export function shapeFacialPlanes(d) {
  const eye=d.eyeHeight, lin=d.persona==="lin", nuan=d.persona==="nuan";
  const f = new Vector3(), base = new Vector3();
  function sculpt(x,y,z,out){
    const h = 1000*(y-eye), w=Math.abs(1000*x);
    // A bob fits over the helix. Tuck only the outer ear beneath the
    // moving side lock, without disturbing the jaw or the scalp seam.
    if(!lin && !nuan && z>-.019 && w>73 && Math.abs(h)<54) {
      const helix=rise(73,94,w)*rise(-.019,.006,z)*(1-rise(25,54,Math.abs(h+8)));
      return out.set(x*(1-.143*helix),y,z-.0035*helix);
    }
    const front=rise(.033,.079,-z), cheek=front*bell((h+27)/31)*rise(22,64,w);
    // Model the submental plane separately from the fullness at the side
    // of the jaw. A single scale across the entire chin makes a sharp V.
    const chin = rise(52,lin?109:101,-h)*front;
    const jawTip=front*rise(69,lin?103:98,-h)*bell(w/(lin?31:26));
    const socket = front*bell((w-39)/26)*bell((h+4)/23);
    const tip = front*bell(w/12)*bell((h+(lin?46:39))/11);
    const lip = front*bell(w/27)*bell((h+(lin?66:nuan?56:60))/13.5);
    const jaw=front*rise(46,91,-h)*bell((w-34)/32);
    const zygoma=front*rise(48,83,w)*bell((h+13)/43);
    const width=x*(1+(lin?.009:.022)*cheek+chin*(lin?.046:.064)
      +jaw*(lin?.043:nuan?.056:.04)-lip*(lin?.042:nuan?.127:.112)-socket*(lin?.027:.035));
    // Each rig has different lips and eye centres, measured in bind pose.
    const lift=chin*(lin?4.27:5.3)+jawTip*(lin?4.4:4.1);
    const eyeLift=socket*((lin?.294:nuan?.198:.121)*(h+4)+(lin?.004:nuan?-.68:.37)*(w-42)/14);
    const y2=y+.001*(lift+eyeLift+lip*(lin?.06:nuan?-.67:.71)-zygoma*.84);
    return out.set(width,y2,z+.001*(tip*(lin?4.23:3.34)-cheek*2.34+chin*1.66-.81*jawTip));
  }
  const dx=new Vector3(),dy=new Vector3(),dz=new Vector3(),normal=new Vector3(),tmp=new Vector3();
  d.vrm.scene.traverse(m=>{
    if(!m.isSkinnedMesh) return;
    const mat=Array.isArray(m.material)?m.material[0]:m.material;
    const g=m.geometry,p=g.attributes.position;
    if(/Face_|_FACE|_EYE/.test(mat.name)){
      const expressions=g.morphAttributes.position||[];
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
        if(z>-.032 && (lin || nuan || Math.abs(x)<.073 || Math.abs(y-eye)>.054)) continue;
        sculpt(x,y,z,base);
        p.setXYZ(i,base.x,base.y,base.z);
        // Inverse-transpose of the local deformation, preserving the artist's
        // custom split normals at the rim of the mouth and the eyelashes.
        const n=g.attributes.normal;
        if(n){
          sculpt(x+.0001,y,z,dx).sub(base).multiplyScalar(10000);
          sculpt(x,y+.0001,z,dy).sub(base).multiplyScalar(10000);
          sculpt(x,y,z+.0001,dz).sub(base).multiplyScalar(10000);
          normal.crossVectors(dy,dz).multiplyScalar(n.getX(i))
            .addScaledVector(tmp.crossVectors(dz,dx),n.getY(i))
            .addScaledVector(tmp.crossVectors(dx,dy),n.getZ(i)).normalize();
          n.setXYZ(i,normal.x,normal.y,normal.z);
        }
        for (const delta of expressions) {
          const a=delta.getX(i),b=delta.getY(i),c=delta.getZ(i);
          if(a===0&&b===0&&c===0) continue;
          sculpt(x+a,y+b,z+c,f).sub(base);
          delta.setXYZ(i,f.x,f.y,f.z);
        }
      }
      const isSkin=/Face_\d+_SKIN/.test(mat.name);
      if(isSkin || /EyeWhite/i.test(mat.name))fitLids(g,eye,isSkin);
    } else if(/_HAIR/.test(mat.name)){
      // Give the outer silhouette some air. The bob turns inward at the
      // neck. Separate the ends of the fringe instead of dragging the scalp.
      for(let i=0;i<p.count;i++){
        const x=p.getX(i), y=p.getY(i), z=p.getZ(i), h=(y-eye)*1000;
        const side=rise(.047,.093,Math.abs(x))*(1-rise(.119,.16,Math.abs(x)));
        const fringe=rise(.07,.104,-z)*(1-rise(.039,.069,Math.abs(x)));
        const lift=rise(34,83,h);
        const volume=side*bell((h-9)/103);
        const bob=bell((h+91+14*Math.sin(x*85))/33);
        const sideLock=side*bell((z-.014)/.043)*bell((h+12)/51);
        const flare=volume*(lin?.064:nuan?.062:.103)+(lin||nuan ? 0 : .053*sideLock);
        // Sweep the coloured sidelock out from the outer canthus. Its
        // crossed barrettes belong to the same moving guide geometry.
        const swept=nuan ? rise(.036,.055,Math.abs(x))*(1-rise(.078,.128,Math.abs(x)))*
          rise(.049,.081,-z)*bell((h+1)/59) : 0;
        const curve=lin?0:nuan?0:side*rise(55,113,-h);
        p.setXYZ(i,Math.sign(x)*.0133*swept+x*(1+flare-curve*.083-(lin?.034*bob:0))+fringe*.004*bell(h/44), y+.006*lift
          +fringe*(lin?.009:nuan?.008:.005)*bell(h/26) - .006*side*bob,
          z*(1+.046*lift)+.011*curve-.004*bob*side+.0051*swept);
      }
    }
  });
}

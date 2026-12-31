import { BufferAttribute } from "three";

const count = 4;

// Blender correctives are local offsets, kept separate from the expression
// names that the companion can request. An unrelated VRM can always load.
export async function actingFields(persona, source) {
  if (!["cheng","lin","nuan"].includes(persona)) return;
  const download=fetch("/assets/acting-"+persona+".bin")
    .then(r=>r.ok ? r.arrayBuffer() : null).catch(()=>null);
  const [asset,binary]=await Promise.all([source,download]);
  if (!binary || binary.byteLength<40 || !globalThis.crypto?.subtle) return;
  const view=new DataView(binary);
  const n=view.getUint32(4,true);
  if(view.getUint32(0)!==0x46453032 || binary.byteLength!==40+n*3*count*2)return;
  let reference;
  asset.scene.traverse(m=>{
    const mat=Array.isArray(m.material)?m.material[0]:m.material;
    if(m.isSkinnedMesh && /FaceMouth/.test(mat.name))reference=m.geometry.attributes.position;
  });
  if(reference?.count!==n)return;
  const pts=new Float32Array(3*n);
  for(let i=0;i<n;i++){
    pts[i*3]=reference.getX(i);
    pts[i*3+1]=reference.getY(i);
    pts[i*3+2]=reference.getZ(i);
  }
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",pts));
  if(!digest.every((byte,i)=>byte===view.getUint8(i+8)))return;
  const keys=Array.from({length:count},(_,i)=>{
    const raw=new Int16Array(binary,40+n*6*i,3*n);
    return new BufferAttribute(Float32Array.from(raw, x=>x*.000001),3);
  });
  const blank = new BufferAttribute(new Float32Array(3*n),3);
  const bindings=[];
  // Append before the subdivision pass. Each material island, including
  // the tongue and eyelid margins, gets precisely the same edge splits.
  asset.scene.traverse(m=>{
    const g=m.geometry, attrs=g?.morphAttributes;
    const mat=Array.isArray(m.material)?m.material[0]:m.material;
    if(!m.isSkinnedMesh || !attrs?.position?.length || g.attributes.position.count!==n ||
        !g.morphTargetsRelative || !/Face|Eye/i.test(mat.name) || !Array.isArray(m.morphTargetInfluences)) return;
    const weights=m.morphTargetInfluences, start=weights.length;
    if(attrs.position.length!==start) return;
    g.morphAttributes={...attrs,position:attrs.position.concat(keys)};
    if(attrs.normal?.length)g.morphAttributes.normal=attrs.normal.concat(keys.map(()=>blank));
    weights.push(0,0,0,0);
    bindings.push({start,weights});
  });
  if (!bindings.length)return;
  return {bindings, listen:0, lift:0, articulate:0};
}

export function updateActing(d,dt,blink) {
  const s=d.acting;
  if (!s)return;
  const w=d.faceWeights, p=d.delivery;
  const soft=p?.soft || d.receipt?.gentle || d.quietCompany || d.steadyUntil>d.elapsed;
  const sad=["sad","worry","tired"].includes(d.expression);
  const attend=Math.max(soft?.58:0, d.listening?.42:0, sad?d.intensity*1.13:0);
  // This layer relaxes as the actor smiles. A single tearful sentence
  // should never carry a happy mouth over from the previous line.
  const pleasure=soft||sad?0:Math.max(d.expression==="happy"?.78*d.intensity:0,
    .53*(p?.delight||0),.25*(w.MTH_UP||0),.6*(d.contact?.joy||0));
  const speak=d.mouthSmooth;
  const v=d.mouthShape;
  const articulate=speak*(v?v[0]+.21*v[1]+.11*v[2]+.37*v[3]+.75*v[4]:.57);
  const ease=dt>0?1-Math.exp(-dt*8.83):1;
  s.listen+=(attend-s.listen)*ease;
  s.lift+=(pleasure-s.lift)*ease;
  s.articulate+=(articulate-s.articulate)*(dt>0?1-Math.exp(-dt*37):1);
  const close=Math.min(1,blink+Math.max(w.EYE_CLOSE||0,w.EYE_JOY||0,w.EYE_CLOSE_L||0,w.EYE_CLOSE_R||0));
  const light=(1-close)*(d.motion?.face?.EYE_ANGRY ? 0 : 1);
  for(const {weights,start} of s.bindings) {
    weights[start]=.884*(1-.9*close);
    weights[start+1]=s.listen*light;
    weights[start+2]=s.lift*light;
    weights[start+3]=s.articulate;
  }
}


import { GLTFLoader } from "/vendor/GLTFLoader.js";
import { Mesh, MeshStandardMaterial } from "three";

// Keep only CPU geometry on the shelf. Each active rig owns its buffers.
// When loading a custom outfit or an older installation, keep the fittings
// supplied by the older pattern if this optional kit isn't present.
const shelf = new Map();
let loading;
export function openFittings() {
  return loading ||= new GLTFLoader().loadAsync("/assets/personal-fittings.glb").then(({scene})=>{
    scene.traverse(m=>{
      if(m.isMesh && m.geometry?.attributes.color) shelf.set(m.name,m.geometry);
    });
  }).catch(()=>{loading=null;});
}

export function fitting(name) {return shelf.get(name);}

export function ornament(group, name, at, scale=1, roll=0, tip=0, yaw=0) {
  const g=fitting(name);
  if(!g)return;
  const enamel = name==="JadeLeaf";
  const metal = name==="EveningStar";
  const mat=new MeshStandardMaterial({vertexColors:true,roughness:metal?.291:enamel?.371:.496,
    metalness:metal?.36:enamel?.187:.046});
  const obj = new Mesh(g.clone(),mat);
  obj.name = "Atelier_"+name;
  obj.position.set(...at);
  obj.rotation.set(tip,yaw,roll,"YXZ");
  obj.scale.setScalar(scale*1000);
  obj.geometry.userData.touchIndex=new Uint32Array(0);
  group.add(obj);
  return obj;
}


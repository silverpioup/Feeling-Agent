import { Vector3 } from "three";

// Each finger has three moving links. The last bone usually stops one
// phalanx short of the skin. Extend it along its own local tangent so the
// end of the shadow curls with the tip instead of sliding over the fabric.
const sides = ["left", "right"];
const digits = ["Index","Middle","Ring","Little","Thumb"];

export function fingerField(vrm) {
  const points = [], sample = [];
  for (const side of sides) {
    const wrist = vrm.humanoid?.getRawBoneNode(side+"Hand");
    for (const finger of digits) {
      const parts = finger === "Thumb" ? ["Metacarpal","Proximal","Distal"]
        : ["Proximal","Intermediate","Distal"];
      let joint = wrist;
      for (const part of parts) {
        joint = vrm.humanoid?.getRawBoneNode(side+finger+part) || joint;
        points.push(new Vector3(0,-10,0));
        sample.push(joint);
      }
      sample.push(joint);
      points.push(new Vector3(0,-10,0));
    }
  }
  return {
    points,
    sample(){
      for (let i=0; i<sample.length; i++) {
        const node=sample[i];
        if (!node) continue;
        if (i%4===3) points[i].copy(node.position).multiplyScalar(i%20===19?.56:.68).applyMatrix4(node.matrixWorld);
        else points[i].setFromMatrixPosition(node.matrixWorld);
      }
    }
  };
}

// Short range irradiance loss on the receiving surface. A capsule behind
// the tangent plane cannot darken its own skin. This is important when
// fingers open, a sleeve moves away, or the camera passes behind the hand.
export const fingerShading = `
uniform vec3 phalanx[40];
float linkAO(vec3 p,vec3 n,vec3 a,vec3 b,float r) {
  vec3 v=b-a;
  vec3 e=a-p;
  vec3 h=e-v*clamp(dot(e,v)/max(.000003,dot(v,v)),-1.,0.);
  float d2=max(dot(h,h),.0000001);
  float side=dot(n,h)*inversesqrt(d2);
  float q=r*r/d2;
  return min(1.,q*1.67)*smoothstep(-.24,.55,side);
}
float fingersAO(vec3 p,vec3 n,int side,float size) {
  vec3 delta=p-palm[side*5+1];
  if(dot(delta,delta)>.028*size*size)return 0.;
  float shade=0.;
  for(int f=0;f<5;f++){
    int j=20*side+4*f;
    float r=(f==4?.009:f==3?.0062:.007)*size;
    float v=linkAO(p,n,phalanx[j],phalanx[j+1],r*1.12);
    v=max(v,linkAO(p,n,phalanx[j+1],phalanx[j+2],r));
    v=max(v,linkAO(p,n,phalanx[j+2],phalanx[j+3],r*.91));
    shade+=(1.-shade)*v;
  }
  return shade*(1.-smoothstep(.017,.028,dot(delta,delta)/(size*size)));
}
float fingerShade(vec3 p,vec3 n,float size) {
  return max(fingersAO(p,n,0,size),fingersAO(p,n,1,size));
}`;


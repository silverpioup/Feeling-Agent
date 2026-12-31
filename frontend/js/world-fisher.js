import * as T from "three";
import { paint, ink } from "./world-atelier.js";

// Deep-water terms of world-sunset's ocean(). Sample the actual wave train
// under the four corners of the hull, otherwise the stern floats in a trough.
function wave(x,z,t) {
  const a=(.27*x-z+.26*Math.sin(.73*x-.39*t)+.19*Math.sin(.48*z+.47*x))*1.35+.91*t-5.11;
  const v=Math.sin(a);
  return -.264+(.119*v+.064*(.5+.5*v)**6)*(.76+.16*Math.sin(.67*x+.27*t)+.11*Math.sin(.46*z-.27*x-.24*t))
    +.046*Math.sin(1.18*x+1.42*z-t*1.82+.34*v)
    +.032*Math.sin(1.08*x-2.6*z+t*2.38+.49*Math.sin(.94*x+.4*t))
    +.017*Math.sin(3.76*x+3.42*z-3.04*t)+.036*Math.sin(.47*x-.63*z+t*.74);
}

// A little inshore handliner. Her wheelhouse, outriggers, baskets and pennant
// share one draw call in the world and another in its reflection.
export function handliner(root,clock,air) {
  const {tri,quad,beam,block,lathe,mesh}=paint(root,clock,air,[.094,.071,.128,.00281]);
  const white=[.35,.29,.245],hull=[.021,.063,.104],dark=[.012,.016,.028],red=[.47,.065,.019];
  const warm=[1.46,.54,.123],glass=[.034,.081,.119],chrome=[.238,.21,.157];
  const sections=[[-3.19,.92,.67],[-2.16,1.02,.61],[-.4,1.073,.624],[1.5,.98,.76],[2.26,.78,.9],[2.87,.46,1.027],[3.54,.015,1.26]];
  const ribs=[[-.51,.53,red],[-.16,.82,red],[-.043,.87,hull],[.38,.94,hull],[.47,.954,white],[.57,.96,hull],[.93,1.,white],[1,1.014,white]];
  function point(i,j,s) {
    const [x,width,top]=sections[i], [h,w]=ribs[j];
    return [x+(i/6)**4*(h-1)*.49,h*top,s*width*w];
  }
  for(let j=1;j<ribs.length;j++){
    for(let i=1;i<sections.length;i++)for(const s of [-1,1]){
      const c=ink(ribs[j][2],.65+.28*(i/6)**2+.11*s);
      quad(point(i-1,j-1,s),point(i,j-1,s),point(i,j,s),point(i-1,j,s),ink(c,.63),ink(c,.65),c,c);
      if(j===7) {
        quad(point(i-1,j,s),point(i,j,s),point(i,j,-s),point(i-1,j,-s),dark);
        beam(point(i-1,j,s),point(i,j,s),.066,.091,chrome);
      }
    }
    for(const i of [0,6])quad(point(i,j,-1),point(i,j,1),point(i,j-1,1),point(i,j-1,-1),hull);
  }
  block(.28,1.22,0,1.69,1.42,1.44,white);
  block(.19,1.962,0,2.25,.091,1.73,hull);
  block(.19,2.044,0,2.31,.066,1.79,white);
  block(.43,2.21,0,.38,.214,.73,chrome);
  for(const s of [-1,1]){
    for(let i=0;i<3;i++){
      block(-.26+i*.535,1.51,s*.739,.48,.55,.042,dark);
      block(-.26+i*.535,1.512,s*.767,.412,.475,.032,i===2?warm:glass);
    }
    block(1.14,1.51,s*.312,.052,.55,.551,glass);
    block(-.73,2.132,s*.803,.14,.12,.18,s>0?[1.73,.12,.018]:[.034,.91,.52]);
    for(let j=0;j<3;j++) {
      const x=-2.76+.673*j;
      beam([x,.667,s*.96],[x,.97,s*.96],.041,.043,white);
      beam([x-.27,.963,s*.96],[x+.41,.963,s*.96],.041,.042,white);
      lathe(x,.57,s*.604,[[0,.22],[.34,.26],[.37,.22],[.39,.03]],j===0?red:hull);
    }
    beam([-.86,.97,s*.71],[-.77,3.35,0],.026,.026,dark);
    beam([-1.82,.74,s*.63],[-2.83,2.73,s*1.57],.048,.042,white);
    beam([-2.83,2.73,s*1.57],[-.73,3.31,0],.017,.017,dark);
    for(const x of [-1.58,1.6]){
      const z=s*1.017;
      for(let j=0;j<12;j++){
        const q=k=>[x+.191*Math.cos(k*Math.PI/6),.521+.193*Math.sin(k*Math.PI/6),z];
        beam(q(j),q(j+1),.104,.121,dark);
      }
    }
  }
  beam([-.74,.61,0],[-.74,4.32,0],.057,.058,chrome);
  beam([-.74,3.07,-.74],[-.74,3.07,.74],.065,.065,white);
  beam([-.74,3.618,0],[3.25,1.14,0],.023,.023,dark);
  block(-.74,4.3,0,.13,.169,.14,[5.4,2.13,.38]);
  block(-.74,3.373,0,.72,.17,.197,chrome);
  tri([-.74,4.192,0],[-1.5,4.071,.163],[-.74,3.85,0],red,ink(red,1.66),red,.078);
  beam([-2.78,.72,0],[-2.81,1.82,0],.137,.132,dark);
  const craft=mesh(), floatPose={value:new T.Vector4()};
  craft.rotation.order="YZX";
  return {
    floatPose,
    update(t) {
      // Always outside the surf but this side of the rail embankment. Pass
      // *outside* the skerry on both tacks; no turn/respawn in the frame.
      const a=.0404*t-.685,x=56*Math.sin(a),z=-57+23*Math.cos(a);
      let dx=56*Math.cos(a),dz=-23*Math.sin(a);
      const speed=Math.hypot(dx,dz);
      dx/=speed;dz/=speed;
      const sample=(u,v)=>wave(x+u*dx-v*dz,z+u*dz+v*dx,t);
      const bow=sample(2.32,0), stern=sample(-2.53,0), port=sample(0,-.88), star=sample(0,.88);
      craft.position.set(x,.25*(bow+stern+port+star),z);
      craft.rotation.set((port-star)*.38,-Math.atan2(dz,dx),.011+(bow-stern)*.19);
      floatPose.value.set(x,z,dx,dz);
    }
  };
}

export const wakeGLSL=`
  // Work in the boat's moving tangent frame. Push white water out of a
  // narrowing crescent at the bow, fold it into two diverging wake arms.
  vec2 wakePt=p-floatPose.xy;
  float behind=-dot(wakePt,floatPose.zw);
  if(behind> -4. && behind<26. && dot(wakePt,wakePt)<765.) {
    float lateral=abs(dot(wakePt,vec2(-floatPose.w,floatPose.z)));
    float range=max(0.,behind+2.83);
    float ridge=lateral-.33*range-.157+(.4-fibers)*.81;
    float support=smoothstep(-3.6,-1.91,behind)*(1.-smoothstep(3.,25.,behind));
    float flank=(1.-smoothstep(.01,.41+range*.059,abs(ridge)))*support;
    float stern=(1.-smoothstep(.3,1.18+.055*range,lateral))*smoothstep(2.52,5.31,behind)*support;
    float currentFoam=(.96*flank+.58*stern)*(.45+.74*breaks+.314*sin(behind*1.55+clockSec*1.67+fibers*6.));
    foam=max(foam,currentFoam);
    water*=1.-.63*exp(-.36*lateral*lateral-.079*behind*behind);
  }
`;

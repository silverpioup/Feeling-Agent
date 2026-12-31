import * as T from "three";
import {brushSeed} from "./world-atelier.js";

// A few tapered guard hairs break up the contour at grazing angles. Root,
// growth direction and pigment all come from the underlying Blender surface.
function guardHairs(part,amount,seed){
  const rng=brushSeed(seed);
  const g=part.geometry,index=g.index.array,{position,normal,color}=g.attributes;
  if(!color)return;
  const p=new T.Vector3(),n=p.clone(),c=p.clone(),scratch=p.clone(),along=p.clone(),side=p.clone();
  const fn=(arr,buffer,k,a,b,c)=>arr.fromBufferAttribute(buffer,index[k]).multiplyScalar(a)
    .addScaledVector(scratch.fromBufferAttribute(buffer,index[k+1]),b)
    .addScaledVector(scratch.fromBufferAttribute(buffer,index[k+2]),c);
  const pos=[],directions=[],tints=[];
  function vertex(x,w,gain){
    scratch.copy(p).addScaledVector(along,x).addScaledVector(side,w);
    pos.push(scratch.x,scratch.y,scratch.z);
    directions.push(n.x,n.y,n.z);
    tints.push(c.x*gain,c.y*gain,c.z*gain);
  }
  const head=part.name==="Sleepy";
  for(let j=0;j<amount;j++){
    const k=Math.floor(rng()*index.length/3)*3;
    const a=rng(),b=(1-a)*rng(),d=1-a-b;
    fn(p,position,k,a,b,d);
    fn(n,normal,k,a,b,d).normalize();
    fn(c,color,k,a,b,d);
    if(n.y<-.51||p.y<.022||c.x<.26)continue;
    if(head&&(p.z>.115||p.y<.074||c.z>.53))continue;
    if(head)along.set((p.x+.117)*11,-.5+.43*rng(),-.35);
    else along.set(.44+.37*rng(),-.72,rng()-.53);
    along.addScaledVector(n,.43+.31*rng()-along.dot(n)).normalize();
    side.crossVectors(n,along).normalize();
    const len=(head?.0042:.0057)*(.58+.38*rng()),w=.00044+.00047*rng(),tone=.926+rng()*.153;
    p.addScaledVector(n,-.00042);
    vertex(0,w,tone);vertex(0,-w,tone*.958);vertex(len,0,tone*1.12);
  }
  const fur=new T.BufferGeometry();
  for(const [key,x] of [["position",pos],["color",tints],["normal",directions]])
    fur.setAttribute(key,new T.Float32BufferAttribute(x,3));
  const ends=new T.Mesh(fur,part.material);
  ends.receiveShadow=true; ends.name="GuardHairs";
  part.add(ends);
}

export function sleeper(cat) {
  const motion={value:new T.Vector4()};
  const sections=[];
  cat.traverse(o=>{if(o.isMesh)sections.push(o);});
  const bodies=[];
  for(const part of sections) {
    const flank=part.name==="Flank",tail=part.name==="Plume",ear=part.name.startsWith("Ear");
    const face=part.name==="Sleepy";
    const k=ear?1:tail?2:flank?3:face?4:0;
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.91,side:T.FrontSide,envMapIntensity:.41});
    mat.customProgramCacheKey=()=>"napping"+k;
    mat.onBeforeCompile=s=>{
      s.uniforms.fidget=motion;
      s.vertexShader="uniform vec4 fidget; varying vec3 coat;\n"+s.vertexShader.replace("#include <begin_vertex>",`
        vec3 transformed=position;
        coat=position;
        float warmth=smoothstep(.026,.18,position.y);
        float breath=fidget.x*warmth;
        ${flank?`
          transformed.y+=breath*.0072;
          transformed.z+=.0036*fidget.x*smoothstep(.01,.104,position.z);
        `:ear||face?`
          transformed+=vec3(.0012,.0024,.0008)*breath;
          float whisk=smoothstep(.125,.186,position.z);
          transformed.y+=.0027*whisk*fidget.y;
          transformed.z+=.0038*fidget.w;
          transformed.y-=.006*fidget.w;
          ${ear?`
            float s=position.x<-.118?-1.:1.;
            float tip=smoothstep(.14,.214,position.y);
            transformed.x+=s*.023*fidget.y*tip;
            transformed.z-=.036*fidget.y*tip;
            transformed.y-=.013*abs(fidget.y)*tip;
          `:""}
        `:tail?`
          float tip=(1.-smoothstep(-.101,.082,position.x))*smoothstep(.09,.177,position.z);
          transformed.y+=.027*fidget.z*tip;
          transformed.z+=.026*fidget.z*tip;
          transformed.x+=.009*fidget.z*tip;
        `:""}
      `);
      s.fragmentShader=`
        varying vec3 coat;
        float downNoise(vec3 p){
          p=fract(p*vec3(.11369,.13787,.16931));
          p+=dot(p,p.yzx+19.19);
          return fract((p.x+p.y)*p.z);
        }
      `+s.fragmentShader.replace("#include <color_fragment>",`
        #include <color_fragment>
        float fuzz=downNoise(floor(coat*1241.));
        float band=sin(coat.x*812.+coat.y*456.+3.4*sin(coat.z*132.));
        float rim=pow(1.-max(0.,abs(dot(normalize(vViewPosition),normalize(vNormal)))),2.);
        float base=smoothstep(.003,.107,coat.y);
        diffuseColor.rgb*=mix(vec3(.45,.296,.208),vec3(.97,.94,.98),base);
        diffuseColor.rgb*=.942+.124*fuzz+.046*band;
        diffuseColor.rgb+=rim*vec3(.177,.093,.054)*base;
      `).replace("#include <emissivemap_fragment>",`
        #include <emissivemap_fragment>
        totalEmissiveRadiance+=vec3(.157,.064,.022)*rim*base+.038*diffuseColor.rgb;
      `);
    };
    part.material=mat;
    if(flank||face||tail)bodies.push(part);
    if(flank||face||tail)guardHairs(part,flank?12400:face?11900:6800,12341+k);
  }
  const picker=new T.Raycaster();
  let then=-100;
  return {
    locate(camera,ndc,t,tap){
      picker.setFromCamera(ndc,camera);
      if(!picker.intersectObjects(bodies,false).length)return;
      if(tap&&t-then>.77)then=t;
      return {key:"cat",label:"在窗边打盹，轻轻摸一下"};
    },
    update(t){
      const gap=Math.max(0,t-then),p=t%17.1;
      const twitch=(u)=>Math.exp(-((u-.39)**2)*17)*Math.sin(u*12.3-2.7);
      const blink=Math.exp(-((p-7.3)**2)*19.);
      const breath=Math.sin(2.3*t+.29*Math.sin(.83*t))+Math.sin(4.6*t+.8)*.136;
      const stretch=Math.max(0,Math.sin(Math.min(1,gap/1.45)*Math.PI));
      const y=.62*twitch(p-6.95)+.29*twitch(p-7.33)+twitch(gap)+.44*twitch(gap-.56);
      const z=Math.abs(blink)*.52+stretch*(.59+.34*Math.sin(gap*7.62))+.25*(1.+Math.sin(t*2.71))**4/16.;
      motion.value.set(breath*.66+.41,y,z,stretch);
    }
  };
}

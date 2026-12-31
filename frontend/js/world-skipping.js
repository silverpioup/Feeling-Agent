import * as T from "three";

// x, z, time of impact, remaining impulse. Both the surface slopes and the
// little crown of spray use the actual contact positions on the swell.
export const rippleSlopes = `
   if(t>impacts[0].z && t<impacts[3].z+1.93 && d<47.){
     for(int j=0;j<4;j++) {
       vec4 hit=impacts[j];
       float age=t-hit.z;
       vec2 q=p-hit.xy;
       q.y-=age*.214;
       q.x-=age*.082*seaAir.x;
       float r=length(q);
       if(age<0. || age>1.88 || r>2.18)continue;
       float edge=r-1.49*age/(1.+.29*age);
       float fade=hit.w*(1.-smoothstep(.22,1.81,age));
       float waves=sin(37.*edge)*exp(-sq((edge+.052)*5.));
       n=normalize(n+vec3(q.x,0.,q.y)/max(.029,r)*(.48*fade*waves));
     }
   }
`;

export const rippleFoam = `
   if(t>impacts[0].z && t<impacts[3].z+1.67 && d<47.){
     for(int j=0;j<4;j++){
       vec4 hit=impacts[j];
       float age=t-hit.z;
       if(age<0. || age>1.67)continue;
       vec2 q=p-hit.xy-age*vec2(.082*seaAir.x,.214);
       float r=length(q+.019*s2);
       float f=r-1.49*age/(1.+.29*age);
       float rim=exp(-sq(f*26.))+.52*exp(-sq((f+.14)*33.));
       float lather=exp(-r*r*5.4)*exp(-3.7*age);
       float w=hit.w*(1.-smoothstep(.27,1.62,age));
       col+=vec3(1.35,1.18,.97)*w*(.6+.5*s1.x+.34*s2.y)*(rim+1.5*lather)*sea;
     }
   }
`;

// The GLSL ocean() function is the same one used to displace the beach.
// A skipped stone meets the surface at a different height on each bounce.
export function skipping(scene,uniforms,breakers,grade){
  const hits=Array.from({length:4},()=>new T.Vector4(0,0,-100,0));
  const ray=new T.Raycaster(), pt=new T.Vector3();
  const source=new T.Vector3();
  const plane=new T.Plane(new T.Vector3(0,1,0),.264);
  uniforms.impacts={value:hits};
  uniforms.releaseStone={value:source};
  const prefix=breakers+`
    uniform vec4 impacts[4];
    uniform vec3 releaseStone;
    varying float sparkle;
    vec3 impact(vec4 hit) {return ocean(hit.xy,hit.z);}
  `;
  const shell=new T.Mesh(new T.SphereGeometry(1,18,12),new T.ShaderMaterial({
    uniforms,
    vertexShader:prefix+`
      void main(){
        vec3 a=releaseStone;
        float start=impacts[0].z-.32;
        int current=0;
        for(int n=0;n<3;n++)if(clockSec>=impacts[n].z){
          a=impact(impacts[n]);
          start=impacts[n].z;
          current=n+1;
        }
        vec4 dest=impacts[current];
        vec3 b=impact(dest);
        float span=dest.z-start;
        float u=clamp((clockSec-start)/span,0.,1.);
        world=mix(a,b,u);
        world.y+=4.905*u*(1.-u)*sq(span);
        float s=sin(32.*clockSec), c=cos(32.*clockSec);
        vec3 p=position*vec3(.052,.014,.044);
        p.xz=mat2(c,s,-s,c)*p.xz;
        p.y+=.56*p.z-.16*c*p.x;
        world+=p;
        sparkle=.3+.7*max(0.,normal.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }
    `,
    fragmentShader:`varying float sparkle;
    void main(){
      vec3 col=vec3(.071,.043,.035)+vec3(.92,.49,.211)*pow(sparkle,8.);
      ${grade}
    }`
  }));
  // Water drops are thin triangles oriented with their instantaneous
  // velocity. Their apices round off under gravity, independently.
  let seed=15916;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const p=[],params=[];
  for(let n=0;n<4;n++){
    for(let j=0;j<143;j++){
      const a=random()*Math.PI*2;
      const k=random(),v=random();
      for(const [x,y] of [[-1,0],[1,0],[0,1]]){
        p.push(x,y,n);params.push(a,k,v);
      }
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(p,3));
  g.setAttribute("drop",new T.Float32BufferAttribute(params,3));
  const spray=new T.Mesh(g,new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,
    vertexShader:prefix+`
      attribute vec3 drop;
      void main(){
        vec4 hit=impacts[int(position.z)];
        float age=clockSec-hit.z-drop.z*.059;
        vec3 origin=impact(hit);
        float speed=hit.w*(.44+1.89*drop.y);
        vec3 velocity=vec3(cos(drop.x)*speed,(.52+2.45*drop.z)*sqrt(hit.w),
                          sin(drop.x)*speed-1.14*hit.w);
        vec3 pt=origin+velocity*age;
        pt.y-=4.905*age*age;
        velocity.y-=9.81*age;
        float flash=.013+.009*drop.z;
        pt+=position.x*normalize(vec3(1.,0.,.16))*flash;
        pt+=velocity*position.y*(.011+.031*(1.-drop.y));
        if(age<0.||age>.71||pt.y<origin.y-.125)pt.y=-114.;
        sparkle=(.64+drop.z*.67)*hit.w;
        world=pt;
        gl_Position=projectionMatrix*viewMatrix*vec4(pt,1.);
      }
    `,
    fragmentShader:`varying float sparkle;
      void main(){vec3 col=vec3(1.94,1.58,1.28)*sparkle;
        ${grade}
      }`
  }));
  for(const m of [shell,spray]){m.frustumCulled=false;m.visible=false;scene.add(m);}
  return {
    locate(camera,ndc,t,tap){
      ray.setFromCamera(ndc,camera);
      if(!ray.ray.intersectPlane(plane,pt) || pt.z> -6.23 || pt.z< -41 || Math.abs(pt.x)>21)return;
      const item={key:"pebble",label:"在海上打个水漂"};
      if(!tap)return item;
      if(t<hits[3].z+.11)return;
      const slope=pt.x/-pt.z, depth=T.MathUtils.clamp(-pt.z,8.7,19.8);
      source.copy(camera.position);
      source.set(slope*1.84,1.03,-1.84);
      const distances=[0,3.37,5.7,7.18], delays=[.32,.934,1.393,1.699];
      for(let i=0;i<4;i++){
        const z=depth+distances[i];
        hits[i].set(slope*z+.079*i,-z,t+delays[i],1-i*.157);
      }
      return {...item,delays};
    },
    update(t){
      shell.visible=t>hits[0].z-.32 && t<hits[3].z;
      spray.visible=t>hits[0].z && t<hits[3].z+.7;
    },
  };
}

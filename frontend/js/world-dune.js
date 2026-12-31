import * as T from "three";
import { brushSeed } from "./world-atelier.js";

// The beach access path. Cypress piles, salt-bleached bands and a length
// of twisted three-strand rope disappearing into dune grass at either end.
export function tidePath(add,contact){
  const rand=brushSeed(28723),hook=new T.Vector3();
  const positions=[],uvs=[],inks=[],indices=[],normals=[];
  function vertex(p,normal,u,v,color,kind){
    positions.push(...p);normals.push(...normal);uvs.push(u,v,kind);inks.push(...color);
    return positions.length/3-1;
  }
  function stitch(i,steps){
    indices.push(i-steps-2,i-steps-1,i,i-steps-2,i,i-1);
  }
  function mass(x,y,z,cap,angle){
    const tone=[.202,.118,.066];
    const rings=[[-.16,.083,0],[.43,.079,0],[cap-.054,.074,0],[cap-.044,.075,1],
      [cap-.014,.074,1],[cap,.072,0],[cap+.006,.069,0],[cap+.006,.00001,2]];
    rings.forEach(([h,r,type],k)=>{
      for(let j=0;j<=28;j++){
        const a=j*Math.PI/14,dx=Math.cos(a),dz=Math.sin(a);
        const d=r*(1+.041*Math.cos(5*a+.81*h)+.018*Math.sin(7*a-1.87*h));
        const c=type===1?[.096,.124,.128]:type===2?[.331,.21,.129]:tone;
        const p=[x+dx*d+angle*h,h+y,z+dz*d];
        const n=type===2?[0,1,0]:[dx,.011,dz];
        const i=vertex(p,n,j/28,h,c,type);
        if(k&&j)stitch(i,28);
      }
    });
    // Fixed contact footprint and a softer evening shadow toward shore.
    for(let j=0;j<112;j++){
      const v=j/112, px=(4+x-v*.83)*96,py=(5.04+z+v*3.97)*96;
      const w=8+v*13;
      for(let i=-Math.ceil(w);i<=w;i++)for(let k=-8;k<8;k++){
        const index=Math.round(px+i)+Math.round(py+k)*768;
        const a=Math.exp(-1.26*(i*i+k*k)/(w*w));
        contact[index]=Math.max(contact[index],Math.floor(a*(194-153*v)));
      }
    }
  }
  function cord(path,n,r,twist,color){
    const p=new T.Vector3(),q=p.clone(),a=p.clone(),b=p.clone(),v=p.clone();
    const samples=8;
    for(let j=0;j<=n;j++){
      const u=j/n;
      p.fromArray(path(u));
      q.fromArray(path(u<1?u+.0001:u-.0001)).sub(p).normalize();
      if(u>=1)q.negate();
      a.set(0,1,0);
      if(Math.abs(q.y)>.95)a.set(0,0,1);
      a.addScaledVector(q,-a.dot(q)).normalize();
      b.crossVectors(q,a);
      for(let k=0;k<=samples;k++) {
        const angle=k*6.2831853/samples+u*twist;
        v.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b,Math.sin(angle));
        const d=r*(1+.114*Math.sin(angle*3.-u*twist*3.));
        const i=vertex(p.clone().addScaledVector(v,d).toArray(),v.toArray(),u,k/samples,color,3);
        if(k&&j)stitch(i,samples);
      }
    }
  }
  const cordInk=[.425,.217,.112];
  for(const side of [-1,1]){
    let last;
    for(let i=0;i<4;i++) {
      const x=side*((side>0?.948:.815)+i*(1.33+.084*rand()));
      const z=(side>0?-2.03:-1.815)+i*(.443+.16*rand());
      const h=(side>0?.736:.79)+rand()*.09;
      const lean=.07*rand()-.048;
      mass(x,-.019,z,h,lean);
      const wrap=t=>{
        const a=t*Math.PI*6.7-1.73;
        const y=h-.129-.111*t;
        return [x+Math.cos(a)*.093+y*lean,y,z+Math.sin(a)*.093];
      };
      cord(wrap,116,.017,29,cordInk);
      const point=[x+h*lean,h-.187,z+.062];
      if(!last && side===-1){
        hook.set(x+h*lean+.102,h-.068,z+.183);
        const loop=new T.CatmullRomCurve3([new T.Vector3(...wrap(.42)),
          new T.Vector3(x+.084,h-.143,z+.093),hook.clone().add(new T.Vector3(-.038,.024,.009)),
          hook.clone(),hook.clone().add(new T.Vector3(.009,.005,-.014)),
          new T.Vector3(x+.079,h-.129,z+.025)]);
        cord(u=>loop.getPoint(Math.min(u,1)).toArray(),74,.0061,31,cordInk);
      }
      if(last){
        const drape=.228+.084*rand();
        cord(t=>[
          last[0]+(point[0]-last[0])*t,
          last[1]+(point[1]-last[1])*t-4*t*(1.-t)*drape,
          last[2]+(point[2]-last[2])*t+.042*Math.sin(t*3.1416)
        ],152,.022,42,cordInk);
      }
      last=point;
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute("position",new T.Float32BufferAttribute(positions,3));
  geo.setAttribute("normal",new T.Float32BufferAttribute(normals,3));
  geo.setAttribute("ink",new T.Float32BufferAttribute(inks,3));
  geo.setAttribute("weave",new T.Float32BufferAttribute(uvs,3));
  geo.setIndex(indices);
  const common="varying vec3 wp,pigment,coord,n;";
  add(geo,common+`
    attribute vec3 ink,weave;
    void main(){
      wp=position;
      pigment=ink;coord=weave;n=normal;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`, common+`
    uniform sampler2D field,spar;
    void main(){
      float u=coord.x,v=coord.y;
      vec3 N=normalize(n);
      float age=texture2D(field,vec2(4.7*u,.76*v)).b;
      float grain=texture2D(field,vec2(8.9*u,1.21*v)+vec2(.019*age)).b;
      float streak=texture2D(field,vec2(3.761*u,1.79*v)+.172*age).b;
      float stria=sin(u*93.7+.99*age+.7*grain);
      vec2 woodgrain=vec2(v*.72, u*.357+.023*age)+floor(wp.x)*.223;
      float line=texture2D(spar,woodgrain).r;
      float uneven=texture2D(spar,woodgrain*vec2(2.43,1.77)).g;
      float wear=clamp(1.+(line-.46)*4.75+(uneven-.437)*2.83,.17,2.32);
      float wood=(.39+.71*grain+.27*age+.086*stria)*wear;
      wood*=.91+.26*streak;
      if(coord.z>1.9){
        float ring=sin(v*93.1+1.36*grain);
        wood*=.92+.14*ring;
      }
      if(coord.z>2.1){
        float ridges=cos(v*18.84956);
        float fibre=cos(44.*v+u*365.);
        wood=(.39+.36*age+.56*grain+.28*ridges+.16*fibre)*(.7+wear*.31);
      }
      vec3 direct=normalize(vec3(.19,.156,-.964));
      float sun=max(.0,dot(N,direct));
      float edge=pow(1.-abs(dot(normalize(cameraPosition-wp),N)),3.);
      float horizon=texture2D(field,wp.xz*1.8).b;
      vec3 diffuse=pigment*(.046+.34*max(.0,N.y+.56)+sun*.77)*wood;
      float bounce=.61+.52*horizon;
      vec3 col=diffuse*bounce+vec3(.019,.013,.033)*(.84+.33*wood);
      col+=vec3(.98,.42,.16)*(.71*sun*sun+edge*sun*.71)*wood;
      if(coord.z<1.99) {
        float salt=smoothstep(.52,.62,line+.11*uneven)*smoothstep(.12,.51,wp.y);
        col=mix(col,vec3(.183,.109,.083),.45*salt);
      }
      col*=.38+.62*smoothstep(-.12,.34,wp.y);
      gl_FragColor=vec4(col,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`);
  return hook;
}


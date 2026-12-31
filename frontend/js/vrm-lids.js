import { BufferAttribute } from "three";

// Follow the actual openings around the whites of the eyes. Nearest-edge
// distances are baked once on the final subdivided topology, before any
// expression. They then deform with the skin, even through a full blink.
export function fitLids(g, height, skin) {
  const p=g.attributes.position, index=g.index?.array;
  if(!index) return;
  const field=new Float32Array(3*p.count);
  field.fill(24);
  g.setAttribute("lidField",new BufferAttribute(field,3));
  const edges=new Map();
  function toggle(a,b) {
    const key=Math.min(a,b)*p.count+Math.max(a,b);
    if(edges.has(key))edges.delete(key);
    else edges.set(key,[a,b]);
  }
  for(let i=0;i<index.length;i+=3){
    const a=index[i],b=index[i+1],c=index[i+2];
    toggle(a,b);toggle(b,c);toggle(c,a);
  }
  for(const side of [-1,1]){
    const point=i=>[p.getX(i)*1000*side,(p.getY(i)-height)*1000,p.getZ(i)*1000];
    const near=([x,y,z])=>x>11 && x<75 && Math.abs(y)<26 && z< -45;
    const ring=Array.from(edges.values(),([a,b])=>[point(a),point(b)])
      .filter(([a,b])=>near(a)&&near(b));
    if(ring.length<12)continue;
    let start=ring[0][0],end=start;
    for(const pair of ring)for(const a of pair){
      if(a[0]<start[0])start=a;
      if(a[0]>end[0])end=a;
    }
    const width=end[0]-start[0];
    if(width<.1)continue;
    const segments=ring.map(([[x,y,z],[a,b,c]])=>{
      const u=(.5*(x+a)-start[0])/width;
      const lower=.5*(y+b)<start[1]+u*(end[1]-start[1]);
      return {x,y,z,dx:a-x,dy:b-y,dz:c-z,
        l:Math.max(.0001,(a-x)**2+(b-y)**2+(c-z)**2),lower};
    });
    for(let i=0;i<p.count;i++){
      const [x,y,z]=point(i);
      if(x<6 || x>83 || Math.abs(y)>39 || z> -33)continue;
      let bottom=576,top=576;
      for(const e of segments){
        const ax=x-e.x,ay=y-e.y,az=z-e.z;
        const t=Math.min(1,Math.max(0,(ax*e.dx+ay*e.dy+az*e.dz)/e.l));
        const r=(ax-t*e.dx)**2+(ay-t*e.dy)**2+(az-t*e.dz)**2;
        if(e.lower)bottom=Math.min(bottom,r);
        else top=Math.min(top,r);
      }
      const u=(x-start[0])/width;
      field[i*3]=Math.sqrt(bottom);
      field[i*3+1]=Math.sqrt(top);
      field[i*3+2]=u;
      if(skin && u>.025 && u<.975){
        // A small roll of lower lid. Taper at the opening so the rim
        // still meets the eyewhite on every viseme and eyelid target.
        const rise=Math.sin(u*Math.PI)*Math.min(1,bottom*.6);
        p.setZ(i,p.getZ(i)-.00062*rise*Math.exp(-(((Math.sqrt(bottom)-2.)*.41)**2)));
      }
    }
  }
}

export const lidColour = `
    // Curves in millimetres along the original mobile lower eyelid.
    float ld=vLid.x;
    float lidU=vLid.z;
    float lidMask=smoothstep(-.06,.11,lidU)*(1.-smoothstep(.93,1.07,lidU));
    float outer=smoothstep(.45,.924,lidU);
    float fluid=exp(-pow(abs((ld-.239)*3.72),2.))*lidMask;
    float lashLine=(1.-smoothstep(.21,.94,abs(ld-.79)))*lidMask;
    float turn=exp(-pow(abs((ld-1.63)*1.03),2.))*lidMask;
    float rollShade=exp(-pow(abs((ld-3.52)*.697),2.))*lidMask;
    float lowerRef=spot(vec2((lidU-.357-.078*V.x)*6.65,(ld-.264)*3.43));
    float speck=spot(vec2((lidU-.624-.036*V.x)*23.54,(ld-.313)*4.64));
    float drops=.33+.5*max(.0,muscle.y);
    float brown=.171+.68*outer+.126*isLin;
    vec3 edgeInk=mix(vec3(.25,.049,.023),vec3(.066,.031,.046),outer);
    col=mix(col,edgeInk,brown*.78*lashLine*(.899-.31*isNuan));
    col*=1.-rollShade*vec3(.051,.118,.131);
    col+=turn*vec3(.038,.022,.015);
    col+=fluid*vec3(.081,.055,.04);
    col+=vec3(1.,.784,.632)*(.31+drops)*(lowerRef+.34*speck);
    float channel=exp(-pow(abs((vLid.y-2.6)*.922),2.));
    col*=1.-channel*lidMask*vec3(.068,.134,.107);
`;

export const eyeWhite = `
    float u=clamp(vLid.z,0.,1.);
    float corner=max(pow(u,7.),pow(1.-u,7.));
    float shadeLid=exp(-.041*vLid.y*vLid.y);
    float under=exp(-.46*vLid.x*vLid.x);
    vec3 linen=vec3(1.128,1.029,.976);
    vec3 pearl=linen*(1.-.139*shadow-.151*corner);
    vec3 silk=mix(vec3(.417,.248,.287),vec3(.213,.252,.368),isLin);
    pearl=mix(pearl,silk,.56*shadeLid+.071*under);
    pearl=mix(pearl,vec3(.802,.413,.381),.51*corner);
    col=mix(col,pearl,.87);
    col+=.035*wash;
`;


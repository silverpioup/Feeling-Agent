import {paint,ink,brushSeed,mix} from "./world-atelier.js";

// Kamogasaki. Sea pine crowns are individual wind-pruned shelves, including
// their brown underside, branching leader, sparse tips and ochre sun edge.
export function pineGrove(brush,seed) {
  const random=brushSeed(seed);
  const {beam,tri}=brush;
  const dark=[.009,.013,.022], bark=[.032,.023,.025];
  function spray(x,y,z,w,h,tone) {
    const n=15, s=[x,y,z], v=[x-.15*w,y+.74*h,z];
    let last,first;
    for(let j=0;j<=n;j++){
      const a=2*Math.PI*j/n, c=Math.cos(a), d=Math.sin(a);
      const r=.81+.31*random(), u=.54*random();
      const p=j===n?first:[x+c*r*w,y+h*(u-.4),z+r*d*.796*w];
      if(j){
        const sun=Math.max(0.,c), base=ink(tone,.51+random()*.65);
        const tip=mix(ink(tone,.7+random()*.69),[.188,.109,.036],(.09+.26*sun)*random());
        tri(s,p,last,dark,base,base);
        tri(v,last,p,ink(tone,1.21),base,tip);
        const q=[p[0]+w*.136*c,p[1]+h*.53,p[2]+w*.137*d];
        tri(mix(v,p,.71),q,last,base,tip,base,w*.01);
      }else first=p;
      last=p;
    }
  }
  return (x,y,z,H,drift=.26)=>{
    const branches=4+Math.floor(random()*5);
    let last=[x,y,z];
    for(let j=0;j<branches;j++){
      const f=(j+1)/branches, a=2.41*j;
      const q=[x+(drift*f+.046*Math.sin(a))*H,y+H*(.21+.73*f),z+.047*H*Math.cos(a)];
      const thick=H*(.061-.048*f);
      beam(last,q,thick,thick,bark);last=q;
      const d=H*(.28+.1*random())*(1.-.49*f), end=[q[0]+d*Math.cos(a),q[1]+.08*H,q[2]+d*Math.sin(a)];
      beam(q,end,thick*.64,thick*.64,bark);
      const tone=ink([.023,.057,.037],.51+.29*f+.43*random());
      spray(...end,d*(.72+.43*random()),H*(.067+.139*random()),tone);
      if(j%2===0)spray(end[0]+.66*d,end[1]-.054*H,end[2]+.12*H,d*.766,.107*H,ink(tone,.87));
    }
  };
}

export function beacon(root,clock,air) {
  const brush=paint(root,clock,air,[.069,.057,.098,.0021]);
  const {beam,block,quad,tri,lathe}=brush;
  const random=brushSeed(7734),pine=pineGrove(brush,115);
  const indigo=[.008,.015,.034], slate=[.04,.039,.053], ivory=[.411,.329,.265];
  const vermilion=[.331,.042,.026],lit=[1.35,.46,.08],glass=[.083,.118,.123];
  const x=13.69,z=-51.25;
  function rock(px,pz,r,h,s) {
    const n=8,angle=random(),color=ink(slate,s);
    // Inclined strata and a dark band polished by the last tide.
    const rings=[];
    for(let j=0;j<n;j++){
      const a=j*2*Math.PI/n+angle,v=Math.sin(a),u=Math.cos(a);
      const w=(.67+random()*.57)*r;
      const X=px+u*w,Z=pz+.67*v*w,top=h*(.73+.4*random());
      rings.push([[X+.14*r,-.72,Z],[X,.066*random(),Z],
        [X-.13*r,top*.51,Z],[px+.63*u*w-.266*r,top,Z-.23*v*r]]);
    }
    for(let j=0;j<n;j++){
      const a=rings[j],b=rings[(j+1)%n];
      const light=.167+random()*.45+.16*(.5-.5*Math.cos(j*2*Math.PI/n+angle));
      quad(a[0],b[0],b[1],a[1],indigo,indigo,ink(color,light),indigo);
      const bit=ink(color,light),edge=ink(color,light+.63+random()*.31);
      quad(a[1],b[1],b[2],a[2],bit,indigo,bit,edge);
      quad(a[2],b[2],b[3],a[3],edge,bit,bit,edge);
      const top=mix(edge,[.39,.189,.071],random()**4*.43);
      tri(a[3],b[3],[px-.27*r,h,pz],top,bit,top);
    }
  }
  rock(x+.62,z,2.59,1.28,.85);
  for(let j=0;j<56;j++){
    const d=(random()-.5)*13.,v=1.-Math.abs(d)/6.8;
    rock(x+d,z+random()*2.61,.51+random()*1.02,.03+(random()+.53)*v,.6+random()*.64);
  }
  for(let j=0;j<18;j++){
    const sign=j%2?1:-1;
    rock(x+sign*(4.9+random()*3.71),z+(random()-.16)*4.,.19+.41*random(),-.15+random()*.28,1.12);
  }
  for(let j=0;j<9;j++){
    const u=x+2.23+j*.269;
    pine(u, .689-j*.063, z+.12+random(), .96+random()*.38-j*.083,.26);
  }
  // Keeper's store, low breakwater and the narrow steps down to the boat.
  block(x-1.41,.58,z+.12,2.24,1.44,1.26,slate);
  block(x-1.39,1.512,z+.12,1.31,.79,.98,ivory);
  block(x-1.23,1.496,z+.625,.33,.72,.066,indigo);
  for(let j=0;j<2;j++) block(x-1.863+.174*j,1.586,z+.636,.104,.217,.061,j?lit:glass);
  for(const s of [-1,1]) {
    const a=[x-2.17,1.858,z+.12+.573*s], b=[x-.579,1.858,z+.12+.573*s];
    quad(a,b,[b[0],2.15,z+.12],[a[0],2.15,z+.12],ink(vermilion,.51),vermilion,vermilion,vermilion);
    beam(a,b,.059,.068,slate);
  }
  for(let j=0;j<11;j++)block(x-2.423-j*.109,1.24-.122*j,z+1.22,.15,.41,.421,ink(slate,1.77));
  // Masonry, red day mark, flashing lantern, cap and bronze gallery.
  const ring=(y,r,colour)=>[y,r,colour];
  lathe(x,0,z,[ring(.52,.795,slate),ring(1.39,.778,slate),ring(1.49,.687,ivory),ring(2.15,.535,ivory),
    ring(2.166,.538,vermilion),ring(2.63,.488,vermilion),ring(2.649,.485,ivory),ring(3.457,.404,ivory),
    ring(3.637,.593,slate),ring(3.697,.642,indigo),ring(3.769,.642,slate),ring(3.771,.333,ivory),
    ring(4.049,.335,vermilion),ring(4.065,.322,indigo),ring(4.081,.298,[4.6,1.78,.18]),
    ring(4.59,.298,[4.6,1.78,.18]),ring(4.61,.385,indigo),ring(4.664,.414,vermilion),
    ring(4.931,.091,vermilion),ring(4.963,.019,indigo),ring(5.232,.017,indigo)],slate,32);
  for(let j=0;j<16;j++){
    const p=(i,y,r)=>[x+r*Math.cos(i*Math.PI/8),y,z+r*Math.sin(i*Math.PI/8)];
    beam(p(j,3.764,.582),p(j,4.061,.582),.022,.022,indigo);
    for(const h of [3.899,4.061])beam(p(j,h,.582),p(j+1,h,.582),.018,.021,indigo);
    if(j%2===0)beam(p(j,4.066,.313),p(j,4.61,.313),.022,.024,indigo);
  }
  block(x+.04,1.79,z+.615,.27,.524,.094,indigo);
  for(const h of [2.4,3.12]){
    block(x-.047,h,z+.511-(h-2.4)*.117,.13,.23,.03,indigo);
    block(x-.058,h+.02,z+.532-(h-2.4)*.117,.084,.153,.032,h>3?lit:glass);
  }
  const m=brush.mesh();
  m.material.fragmentShader=m.material.fragmentShader.replace("vec3 colour=pigment;",`
    vec3 colour=pigment;
    if(pigment.r>2.) colour*=.71+2.47*pow(.5+.5*cos(.59*seconds),7.);
  `);
}

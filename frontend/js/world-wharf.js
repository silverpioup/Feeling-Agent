import * as T from "three";
import { paint, ink, brushSeed, mirrorOf, reflectionGLSL } from "./world-atelier.js";
import { pigment } from "./world-paint.js";

// The shopfronts carry only the hand-painted joinery and merchandise.
// The two banks, tiles, eaves, chōchin, quay, wires and ferry have actual
// silhouettes. Water mirrors that little set, never the apartment.
const tide=-1.14;
const night=`
  attribute vec3 paint;
  attribute float sway;
  uniform float time;
  uniform vec4 flow;
  varying vec3 dye, place;
  void main(){
    place=(modelMatrix*vec4(position,1.)).xyz;
    dye=paint;
    float a=place.x*1.3+place.z*2.1+time*2.5;
    place.x+=sway*flow.x*(.58*flow.z+sin(a)*.65);
    place.y+=sway*.29*sin(a*1.31);
    gl_Position=projectionMatrix*viewMatrix*vec4(place,1.);
  }
`;
const glaze=`
  varying vec3 dye, place;
  uniform float time;
  uniform vec4 flow;
  void main(){
    vec3 p=place*vec3(3.,6.,5.);
    float dark=1.-smoothstep(.046,.17,dye.r);
    float glow=smoothstep(.13,.31,dye.r);
    float wet=.5+.5*sin(p.x*7.4+p.z*3.6+sin(p.y*5.35+sin(14.*p.x+p.z)));
    vec3 c=dye*(.72+.38*wet);
    c+=vec3(.004,.011,.023)*smoothstep(.74,1.,wet)*dark;
    c=mix(c,vec3(.008,.023,.053),.0021*length(place-cameraPosition)*(1.-glow*.63));
    gl_FragColor=vec4(max(vec3(.0004),c),1.);
  }`;
const roof=[.016,.028,.049], timber=[.023,.009,.009], glass=[1.23,.422,.068];
const coal=[.003,.0043,.0092], steel=[.033,.057,.097], brick=[.12,.029,.009];
function painted(parent,common) {
  return paint(parent,null,null,null,new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:common,vertexShader:night,fragmentShader:glaze,
  }));
}

function street(root,fronts,common) {
  const {block,beam,lathe,tri,mesh}=painted(root,common);
  const random=brushSeed(82575), pos=[],uv=[],tint=[], hanging=[],glows=[];
  function panel(x,y,z,w,h,k,dx=0,dz=1,shade=1) {
    const u0=(k+.008)/3, u1=(k+.992)/3;
    for(const [i,j] of [[0,0],[1,0],[1,1],[1,1],[0,1],[0,0]]) {
      pos.push(x+(i-.5)*w*dz,y+j*h,z-(i-.5)*w*dx);
      uv.push(i?u1:u0, j?.989:.009);
      tint.push(shade);
    }
  }
  function lantern(x,y,z,r) {
    hanging.push([x,y,z,r,random()*6]);
    glows.push([x,y-.39,z,r*6]);
    beam([x,y,z-.64],[x,y,z+.15],.041,.053,timber);
  }
  // Each roof has a folded underside at the verge and rolls that overhang
  // the rain gutter. Unequal ridge lines prevent a single flat silhouette.
  function inn(x,z,w,h,k,side,tone) {
    if(x>0)x+=2.39;
    if(x<0)z-=3.914;
    const b=-.445, left=x-w*.5, right=x+w*.5;
    const returnEdge=x+side*w*.5;
    block(x,b+h*.48,z-2.86,w-.03,h*.95,5.68,timber);
    panel(x,b,z,w,h,k,0,1,tone);
    panel(returnEdge,b,z-2.85,5.69,h,(k+1)%3,side,0,tone*.43);
    block(x,b+.09,z,w+.06,.19,.22,ink(steel,.62));
    for(let j=0;j<2;j++) {
      const y=b+h*(j?.598:.965), l=j?.62:3.9, rise=j?.19:1.63;
      const count=Math.floor(w/.234);
      block(x,y+.06,z+.453,w+.22,.12,.27,roof);
      block(x,y-.033,z+.496,w+.27,.056,.062,steel);
      beam([x,y+.07,z+.516],[x,y+rise,z+.516-l],.103,w+.202,roof);
      for(let i=0;i<=count;i++) {
        const u=left-.078+(w+.156)*i/count;
        const c=ink(steel,.58+.34*random());
        beam([u,y+.155,z+.626],[u,y+rise+.087,z+.553-l],.081,.09,c,2.2);
        block(u,y+.11,z+.63,.115,.14,.095,c);
        if(!(i%2))beam([u,y-.31,z],[u,y-.04,z+.514],.065,.074,timber);
      }
      if(!j) {
        block(x,y+rise+.08,z+.5-l,w+.38,.18,.27,ink(steel,1.66));
        const ex=returnEdge+.006*side;
        tri([ex,y,z],[ex,y+rise,z+.56-l],[ex,y,z-5.72],timber);
        for(let j=0;j<9;j++) block(ex,b+h*.5,z-.703*j,.116,h,.113,ink(timber,.66));
      } else {
        block(returnEdge,y,z-2.55,1,.21,6.25,roof);
        for(let i=0;i<23;i++) block(returnEdge,y+.137,z+.459-i*.258,1.053,.077,.079,steel);
      }
    }
    for(const u of [left+.076,right-.07]){
      block(u,b+h*.48,z+.056,.118,h*.972,.136,ink(timber,2.2));
      block(u+.031,b+h*.271,z+.17,.07,h*.52,.068,steel);
    }
    for(let j=0;j<(k===2?4:1);j++){
      const u=left+w*(k===2?.14+j*.177:k===1?.86:.142);
      lantern(u,b+.542*h,z+.67,k===2?.156:.189);
    }
    // Rain chains and the narrow balcony overlooking the river.
    if(k!==2) {
      block(x,b+h*.64,z+.23,w,.078,.491,timber);
      block(x,b+h*.762,z+.46,w,.052,.064,ink(timber,3));
      const N=Math.round(w/.27);
      for(let i=0;i<=N;i++)block(left+w*i/N,b+h*.7,z+.46,.035,h*.12,.035,timber);
    } else {
      beam([right-.17,b+.366*h,z+.1],[right-.17,b+.51*h,z+.837],.067,.066,coal);
      lantern(right-.182,b+.506*h,z+.827,.234);
    }
    const chim=x+w*(random()-.5)*.59;
    block(chim,b+h+1.43,z-2.6,.324,1.125,.421,ink(roof,1.42));
    block(chim,b+h+2.03,z-2.6,.532,.085,.492,steel);
    block(x,b-.433,z-2.69,w+.069,.813,8.44,roof);
    block(x,b-.018,z+.86,w+.022,.108,1.459,steel);
    const n=Math.round(w/.76);
    for(let i=0;i<n;i++) {
      const u=left+w*(i+.5)/n, v=z+1.64;
      block(u,b-.111,v,w/n-.013,.162,.361,ink(steel,.55+.79*random()));
      if(!(i%3)) {
        lathe(u,b,v-.237,[[0,.068],[.66,.046],[.69,.069],[.742,.06]],coal,7);
        lathe(u,b,v-.237,[[.71,.069],[.76,.069]],ink(glass,.57),7);
      }
    }
    for(const h of [.315,.674])block(x,b+h,z+1.403,w,.035,.041,coal);
    for(let i=0;i<17;i++) {
      const u=x+(random()-.5)*w;
      block(u,b-.36-random()*.28,z+1.56,.51+random()*.26,.154,.139,ink(roof,.237+.595*random()));
    }
  }
  inn(-5.26,-19.86,5.77,5.653,1, 1,.825);
  inn(-11.287,-19.6,6.285,6.581,0, 1,.97);
  inn(-17.728,-19.35,6.605,5.954,2, 1,.64);
  inn(-26.16,-20.76,10.18,7.57,1, 1,.58);
  inn(-36.05,-20.24,9.58,6.46,0, 1,.89);
  inn(-3.96,-27.27,5.96,6.36,2, 1,.525);
  inn(-3.14,-34.2,6.6,6.083,0, 1,.61);
  inn(11.03,-23.88,6.58,6.29,2,-1,.814);
  inn(17.34,-23.99,6.04,7.012,1,-1,1.027);
  inn(23.41,-24.16,6.12,5.44,0,-1,.77);
  inn(29.75,-24.3,6.56,7.46,2,-1,.57);
  inn(9.99,-31.08,6.39,5.846,0,-1,.591);
  inn(10.396,-38.28,7.2,6.497,1,-1,.7);
  function post(x,z,h) {
    lathe(x,-.52,z,[[0,.134],[h+.32,.093],[h+.349,0]],ink(roof,.63));
    block(x,h-.36,z,.094,.086,2.33,coal);
    block(x,h-1.09,z,.153,.077,1.946,coal);
    for(const a of [-1,-.678,.584,1]) {
      lathe(x,h-.448,z+a,[[0,.045],[.32,.071],[.38,.061],[.394,0]],steel,8);
    }
    lathe(x+.145,h-1.844,z+.224,[[0,.254],[.705,.254],[.72,.267],[.78,0]],steel,10);
    for(let i=0;i<3;i++)block(x,h-.843*i-.59,z,.227,.067,.24,ink(coal,2));
    return [x,h,z];
  }
  function lines(a,b,n,slump) {
    for(let i=0;i<n;i++) {
      const radius=i===2?.038:.019, offset=[1,.581,-1,-.64][i];
      function pt(t){ return a.map((v,j)=>v+(b[j]-v)*t+(j===1?
        (-4*t*(1-t)*slump*(1.+.23*i)-(i<2?.08:1.014)-i*.07):j===2?offset:0)); }
      for(let j=1;j<=28;j++)beam(pt((j-1)/28),pt(j/28),radius,radius,coal);
    }
  }
  const a=post(-3.012,-22.605,7.72), b=post(11.604,-22.661,8.912);
  lines(a,b,4,1.48);lines(a,post(-15.768,-22.074,8.34),3,1.044);
  lines(b,post(22.216,-22.812,8.42),3,.968);
  // A low branch of leaves on the exposed corner, above the landing stairs.
  for(const [x,y,z] of [[-2.612,.52,-22.687],[10.773,1.41,-22.821],[-8.392,1.26,-22.534],[17.49,1.05,-22.86]]){
    lathe(x,-.446,z,[[0,.237],[.53,.352],[.604,.347],[.622,0]],brick);
    beam([x,.116,z],[x+.19,y,z],.103,.119,timber);
    for(let i=0;i<500;i++){
      const a=random()*6.28,r=.9*Math.sqrt(random()),u=x+.13+r*Math.sin(a),v=y+.64*random()-.502*r*r;
      const w=z+.72*r*Math.cos(a),c=ink([.017,.057,.049],.27+1.57*random());
      tri([u,v,w],[u+.15,v+.02,w-.12],[u+.06,v+.181,w+.066],c,c,ink(c,2.22),.053);
    }
  }
  mesh();
  const g=new T.BufferGeometry();
  g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  g.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  g.setAttribute("tone",new T.Float32BufferAttribute(tint,1));
  const facade=new T.Mesh(g,new T.ShaderMaterial({
    side:T.DoubleSide,uniforms:{...common,fronts:{value:fronts}},
    vertexShader:`
      varying vec2 st; varying float shade; attribute float tone;
      varying vec3 wp;
      void main(){wp=position; st=uv; shade=tone; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      ${pigment}
      uniform sampler2D fronts;
      uniform float time;
      varying vec2 st; varying float shade; varying vec3 wp;
      void main(){
        vec3 t=texture2D(fronts,st).rgb;
        vec3 c=pigment(t);
        float light=smoothstep(.16,.63,t.r);
        float sill=1.-smoothstep(.41,.65,st.y);
        float curtain=smoothstep(-.8,.72,sin(wp.x*1.29-time*.29+sin(.84*time+wp.z)));
        float h=mix(.75,1.,max(light,curtain));
        c*=mix(vec3(.44,.61,.87),vec3(1.86,1.28,.57),light)*shade*(.708+.45*sill)*h;
        c+=vec3(.004,.013,.031)*(1.-light)*(.65+.43*st.y);
        gl_FragColor=vec4(c,1.);
      }`
  }));
  root.add(facade);
  const paper=painted(root,common);
  const red=[1.91,.203,.023], top=[.172,.016,.0028];
  paper.beam([0,0,0],[0,-1.,0],.053,.053,coal);
  paper.lathe(0,-2.373,0,[[-1.38,.48,coal],[-1.12,.451,top],[-.99,.748,red],[-.68,.906,red],
    [-.3,.971,glass],[0,1,glass],[.31,.978,glass],[.79,.85,red],[1.08,.561,top],[1.232,.51,coal]],red,14);
  for(let i=-5;i<=5;i++) {
    const h=i*.168,r=1.027-.302*h*h;
    paper.lathe(0,-2.373,0,[[h,r],[h+.029,r]],top,14);
  }
  const shade=paper.mesh();
  const lamps=hanging.map(([x,y,z,r,k],i)=>{
    const m=i?shade.clone():shade; m.scale.setScalar(r);m.position.set(x,y,z);
    if(i)root.add(m);return {m,k};
  });
  const lampHalo=new T.ShaderMaterial({
    blending:T.AdditiveBlending,depthWrite:false,transparent:true,
    vertexShader:`varying vec2 st;
      void main(){st=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 st;
      void main(){float d=length(st-.5);
        gl_FragColor=vec4(.829,.143,.014,.384*exp(-10.*d)*(1.-smoothstep(.31,.49,d)));}`
  });
  const halos=new T.InstancedMesh(new T.PlaneGeometry(1.3,1.38),lampHalo,glows.length);
  glows.forEach(([x,y,z,r],i)=>halos.setMatrixAt(i,new T.Matrix4().makeScale(r*1.91,r*2.19,1).setPosition(x,y,z+.254)));
  root.add(halos);
  return (t,air)=>{
    for(const {m,k} of lamps)m.rotation.z=air.x*(.105*air.z+.145*Math.sin(t*2.33+k)+.06*Math.sin(t*3.88+.43*k));
  };
}

// A low, covered passenger launch. Its pilot sits above the line of the
// lanterns. The trough follows the transom with a time lag on the wave.
function ferry(root,common) {
  const boat=new T.Group();
  root.add(boat);
  const {block,beam,lathe,mesh}=painted(boat,common);
  for(let j=0;j<2;j++) {
    const s=j?1:-1;
    const pts=[[-3.1,.395,.13],[-2.29,.223,.81],[-1,.192,.89],[1.43,.211,.849],[2.52,.29,.53],[3.12,.432,.075]];
    for(let i=1;i<pts.length;i++){
      const [x,y,z]=pts[i-1],[u,v,w]=pts[i];
      for(const [h,off,d,c] of [[.22,-.216,.12,coal],[.173,-.082,.105,timber],[.07,.008,.118,brick],[.036,.056,.1,ink(glass,.22)]]) {
        beam([x,y+off,s*z],[u,v+off,s*w],h,d,c);
      }
    }
    block(-.257,.68,.479*s,3.416,.807,.054,timber);
    block(-.258,.999,.616*s,3.571,.113,.135,brick);
    for(let i=0;i<7;i++) {
      block(-1.66+i*.46,.696,.534*s,.396,.492,.051,ink(glass,.51+.273*Math.sin(i*1.733)));
      block(-1.696+i*.46,.64,.571*s,.034,.527,.036,timber);
      block(-1.74+i*.465,.764,.575*s,.448,.026,.034,timber);
    }
    for(let i=0;i<22;i++){
      beam([-2.19+i*.186,1.285,0],[-2.19+i*.186,1.062,.779*s],.098,.19,ink(steel,i%2?.61:.44));
    }
    for(const x of [-2.05,1.651]) {
      block(x,.644,.556*s,.092,.906,.079,timber);
      beam([x,.896,.587*s],[x,.648,.775*s],.033,.031,coal);
      lathe(x,.59,.772*s,[[-.146,.051],[-.073,.107],[.066,.109],[.14,.077]],ink(glass,1.26));
    }
  }
  block(0,.084,0,4.743,.244,1.635,timber);
  block(0,.282,0,4.444,.186,1.14,brick);
  block(.963,1.61,0,.048,.817,.071,coal);
  lathe(.963,2.02,0,[[-.062,.05],[.054,.054],[.077,0]],[.38,.98,.759]);
  block(1.89,.68,0,.291,.765,.313,coal);
  lathe(1.979,1.171,0,[[-.162,.095],[0,.137],[.07,.14],[.252,.01]],timber);
  beam([1.81,.955,.041],[2.22,.73,.361],.106,.143,coal);
  mesh();
  return t=>{
    const x=(t*1.06+31)%80-40;
    const yaw=.052*Math.sin(t*.073)-.02;
    boat.position.set(x,tide+.023*Math.cos(t*2.416),-15.14-.744*Math.sin(t*.073));
    boat.rotation.set(.046*Math.sin(1.57*t),yaw,.012*Math.cos(t*.968));
    common.launch.value.set(x,boat.position.z);
  };
}

const scenery=`
  ${pigment}
  uniform sampler2D panorama;
  uniform sampler2D noiseTex;
  uniform float time, downpour;
  uniform vec4 flow;
  varying vec3 wp;
  vec3 shore(vec3 d){
    float a=atan(d.x,-d.z);
    float h=asin(clamp(d.y,-1.,1.));
    float u=.572+.713*a;
    float v=.271+2.337*h;
    // Fold the mountain flank, keeping the tower unique.
    if(u>1.07)u=1.07-(u-1.07)*.364;
    float drift=smoothstep(.64,.963,v)*(1.-smoothstep(.073,.156,abs(u-.701)));
    vec2 moving=vec2(u,v)+vec2(-.017*sin(flow.y*.12+u*8.),.008*sin(time*.086+v*8.))*(smoothstep(.63,.931,v)-drift);
    vec3 col=texture2D(panorama,vec2(moving.x,clamp(moving.y,.019,.989))).rgb;
    vec3 c=pigment(col);
    float halo=exp(-29.*abs(u-.702))*(1.-smoothstep(.39,.773,abs(v-.52)));
    c+=vec3(.088,.017,.004)*halo;
    float flare=smoothstep(.25,.92,col.r);
    float slow=sin(1.2*time+floor(148.*u)*27.+floor(104.*v));
    c*=vec3(.932,1.,1.08)*(1.+flare*(.096*slow+.15));
    float cloud=texture2D(noiseTex,vec2(u-.003*flow.y,v*.536)).y;
    c=mix(c,vec3(.004,.019,.061)*(.66+.62*cloud),smoothstep(.931,1.21,v));
    c*=1.-smoothstep(.23,.54,h)*.63;
    float beacon=(.3+.7*smoothstep(.75,.99,cos(3.88*time)));
    c+=vec3(2.2,.126,.021)*beacon*exp(-231.*length((vec2(u,v)-vec2(.701,.833))*vec2(2.57,1.)));
    return c;
  }
`;
const river=`
  ${scenery}
  ${reflectionGLSL}
  uniform vec2 launch;
  vec2 impact(vec2 p){
    vec4 cell=texture2D(noiseTex,(floor(p)+.5)/256.);
    vec2 q=fract(p)-.5+.343*(cell.xy-.5);
    float age=fract(time*(1.47+.552*cell.w)+cell.z);
    float r=length(q)+.00001;
    float circle=sin(53.*(r-age*.41))*exp(-27.*abs(r-age*.322));
    return q/r*circle*(1.-age)*smoothstep(.33,.91,cell.w+.48*downpour);
  }
  void main(){
    vec3 d=normalize(wp-cameraPosition);
    vec2 uv=wp.xz;
    vec2 g=uv*vec2(.036,.174);
    vec2 a=texture2D(noiseTex,g*.133+vec2(time*.004,flow.y*.008)).rg-.5;
    a+=.62*(texture2D(noiseTex,g*.449-vec2(flow.y*.011,time*.02)).rg-.5);
    a+=.274*(texture2D(noiseTex,g*1.52+vec2(time*.033,flow.y*.086)).rg-.5);
    a+=.578*(impact(uv*1.56)+.42*impact(uv*2.78+21.));
    vec2 b=wp.xz-launch;
    float trail=max(0.,-b.x);
    float r=abs(b.y)-.224*trail;
    float along=smoothstep(-1.,2.,trail)*exp(-trail*.143);
    float wake=sin(23.*r-4.7*time)*exp(-1.21*abs(r))*along;
    a.y+=wake;
    vec3 n=normalize(vec3(a.x*.039,1.,a.y*.063));
    vec3 reflected=reflect(d,n);
    vec4 near=projected(wp,a*vec2(.013,.12),${tide});
    vec3 c=shore(reflected)*vec3(.64,.736,.82);
    c=mix(c,near.rgb*.742,near.a);
    c=mix(c,vec3(.011,.035,.069),.194);
    c+=vec3(.066,.128,.19)*max(0.,wake+a.x*.32);
    vec3 back=shore(normalize(vec3(d.x+.012*a.x,.083+.076*a.y,d.z)));
    float level=smoothstep(-.27,.32,a.y+sin(uv.y*14.1+.72*time)*.065);
    c+=back*vec3(.652,.483,.362)*(.052+.43*level)*(1.-near.a*.85);
    float lantern=exp(-37.*abs(d.x+.154+a.x*.047))+.89*exp(-24.*abs(d.x-.451+a.y*.061));
    c+=vec3(.668,.115,.014)*lantern*pow(level,3.)*(.372+.57*abs(a.x));
    c*=.962-.31*exp(-1.66*length(b*vec2(.26,.97)));
    gl_FragColor=vec4(c,1.);
  }`;

const vertex=`varying vec3 wp;
  void main(){
    wp=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
  }`;

export function harbourSet(renderer,draft,panorama,fronts) {
  const city=new T.Scene(), banks=new T.Group();
  const random=brushSeed(944);
  const noiseTex=new T.DataTexture(Uint8Array.from({length:256*256*4},()=>random()*256),256,256);
  noiseTex.wrapS=noiseTex.wrapT=T.RepeatWrapping;
  noiseTex.minFilter=noiseTex.magFilter=T.LinearFilter;
  noiseTex.generateMipmaps=true;
  noiseTex.minFilter=T.LinearMipmapLinearFilter;
  noiseTex.needsUpdate=true;
  const common={
    flow:draft.flow, time:draft.clock, panorama:{value:panorama}, noiseTex:{value:noiseTex},
    downpour:{value:.73},launch:{value:new T.Vector2()},
  };
  const sky=new T.Mesh(new T.SphereGeometry(380,52,32),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,uniforms:common,vertexShader:vertex,
    fragmentShader:`${scenery}
      void main(){gl_FragColor=vec4(shore(normalize(wp-cameraPosition)),1.);}`,
  }));
  sky.renderOrder=-3;
  city.add(sky,banks);
  const turn=street(banks,fronts,common);
  const run=ferry(banks,common);
  const mirror=mirrorOf(banks,renderer,tide);
  const riverMesh=new T.Mesh(new T.PlaneGeometry(560,382),new T.ShaderMaterial({
    uniforms:{...common,...mirror.uniforms}, vertexShader:vertex,fragmentShader:river,
  }));
  riverMesh.rotation.x=-Math.PI/2;
  riverMesh.position.set(0,tide,-189);
  city.add(riverMesh);
  return {city,timer:common.time,
    notice(pt,t,air){
      if(air.flash>.21){pt.set(3.6,5,-19);return "lightning";}
      const {x,y}=common.launch.value;
      if(x< -7 || x>6)return;
      pt.set(x,tide+1.22,y);
      return "launch";
    },
    event:()=> Math.abs(common.launch.value.x)<4.41 ? "launch" : "",
    update(t,camera,rain) {
      common.downpour.value=rain;
      turn(t,draft.flow.value);run(t);
      mirror.update(camera);
    },
    dispose(){mirror.dispose();noiseTex.dispose();fronts.dispose();panorama.dispose();}
  };
}


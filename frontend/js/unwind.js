import * as T from "three";

// A single instanced, depth-tested draw in the same HDR image as the actor.
// The arm trails come from sampled joint positions. They are not screen paths.
// No clock, audio context, document overlay or additional render loop.
const vertex = `
attribute vec4 bead;       // world centre and radius in metres
attribute vec3 endpoint;   // previous joint sample, for the fine wake
attribute vec4 shape;      // opacity, roll, pigment, type
uniform vec3 eyes;
varying vec4 paint;
varying vec2 disc;
varying float extent;
void main() {
  vec4 p=viewMatrix*vec4(bead.xyz,1.);
  vec4 e=viewMatrix*vec4(eyes,1.);
  extent=1.;
  disc=position.xy;
  if(shape.w>3.5) p.xy+=disc*bead.w;
  else if(shape.w>2.5){
    vec2 offset=position.xy*bead.w;
    p=viewMatrix*vec4(bead.xyz+vec3(offset.x,0.,-offset.y),1.);
  }else if(shape.w>1.5){
    // A capsule in camera space bridges adjacent world-space samples.
    // The projection, and hence the occluding surface, varies along it.
    vec4 end=viewMatrix*vec4(endpoint,1.);
    vec2 dv=end.xy - p.xy;
    float span=max(length(dv),1.e-5);
    vec2 direction=dv/span;
    p=mix(p,end,position.x*.5+.5);
    p.xy+=bead.w*(direction*position.x+vec2(-direction.y,direction.x)*position.y);
    extent=.5*span/bead.w;
    disc.x*=1.+extent;
  }else p.xy+=disc*bead.w;
  float depth=max(.01,-p.z);
  // Reserve the area around both eyes and the mouth from any viewpoint,
  // including the close camera and 4K export at a different aspect ratio.
  vec2 delta=p.xy * (-e.z/depth) - e.xy;
  float guard=smoothstep(1.,1.45,length(delta/vec2(.151,.183)));
  float fade=smoothstep(.16,.4,depth);
  paint=vec4(shape.x*guard*fade,shape.yzw);
  gl_Position=projectionMatrix*p;
}
`;
const fragment = `
varying vec4 paint;
varying vec2 disc;
varying float extent;
uniform vec3 lamp,accent;
uniform float character;
uniform float pulse;
void main(){
  if(paint.w>3.5){
    // The soft pool around a held point expands when the fingers lift.
    float r=length(disc);
    float spread=paint.z;
    float crest=.29+spread*.31;
    vec2 unit=disc/max(.001,r);
    float scatter=.64+.34*sin(dot(unit,vec2(5.7,1.2))+paint.y);
    float y=r-crest-.022*sin(dot(unit,vec2(1.6,4.2))+paint.y*.79);
    float rim=exp(-y*y*440.)*.72*scatter;
    float light=exp(-r*r*10.)*.41*(1.-spread)+.57*exp(-r*r*106.);
    vec3 dye=mix(lamp,accent,.37+.37*unit.y);
    gl_FragColor=vec4(1.9*dye,(light+rim)*paint.x);
    return;
  }
  if(paint.w>2.5){
    // A broken double reflection around a landing foot. It lies in the
    // floor plane, so the shoe, hem and other foot can all occlude it.
    float r=length(disc);
    vec2 dir=disc/max(.001,r);
    float swell=sin(dot(dir,vec2(7.,3.))+paint.y*.8);
    float gold=sin(dot(dir,vec2(-3.,6.))-paint.y*.56);
    float arc=smoothstep(-1.,.9,gold+.48*swell);
    float delta=r-.75-.023*swell-.012*gold;
    float w=max(.023,fwidth(r)*.83);
    float ridge=exp(-delta*delta/(w*w));
    float echo=exp(-pow(abs(delta+.117)/(w*1.26),2.));
    float mist=exp(-delta*delta*56.);
    float strength=(.69*ridge+.19*echo+.12*mist)*(.28+.72*arc);
    gl_FragColor=vec4(mix(lamp,accent,paint.z)*1.35,paint.x*strength);
    return;
  }
  if(paint.w>1.5){
    vec2 away=vec2(max(0.,abs(disc.x)-extent),disc.y);
    float r2=dot(away,away);
    float stream=(.57*exp(-r2*26.)+.19*exp(-r2*4.4))*.79;
    gl_FragColor=vec4(1.66*mix(lamp,accent,paint.z),stream*paint.x);
    return;
  }
  float r2=dot(disc,disc);
  if(r2>1.||paint.x<.001)discard;
  float a=paint.y, c=cos(a), s=sin(a);
  vec2 p=mat2(c,s,-s,c)*disc*2.65;
  float r=length(p);
  float w=clamp(fwidth(r),.018,.45);
  vec3 tint=mix(lamp,accent,paint.z);
  float light=exp(-5.6*r2);
  float opacity, radiance;
  if(paint.w<.5){
    // Defocused points have a small luminous centre and a dim second lobe.
    float core=exp(-5.*r*r);
    opacity=.27*light+.73*core;
    radiance=1.08+1.88*core;
  }else if(character<.5){
    // A curved petal, narrowing towards the stem. The fold and the edge
    // catch a different fraction of the light as the petal rolls.
    float fold=sin(1.53*a);
    p.x+=.16*(p.y*p.y-.12);
    p.x/=max(.23,(.68+.18*p.y)*(.69+.28*fold));
    float d=length(p);
    float cover=1.-smoothstep(.91-w,1.+w,d);
    float shade=clamp(.65+p.x*.38-.24*p.y,0.,1.);
    float vein=exp(-abs(p.x)*20.)*(1.-abs(p.y));
    opacity=.097*light+.903*cover;
    radiance=.61+.57*shade+.26*vein+.46*pow(min(1.,d),6.);
    tint=mix(accent,lamp,clamp(.23+shade*.57+.18*p.y,0.,1.));
  }else if(character<1.5){
    // A suspended drop catches two small highlights and a thin rim.
    p.y*=.88;
    float d=length(p);
    vec2 reflection=mat2(c,-s,s,c)*p;
    float rim=1.-smoothstep(.21*w,.074+w,abs(d-.894));
    float edge=pow(max(0.,dot(reflection,vec2(-.43,.89))),3.3)
      +pow(max(0.,dot(reflection,vec2(.61,-.69))),3.);
    rim*=.14+.84*edge;
    float wet=exp(-dot(p-vec2(-.32,.42),p-vec2(-.32,.42))*28.);
    float glint=exp(-dot(p+vec2(-.23,.63),p+vec2(-.23,.63))*12.);
    opacity=.135*light+.52*rim+.86*wet+.65*glint;
    radiance=1.12+wet*2.+.66*rim;
  }else{
    // Fine diffracted glints with two axes of unequal length.
    vec2 h=abs(p);
    float lens=min(h.x+.09*h.y,h.y+.14*h.x);
    float ray=(1.-smoothstep(.025,.14+w,lens))*(1.-smoothstep(.1,1.15,length(p*vec2(1.28,.88))));
    float heart=exp(-7.*r*r);
    opacity=light*.13+max(ray,.85*heart);
    radiance=1.2+heart*1.48;
  }
  gl_FragColor=vec4(tint*radiance*(1.+pulse*.15),clamp(opacity*paint.x,0.,1.));
}
`;

const TAU=2*Math.PI;
const total=200, stream=108, trail=24, cluster=total-stream-2*trail;
// A landing reflection and a held light belong to mutually exclusive modes.
const capacity=total+2*trail+4;
const clamp=(x,low=0,high=1)=>Math.max(low,Math.min(high,x));
const smooth=t=>(t=clamp(t),t*t*(3-2*t));
const shift=t=>t-Math.floor(t);
const damp=(k,s)=>1-Math.exp(-k*s);
const rooms={
  lamp:[0xfff3c4,1.0], rain:[0xd5f9ff,.87], sunset:[0xffdb9c,1.1], morning:[0xffefc8,1.22]
};
const profiles={
  cheng:[0xffa68d,0], lin:[0x80d7ff,1], nuan:[0xff78aa,2],
};

function seeds(){
  let n=91247;
  const rand=()=>(n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296;
  return Array.from({length:total},(_,i)=>({
    phase:(i*.61803398875)%1, drift:.82+rand()*.35, roll:TAU*rand(), dye:rand(),
    gain:.56+.44*rand(), width:.38+.62*rand(), depth:rand()-.5,
    ring:.28+.76*rand(), angle:rand()*TAU, side:i%2?-1:1
  }));
}

export function createUnwind(d) {
  const {canvas,camera,scene}=d;
  const events=new AbortController();
  const reduced=window.matchMedia("(prefers-reduced-motion: reduce)");
  const geom=new T.InstancedBufferGeometry();
  geom.setAttribute("position",new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
  geom.setIndex([0,1,2,0,2,3]);
  const makeAttr=()=>new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  const bead=makeAttr(), shape=makeAttr(), eyes=new T.Vector3();
  const endpoint=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  geom.setAttribute("endpoint",endpoint);
  geom.setAttribute("bead",bead);geom.setAttribute("shape",shape);
  const u={eyes:{value:eyes},lamp:{value:new T.Color()},accent:{value:new T.Color()},
    character:{value:0},pulse:{value:0}};
  const mat=new T.ShaderMaterial({
    uniforms:u,vertexShader:vertex,fragmentShader:fragment,
    transparent:true,depthTest:true,depthWrite:false
  });
  const mesh=new T.Mesh(geom,mat);
  mesh.name="Unwind · drifting light";
  mesh.visible=false;mesh.frustumCulled=false;mesh.renderOrder=500;
  mesh.raycast=()=>{};
  scene.add(mesh);
  const flecks=seeds();
  const point=new T.Vector3(), otherEye=new T.Vector3(), anchor=new T.Vector3();
  const along=new T.Vector3(), across=new T.Vector3(), normal=new T.Vector3();
  let rig=null, cycle=0;
  const rings=Array.from({length:4},()=>({where:new T.Vector3(),at:-100}));
  const raised=new Set();
  const previousSample=new T.Vector3();
  const hands=["leftIndexDistal","rightIndexDistal"].map(key=>({
    key, tip:new T.Vector3(), samples:Array.from({length:trail},()=>new T.Vector3()),
    last:0, valid:0, head:0
  }));
  let stopped=false, current="", reducedFlow=false;
  let hold=null, burst=null, seconds=0, previous=0, level=0, volume=0, now=0;
  let count=0,scale=1;
  function mote(pos,breadth,weight,a,s,distinct=false) {
    if(weight<.008||count>=capacity)return;
    bead.setXYZW(count,pos.x,pos.y,pos.z,breadth*scale);
    shape.setXYZW(count++,weight*level,a,s.dye,distinct?1:0);
  }

  const on=(name,listener)=>canvas.addEventListener(name,listener,{passive:true,signal:events.signal});
  on("pointerdown",e=>{
    if(current!=="release" || !mesh.visible || !e.isPrimary || e.button!==0 || hold || d.contact || reduced.matches)return;
    // The main canvas handler has already updated pointerNdc. Never divert
    // a tap on a person, hair ornament or room object.
    if (d._pick?.())return;
    const target=d.headwear?.project?.(camera);
    const bounds=canvas.getBoundingClientRect();
    if(target && target.z>=0 && target.z<1 && Math.hypot((target.x-d.pointerNdc.x)*bounds.width,
       (target.y-d.pointerNdc.y)*bounds.height)<=Math.max(12,bounds.height*target.dy)) return;
    const env=d.environment;
    if(env.active?.controller?.locate?.(camera,d.pointerNdc,env.visualTime,false))return;
    hold={id:e.pointerId,x:e.clientX,y:e.clientY,start:seconds,ready:false};
  });
  function free(e) {
    if(!hold || e.pointerId!==hold.id)return;
    if(hold.ready && burst)burst.release=seconds;
    hold=null;
  }
  on("pointermove",e=>{
    if(hold && Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>6)free(e);
  });
  for(const name of ["pointerup","pointercancel","lostpointercapture"])on(name,free);

  function gather(){
    if(hold && !hold.ready && seconds-hold.start>=.2){
      // Convert the contact into a position just in front of the subject's
      // plane. Once released, it stays there even if the camera turns.
      const r=canvas.getBoundingClientRect(),depth=d.camDist*.91;
      const x=2*(hold.x-r.left)/r.width-1,y=1-2*(hold.y-r.top)/r.height;
      const span=depth*Math.tan(camera.fov*Math.PI/360);
      anchor.set(x*span*camera.aspect,y*span,-depth).applyMatrix4(camera.matrixWorld);
      along.setFromMatrixColumn(camera.matrixWorld,0);
      across.setFromMatrixColumn(camera.matrixWorld,1);
      normal.setFromMatrixColumn(camera.matrixWorld,2);
      hold.ready=true;
      burst={birth:seconds,release:Infinity,radius:span*.19};
    }
    if(!burst)return;
    const age=seconds-burst.birth, life=Math.max(0,seconds-burst.release);
    if(life>2.36){burst=null;return}
    const gain=smooth(age/.38)*(1-smooth((life-.22)/2.14));
    const settle=1-smooth(age/1.52), away=1-Math.exp(-1.84*life);
    const halo=gain*(1-smooth(life/1.15));
    if(halo>.01){
      const radius=burst.radius*(.94+.064*Math.sin(age*1.83)+away);
      bead.setXYZW(count,anchor.x,anchor.y,anchor.z,radius);
      shape.setXYZW(count++,level*.85*halo,age,away,4);
    }
    for(let i=0;i<cluster;i++){
      if(reducedFlow && i%3)continue;
      const s=flecks[stream+2*trail+i];
      const t=s.angle+age*(.36+s.drift*.53)+s.side*(settle-.61*away);
      const drift=reducedFlow?.38:1;
      const r=burst.radius*s.ring*(.48+.10*Math.sin(age*2.37)+drift*(settle*1.42+away*2.19));
      point.copy(anchor).addScaledVector(along,r*Math.cos(t))
        .addScaledVector(across,r*Math.sin(t)+drift*burst.radius*life*s.drift)
        .addScaledVector(normal,burst.radius*s.depth*(1+away));
      mote(point,(i%8?.009:.021)*s.width,.96*s.gain*gain,s.roll+t,s,i%8===0);
    }
  }

  function overtones(beat,breath){
    // Two slowly unspooling currents twist behind the shoulders. Their
    // vertical motion follows the same eight-beat phrase as the shoulders.
    const calm=current==="release", dance=current==="both"||current==="dance";
    const wind=(d.air?.draft || 0)*(d.air?.direction || 0);
    const height=clamp(d.camDist*Math.tan(camera.fov*Math.PI/360),.3,1.25);
    const chest=d.eyeHeight-.29;
    const drift=now*(calm?.075:dance?.145:.096), width=clamp(height*.56,.242,.53);
    const rise=calm?breath: .4+.2*Math.sin(beat*Math.PI*.25)+.18*volume;
    for(let i=0;i<stream;i++){
      if(reducedFlow && i%4>0)continue;
      const s=flecks[i],side=s.side;
      const t=shift(s.phase+drift*s.drift);
      const z=(t-.5)*TAU;
      const turn=z*.89+now*.34+s.depth*.87;
      const y=chest+(t-.41)*(.79+height*.48)+.054*rise;
      const x=width*(.96+.23*Math.sin(turn)+.24*rise)+height*.38*s.depth;
      point.set(side*x+.029*Math.cos(turn*1.9+s.angle)+.16*wind*t*t,
        y+.054*Math.sin(turn+s.roll),
        -.142+.254*Math.cos(turn)*side+s.depth*.38);
      const fold=s.roll+side*now*(.42+.4*s.dye);
      const weight=smooth(t/.19)*smooth((1-t)/.24)*s.gain;
      const large=i%5===0 || i%13===1;
      const light=calm?.90:dance?.91:.76;
      mote(point,(large?.029:.0135)*s.width*(1+.24*rise),light*weight,fold,s,large);
    }
  }

  function trace(h,index,breath){
    // Samples are saved at a fixed rate, not once per monitor refresh.
    // A moving fingertip leaves a short arc that drifts up into the air.
    const joint=d.bones.get(h.key)?.node;
    if(!joint)return;
    joint.getWorldPosition(h.tip);
    const step=.049;
    if(h.valid===0 || seconds-h.last>.32 || h.samples[h.head].distanceToSquared(h.tip)>.21**2) {
      h.valid=1;h.head=0;h.last=seconds;
      h.samples[0].copy(h.tip);
    }
    const newest=h.samples[h.head];
    const delta=seconds-h.last;
    while(seconds-h.last>=step){
      h.head=(h.head+1)%trail;
      h.samples[h.head].lerpVectors(newest,h.tip,(h.last+step-(seconds-delta))/delta);
      h.valid=Math.min(trail,h.valid+1);
      h.last+=step;
    }
    if(!reducedFlow && current!=="sing" && !d.touch && !d.contact){
      // Trace the near part of the arc only. The lighter grains linger
      // above it. A wrist at rest draws no line.
      previousSample.copy(h.tip);
      const span=current==="release"?9:14;
      for(let n=0;n<Math.min(span,h.valid);n++){
        const v=h.samples[(h.head+trail-n)%trail];
        const t=(n+(seconds-h.last)/step)/span;
        const speed=previousSample.distanceTo(v);
        const weight=smooth(speed/.017)*(1-smooth(t))*(.44+.28*volume);
        if(weight>.018){
          bead.setXYZW(count,v.x,v.y,v.z,.0055*scale*(1.-.48*t));
          endpoint.setXYZ(count,previousSample.x,previousSample.y,previousSample.z);
          shape.setXYZW(count++,level*weight,0,.26+.41*t,2);
        }
        previousSample.copy(v);
      }
    }
    const bias=h.tip.x<0?-1:1;
    const mobile=h.tip.distanceTo(h.samples[(h.head+trail+1-h.valid)%trail]);
    const flourish=clamp(mobile*2.1+.24*volume);
    for(let n=0;n<h.valid;n++){
      if(reducedFlow && n%2===0)continue;
      const id=(h.head+trail-n)%trail;
      const s=flecks[stream+trail*index+id];
      const t=(n+(seconds-h.last)/step)/trail;
      const angle=s.roll+t*1.87;
      const swirl=(.004+.04*t)*s.ring;
      const rise=t*(.09+.11*breath);
      point.copy(h.samples[id]);
      point.x+=bias*(.004+t*.054)+swirl*Math.sin(angle);
      point.y+=rise+s.depth*.029;
      point.z+=.012+swirl*Math.cos(angle);
      const fade=smooth(t/.135)*(1-smooth((t-.35)/.65));
      const weight=fade*s.gain*(.53+.54*flourish);
      mote(point,(id%9?.01:.018)*s.width,weight,angle,s,id%9===0);
    }
  }

  function landings(beat) {
    if(!d.dance?.dance || reducedFlow || d.dance.w<.45 || d.touch || d.contact){
      raised.clear();
      return;
    }
    for(const leg of d.dance.legs) {
      if(leg.inFlight){
        raised.add(leg.prefix);
      }else if(raised.delete(leg.prefix)){
        const ripple=rings[cycle++%rings.length];
        d.bones.get(leg.prefix+"Toes").node.getWorldPosition(ripple.where);
        ripple.where.y=.004;
        ripple.at=beat;
      }
    }
    for(const ring of rings) {
      const age=beat-ring.at;
      if(!(age>=0 && age<1.93))continue;
      const w=smooth(age/.24)*(1-smooth((age-.24)/1.69));
      const r=.143+.306*(1-Math.exp(-age*1.53));
      const p=ring.where;
      bead.setXYZW(count,p.x,p.y,p.z,r);
      shape.setXYZW(count++,level*.61*w,age,.42,3);
    }
  }

  function update(frame,dt) {
    if(stopped)return;
    const {beat,beats,bpm,mode}=frame;
    if(d.arms!==rig || current!==mode || beat<previous-.025){
      rig=d.arms;
      for(const h of hands)h.valid=0;
      for(const ring of rings)ring.at=-100;
      raised.clear();hold=burst=null;
    }
    current=mode;
    const place=rooms[d.atmosphere] || rooms.lamp;
    const persona=profiles[frame.persona] || profiles[d.persona] || profiles.cheng;
    const still=d.environment.motion==="still" || reduced.matches;
    reducedFlow=d.environment.motion==="gentle";
    const delta=clamp(Number.isFinite(dt)?dt:(beat-previous)*60/bpm,0,.09);
    previous=beat;
    seconds+=delta;
    volume+=(clamp(frame.energy || 0)-volume)*damp(4.2,delta);
    const phase=(beat%8+8)%8;
    const expand=smooth(phase/3)*smooth((8-phase)/4);
    now=beat*60/bpm*(reducedFlow?.32:1);
    level=clamp(frame.level??1)*smooth(beat/.73)*smooth((beats-beat)/.88)
       *place[1]*(reducedFlow?.58:1);
    mesh.visible=!still && level>.001 && !!d.vrm;
    if(!mesh.visible){
      raised.clear();for(const ring of rings)ring.at=-100;
      hold=burst=null;
      for(const h of hands)h.valid=0;
      return;
    }
    count=0;
    u.lamp.value.setHex(place[0]);u.accent.value.setHex(persona[0]);
    u.character.value=persona[1];u.pulse.value=volume;
    d.bones.get("leftEye").node.getWorldPosition(eyes);
    d.bones.get("rightEye").node.getWorldPosition(otherEye);
    eyes.lerp(otherEye,.5);
    scale=clamp(Math.pow(d.camDist/1.22,.67),.55,1.93);
    overtones(beat,expand);
    if(current!=="release")hold=burst=null;
    gather();
    if(current==="both" || current==="dance")landings(beat);
    trace(hands[0],0,expand);
    trace(hands[1],1,expand);
    geom.instanceCount=count;
    bead.needsUpdate=shape.needsUpdate=endpoint.needsUpdate=true;
  }
  function dispose() {
    if(stopped)return;
    stopped=true;
    events.abort();hold=burst=null;
    scene.remove(mesh);
    geom.dispose();mat.dispose();
  }
  return {update,dispose};
}

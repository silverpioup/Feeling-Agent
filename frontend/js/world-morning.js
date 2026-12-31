import { fishPass } from "./world-koi.js";
import { keepsakes } from "./world-keepsakes.js";
import { pigment } from "./world-paint.js";
import { pondBridge } from "./world-pond-bridge.js";
import { reflectionGLSL } from "./world-atelier.js";
// The garden is distant radiance. The pond, deck, branches, leaves and
// ornaments all have physical positions in the same metre-scale coordinate system.
import * as T from "three";
import { mergeGeometries } from "/vendor/BufferGeometryUtils.js";

const vec = (x, y, z) => new T.Vector3(x, y, z);
const TAU = 2 * Math.PI;
const radiance = `
uniform sampler2D garden, hills;
uniform vec3 sun;
uniform float time;
uniform vec4 breezeState;
${pigment}
// Two depths of parallax, with the distant ridges fixed on the horizon. The
// near shoreline is projected on a cylinder 36 m away. Keep the same rays
// in water, on the glass bell and in the polished strip along the veranda.
vec3 sky(vec3 dir) {
  float h=asin(clamp(dir.y,-1.,1.));
  vec3 atBank=normalize(cameraPosition-vec3(0.,1.32,1.21)+36.*dir);
  vec3 q=mix(atBank,dir,smoothstep(.081,.275,h));
  float u=.465+.792*atan(q.x,-q.z);
  float join=smoothstep(.391,.495,abs(u-.5));
  float side=.493+(u-(u<.5?.061:.956))*.797;
  float v=.291+2.036*asin(clamp(q.y,-1.,1.));
  vec2 uv=vec2(u,v);
  float house=(1.-smoothstep(.086,.107,abs(u-.314)))*(1.-smoothstep(.424,.496,v));
  float breeze=smoothstep(.238,.441,v)*(1.-smoothstep(.64,.796,v))*(1.-house);
  float leaf=breeze*(.47+breezeState.x);
  uv+=leaf*vec2(.00092,.00251)*sin(uv.yx*53.+time*1.83+1.14*sin(uv*137.-breezeState.w));
  float smoke=(1.-smoothstep(.015,.047,abs(u-.321-.19*(v-.495))))*smoothstep(.473,.531,v)*(1.-smoothstep(.581,.701,v));
  uv+=vec2(.0027*sin(43.*v-1.86*time),-.011*sin(time*1.76-v*17.))*smoke;
  vec3 raw=texture2D(garden,vec2(uv.x,clamp(uv.y,.016,.984))).rgb;
  if(join>.001) {
    vec2 su=vec2(side,v+.009);
    float blade=(1.-smoothstep(.1,.203,abs(side-.824)))*smoothstep(.302,.63,v);
    float branch=smoothstep(.33,.638,v);
    su.x+=.0037*blade*sin(13.*v-time*1.764-u*21.)*breezeState.x+.00125*branch*sin(v*43.+u*18.+time*1.37);
    su.y+=.00132*branch*sin(91.*u-breezeState.w*1.26);
    float fall=(1.-smoothstep(.053,.076,abs(side-.224)))*smoothstep(.187,.242,v)*(1.-smoothstep(.5,.574,v));
    su.y+=.00344*fall*sin(93.*v+time*11.+sin(side*232.));
    vec3 forest=texture2D(hills,vec2(su.x,clamp(su.y,.015,.985))).rgb;
    float white=fall*smoothstep(.134,.35,forest.b);
    float foam=sin(time*13.+149.*v+sin(side*324.+time*1.57));
    forest*=vec3(.83,.889,.957)*(.941+white*(.173+.133*foam));
    vec2 pool=vec2((side-.226)*31.,(v-.219)*84.);
    forest+=vec3(.169,.218,.254)*fall*exp(-dot(pool,pool))*(.63+.23*foam);
    raw=mix(raw,forest,join);
  }
  vec3 col=pigment(raw);
  float leafLight=smoothstep(.001,.113,raw.g-raw.b);
  float wind=sin(v*51.+6.*u-breezeState.w*.573)+.517*sin(u*38.+breezeState.w*.317);
  col*=vec3(.916,1.,1.052)*(.983+.12*wind*leafLight);
  col=mix(col,vec3(.128,.432,.965),smoothstep(.965,1.48,v));
  float mist=exp(-40.*abs(v-.228-.005*wind))*(.55+.33*sin(u*21.+.18*time));
  col+=vec3(.067,.088,.082)*mist;
  float sunray=max(0.,dot(dir,sun));
  col+=vec3(1.,.796,.437) * (.051*pow(sunray,13.)+.264*pow(sunray,114.)+1.82*pow(sunray,1490.));
  return col;
}
`;
const vert = `
varying vec3 vWorld;
void main(){
  vec4 world = modelMatrix * vec4(position,1.);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;
const skyFS = radiance + `
varying vec3 vWorld;
void main(){
  gl_FragColor=vec4(sky(normalize(vWorld-cameraPosition)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// x is height, yz are the analytical slopes. Share the long waves with
// the lily pads so the flowers stay attached even in rougher breezes.
const lake = `
vec3 lakeWave(vec2 p,float t,vec4 air) {
  vec3 kx=vec3(1.93,-2.51,5.1),kz=vec3(3.14,5.41,6.47);
  vec3 a=p.x*kx+p.y*kz+t*vec3(-2.41,-3.79,4.18)-air.w*vec3(.71,-.39,1.08);
  vec3 amp=vec3(.015,.007,.0036)*(.61+.83*air.x);
  vec3 slope=amp*cos(a);
  return vec3(dot(sin(a),amp),dot(kx,slope),dot(kz,slope));
}
`;
const pondVS=lake+`
uniform float time;
uniform vec4 breezeState;
varying vec3 vWorld;
varying vec2 vSlope;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  vec3 wave=lakeWave(p.xz,time,breezeState);
  p.y+=wave.x;
  vWorld=p.xyz;
  vSlope=wave.yz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`;
const pondFS = radiance + reflectionGLSL + `
varying vec3 vWorld;
varying vec2 vSlope;
uniform vec4 shoal[3]; // centre and tangent in the water plane
uniform vec4 rings[3]; // fixed surface contact, age of disturbance, depth

uniform sampler2D koiCover;
uniform vec2 screenStep;
void main(){
  vec2 p = vWorld.xz;
  vec3 eye = normalize(cameraPosition-vWorld);
  vec4 phase = p.x * vec4(2.12,11.4,-9.52,13.41)
             + p.y * vec4(7.3,19.4,30.62,48.2)
             + time * vec4(1.86,3.9,-5.3,6.8) - breezeState.w*vec4(.54,1.4,-1.81,2.46);
  vec4 wave = sin(phase + .67*cos(phase.yzwx));
  vec2 grad = vec2(dot(wave,vec4(.21,.49,-.31,.14)),dot(wave,vec4(.84,.92,.65,.52)));
  float breeze=.51+.91*breezeState.x;
  grad=grad*vec2(.022,.026)*breeze-vSlope;
  vec3 base=vec3(.009,.087,.079);
  float caustic=0.;
  // A fish nosing the surface leaves a travelling packet of capillary
  // waves even after swimming away. Each centre stays fixed in the lake.
  for(int i=0;i<3;i++){
    vec2 d=p-rings[i].xy;
    float age=rings[i].z;
    float r = length(d);
    float front=r-.47*age;
    float rim=smoothstep(.01,.22,age)*(1.-smoothstep(.54,3.85,age))*exp(-front*front*17.);
    grad+=d/max(.02,r)*sin(front*48.)*.17*rim;
    caustic+=rim*(.5+.5*cos(front*48.))*.55;
    vec2 delta=p-shoal[i].xy;
    if(dot(delta,delta)<1.32){
      vec2 axis=shoal[i].zw;
      vec2 side=vec2(-axis.y,axis.x);
      float depth=rings[i].w;
      float aft=-dot(axis,delta);
      float dist=dot(side,delta);
      float line=abs(dist)-.39*aft-.052;
      float envelope=smoothstep(-.16,.17,aft)*(1.-smoothstep(.22,.96,aft))*exp(-line*line*104.-depth*8.);
      grad+=side*sign(dist)*sin(line*58.)*envelope*.16;
    }
  }
  vec3 n=normalize(vec3(grad.x,1.,grad.y));
  vec3 bounce = reflect(-eye, n);
  float fresnel=.131+.796*pow(1.-max(0.,dot(n,eye)),3.4);
  vec4 reflected=projected(vWorld,grad*vec2(.13,.25),-.28);
  vec3 colour=sky(bounce);
  colour=colour*(1.-reflected.a)+reflected.rgb;
  vec2 st=gl_FragCoord.xy*screenStep;
  vec4 cover=texture2D(koiCover,st+.00356*grad);
  base=base*(1.-cover.a)+cover.rgb;
  float film=clamp(fresnel+.087*reflected.a,.0,1.)*(1.-.512*cover.a);
  vec3 water=mix(base,colour,film);
  float span=p.x-3.34;
  float dz=p.y+15.4+.186*span+.021*span*span;
  float occlusion=exp(-.57*dz*dz)*(1.-smoothstep(4.6,5.93,abs(span)));
  water*=1.-occlusion*.44;
  float lightline=dot(grad,vec2(.59,.82));
  float highlight=smoothstep(.128,.169,lightline);
  water+=vec3(.27,.34,.17)*highlight*(1.-occlusion);
  water+=caustic*vec3(.71,.86,.69);
  float glitter=max(dot(sun,bounce),0.);
  water+=(1.-.908*cover.a)*(.63*pow(glitter,231.)+3.4*pow(glitter,1580.))*vec3(1.85,1.33,.64);
  // Recede under the far bank, keeping moving reflected light visible
  // above the rail when sitting close to the companion.
  float bank=length(p)+1.27*sin(p.x*.75)+.56*cos(p.x*2.1);
  water*=1.-.182*smoothstep(14.,21.,bank);
  water=mix(water,sky(-eye),smoothstep(25.3,29.2,bank));
  gl_FragColor=vec4(water,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// The same deformation is applied to visible leaves and their sun shadows.
// The fourth component is stiffness; stem anchors remain stationary.
const gardenWind = `
uniform float gardenTime;
uniform vec4 gardenAir;
vec3 bendStem(vec3 p){
  float phase=1.76*gardenTime-.96*p.x+1.08*p.z+gardenAir.w*.8;
  float push=(.61*sin(phase)+.32*sin(2.27*phase)+.66*gardenAir.z)*gardenAir.x;
  float root=abs(p.x)<1.37?.87:.42;
  float vine=.22*pow(clamp((2.39-p.y)*1.35,0.,1.),1.51);
  float weight=mix(.064*smoothstep(root,root+.44,p.y),vine,smoothstep(1.26,1.67,p.y));
  if(abs(p.x)>3.&&p.z< -4.)weight=.458*pow(clamp((3.42-p.y)*.45,0.,1.),1.66);
  return p+vec3(push,.24*abs(push),.4*sin(phase+.41)*gardenAir.x)*weight;
}
`;
const breeze = lake + gardenWind + `
attribute vec4 flutter;
vec3 wind(vec3 p) {
  if(p.y<0.){
    vec3 wave=lakeWave(p.xz,gardenTime,gardenAir);
    p.y+=wave.x;
    p.xz-=wave.yz*.37;
    return p;
  }
  p=bendStem(p);
  float field = sin(gardenTime*1.55 + flutter.x + 1.15*flutter.z)
              + .45*sin(gardenTime*3.1 + 1.3*flutter.y + 2.8*flutter.x)
              + .16*sin(gardenTime*6.4 + 3.9*flutter.z + 5.3*flutter.y);
  return p + vec3(.084,.032,.039)*field*flutter.w*(.67+gardenAir.y);
}`;
function fluttering(mat, timer,air,stemOnly=false) {
  mat.customProgramCacheKey=()=>stemOnly?"garden-stem":"garden-canopy";
  mat.onBeforeCompile = shader => {
    shader.uniforms.gardenTime = timer;
    shader.uniforms.gardenAir=air;
    shader.vertexShader=(stemOnly?gardenWind:breeze)+'\n'+shader.vertexShader.replace("#include <begin_vertex>",
      stemOnly?"vec3 transformed=bendStem(position);":"vec3 transformed=wind(position);");
  };
  return mat;
}

// The plane of the oiled floor is y=0. Mirror the live lens (including the
// companion), moving the near plane onto the boards so the lower pool and
// anything below the veranda can never leak into the reflection.
function floorMirror(renderer, scene) {
  const reflected = new T.PerspectiveCamera();
  const up = vec(0,1,0), aim = vec(), plane = new T.Plane();
  const clip = new T.Vector4(), q = new T.Vector4(), size = new T.Vector2();
  const target = new T.WebGLRenderTarget(2,2,{
    type:renderer.extensions.has("EXT_color_buffer_float")?T.HalfFloatType:T.UnsignedByteType,
    generateMipmaps:true, minFilter:T.LinearMipmapLinearFilter
  });
  const uniforms = {
    reflectedRoom:{ value:target.texture }, reflectedProject:{ value:new T.Matrix4() },
    reflectedWeight:{ value:0 }
  };
  function update(camera, subject, deck) {
    camera.updateMatrixWorld();
    // Project the back edge of the walkway. Do not submit the extra render
    // pass at conversation distance or when the lower frame excludes it.
    const edge=aim.set(0,0,-1.55).project(camera).y;
    const weight=T.MathUtils.smoothstep(edge,-1.11,-.86);
    if(weight===0){uniforms.reflectedWeight.value=0;return;}
    renderer.getDrawingBufferSize(size);
    const w=Math.min(1152,Math.round(size.x*.5));
    target.setSize(Math.max(2,w),Math.max(2,Math.round(w/camera.aspect)));
    reflected.position.copy(camera.position).reflect(up);
    reflected.up.setFromMatrixColumn(camera.matrixWorld,1).reflect(up);
    reflected.lookAt(camera.getWorldDirection(aim).reflect(up).add(reflected.position));
    reflected.updateMatrixWorld();
    reflected.projectionMatrix.copy(camera.projectionMatrix);
    uniforms.reflectedProject.value.multiplyMatrices(reflected.projectionMatrix, reflected.matrixWorldInverse);
    plane.set(up,0).applyMatrix4(reflected.matrixWorldInverse);
    clip.set(plane.normal.x,plane.normal.y,plane.normal.z,plane.constant);
    const m=reflected.projectionMatrix.elements;
    q.set((Math.sign(clip.x)+m[8])/m[0],(Math.sign(clip.y)+m[9])/m[5],-1,(1+m[10])/m[14]);
    clip.multiplyScalar(2/clip.dot(q));
    m[2]=clip.x; m[6]=clip.y; m[10]=clip.z+1; m[14]=clip.w;
    reflected.projectionMatrixInverse.copy(reflected.projectionMatrix).invert();
    const prev=renderer.getRenderTarget(), clear=renderer.autoClear, shadows=renderer.shadowMap.autoUpdate;
    try {
      deck.visible=false;
      renderer.shadowMap.autoUpdate=false;
      renderer.autoClear=true;
      renderer.setRenderTarget(target);
      renderer.render(scene,reflected);
      if (subject) {
        renderer.autoClear=false;
        renderer.render(subject,reflected);
      }
      uniforms.reflectedWeight.value=weight;
    } finally {
      deck.visible=true;
      renderer.setRenderTarget(prev);
      renderer.autoClear=clear;
      renderer.shadowMap.autoUpdate=shadows;
    }
  }
  return {uniforms,update,dispose:()=>target.dispose()};
}

export function createWorld(scene, renderer) {
  const clock = { value: 0 };
  let seed = 25503;
  const rand = () => (seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296;
  const range = (a,b) => a+(b-a)*rand();
  const loader = new T.TextureLoader(), pending = [];
  function texture(name, color = true) {
    let finish;
    pending.push(new Promise(resolve => { finish=resolve; }));
    const map = loader.load("/assets/morning-"+name+".webp",finish,undefined,finish);
    if (color) map.colorSpace = T.SRGBColorSpace;
    map.wrapS = map.wrapT = T.RepeatWrapping;
    map.anisotropy = Math.min(4,renderer.capabilities.getMaxAnisotropy());
    return map;
  }
  const garden = texture("asagi"), grain = texture("grain", false), diffuse = texture("wood");
  garden.wrapS = garden.wrapT = T.MirroredRepeatWrapping;
  const hills=texture("willow");
  hills.wrapS=hills.wrapT=T.MirroredRepeatWrapping;
  const roughness = texture("roughness",false);
  const sun = vec(.294,.249,-.919).normalize();
  const breezeState={value:new T.Vector4(.43,.5,.8,0)};
  const focusFish=new T.Vector4();
  const shoal=Array.from({length:3},()=>new T.Vector4());
  const rings=Array.from({length:3},()=>new T.Vector4());
  function swim(out,i,t){
    const rate=i===2?.14:.136+i*.024;
    const a=rate*t+.031*Math.sin(t*1.71+i)+(i===2?1.93:i*2.23-1.12);
    const x=i===2?6.21:3.44+.56*i,z=1.28+i*.42;
    const tangentX=x*Math.cos(a),tangentZ=-z*Math.sin(a);
    const length=Math.hypot(tangentX,tangentZ);
    out.set(x*Math.sin(a),(i===2?-13.75:-5.87-i*2.42)+z*Math.cos(a),tangentX/length,tangentZ/length);
  }
  const uniforms = { garden:{ value:garden }, hills:{value:hills}, sun:{ value:sun }, time:clock,breezeState,
    shoal:{value:shoal},rings:{value:rings} };
  function object(g, m, parent = scene) {
    const mesh = new T.Mesh(g,m);
    parent.add(mesh);
    return mesh;
  }
  const skyDome = object(new T.SphereGeometry(85,64,32),new T.ShaderMaterial({
    side:T.BackSide, uniforms, vertexShader:vert, fragmentShader:skyFS, depthWrite:false
  }));
  skyDome.renderOrder = -2;
  const koi=fishPass(renderer,uniforms,lake);
  pending.push(koi.ready);
  Object.assign(uniforms,koi.textures);
  const bridge=pondBridge(scene,renderer,clock,breezeState);
  Object.assign(uniforms,bridge.uniforms);
  const pool=new T.PlaneGeometry(2,2,220,164);
  const vertices=pool.attributes.position;
  for(let i=0;i<vertices.count;i++){
    const u=vertices.getX(i),v=.5+.5*vertices.getY(i);
    const z=-.984-11.2*v-19*v**4;
    vertices.setXYZ(i,u*(4.-1.23*z+21*u**6),-.28,z);
  }
  object(pool,new T.ShaderMaterial({uniforms,vertexShader:pondVS,fragmentShader:pondFS}));

  const hemisphere = new T.HemisphereLight(0xe0f0ff,0xb6ad97,1.71);
  const light = new T.DirectionalLight(0xffde9d,3.86);
  light.position.copy(sun).multiplyScalar(8);
  light.castShadow = true;
  const shadowRes=renderer.capabilities.maxTextureSize<8192?1024:2048;
  light.shadow.mapSize.set(shadowRes,shadowRes);
  Object.assign(light.shadow.camera,{ near: .5, far: 18, top: 3.4, bottom: -2.1, left:-4.5, right:4.5 });
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.bias = -.00015;
  light.shadow.normalBias = .0034;
  light.shadow.radius = 2;
  const bounce = new T.DirectionalLight(0xffefcb,1.24);
  bounce.position.set(-2,1.53,1.09);
  scene.add(hemisphere,light,bounce);
  const wood = new T.MeshStandardMaterial({map:diffuse,normalMap:grain,normalScale:new T.Vector2(.53,.53),
    color:new T.Color(2.84,2.52,2.9),roughnessMap:roughness,roughness:.53,vertexColors:true});
  const mirror=floorMirror(renderer,scene), deck=wood.clone();
  deck.defines={...deck.defines, DECK_PANEL:1};
  deck.onBeforeCompile=wood.onBeforeCompile = shader=>{
    Object.assign(shader.uniforms,uniforms,mirror.uniforms);
    shader.fragmentShader=radiance+`
      #ifdef DECK_PANEL
        uniform sampler2D reflectedRoom;
        uniform mat4 reflectedProject;
        uniform float reflectedWeight;
        float penumbra(vec2 p){
          vec2 cell=floor(p);
          vec2 s=smoothstep(0.,1.,fract(p));
          vec4 q=dot(cell,vec2(1.,91.))+vec4(0.,1.,91.,92.);
          vec4 seed=fract(sin(q)*6175.23);
          return mix(mix(seed.x,seed.y,s.x),mix(seed.z,seed.w,s.x),s.y);
        }
      #endif
    `+shader.fragmentShader
      .replace("#include <roughnessmap_fragment>",`
        #include <roughnessmap_fragment>
        roughnessFactor=.37 + roughnessFactor*.87;
      `)
      .replace("#include <opaque_fragment>",`
        vec3 dir=normalize(vViewPosition);
        vec3 n=inverseTransformDirection(normal,viewMatrix);
        vec3 reflection=inverseTransformDirection(reflect(-dir,normal),viewMatrix);
        vec3 p=cameraPosition-vViewPosition*mat3(viewMatrix);
        float fresnel=pow(1.-abs(dot(dir,normal)),4.);
        float soft=clamp(1.-roughnessFactor,0.,1.);
        float ground=1.-smoothstep(.003,.01,p.y);
        vec3 tint=sky(reflection);
        #ifdef DECK_PANEL
          vec4 clip=reflectedProject*vec4(p,1.);
          vec2 coords=.5+.5*clip.xy/max(clip.w,.001);
          vec3 sheen=textureLod(reflectedRoom,coords+n.xz*.014,1.6+2.2*roughnessFactor).rgb;
          tint=mix(tint*.43,sheen,reflectedWeight);
          // A soft second layer of canopy shadow behind the sharper shadows
          // of the nearby rail. Project and sway it in the same light space
          // as the dappled illumination moving over the visitor's shoulders.
          vec2 air=p.xy+.5*p.z*vec2(.83,1.);
          air+=vec2(.029,.011)*sin(time*1.55+1.15*p.z+p.x)
            +vec2(.008,.006)*sin(time*3.1+1.3*p.y+2.8*p.x);
          air=mat2(.74,.67,-.67,.74)*air;
          float dapple=penumbra(air*4.)*.5+penumbra(air*8.)*.3+penumbra(air*16.)*.2;
          float cover=smoothstep(.28,.7,dapple);
          float direct=smoothstep(.04,.4,outgoingLight.r);
          outgoingLight*=mix(vec3(1.),vec3(.49,.56,.64),direct*cover);
        #endif
        float shade=1.-.19*ground*exp(-4.*abs(p.z+1.39));
        outgoingLight=outgoingLight*shade + min(tint,vec3(1.25))
           *soft*(.026+.17*fresnel)*(.75+.25*max(0.,n.y));
        #include <opaque_fragment>
      `);
  };
  const copper = new T.MeshStandardMaterial({color:0xbf8b57,metalness:.49,roughness:.33});
  copper.onBeforeCompile = shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader=radiance+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec3 dir=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
      outgoingLight += sky(dir)*vec3(.46,.27,.112);
      #include <opaque_fragment>
    `);
  };
  const twig = new T.MeshLambertMaterial({color:0x695139});
  const stem = new T.MeshLambertMaterial({color:0x63702f});
  const pot = new T.MeshStandardMaterial({color:0xf2e6d2,roughness:.29});
  const jade = new T.MeshStandardMaterial({color:0x5c918d,roughness:.26});
  // The glaze reflects the garden at grazing angles. Iron specks and
  // throwing lines break up the sheen of the wheel-thrown porcelain.
  for(const mat of [pot,jade]){
    mat.defines={...mat.defines,[mat===pot?"COBALT":"CELADON"]:1};
    mat.onBeforeCompile = shader=>{
      shader.uniforms.garden=uniforms.garden;
      shader.uniforms.hills=uniforms.hills;
      shader.uniforms.sun=uniforms.sun;
      shader.uniforms.time=clock;
      shader.uniforms.breezeState=breezeState;
      shader.vertexShader = "varying vec2 vase;\n" + shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n vase=uv;");
      shader.fragmentShader = radiance + "varying vec2 vase;\n" + shader.fragmentShader.replace("#include <opaque_fragment>", `
        vec2 cell=fract(vase*vec2(161.,79.))-.5;
        float iron=fract(sin(dot(floor(vase*vec2(161.,79.)),vec2(31.11,82.97)))*9221.);
        vec3 reflection=reflect(-normalize(vViewPosition),normal);
        reflection=inverseTransformDirection(reflection,viewMatrix);
        float lines=.956+.035*sin(550.*vase.y+.54*cos(18.8*vase.x));
        float specks=1.-.6*step(.97,iron)*exp(-dot(cell,cell)*16.);
        float shine=.029+.35*pow(1.-max(dot(normal,normalize(vViewPosition)),0.),3.);
        float darken=(.42+.58*smoothstep(.025,.23,vase.y))*(1.-.55*smoothstep(.71,.96,vase.y));
        // A repeating underglaze design. The arch stamp follows the wheel,
        // expanding a little around the belly and contracting at the lip.
        vec2 lathe=vase+vec2(.0018,.003)*sin(vase.yx*vec2(26.,79.));
        #ifdef COBALT
          vec2 st=lathe*vec2(22.,8.);
          float cobalt=0.;
          for(int k=0;k<2;k++){
            vec2 w=fract(st+.5*float(k))-.5;
            float r=length(w);
            float arch=1.-smoothstep(.37,.408,r);
            float lines=1.-smoothstep(.17,.39,abs(fract(r*9.)-.5));
            cobalt=max(cobalt,arch*lines);
          }
          float band=smoothstep(.12,.14,vase.y)*(1.-smoothstep(.46,.5,vase.y));
          float rims=1.-smoothstep(.005,.016,min(min(abs(vase.y-.09),abs(vase.y-.516)),abs(vase.y-.973)));
          float dotline=1.-smoothstep(.093,.157,length(vec2(fract(vase.x*52.)-.5,13.*(vase.y-.563))));
          vec3 dye=mix(vec3(.017,.076,.161),vec3(.028,.181,.235),sin(71.*vase.x)*.5+.5);
          outgoingLight*=mix(vec3(1.),dye,max(max(dotline,rims),band*(.13+.87*cobalt)));
        #else
          float lip=1.-smoothstep(.86,.955,vase.y);
          float flutes=sin(175.929*vase.x);
          outgoingLight*=1.-lip*.26*(.5+.5*flutes);
          outgoingLight*=mix(vec3(1.64,1.28,1.14),vec3(1.),lip);
        #endif
        outgoingLight *= lines * specks * darken;
        outgoingLight += sky(reflection) * shine * darken;
        #include <opaque_fragment>
      `);
    };
  }
  const batches = new Map();
  function batch(g,m){
    if (!batches.has(m)) batches.set(m,[]);
    // All generated surfaces carry an index. Keep shared edge vertices when
    // merging, including their UV and smoothing boundaries.
    batches.get(m).push(g);
  }

  // Round over the long edges of each oiled cedar board; on narrow stock
  // the bevel still picks up a sliver of sunlight as the camera moves.
  function timber(w,h,d,x,y,z, shade=1) {
    const g = new T.BoxGeometry(w,h,d,3,3,3);
    const {position:p,normal:n,uv} = g.attributes;
    const sizes = [w,h,d];
    const axis = sizes.indexOf(Math.max(...sizes));
    const r = Math.min(.006, Math.min(...sizes)*.12);
    const col=[], base=rand(), row=rand();
    const c = shade * range(.91,1.10);
    for(let i=0;i<p.count;i++){
      const a=[p.getX(i),p.getY(i),p.getZ(i)];
      const normal=a.map((v,j)=>Math.abs(v)>sizes[j]*.4?Math.sign(v):0);
      const f=r/Math.hypot(...normal);
      for(let j=0;j<3;j++) a[j]=Math.sign(a[j])*(sizes[j]/2-r)+normal[j]*f;
      uv.setXY(i,base+a[axis]*.57,row+(a[(axis+1)%3]+a[(axis+2)%3])*.84);
      p.setXYZ(i,...a);
      n.setXYZ(i,...normal.map(v=>v*f/r));
      const edge=normal.filter(x=>x!==0).length>1;
      const wear=edge?1.18:1;
      col.push(c*wear,c*wear,c*wear);
    }
    g.setAttribute("color",new T.Float32BufferAttribute(col,3));
    batch(g.translate(x,y,z),y<0?deck:wood);
  }
  for(let i=0;i<37;i++) timber(32,.053,.153,0,-.0265,-1.477+i*.157,1.23);
  for(let i=-4;i<=4;i++){
    const x=i*1.48;
    timber(.115,.98,.115,x,.49,-1.45);
    timber(.143,.13,.143,x,.078,-1.45);
    timber(.141,.071,.141,x,.896,-1.45);
    for(let j=1;j<7;j++) timber(.036,.765,.034,x+j*1.48/7,.524,-1.45);
  }
  timber(32,.069,.117,0,.944,-1.45);
  timber(32,.036,.07,0,.868,-1.45,.72);
  timber(32,.083,.078,0,.146,-1.45);
  for(const x of [-3.7,-.774,2.42,5.25]) {
    timber(.133,3.4,.138,x,1.7,-1.47);
    for(const y of [.15,.97,2.44]) timber(.16,.044,.16,x,y,-1.47,.58);
    for(const y of [.07,1.08,1.74,2.37]) batch(new T.SphereGeometry(.014,12,8).scale(1,1,.4).translate(x,y,-1.4), copper);
  }
  timber(32,.211,.177,0,2.57,-1.49);
  timber(32,.085,.25,0,2.69,-1.49);
  function tube(points, radius, mat, n=10){
    const curve = new T.CatmullRomCurve3(points);
    batch(new T.TubeGeometry(curve,n,radius,6,false),mat);
    return curve;
  }


  // Leaf blades, petals and midribs share an indexed surface. Slightly
  // cupped cross-sections catch specular highlights in different directions.
  const pos=[], colors=[], flutter=[], index=[], uv=[];
  function blade(origin,delta,across,color,sag,weight=0,petal=false) {
    const slices=petal?5:8;
    let base=pos.length/3;
    const side=across.clone().cross(delta).normalize();
    const close=!petal&&Math.abs(origin.z)<1.8&&Math.abs(origin.x)<3;
    const half=close?2:1, stride=2*half+1;
    for(let j=0;j<=slices;j++){
      const u=j/slices;
      const width=petal?Math.pow(Math.sin(Math.PI*u*.928),.59)
        :Math.pow(Math.sin(Math.PI*(u*.986+.007)),.86)*(1.08-.28*u);
      const center=origin.clone().addScaledVector(delta,u);
      center.y+=sag*u*(1-u);
      for(let col=-half;col<=half;col++){
        const k=col/half;
        const fold=k*k*.42+.21*k*Math.sin(u*6.1+origin.x*9.45);
        const p=center.clone().addScaledVector(across,width*k*(1+.078*Math.sin(12*u+2*origin.x)))
          .addScaledVector(side,width*across.length()*fold);
        pos.push(...p.toArray());
        uv.push(k,u+(petal?2:0));
        const value=(1.06-.16*k*k)*(.29+.75*u);
        colors.push(value*color.r,value*color.g,value*color.b);
        flutter.push(origin.x,origin.y,origin.z,weight*u);
        if(j&&col>-half){
          const i=base+j*stride+col+half;
          index.push(i-stride-1,i-1,i,i-stride-1,i,i-stride);
        }
      }
    }
  }
  function leaf(origin,angle,length,weakness=1,shade=1) {
    const direction=vec(Math.cos(angle),range(-.85,.73),Math.sin(angle)).normalize();
    const normal=vec(-Math.sin(angle),range(-.68,.82),Math.cos(angle)).normalize();
    const color = new T.Color().setHSL(range(.216,.331),range(.47,.78),range(.11,.289));
    color.multiplyScalar(shade);
    blade(origin,direction.multiplyScalar(length),normal.multiplyScalar(length*range(.12,.28)),
      color,length*range(.3,.86),weakness*.3);
  }
  function cluster(o,n,r,shade=1) {
    for(let j=0;j<n;j++){
      const a=rand()*TAU;
      const mid=o.clone().add(vec(Math.cos(a)*r*.5,range(-.3,.33)*r,Math.sin(a)*r*.5));
      const end=o.clone().add(vec(Math.cos(a)*r,range(-.67,.59)*r,Math.sin(a)*r));
      const branch=tube([o,mid,end],.0024,twig,4);
      for(let k=0;k<8;k++){
        leaf(branch.getPoint(.1+.12*k),a+(k%2?-1:1)*range(.6,1.69),range(.088,.165),.69,shade);
      }
    }
  }
  function tree(x,z,height) {
    const roots=vec(x,-.64,z);
    const bent=vec(x+range(-.64,.66),height*.56,z-.27);
    const high=vec(x+.38,height,z-.48);
    tube([roots,bent,high],.084,twig);
    for(let i=0;i<8;i++) {
      const a=rand()*TAU;
      const end=high.clone().add(vec(Math.cos(a)*range(1.4,2.9),range(-1.39,.78),Math.sin(a)*1.62));
      const fork=bent.clone().lerp(high,i*.091);
      const split=fork.clone().lerp(end,.49).add(vec(range(-.49,.32),.27,range(-.29,.54)));
      tube([fork,split,end],.032,twig,6);
      cluster(end,8,.55,range(.58,.94));
    }
  }
  tree(-13.9,-7.1,5.7);
  tree(14.8,-5.9,6.3);
  const branch=tube([vec(4.8,2.58,-1.52),vec(2.42,2.5,-2.63),vec(.6,2.46,-2.4),vec(-3.7,2.41,-1.46)],.018,twig,24);
  for(let i=0;i<21;i++){
    const knot=branch.getPoint(.197+i*.039);
    const end=knot.clone().add(vec(range(-.62,.16),range(-.4,.23),range(.03,.65)));
    tube([knot,knot.clone().lerp(end,.51).add(vec(-.13,.034,-.05)),end],.006,twig,5);
    cluster(end,range(6,14),range(.22,.53),range(.75,1.19));
  }

  // Potted marguerites along the railing and trailing greenery at the post.
  function lathe(x,y,z,r,h,glaze) {
    const profile=glaze===pot
      ? [[0,0],[.52,0],[.57,.013],[.57,.052],[.585,.068],[.668,.094],[.742,.142],[.815,.217],
        [.88,.307],[.925,.416],[.953,.53],[.96,.59],[.944,.674],[.90,.76],[.82,.85],
        [.76,.90],[.755,.951],[.785,.966],[.79,.99],[.77,1],[.721,.997],[.70,.973],[.7,.88],[0,.87]]
      : [[0,0],[.64,0],[.67,.017],[.67,.076],[.691,.089],[.737,.108],[.79,.16],[.87,.3],
        [.949,.57],[.977,.83],[.98,.901],[1,.93],[1.011,.975],[1.,1],[.945,.998],[.92,.974],[.914,.87],[0,.87]];
    const geo=new T.LatheGeometry(profile.map(([u,v])=>new T.Vector2(r*u,h*v)),glaze===pot?72:112);
    const {position:P,uv:UV}=geo.attributes;
    for(let i=0;i<P.count;i++){
      const y=profile[i%profile.length][1], u=UV.getX(i);
      UV.setY(i,y);
      const ripple=glaze===jade ? .011*Math.sin(28*TAU*u)*Math.sin(Math.PI*y) : 0;
      const scale=1+ripple+.004*Math.sin(3*TAU*u+y*1.784);
      P.setXYZ(i,P.getX(i)*scale,P.getY(i),P.getZ(i)*scale);
    }
    geo.computeVertexNormals();
    batch(geo.translate(x,y,z),glaze);
    const fill=(glaze===pot ? .692 : .903)*r;
    batch(new T.CylinderGeometry(fill,fill,.008,45).translate(x,y+h*.889,z),twig);
    for(const [level,diam] of (glaze===pot?[[.06,.58],[.965,.787]]:[[.082,.686],[.935,1.01]]))
      batch(new T.TorusGeometry(diam*r,.0016,6,64).rotateX(Math.PI/2).translate(x,y+h*level,z),copper);
  }
  function flower(start,top,size){
    const curve=tube([start,start.clone().lerp(top,.46).add(vec(.019,.03,0)),top],.002,stem);
    for(let k=0;k<6;k++)leaf(curve.getPoint(.17+k*.122),k*2.4,.079*range(.67,1.2),.5);
    const axis=vec(range(-1,1),range(.25,1.32),range(-.2,1)).normalize();
    const v1=axis.clone().cross(vec(.2,0,1)).normalize();
    const v2=v1.clone().cross(axis).normalize();
    const petal=rand()>.21?new T.Color(0xfff9e9):new T.Color(0xffcb6f);
    for(let n=0;n<20;n++) {
      const a=n*TAU/20;
      const dir=v1.clone().multiplyScalar(Math.cos(a)).addScaledVector(v2,Math.sin(a));
      const span=v1.clone().multiplyScalar(-Math.sin(a)).addScaledVector(v2,Math.cos(a));
      blade(top,dir.multiplyScalar(size*range(.79,1.17)).addScaledVector(axis,range(-.2,.29)*size),
        span.multiplyScalar(size*.161),petal,size*.49,0,true);
    }
    batch(new T.SphereGeometry(size*.246,12,8).translate(top.x,top.y,top.z),pollen);
  }
  const pollen = new T.MeshLambertMaterial({color:0xe9aa32});
  const planters = [
    [-.555,.744,-1.21,.137,.21,23],[.655,.695,-1.22,.123,.17,14],
    [-2.55,0,-.92,.277,.495,32],[2.48,0,-.61,.312,.58,32]];
  for(const [x,y,z,r,h,count] of planters){
    if(y>0){
      timber(.468,.039,.369,x,y-.0195,z);
      timber(.432,.015,.334,x,y-.046,z,.78);
      for(const w of [-.13,.13]){
        const k=x+w;
        tube([vec(k,y-.046,z+.138),vec(k,y-.11,z-.029),vec(k,y-.241,z-.15)],.012,copper,15);
        tube([vec(k,y-.046,z+.076),vec(k,y-.12,z+.059),vec(k,y-.13,z-.09)],.0054,copper,10);
        timber(.037,.259,.051,k,y-.176,z-.152);
      }
      timber(.427,.083,.056,x,y-.272,z-.166);
    }
    lathe(x,y,z,r,h,x<0?pot:jade);
    for(let i=0;i<60;i++){
      const a=i*2.4;
      leaf(vec(x+Math.cos(a)*r*.44,y+.954*h,z+Math.sin(a)*r*.44),a,r*range(.47,1.13),.59,.79);
    }
    for(let j=0;j<count;j++){
      const a=j*2.4;
      const center=vec(x+Math.cos(a)*r*.4,y+.93*h,z+Math.sin(a)*r*.4);
      const top=center.clone().add(vec(Math.cos(a)*range(.02,r),h*range(.47,1.85),Math.sin(a)*range(.02,r)));
      flower(center,top,range(.021,.045));
    }
  }
  for(const x of [-3.1,-2.06,-.774,2.42,3.68]) {
    const cord=tube([vec(x,2.48,-1.49),vec(x-.14,1.93,-1.25),vec(x+.028,1.47,-1.209)],.006,stem,10);
    for(let k=0;k<40;k++)leaf(cord.getPoint(k*.025),k*2.4,range(.068,.194),.88,.88);
  }
  // Small groups of floating water-lilies at different distances beyond
  // the boardwalk provide a near reference for the reflected horizon.
  for(let i=0;i<12;i++){
    const x=range(-6,6),z=range(-7,-2.95);
    for(let j=0;j<13;j++){
      const a=rand()*TAU, r=range(.1,.97);
      const p=vec(x+r*Math.cos(a),-.275+.002*j,z+r*Math.sin(a));
      const size=range(.136,.245);
      const color=new T.Color().setHSL(range(.218,.308),range(.47,.78),range(.075,.161));
      const steps=24;
      const base=pos.length/3;
      pos.push(p.x,p.y+.011,p.z);
      colors.push(color.r*.34,color.g*.34,color.b*.34);
      flutter.push(0,0,0,0);
      uv.push(0,4);
      for(let m=0;m<=steps;m++) {
        const theta=a+(TAU-.28)*m/steps;
        const radius=size*(.97+.04*Math.sin(7*theta));
        const d=.006+.007*Math.sin(5*theta)+.005*Math.sin(17*theta);
        pos.push(p.x+Math.cos(theta)*radius,p.y+d,p.z+Math.sin(theta)*radius);
        const h=.63+.21*Math.sin(4*theta);
        colors.push(color.r*h,color.g*h,color.b*h);
        flutter.push(0,0,0,0);
        uv.push(theta,5.);
        if(m)index.push(base,base+m+1,base+m);
      }
      if(j!==0)continue;
      for(let m=0;m<25;m++){
        const theta=m*2.4, h=m/25;
        const len=size*(.55-.31*h);
        blade(p.clone().add(vec(0,.054,0)),vec(Math.cos(theta)*len,.035+.088*h,Math.sin(theta)*len),
          vec(Math.sin(theta)*.032,.004,-Math.cos(theta)*.032),new T.Color(m%3?0xffbebd:0xffe3d5),-.052,0,true);
      }
    }
  }
  // Wisteria racemes spill from the pergola, with older open florets toward
  // the top and smaller closed buds protecting the end of each stem.
  for(const [x,y,z,spread] of [[-.986,2.33,-1.82,.64],[1.16,2.209,-1.75,.62],
      [2.26,2.297,-1.84,.46],[-2.245,2.32,-1.675,.49]]){
    const spur=vec(x,y,z);
    tube([vec(x-.24,2.47,-1.51),spur,vec(x+.38,y-.06,z-.19)],.014,twig,8);
    for(let n=0;n<12;n++){
      const t=n/12, extent=spread*range(.48,1.08);
      const top=vec(x+range(-.35,.38),y+range(-.07,.12),z+range(-.226,.213));
      tube([spur,top.clone().lerp(spur,.59).add(vec(0,.06,.05)),top],.0034,twig,5);
      const foot=top.clone().add(vec(.05*Math.cos(n*2.3),-extent,.032*Math.sin(n)));
      const stalk=tube([top,top.clone().lerp(foot,.59).add(vec(-.032,0,.009)),foot],.0022,stem,10);
      for(let k=0;k<7;k++) leaf(top,k*2.38,.106,.57,.69);
      const hue=t<.19?0xfff4eb:t<.6?0xb2a1df:0x947ac7;
      for(let j=0;j<37;j++){
        const s=j/37, theta=2.4*j+n;
        const origin=stalk.getPoint(s);
        const size=(.048-.033*s)*range(.82,1.14);
        const spread=vec(-Math.sin(theta),0,Math.cos(theta));
        const dir=vec(Math.cos(theta),-.44-.9*s,Math.sin(theta)).multiplyScalar(size);
        const color=new T.Color(hue).multiplyScalar(range(.74,1.12));
        blade(origin,dir,spread.clone().multiplyScalar(size*.61),color,size*.97,.072,true);
        blade(origin,dir.multiplyScalar(.64).add(vec(0,-.019,0)),spread.multiplyScalar(size*.45),
          color.multiplyScalar(.73),.015,.044,true);
      }
    }
  }
  // The gallery continues around the pond, beyond both ends of the close shot.
  for(let i=-11;i<=10;i++){
    if (i>=-4 && i<=4) continue;
    const x=i*1.48;
    timber(.115,.98,.115,x,.49,-1.45);
    if(i%2===0) timber(.133,3.4,.138,x,1.7,-1.47);
    for(let j=1;j<7;j++) timber(.036,.765,.034,x+j*1.48/7,.524,-1.45);
  }
  for(let i=-7;i<=7;i++) timber(.085,.138,4.6,2.18*i,2.734,.714);
  // Cap mouldings, bronze stringing and fretwork. Narrow chamfers catch
  // glints of reflected sunlight without turning the rail into a bright bar.
  timber(32,.022,.145,0,.987,-1.45,1.39);
  timber(32,.014,.13,0,.889,-1.45,.73);
  timber(32,.019,.104,0,.193,-1.45,1.12);
  for(const y of [.97,.925,.146]) batch(new T.BoxGeometry(32,.0021,.0022).translate(0,y,y<.2?-1.4105:-1.391),copper);
  for(let i=-4;i<=4;i++){
    const x=i*1.48;
    for(const y of [.764,.263]) timber(1.438,.021,.044,x+.74,y,-1.45);
    for(let j=0;j<7;j++){
      const k=x+1.48*(j+.5)/7;
      if(j%3!==1){
        timber(.014,.094,.021,k-.045,.814,-1.45,.73);
        timber(.014,.094,.021,k+.045,.814,-1.45,.73);
        timber(.091,.011,.024,k,.812,-1.45,.79);
      }else{
        batch(new T.TorusGeometry(.033,.0047,6,32).translate(k,.806,-1.45),copper);
        for (const d of [-1,1]) timber(.067,.013,.025,k+d*.065,.806,-1.45,.95);
      }
    }
    for (const y of [.119,.862,.917]) batch(new T.BoxGeometry(.15,.006,.149).translate(x,y,-1.45),copper);
  }
  for(const x of [-3.7,-.774,2.42,5.25]) {
    for(const side of [-1,1]) timber(.011,2.55,.01,x+side*.048,1.289,-1.397,1.5);
    for(const y of [.07,1.08,1.74,2.37]){
      batch(new T.CylinderGeometry(.026,.026,.003,8).rotateX(Math.PI/2).translate(x,y,-1.398),copper);
      batch(new T.TorusGeometry(.019,.0015,5,12).translate(x,y,-1.396),copper);
    }
    for(const y of [.166,.939,.975]) batch(new T.BoxGeometry(.164,.006,.162).translate(x,y,-1.47),copper);
  }
  // Willow boughs dip down along the sides of the gallery. Stems and blades
  // are evaluated in the same field, so the tips lag the uppermost leaves.
  function willow(sign,x,z,y) {
    const root=vec(sign*x,-.44,z), arch=vec(sign*(x-.8),y-.16,z+.21);
    tube([root, vec(sign*(x+.14),1.808,z-.48), arch],.092,twig);
    for(let i=0;i<6;i++){
      const a=i*1.601+.283, reach=1.27+1.1*rand();
      const knot=arch.clone().add(vec(-sign*reach,range(.101,.903),.42+1.487*Math.sin(a)));
      const bow=tube([arch,arch.clone().lerp(knot,.45).add(vec(.12,.32,.04)), knot],.026,twig,9);
      for(let j=0;j<8;j++){
        const begin=bow.getPoint(.101+.877*j/7);
        const depth=range(.58,1.944);
        const end=begin.clone().add(vec(.16*Math.sin(a+6*j)-.36*sign,-depth,range(-.24,.249)));
        const vine=tube([begin,begin.clone().lerp(end,.33).add(vec(-.063*sign,-.007,.22)),end],.0046,stem);
        const count=Math.ceil(depth*15.);
        for(let k=0;k<count;k++){
          const u=.066+.92*k/count, wave=1.35*k+a;
          const tip=vec(.085*Math.cos(wave),-.173,.083*Math.sin(wave)).multiplyScalar((1.-.18*u)*range(.78,1.18));
          const normal=vec(-Math.sin(wave),.28,Math.cos(wave)).multiplyScalar(.014+rand()*.018);
          const tone=new T.Color().setHSL(.214+.096*rand(),.51+.242*rand(),.122+.096*rand());
          blade(vine.getPoint(u),tip,normal,tone,.054,.62*u);
        }
      }
    }
  }
  willow(1,7.793,-6.68,3.297);
  willow(-1,7.379,-6.4,3.523);
  const foliage = new T.BufferGeometry();
  foliage.setAttribute("position",new T.Float32BufferAttribute(pos,3));
  foliage.setAttribute("color",new T.Float32BufferAttribute(colors,3));
  foliage.setAttribute("flutter",new T.Float32BufferAttribute(flutter,4));
  foliage.setAttribute("uv",new T.Float32BufferAttribute(uv,2));
  foliage.setIndex(index);
  foliage.computeVertexNormals();
  const canopyMat = new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide});
  fluttering(canopyMat,clock,breezeState);
  const compile = canopyMat.onBeforeCompile;
  canopyMat.onBeforeCompile = shader=>{
    compile(shader);
    // Thin leaves transmit direct morning light even when viewed from below.
    shader.vertexShader = "varying vec2 vBlade;\n" + shader.vertexShader.replace("#include <uv_vertex>", "#include <uv_vertex>\n vBlade=uv;");
    shader.fragmentShader="varying vec2 vBlade;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      float u=abs(vBlade.x);
      float v=mod(vBlade.y,2.);
      float mid=exp(-u*37.);
      float vein=pow(.5+.5*sin(39.*v-10.*u+u*u*3.),12.);
      float chlorophyll=.71+.35*v-.12*u+.13*vein+.45*mid;
      vec3 sunlight=normalize(vec3(.294,.249,-.919));
      vec3 n=inverseTransformDirection(normal,viewMatrix);
      vec3 viewDir=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
      float lightThrough=clamp(.18-.74*dot(n,sunlight),0.,1.);
      float glint=max(0.,dot(n,normalize(sunlight+viewDir)));
      outgoingLight += diffuseColor.rgb * vec3(.87,.84,.39) * lightThrough;
      if (vBlade.y>=4.) outgoingLight *= .81+.09*cos(vBlade.x*31.);
      else if(vBlade.y<1.1) {
        float fine=pow(.5+.5*sin(v*131.+9.*sin(v*25.-u*7.3)-21.*u),5.);
        float pores=fract(71.4821*fract(dot(floor(vBlade*vec2(48.,113.)),vec2(.06711,.00584))));
        pores=mix(pores,.5,smoothstep(.006,.027,fwidth(v)));
        outgoingLight *= chlorophyll*(.97+.045*fine+.066*pores);
        outgoingLight += vec3(.087,.081,.059)*pow(glint,18.);
        outgoingLight += vec3(.067,.073,.032)*smoothstep(.85,.997,u)*lightThrough;
      } else {
        outgoingLight *= (1.19-.24*v+.043*sin(u*28.));
        outgoingLight += (.15+.34*lightThrough)*vec3(.39,.30,.37)*v;
      }
      outgoingLight+=vec3(1.,.91,.63)*.036*pow(max(n.y+.2*n.z,0.),5.);
      #include <opaque_fragment>
    `);
  };
  const canopy=object(foliage,canopyMat);
  canopy.customDepthMaterial=fluttering(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,side:T.DoubleSide}),clock,breezeState);
  canopy.castShadow=canopy.receiveShadow=true;
  const stemDepth=fluttering(new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking}),clock,breezeState,true);
  for(const [material,parts] of batches){
    const geo=mergeGeometries(parts);
    const mesh=object(geo,material);
    if(material===stem||material===pollen||material===twig){
      fluttering(material,clock,breezeState,true);
      mesh.customDepthMaterial=stemDepth;
    }
    mesh.castShadow=mesh.receiveShadow=true;
  }


  // Drop build-time arrays and the unbatched mesh fragments. The live
  // meshes keep only their compact, merged typed buffers.
  batches.clear();
  pos.length = colors.length = flutter.length = index.length = uv.length = 0;

  // Low mist catches light in gaps of the canopy. Project the light
  // direction onto two depths so that shafts separate on an orbit.
  const scattering = new T.ShaderMaterial({
    transparent:true, depthWrite:false, blending:T.AdditiveBlending,
    side:T.DoubleSide, uniforms, vertexShader:vert,
    fragmentShader:`
      varying vec3 vWorld;
      uniform float time;
      uniform vec3 sun;
      uniform vec4 breezeState;
      void main(){
        vec2 ray=vWorld.xy-vWorld.z*sun.xy/sun.z;
        float offset=ray.x-ray.y*sun.x/sun.y;
        float glow=0.;
        float wind=sin(time*.89+ray.x*.55+breezeState.w)*(.03+.071*breezeState.x);
        for(int i=0;i<6;i++){
          float seed=float(i)*8.61;
          float width=.015+.076*fract(9.35*sin(seed+.9))+.067*max(0.,1.7-vWorld.y);
          float d=(offset+.56+.63*cos(seed)-wind*sin(seed-.39))/width;
          glow+=exp(-d*d)*(.63+.37*cos(time*.92+seed));
        }
        float haze=smoothstep(.15,1.84,vWorld.y) * (1.-smoothstep(1.82,2.37,vWorld.y));
        gl_FragColor=vec4(.95,.82,.47,.029*glow*haze);
      }`
  });
  const air=new T.PlaneGeometry(6.8,2.8);
  object(air,scattering).position.set(0,1.32,-1.68);
  object(air,scattering).position.set(0,1.32,-2.34);
  // Indirect occlusion is strongest at the feet of the planters.
  const contact = new T.ShaderMaterial({
    transparent:true, depthWrite:false,
    vertexShader:`varying vec2 st;
      void main(){ st=uv*2.-1.; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader:`varying vec2 st;
      void main(){ gl_FragColor=vec4(.018,.011,.003,.88*smoothstep(0.,.95,1.-dot(st,st))); }`,
  });
  for(const [x,y,z,r] of planters){
    const width=y>0 ? Math.min(r*2.35,.372) : r*3.35;
    const ring=new T.PlaneGeometry(width,width).rotateX(-Math.PI/2);
    object(ring,contact).position.set(x,y+.001,z);
  }
  // A little blown-glass bell with a free-hanging paper sail.
  const chime = new T.Group();
  chime.position.set(.58,1.602,-1.22);
  scene.add(chime);
  const cordMat=new T.MeshLambertMaterial({color:0x8b4936});
  object(new T.CylinderGeometry(.00135,.00135,.86,8),cordMat).position.set(.58,2.106,-1.22);
  const glass = new T.ShaderMaterial({
    uniforms, vertexShader:vert.replace("varying vec3","varying vec3 shell, surface; varying vec3")
                    .replace("vWorld =","shell=position/.072; surface=mat3(modelMatrix)*normal; vWorld ="),
    side:T.FrontSide, depthWrite:false, transparent:true,
    fragmentShader:radiance+`
      varying vec3 vWorld, shell, surface;
      float stamp(vec2 p,vec2 size){
        float r=length(p/size);
        float aa=clamp(fwidth(r),.032,1.);
        return 1.-smoothstep(1.-.5*aa,1.+.5*aa,r);
      }
      void main(){
        vec3 n=normalize(surface);
        vec3 dir=normalize(cameraPosition-vWorld);
        // Thin blown glass has two interfaces, with a slight lap and small
        // radial irregularities left by the blowpipe. Reflect both surfaces.
        n=normalize(n+.009*sin(shell.yzx*23.+shell.zzx*8.));
        n=faceforward(n,-dir,n);
        float incidence=abs(dot(n,dir));
        float fresnel=.046+.954*pow(1.-incidence,3.6);
        vec3 bounce=reflect(-dir,n);
        vec3 through=refract(-dir,n,.674);
        vec3 bent=normalize(mix(-dir,through,.18+.61*fresnel));
        vec3 col=sky(bent)*vec3(.76,.93,.96);
        col=mix(col,sky(bounce)*vec3(1.08,1.42,1.53),fresnel);
        float solar=max(0.,dot(bounce,sun));
        col+=vec3(1.,.92,.72)*(pow(solar,46.)*.68+pow(solar,691.)*7.);
        float alpha=.094+fresnel*.84+.21*pow(solar,44.);
        // Cobalt scallops baked around the waist of the glass.
        vec2 polar=vec2(atan(shell.x,shell.z)*2.546,shell.y*2.42);
        float band=smoothstep(-.68,-.52,shell.y)*(1.-smoothstep(-.35,-.14,shell.y));
        float scallop=length(fract(polar)-.5);
        float dye=(1.-smoothstep(.019,.052,abs(scallop-.368)))*band;
        col=mix(col,vec3(.011,.186,.314),dye*.91);
        // Fired-on vermilion goldfish. Paint is only on the outer shell.
        float outer=smoothstep(.18,.5,dot(normalize(shell),surface));
        vec2 q=vec2(fract(.477465*atan(shell.x,shell.z)+.48)-.5,shell.y-.04);
        q=mat2(.943,.332,-.332,.943)*(q*vec2(1.98,1.));
        float body=stamp(q,vec2(.233,.146));
        vec2 tail=q+vec2(.312,.0);
        vec2 lobes=vec2(.72*tail.x-.72*abs(tail.y),.71*abs(tail.y)+.71*tail.x-.098);
        float fin=stamp(lobes,vec2(.19,.064));
        float bubble=stamp(q-vec2(.31,.16),vec2(.046))+stamp(q-vec2(.388,.26),vec2(.026));
        float white=stamp(q-vec2(.142,.036),vec2(.049));
        float eye=stamp(q-vec2(.15,.046),vec2(.031));
        float silk=stamp(q-vec2(.067,-.067),vec2(.107,.054));
        float fish=clamp(body+.92*fin+.89*bubble,0.,1.)*outer;
        vec3 inks=mix(vec3(.81,.056,.007),vec3(1.,.398,.072),silk+.4*fin);
        inks=mix(inks,vec3(.985,.863,.621),white+bubble);
        inks=mix(inks,vec3(.006,.018,.02),eye);
        col=mix(col,inks,fish*.955);
        gl_FragColor=vec4(col,clamp(alpha+dye*.82+fish*.89,0.,1.));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const tag=new T.Group();
  pending.push(keepsakes("morning-furin",({Aozora,LotusClasp,Goldfish})=>{
    Aozora.material.dispose();
    Aozora.material=glass;
    Aozora.renderOrder=2;
    Aozora.receiveShadow=false;
    LotusClasp.material.emissive.setHex(0x332206);
    Goldfish.material.emissive.setHex(0x431404);
    Goldfish.position.y=-.054;
    chime.add(Aozora,LotusClasp);
    tag.add(Goldfish);
  }));
  chime.add(tag);
  object(new T.CylinderGeometry(.00135,.00135,.071,8),cordMat,chime).position.y=.0355;
  object(new T.CylinderGeometry(.00135,.00135,.136,8),cordMat,tag).position.y=-.068;
  object(new T.TorusGeometry(.0055,.0014,8,18),copper,tag).position.y=-.136;
  const paper=new T.ShaderMaterial({
    side:T.DoubleSide, uniforms, vertexShader:vert.replace("varying vec3","varying vec2 v; varying vec3").replace("vWorld =", "v=uv; vWorld="),
    fragmentShader:`
      varying vec2 v;
      void main(){
        vec3 ink=vec3(.016,.181,.182);
        float fiber=fract(sin(dot(floor(v*vec2(47.,231.)),vec2(21.3,52.7)))*7651.);
        vec2 center=(v-vec2(.5,.7))*vec2(1.,3.66);
        float blade=.68+.21*sin(5.*atan(center.x,center.y));
        float stamp=1.-smoothstep(.276,.301,length(center)/blade);
        float rim=1.-smoothstep(.016,.043,.5-abs(v.x-.5));
        vec2 wave=v*vec2(3.,11.);
        float d=min(length(fract(wave)-.5),length(fract(wave+.5)-.5));
        float arc=(1.-smoothstep(.014,.051,abs(d-.323)))*(1.-smoothstep(.17,.376,v.y));
        vec3 col=mix(ink,vec3(.93,.754,.408),max(stamp,max(rim,.76*arc)));
        float fold=.93+.15*sin(v.y*6.03+v.x*.76);
        gl_FragColor=vec4(col*(.87+.21*fiber)*fold,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const pennant=new T.PlaneGeometry(.047,.172,4,16);
  object(pennant,paper,tag).position.y=-.224;
  const ribbon=pennant.attributes.position;

  // Each floret spins about a cupped blade as it falls, then rights itself
  // on the pond. Instance motion, flotation and shading stay in one draw.
  const petalGeo=new T.InstancedBufferGeometry();
  const petalSheet=new T.PlaneGeometry(2,2,4,6);
  petalGeo.setAttribute("position",petalSheet.attributes.position);
  petalGeo.setIndex(petalSheet.index);
  const petalSeeds=[];
  for(let i=0;i<16;i++)petalSeeds.push((i%2?1:-1)*range(.78,2.36),range(-2.3,-1.86),rand(),rand());
  petalGeo.setAttribute("seed",new T.InstancedBufferAttribute(new Float32Array(petalSeeds),4));
  const petals=object(petalGeo,new T.ShaderMaterial({
    uniforms,side:T.DoubleSide,vertexShader:lake+`
      uniform float time;
      uniform vec4 breezeState;
      attribute vec4 seed;
      varying float light;
      varying vec2 st;
      mat2 spin(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
      void main(){
        float life=fract(seed.z+time*(.056+.044*seed.w));
        float flight=smoothstep(0.,.43,life),land=smoothstep(.40,.43,life);
        float t=time*(2.7+seed.z*2.3)+seed.w*8.;
        float phase=t*.58+breezeState.w;
        vec2 xz=seed.xy+vec2(.32+.41*seed.w,-1.73-seed.z)*flight;
        xz+=vec2(.29*sin(phase),.18*cos(t))*(1.-land);
        xz+=vec2(.71,-1.1)*max(0.,life-.43);
        vec3 wave=lakeWave(xz,time,breezeState);
        vec3 center=vec3(xz.x,mix(2.14+seed.z*.41,-.264+wave.x,flight),xz.y);
        center.y+=.057*sin(phase*2.1)*(1.-land);
        st=position.xy;
        vec3 p=vec3(st.x*sqrt(max(.02,1.-st.y*st.y))*(.58+.26*st.y),st.y,.27*st.x*st.x-.19*st.y);
        p*=.026*smoothstep(.01,.08,life)*(1.-smoothstep(.75,.98,life));
        p.xy=spin(phase*.78)*p.xy;
        p.yz=mix(spin(t)*p.yz,spin(1.57+wave.z)*p.yz,land);
        light=.49+.61*abs(sin(t+st.x*.51))+.25*st.y;
        gl_Position=projectionMatrix*viewMatrix*vec4(center+p,1.);
      }`,fragmentShader:`
      varying float light;
      varying vec2 st;
      void main(){
        gl_FragColor=vec4(mix(vec3(.36,.19,.67),vec3(1.89,1.41,2.19),st.y*.47+.53)*light,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  petals.frustumCulled=false;

  const bellRay=new T.Raycaster();
  let tapped=-10;
  return {
    ready: Promise.all(pending),
    subject(name,pt,t=clock.value) {
      if(name==="bell")return tag.getWorldPosition(pt);
      if(name==="carp"){
        swim(focusFish,1,t);
        return pt.set(focusFish.x,-.28,focusFish.y);
      }
    },
    notice(pt,t,air){
      if(air.gust>.67 && Math.abs(tag.rotation.z)>.33){
        pt.copy(chime.position);
        return "bell";
      }
    },
    locate(camera,ndc,t,tap){
      bellRay.setFromCamera(ndc,camera);
      if(!bellRay.intersectObject(chime,true).length)return;
      if(tap&&t-tapped>.476)tapped=t;
      return {key:"bell",label:"拨动玻璃风铃的纸签"};
    },
    update(t,dt,camera,subject,air){
      clock.value=t;
      const speed=air?.wind??.43,gust=air?.gust??.5,dir=air?.direction??.8,travel=air?.phase??.43*t;
      breezeState.value.set(speed,gust,dir,travel);
      for(let i=0;i<3;i++){
        const period=6.1+i*.81,age=(t+i*2.3)%period;
        swim(shoal[i],i,t);
        const ring=rings[i];
        swim(ring,i,t-age);
        ring.x+=ring.z*.18;
        ring.y+=ring.w*.18;
        ring.z=age;
        ring.w=.054+.24*Math.sin(Math.PI*age/period)**2;
      }
      const gustPhase=t*1.61+.37*travel;
      const lag=Math.max(0,t-tapped);
      const knock=Math.sin(9.4*lag)*Math.exp(-lag*1.44);
      const tail=Math.sin(11.1*lag)*Math.exp(-lag*1.68);
      chime.rotation.z=.087*speed*Math.sin(gustPhase)+.064*speed*dir+.26*knock;
      chime.rotation.x=.028*Math.sin(t*2.08);
      chime.position.x=.58+.097*Math.sin(chime.rotation.z);
      chime.position.z=-1.22-.097*Math.sin(chime.rotation.x);
      tag.rotation.z=.22*Math.sin(gustPhase-.58)*(.44+gust)+.064*Math.sin(t*2.51)+.44*speed*dir+.613*tail;
      tag.rotation.x=.13*Math.sin(t*2.4);
      tag.rotation.y=.61*Math.sin(t*1.21)+.21*gust*Math.sin(t*5.1)+.91*knock;
      for(let i=0;i<ribbon.count;i++){
        const v=.5-ribbon.getY(i)/.172;
        ribbon.setZ(i,(.009+.021*speed)*v*Math.sin(v*4.3-t*3.1-travel+ribbon.getX(i)*18.));
      }
      ribbon.needsUpdate=true;
      koi.update(camera);
      bridge.update(camera);
      mirror.update(camera,subject,deck);
    },
    dispose(){
      koi.dispose();
      bridge.dispose();
      mirror.dispose();
      light.dispose();
      canopy.customDepthMaterial.dispose();
      stemDepth.dispose();
    },
  };
}

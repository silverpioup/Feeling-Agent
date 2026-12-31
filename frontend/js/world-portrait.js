import { lidColour, eyeWhite } from "./vrm-lids.js";
import { movingFeatures, dentalArch } from "./vrm-correctives.js";
import { fingerField, fingerShading } from "./portrait-hands.js";
import { poreMap, surface, skin, palmDetail, features, iris, textile } from "./portrait-surface.js";
// Add bounced light to the model's own MToon material before its output
// transform. Keep the face expressions, existing cheek mask and albedo maps.
import { Vector3, Vector2 } from "three";

const LIGHT = {
  lamp:    { key: [1.36,.57,.18], fill: [1.1,.395,.41], direction: [-.475,1.298,-.912] },
  rain:    { key: [.23,.58,1.24], fill: [1.08,.45,.112], direction: [.53,.37,-.94] },
  morning: { key: [1.17,1.06,.61], fill: [.34,.51,.42], direction: [.294,.249,-.919] },
  sunset:  { key: [1.90,.67,.24], fill: [.37,.24,.56], direction: [.37,.16,-.88] },
};

const declarations = `
uniform vec3 roomKey, roomFill, roomDirection, roomHead;
uniform float eyeHeight;
uniform vec4 muscle;
uniform float roomTime, roomMorning, roomLamp, roomStorm;
uniform sampler2D softMap;
uniform mat4 softMatrix;
uniform vec3 softDir, roomExposure;
uniform float softReady;
uniform vec3 palm[10];
#if defined(PORTRAIT_SKIN) || defined(PORTRAIT_CLOTH)
  ${fingerShading}
#endif
#ifdef PORTRAIT_MOUTH
  uniform vec2 lipEdges;
  varying vec3 oralPosition;
#endif

// Analytic contact on the nearest surface, down to an individual fingertip.
// Raw skinning bones and world-space positions are sampled on the same tick.
float capsule(vec3 p, vec3 a, vec3 b) {
  vec3 u=p-a,v=b-a;
  float h=clamp(dot(u,v)/max(.00006,dot(v,v)),0.,1.);
  return length(u-v*h);
}
float handContact(vec3 p,int k) {
  vec3 base=palm[k], joint=palm[k+1];
  if(dot(p-joint,p-joint)>.039)return 0.;
  float v=1.-smoothstep(.017,.093,capsule(p,base,joint));
  float f=1.-smoothstep(.009,.05,capsule(p,joint,palm[k+2]));
  f=max(f,1.-smoothstep(.009,.046,capsule(p,joint,palm[k+3])));
  f=max(f,1.-smoothstep(.011,.049,capsule(p,mix(base,joint,.47),palm[k+4])));
  return min(1.,v*.93+f*.74);
}
float contactHands(vec3 p){return max(handContact(p,0),handContact(p,5));}

// Light-space depth is drawn from the actual posed hair, face and sleeves.
// Widen the soft edge with blocker distance. Keep each tap fixed in light space.
float softShadow(vec3 world,vec3 n){
  if(softReady<.5)return 0.;
  vec3 p=(softMatrix*vec4(world+n*.0018,1.)).xyz*.5+.5;
  if(any(lessThan(p.xy,vec2(0.)))||any(greaterThan(p.xy,vec2(1.))))return 0.;
  vec2 v=vec2(.71,.71);
  float s=0.;
  for(int i=0;i<16;i++){
    vec2 delta=v*sqrt((float(i)+.1)/16.)*.0039;
    float dist=p.z-textureLod(softMap,p.xy+delta,0.).r;
    s+=smoothstep(.0005,.0021,dist);
    v=mat2(-.737369,.67549,-.67549,-.737369)*v;
  }
  return s/16.;
}

float roomHash(vec2 p){
  vec3 t = fract(vec3(p.xyx)*vec3(.11369,.13787,.16931));
  t += dot(t,t.yzx+19.19);
  return fract((t.x+t.y)*t.z);
}
float canopyNoise(vec2 p){
  vec2 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  return mix(mix(roomHash(i),roomHash(i+vec2(1,0)),f.x),
             mix(roomHash(i+vec2(0,1)),roomHash(i+1.),f.x),f.y);
}
float canopyLight(vec3 p){
  vec2 uv = p.xy + .5 * p.z * vec2(.83,1.);
  uv += vec2(.029,.011)*sin(roomTime*1.55+1.15*p.z+p.x)
      + vec2(.008,.006)*sin(roomTime*3.1+1.3*p.y+2.8*p.x);
  uv = mat2(.74,.67,-.67,.74)*uv;
  float n = .52*canopyNoise(uv*vec2(8.,5.)) + .31*canopyNoise(uv*vec2(14.,23.))
          + .17*canopyNoise(uv*vec2(52.,38.));
  return smoothstep(.38,.64,n);
}
`;

// vViewPosition is already skin- and morph-corrected. Transform back to
// metres, so the light stays in the room as the viewer orbits the avatar.
const illumination = `
{
  vec3 wp = cameraPosition - vViewPosition * mat3(viewMatrix);
  vec3 N = normalize(normal * mat3(viewMatrix));
  float shadow = softShadow(wp,N);
  float soft = .5+.5*dot(softDir,N);
  vec3 V = normalize(cameraPosition - wp);
  vec3 lightRay = roomDirection - wp * roomLamp;
  vec3 L = normalize(lightRay);
  vec3 B = normalize(vec3(-L.x*1.65,.16,-.38));
  float wrap = max(.0,.45 + .55*dot(N,L));
  float back = max(.0,.36 + .64*dot(N,B));
  float rim = pow(max(0.,1.-abs(dot(N,V))),2.3);
  float edge = smoothstep(.05,.91,dot(N,L)+.20);
  float reach = mix(1.,1.57/(.69+dot(lightRay,lightRay)),roomLamp);
  vec3 sun = roomKey * reach;
  vec3 reflected = roomFill * back;
  float dapple = roomMorning > .001 ? canopyLight(wp) : .5;
  float veil = roomMorning*(dapple-.5);
  vec3 scatter = sun*wrap + reflected;
  vec3 outline = sun*edge + reflected*.75;
  float floorFade = smoothstep(.0,.4,wp.y);
  float profile = N.y*.17 + wrap*.34 + back*.12;
  float weather = roomStorm*(.19+.38*wrap);
  vec3 storm = vec3(.49,.7,1.)*weather;
  vec3 penumbra = mix(vec3(1.),vec3(.68,.63,.66),shadow);
  col *= roomExposure * (.52+.58*soft) * penumbra;
  col += outline*(.048*rim+.023*pow(wrap,3.));
  vec3 wash = mix(roomFill,roomKey,wrap);
  col *= vec3(.88)+.27*wash;

  #if defined(PORTRAIT_FACE) || defined(PORTRAIT_SKIN)
    // Keep shape and colour in pale albedos under the bright morning sky.
    float exposure = max(0., col.g-.55);
    col /= 1.+exposure*vec3(.19,.34,.38);
    col *= 1.-roomMorning*vec3(.098,.174,.181);
  #endif
  #ifdef PORTRAIT_IRIS
    ${iris}
  #elif defined(PORTRAIT_MOUTH)
    // Interior maps carry teeth in the upper left. Keep the cavity in
    // shadow even when the key light is directly in front of the face.
    float enamel = (1.-step(.5,uv.x))*(1.-step(.5,uv.y));
    float aperture=max(lipEdges.y-lipEdges.x,.00044);
    float height=(oralPosition.y-lipEdges.x)/aperture;
    float width=abs(oralPosition.x)/(.016+.002*isLin);
    float shadowCorner=smoothstep(.42,1.,width);
    float incoming=smoothstep(.00064,.0068,aperture);
    // Lip, tooth and tongue geometry overlap in depth. Project the shade
    // under the front teeth over both tongue UV shells, never the face.
    float crown=step(uv.y,.25)*enamel;
    float crownLine=height-.134*width*width;
    float crownMask=smoothstep(.738,.839,crownLine)*(1.-smoothstep(.525,.817,width));
    float tongue=step(.5,uv.x)*(1.-step(.5,uv.y));
    float dome=height+.399*width*width+.09*isLin;
    float throat=smoothstep(.064,.096,-restSurface.z);
    vec3 cavity=mix(vec3(.082,.007,.017),vec3(.217,.021,.032),throat);
    float hue=clamp((.46-dome)*2.33,0.,1.);
    float crest=(1.-smoothstep(.296,.46,dome))*(.37+.51*tongue);
    crest+=tongue*.121*(1.-smoothstep(.43,.72,dome));
    vec3 inside=mix(cavity,vec3(.55,.087,.102)+hue*vec3(.142,.082,.083),crest*incoming);
    vec3 pearl=vec3(.766,.525,.393)*(.835+.165*smoothstep(.795,.978,crownLine));
    col=mix(inside,pearl,crown*crownMask*incoming)*(.996-.579*shadowCorner);
    col*=.845+.105*soft+.072*wash+.039*veil;
    col+=max(0.,muscle.x)*vec3(.043,.013,.008)*(1.-enamel*.56);
  #elif defined(PORTRAIT_SCLERA)
    ${eyeWhite}
  #elif defined(PORTRAIT_TRIM)
    col *= (.74+.35*soft+.22*scatter+.34*storm);
    col += .21*wash*pow(max(0.,dot(N,normalize(V+softDir))),19.);
  #elif defined(PORTRAIT_LASH)
    col *= .485+.11*soft-.23*shadow;
    col+=.011*mix(vec3(1.13,.24,.31),vec3(.24,.25,.49),isLin);
    col += (.031*rim+.007*wrap)*wash;
  #elif defined(PORTRAIT_FACE)
    vec2 cheek = vec2(abs(restFace.x)-.045, restFace.y-cheekY+.001)/vec2(.026,.015);
    float warmth = exp(-dot(cheek,cheek))*smoothstep(.02,.06,-restFace.z);
    float temples=smoothstep(.046,.086,abs(restFace.x));
    float jaw=1.-smoothstep(cheekY-.078,cheekY-.036,restFace.y);
    float forehead=smoothstep(cheekY+.034,cheekY+.074,restFace.y);
    // Keep hard breaks at the hairline and soften the orbit of the eyes.
    float castShade=mix(smoothstep(.28,.66,shadow),shadow,.43);
    float plane=smoothstep(.044,.346,dot(N,softDir)+.161);
    float lateral=clamp((wp.x-roomHead.x)*7.5*softDir.x+.5,0.,1.);
    vec3 lit=mix(vec3(1.05,.715,.528),vec3(.912,.665,.532),isLin);
    lit=mix(lit,vec3(.894,.457,.288),isNuan);
    vec3 halfTone=mix(vec3(.619,.259,.243),vec3(.519,.214,.187),isNuan);
    float shade=clamp(.48*(1.-plane)+.43*castShade+.23*temples+.38*forehead+.31*jaw,0.,1.);
    vec3 paint=mix(lit,halfTone,shade);
    // Three planes of light. The shaded temple takes on the sky colour
    // while the cheek catches light returned by the floor and clothes.
    float basis=.71*dot(N,softDir)+.29*lateral;
    float sidePlane=1.-smoothstep(.366,.54,basis);
    float topPlane=smoothstep(.706,.94,basis);
    vec3 blushShade=mix(vec3(.948,.884,.844),vec3(.872,.899,.976),roomStorm);
    paint*=mix(vec3(1.),blushShade,sidePlane);
    paint*=1.+vec3(.012,.048,.039)*topPlane;
    paint+=.022*scatter*(.41+sidePlane);
    float litEdge=pow(1.-max(0.,dot(N,V)),3.);
    paint+=.11*litEdge*roomKey*mix(.71,.42,roomLamp);
    float luma=dot(diffuseColor.rgb,vec3(.22,.57,.21));
    float noseEdge=exp(-5637.*restFace.x*restFace.x);
    float mark=(1.-smoothstep(.157,.385,luma))*(1.-.63*noseEdge);
    float faceInk=smoothstep(.087,.281,diffuseColor.b-diffuseColor.g);
    mark=max(mark,faceInk);
    paint=mix(paint,diffuseColor.rgb,.84*mark);
    col=mix(paint,col,.16+.034*isNuan);
    col*=vec3(.971,.958,.949)+.084*wash+.058*scatter+.14*veil+.38*storm;
    col*=.909+.139*lateral;
    col=mix(col,vec3(1.04,.357,.311),warmth*(.284-.137*isLin));
    // Soft reflected light on the plane below the cheekbone and concentrated
    // occlusion under the roots. Leave both eyes readable under the bangs.
    float hood=smoothstep(.006,.052,restFace.y-eyeHeight-.004*sin(restFace.x*99.));
    float planeTurn=smoothstep(.016,.082,abs(restFace.x));
    float maskHair=clamp(hood*(.48+.54*shadow)+.213*temples,0.,1.);
    col*=1.-maskHair*vec3(.084,.177,.224);
    float lower=1.-smoothstep(-.085,-.054,restFace.y-eyeHeight);
    col+=vec3(.081,.039,.026)*lower*planeTurn*(.57+.61*scatter);
    col+=.296*rim*outline;
    col*=.97-.138*roomLamp-.089*(1.-soft);
    vec2 tipCoord=vec2(restFace.x/(.009+.003*isLin),(restFace.y-eyeHeight+.04+.002*isLin)/.011);
    float noseSoft=exp(-dot(tipCoord,tipCoord))*smoothstep(.072,.096,-restFace.z);
    vec3 smoothTip=lit*(.898-.127*roomLamp+.076*wash+.053*scatter+.13*veil+.3*storm);
    col=mix(col,smoothTip,noseSoft*(.413+.419*isLin));
    col=mix(col,col*vec3(.6,.32,.365),(.349-.066*isNuan)*(1.-smoothstep(.25,.611,luma))*smoothstep(.04,.087,-restFace.z));
    ${skin}
    ${features}
    ${lidColour}
    col*=1.-contactHands(wp)*vec3(.145,.219,.259);
  #elif defined(PORTRAIT_HAIR)
    // Two broad cel tones, a broken ribbon of reflected sky and sharp
    // penumbrae on individual locks. The band slides as the head inclines.
    float h=restSurface.y-eyeHeight;
    float x=restSurface.x;
    vec3 base=mix(vec3(.187,.059,.033),vec3(.034,.053,.091),isLin);
    base=mix(base,vec3(.145,.039,.161),isNuan);
    vec3 low=mix(vec3(.031,.008,.018),vec3(.012,.014,.029),isLin);
    low=mix(low,vec3(.043,.008,.063),isNuan);
    vec3 tint=mix(vec3(.457,.171,.076),vec3(.062,.117,.185),isLin);
    tint=mix(tint,vec3(.432,.089,.196),isNuan);
    vec2 fibers=vec2(uv.x*127.,uv.y*3.9);
    float lock=canopyNoise(fibers*vec2(.45,.51));
    float comb=canopyNoise(fibers*vec2(2.5,.88));
    float strand=mix(comb,.5,smoothstep(.26,.78,fwidth(fibers.x)));
    float value=dot(N,normalize(vec3(softDir.x,.77,.34)));
    float bands=smoothstep(-.07,.017,value)*.63+.37*smoothstep(.579,.667,value);
    float crown=smoothstep(-.04,.155,h);
    float roll=clamp(.17+bands*.49+crown*.31-shadow*.43+.32*(lock-.4)+.11*(strand-.5),0.,1.);
    float tips=(1.-smoothstep(-.148,-.035,h))*.62;
    col=mix(mix(low,base,roll),tint,tips*(.32+.54*roll));
    col*=.815+.34*lock+.317*(strand-.5);
    float swept=h-.072+1.39*x*x+.021*N.y+.018*V.y+.007*(lock-.5)+.002*(strand-.5)
      +.003*sin(x*110.)+.003*sin(x*49.);
    float mask=(1.-smoothstep(.002,.009,abs(swept)-.0053*lock))*
      (.26+.74*smoothstep(.221,.66,lock))*(.256+.473*soft);
    float secondary=(1.-smoothstep(.001,.003,abs(swept+.011)))*smoothstep(.61,.82,comb);
    vec3 sheen=mix(vec3(.53,.251,.162),vec3(.133,.216,.344),isLin);
    sheen=mix(sheen,vec3(.473,.138,.284),isNuan);
    // Two anisotropic lobes. Keep the colour close to the fibre in shade,
    // and let individual edges pick up a much thinner band of window light.
    float longLock=canopyNoise(vec2(uv.x*62.4+.21*sin(uv.y*8.),uv.y*1.31));
    float combDetail=canopyNoise(vec2(uv.x*612.7,uv.y*9.7));
    float wide=exp(-1341.*swept*swept)*smoothstep(.13,.84,soft);
    float fringe=smoothstep(.03,.16,-h)*smoothstep(.042,.124,abs(x));
    col*=.864+.207*longLock+.137*combDetail;
    col+=(mask+.31*secondary)*sheen*(.182+.286*strand)*(.88+.27*wash);
    col+=wide*sheen*(.069+.124*longLock);
    col+=fringe*outline*(.029+.115*rim);
    float kiss=pow(max(0.,dot(N,normalize(V+normalize(vec3(-.38,.37,-.84))))),42.);
    col+=kiss*(.313+.52*longLock)*(.23*sheen+.172*reflected);
    col+=sheen*.115*pow(max(0.,dot(N,normalize(V+softDir))),19.);
    col*=.916+.198*scatter+.38*veil+.56*storm;
    col+=outline*(rim*.573+.048*pow(wrap,3.))+.093*storm;
  #else
    // A soft occlusion lobe follows the head on collars and the neck.
    vec3 chin = (wp - roomHead + vec3(0.,.043,0.)) / vec3(.115,.108,.112);
    float occlusion = exp(-dot(chin,chin));
    #ifdef PORTRAIT_SKIN
      vec3 hue=mix(vec3(.971,.608,.411),vec3(.828,.54,.439),isLin);
      hue=mix(hue,vec3(.921,.441,.294),isNuan);
      float detail = smoothstep(.12,.38,dot(diffuseColor.rgb,vec3(.33)));
      float light = .46+.21*smoothstep(.14,.227,dot(N,softDir))+.33*soft-.34*shadow;
      vec3 bodyInk=mix(vec3(.72,.512,.58),vec3(1.),light);
      col=mix(col,light*bodyInk*hue,.54*detail);
      col *= vec3(1.,.981,.946)*(.939+.436*profile-.188*occlusion);
      float x=abs(restSurface.x);
      float end=mix(.556,.626,isLin)-isNuan*.016;
      float hand=smoothstep(end-.052,end+.019,x);
      float bone=x-end;
      // Keep the hidden forearm inside its sewn lining at full rotation.
      if(isLin>.5 && bone<-.012 && x>.36 && restSurface.y>1.21)discard;
      // Same albedo over the dorsal and volar UV seams. Soft pools of
      // capillary colour follow the knuckles rather than the camera.
      float joint=exp(-pow(abs((bone-.057-.016*isLin)*119.),2.))+
        .66*exp(-pow(abs((bone-.086-.024*isLin)*177.),2.));
      float pad=smoothstep(.072,.131,bone);
      float broad=smoothstep(-.22,.909,dot(N,softDir));
      vec3 skinTone=hue*(.59+.261*broad+.101*wrap-.247*shadow);
      skinTone*=mix(vec3(.971,.724,.73),vec3(1.),broad);
      skinTone*=1.-vec3(.064,.137,.126)*joint;
      skinTone+=vec3(.068,.002,.003)*pad+.083*rim*outline;
      skinTone*=.952+.091*max(0.,dot(V,N));
      ${palmDetail}
      col=mix(col,skinTone,hand*.947);
      // The nails are separate curved shells in the source hand. Both
      // atlas halves share the same five polish islands mirrored about U=.5.
      float axis=min(uv.x,1.-uv.x);
      float plate=step(.315,axis)*step(axis,.341)*step(.793,uv.y)*hand;
      vec2 enamel=vec2((axis-.3274)*89.,fract((uv.y-.7933)*24.641)-.5);
      float french=smoothstep(.697,.842,enamel.x+enamel.y*enamel.y*1.32);
      float gloss=spot((enamel-vec2(.121,.049))*vec2(10.,32.));
      float glimmer=pow(max(0.,dot(N,normalize(V+softDir))),49.);
      vec3 nailDye=mix(vec3(.79,.327,.273),vec3(.81,.453,.371),isLin);
      nailDye=mix(nailDye,vec3(.321,.044,.137)+vec3(.179,.025,.084)*enamel.x,isNuan);
      nailDye=mix(nailDye,vec3(.926,.717,.622),(.62-.36*isNuan)*french);
      col=mix(col,nailDye*(.72+.256*broad-.239*shadow)+vec3(1.,.914,.711)*(.297*gloss+.41*glimmer),plate);
      col *= 1.+.155*scatter+.27*veil+.39*storm;
      col += .073*rim*outline;
      ${skin}
      float other=handContact(wp,restSurface.x<0.?5:0);
      float meeting=mix(contactHands(wp),other,smoothstep(end-.17,end-.09,x));
      col*=1.-meeting*vec3(.171,.304,.282);
      #ifdef PORTRAIT_SKIN
        float crease=fingerShade(wp,N,1.+.272*isLin);
        col*=1.-vec3(.355,.496,.469)*crease;
      #endif
    #else
      float shape = dot(N,normalize(softDir+vec3(.0,.3,.01)));
      float plane = smoothstep(.176,.256,shape);
      vec3 dye = mix(vec3(.744,.602,.652),vec3(1.,.976,.961),plane);
      col *= (.68+.86*profile-.335*occlusion)*dye;
      col += .081*plane*diffuseColor.rgb;
      col *= 1.+.248*scatter+.62*veil+.47*storm;
      ${textile}
      float pressed=contactHands(wp);
      float nearArm=smoothstep(.142,.271,abs(restSurface.x));
      pressed=mix(pressed,handContact(wp,restSurface.x<0.?5:0),nearArm);
      col*=1.-pressed*vec3(.298,.353,.38);
      #ifdef PORTRAIT_CLOTH
        float fingerCast=fingerShade(wp,N,1.+.272*isLin);
        col*=1.-vec3(.55,.566,.491)*fingerCast;
      #endif
      col += (.23*rim+.035*edge)*outline+.019*storm;
    #endif
    col *= .71+.29*floorFade;
  #endif
}
`;

// The two lip loops of each original mouth share an atlas seam. Read only
// two vertices per frame in local space, before the jaw is posed in world.
function oralAperture(vrm, edges) {
  let update;
  vrm.scene.traverse(mesh=>{
    const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    if(update || !mesh.isSkinnedMesh || !/FaceMouth/.test(mat.name))return;
    const {attributes:{position,uv},morphAttributes:targets}=mesh.geometry;
    if(!uv || !targets.position)return;
    const nearest=(x)=>{
      let best=-1, distance=Infinity;
      for(let i=0;i<uv.count;i++){
        const dx=Math.abs(uv.getX(i)-x), dy=Math.abs(uv.getY(i)-.988);
        if(dx+dy<distance){best=i;distance=dx+dy;}
      }
      return best;
    };
    const top=nearest(.5),bottom=nearest(.014);
    const get=i=>{
      let y=position.getY(i);
      for(let k=0;k<targets.position.length;k++){
        const weight=mesh.morphTargetInfluences[k];
        if(weight)y+=weight*targets.position[k].getY(i);
      }
      return y;
    };
    update=()=>edges.set(get(bottom),get(top));
  });
  return update;
}

export function bindPortrait(vrm, projection, persona, eyeHeight, muscle) {
  const head = vrm.humanoid?.getNormalizedBoneNode("head");
  const fingers=["left","right"].flatMap(side=>
    ["Hand","MiddleProximal","IndexDistal","RingDistal","ThumbDistal"].map(part=>
      vrm.humanoid?.getRawBoneNode(side+part)));
  const field=fingerField(vrm);
  const palms=fingers.map(()=>new Vector3(0,-8,0));
  const lips=new Vector2(eyeHeight-.061,eyeHeight-.06);
  const mouth=oralAperture(vrm,lips);
  const uniforms = {
    ...projection,
    lipEdges:{value:lips},
    palm:{value:palms}, phalanx:{value:field.points},
    eyeHeight:{value:eyeHeight}, muscle:{value:muscle},
    grainPatch:{ value:poreMap() },
    isLin:{value:persona==="lin"?1:0}, isNuan:{value:persona==="nuan"?1:0},
    reflectionLevel:{value:1},
    irisScale:{value:persona==="lin"?1.11:1},
    irisTint:{value:new Vector3(...(persona==="lin"?[.032,.139,.178]:persona==="nuan"?[.663,.115,.132]:[.498,.178,.044]))},
    windField:{value:new Vector3()},
    roomExposure:{value:new Vector3()},
    roomKey: { value:new Vector3() },
    roomFill: { value:new Vector3() },
    roomDirection: { value:new Vector3() },
    roomHead: { value:new Vector3() },
    roomTime: { value:0 },
    roomMorning: { value:0 },
    roomLamp: { value:0 },
    roomStorm: { value:0 },
  };
  vrm.scene.traverse(m=>{
    if(m.name==="Rooted flyaways") Object.assign(m.material.uniforms,{
      roomKey:uniforms.roomKey,roomExposure:uniforms.roomExposure,
    });
  });
  for (const mat of new Set(vrm.materials || [])) {
    // The knit shell moves with elbow compression and wind. Its old
    // rigid inverted hull cuts through the pleats when the arm folds.
    if(mat.isOutline && /_CLOTH/.test(mat.name)) { mat.visible=false; continue; }
    if(mat.isOutline && mat.outlineWidthFactor) {
      mat.outlineWidthFactor *= /Body/.test(mat.name) ? .12 : /Face_\d+_SKIN/.test(mat.name) ? .184 : .51;
      mat.outlineColorFactor?.setHex(/_SKIN/.test(mat.name)?0x8b483e:0x31182a);
    }
    if (mat.isOutline || !mat.fragmentShader?.includes("col += totalEmissiveRadiance;")) continue;
    if (/EyeHighlight/i.test(mat.name)) { mat.visible=false; continue; }
    const kind = persona==="nuan" && /HAIR_0[3456]/.test(mat.name) ? "TRIM" :
      /EyeIris/i.test(mat.name) ? "IRIS" : /EyeWhite/i.test(mat.name) ? "SCLERA" :
      /FaceMouth/i.test(mat.name) ? "MOUTH" : /FaceEye|FaceBrow/i.test(mat.name) ? "LASH" :
      /Face_\d+_SKIN/i.test(mat.name) ? "FACE" : /_HAIR/i.test(mat.name) ? "HAIR" :
      /_CLOTH/i.test(mat.name) ? "CLOTH" : /_SKIN/i.test(mat.name) ? "SKIN" : null;
    if (!kind) continue;
    // Replace the faceted alpha cutout in the original iris print with a
    // continuous limbal boundary on the moving eye, still behind the lids.
    if(kind==="IRIS") mat.transparent=true;
    const before = mat.onBeforeCompile;
    const cacheKey = mat.customProgramCacheKey.bind(mat);
    mat.customProgramCacheKey = () => cacheKey() + ",room-" + kind;
    mat.onBeforeCompile = function(shader, renderer) {
      before.call(this,shader,renderer);
      Object.assign(shader.uniforms,uniforms);
      const channel = kind === "FACE" && !shader.uniforms.cheekY ? "SKIN" : kind;
      shader.vertexShader = "varying vec3 restSurface; uniform vec3 windField;\n" + shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nrestSurface = position;");
      if(channel==="FACE" || channel==="SCLERA"){
        shader.vertexShader="attribute vec3 lidField; varying vec3 vLid;\n"+shader.vertexShader
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLid = lidField;");
        shader.fragmentShader="varying vec3 vLid;\n"+shader.fragmentShader;
      }
      if(["FACE","LASH","MOUTH","SCLERA","IRIS"].includes(channel)){
        shader.vertexShader="uniform float eyeHeight, isLin, isNuan;uniform vec4 muscle;\n"+shader.vertexShader
          .replace("#include <morphtarget_vertex>", "$&\n"+movingFeatures+(channel==="MOUTH"?dentalArch:""));
      }
      if(channel==="MOUTH"){
        shader.vertexShader="varying vec3 oralPosition;\n"+shader.vertexShader.replace(
          "#include <skinning_vertex>", "oralPosition=transformed;\n#include <skinning_vertex>");
      }
      if (channel==="CLOTH") shader.vertexShader=shader.vertexShader.replace("#include <begin_vertex>",`
        #include <begin_vertex>
        float sweep=windField.z*4.4+position.x*9.3-position.y*12.4;
        float hem=(1.-smoothstep(.85,1.16,position.y))*smoothstep(.37,.79,position.y);
        float sleeve=smoothstep(.18,.55,abs(position.x));
        transformed.x-=hem*windField.y*(.004+.0025*sin(sweep));
        transformed+=normal*(hem+sleeve*.43)*windField.x*
          (.0028*sin(sweep)+.0012*sin(sweep*2.35+position.z*31.));`);
      if (channel==="IRIS") shader.fragmentShader=shader.fragmentShader.replace("#include <alphatest_fragment>",`
        vec2 ellipse=vec2((fract(uv.x*2.)-.5)*4.63,(uv.y-.502)*3.89);
        float contour=length(ellipse);
        float feather=max(.011,.76*fwidth(contour));
        diffuseColor.a=opacity*(1.-smoothstep(1.-feather,1.+feather,contour));
        if(diffuseColor.a<.001) discard;`);
      shader.fragmentShader = "#define PORTRAIT_"+channel+"\n" + declarations + surface +
        shader.fragmentShader.replace("col += totalEmissiveRadiance;", "$&\n"+illumination);
    };
    mat.needsUpdate = true;
  }
  // Yaw is already encoded in viewMatrix; applying it to the light a
  // second time would cause the rim to travel with the camera.
  return (place,t,yaw,weather=0,air,weights) => {
    mouth?.();
    uniforms.reflectionLevel.value=1-(weights?.EYE_HIGHLIGHT_HIDE || 0);
    const arousal=(weights?.EYE_SURPRISED || 0)*.089+(weights?.EYE_JOY || 0)*.051;
    const size=place==="rain"?1.134:place==="morning"?.942:place==="lamp"?1.068:1.;
    // The shade and the face share one continuously dimmable light.
    const dusk=place==="lamp" ? 1-(air?.bulb??1) : 0;
    uniforms.irisScale.value=size+.069*dusk+arousal+.021*Math.sin(1.62*t)+.009*Math.sin(t*3.117);
    if(air) uniforms.windField.value.set(air.draft,air.draft*air.direction,air.phase);
    const {key,fill,direction} = LIGHT[place] || LIGHT.lamp;
    uniforms.roomKey.value.fromArray(key).multiplyScalar(1-.55*dusk);
    uniforms.roomFill.value.fromArray(fill);
    uniforms.roomDirection.value.fromArray(direction);
    const scale=place==="rain"?.63:place==="lamp"?.78:place==="morning"?.87:.94;
    uniforms.roomExposure.value.setScalar(scale*(1-.133*dusk));
    for(let i=0;i<fingers.length;i++)fingers[i]?.getWorldPosition(palms[i]);
    field.sample();
    if (head) head.getWorldPosition(uniforms.roomHead.value);
    uniforms.roomTime.value = t;
    uniforms.roomLamp.value = place === "lamp" ? 1 : 0;
    uniforms.roomMorning.value = place === "morning" ? 1 : 0;
    uniforms.roomStorm.value = place === "rain" ? Math.min(Math.max(weather,0),1) : 0;
  };
}

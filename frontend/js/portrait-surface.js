import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping } from "three";

// A 43 mm skin patch. Bake the slopes as well as the hollows so mip filtering
// integrates the relief when pores become smaller than the pixel footprint.
let dermis;
export function poreMap() {
  if(dermis) return dermis;
  const size=256, field=new Float32Array(size*size), pixels=new Uint8Array(4*size*size);
  let state=691;
  function rand(){ state=Math.imul(1664525,state)+1013904223|0; return (state>>>0)/4294967296; }
  const at=(x,y)=>(x&255)+((y&255)<<8);
  for(let i=0;i<field.length;i++) field[i]=(rand()-.5)*.13;
  for(let i=0;i<2800;i++){
    const x=rand()*size,y=rand()*size,r=.51+rand()*.96,depth=.24+rand()*.76;
    for(let u=-4;u<=4;u++) for(let v=-5;v<=5;v++){
      const a=(x|0)+u,b=(y|0)+v;
      const e=((a-x)**2+.77*(b-y)**2)/(r*r);
      field[at(a,b)] += depth*(.29*Math.exp(-e*.32)-1.21*Math.exp(-1.19*e));
    }
  }
  const byte=n=>Math.max(0,Math.min(255,128+n*111));
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
    const i=at(x,y)*4;
    pixels[i]=byte(field[at(x+1,y)]-field[at(x-1,y)]);
    pixels[i+1]=byte(field[at(x,y+1)]-field[at(x,y-1)]);
    pixels[i+2]=byte(field[i/4]);
    pixels[i+3]=255;
  }
  dermis=new DataTexture(pixels,size,size);
  dermis.wrapS=dermis.wrapT=RepeatWrapping;
  dermis.magFilter=LinearFilter;
  dermis.minFilter=LinearMipmapLinearFilter;
  dermis.generateMipmaps=true;
  dermis.needsUpdate=true;
  return dermis;
}

export const surface = `
varying vec3 restSurface;
uniform sampler2D grainPatch;
uniform float isLin, isNuan, irisScale, reflectionLevel;
uniform vec3 irisTint;
float spot(vec2 p){return exp(-dot(p,p));}
vec3 grain(vec3 p) {
  vec2 coordsU=(p.xy+vec2(.33,.62)*p.z)/.043;
  coordsU+=.21*vec2(sin(p.y*69.),cos(p.x*43.));
  return texture2D(grainPatch,coordsU).rgb-.502;
}
float fleck(vec2 p) {
  // Sparse, irregular warm pigment. Keep this in bind space during a blink.
  vec2 i=floor(p);
  float n=roomHash(i);
  vec2 f=fract(p)-vec2(.18+.64*roomHash(i+17.),.18+.64*roomHash(i-23.));
  return smoothstep(.74,.98,n)*spot(f*(8.+9.*roomHash(i+.3)));
}
float stitch(vec2 p) {
  vec2 f=fract(p)-.5;
  float w=sin(6.283185*(p.y+.91*abs(f.x)));
  float shade=cos(6.283185*p.x);
  return (.48*shade+.44*w+.22*sin(12.56637*p.x+w))*
    (1.-smoothstep(.235,.86,length(fwidth(p))));
}
`;

export const skin = `
    vec3 g=grain(restSurface);
    vec3 key=normalize(softDir+.22*L);
    vec3 microN=normalize(N+vec3(g.xy*.185,0.));
    float micro=dot(microN-N,key);
    float sebum=pow(max(.0,dot(microN,normalize(key+V))),46.);
    float trans=pow(1.-clamp(dot(V,N),0.,1.),3.);
    vec2 skinPlane=restSurface.xy+restSurface.z*vec2(.52,.14);
    float tone=canopyNoise(skinPlane*289.)+.44*canopyNoise(skinPlane*689.)-.72;
    col *= 1.+g.z*.109 + micro*.18 + tone*vec3(.029,.041,.039);
    col += (1.-shadow*.88)*(.008*sebum+.009*trans)*(.65+wash);
`;

export const features = `
    vec2 rel=vec2(restFace.x,restFace.y-cheekY-.025);
    float mask=smoothstep(.043,.087,-restFace.z);
    float eyeSocket=spot((vec2(abs(rel.x),rel.y)-vec2(.04,-.003))/vec2(.026,.017));
    float lowerLid=spot((vec2(abs(rel.x),rel.y)-vec2(.041,-.02))/vec2(.019,.004));
    float nose=spot((rel-vec2(0.,-.038))/vec2(.011,.009));
    float nostrils=spot((vec2(abs(rel.x),rel.y)-vec2(.004,-.044))/vec2(.0034,.0018));
    // The inner lip is in the same UV strip on these three VRoid rigs.
    // Paint the rolled edge on both sides of the opening. A screen-space
    // stroke would cross the teeth when the mouth opens during speech.
    float lipY=rel.y+.0598+.0061*isLin-.0029*isNuan;
    vec2 lipUV=vec2(rel.x/(.0152+.002*isLin),lipY/.0041);
    float fold=(uv.y-.7561-.0014*isLin)*1000.;
    float line=mask*(1.-smoothstep(.014+.0015*isLin,.018+.0012*isLin,abs(rel.x)))*
      (1.-smoothstep(.005,.009,abs(lipY)));
    float border=1.-smoothstep(1.25,4.71,abs(fold+.51));
    border*=line*(.74+.19*smoothstep(.004,.012,abs(rel.x)));
    float lips=spot(lipUV);
    float sheen=spot((lipUV+vec2(.12,.59))*vec2(1.65,4.8));
    float pigment=mask*spot((vec2(abs(rel.x),rel.y)-vec2(.035,-.03))/vec2(.032,.011));
    float freckles=fleck(rel*229.)+.48*fleck(rel*381.);
    col *= 1. + mask*(.052*(dot(softDir,N)-.58) - .055*eyeSocket - .044*nostrils);
    col *= 1.-pigment*freckles*vec3(.24,.43,.46)*(1.-.38*isLin);
    col *= 1.-mask*vec3(.151,.382,.312)*(lips+.33*nose+.41*lowerLid);
    col=mix(col,vec3(.239,.053,.042),border*(.931-.166*isLin));
    col += mask*vec3(1.,.64,.52)*(.123*sheen+.042*nose*sebum);
    float tear=spot((vec2(abs(rel.x),rel.y)-vec2(.043,-.019))/vec2(.018,.0017));
    float cupid=spot((vec2(abs(rel.x),lipY)-vec2(.0033,.0017))/vec2(.009,.0017));
    // Sculpt a small rounded nose in the soft triangular plane of the face.
    // Align the light and shadow with each rig's own tip in bind space.
    float noseY=-.0404-.0016*isLin+.0031*isNuan;
    vec2 tip=rel-vec2(.0005*isLin,noseY);
    float highlight=spot((tip-vec2(-.0012*softDir.x,.0003))/vec2(.00248,.00146));
    float softTip=spot(tip/vec2(.0061,.0045));
    float wing=spot((vec2(abs(tip.x),tip.y)-vec2(.0037,-.00272))/vec2(.0021,.00106));
    float underside=spot((tip+vec2(.0026*softDir.x,.0031))/vec2(.00473,.00199));
    float bridge=spot((tip-vec2(.001*softDir.x,.007))/vec2(.0024,.0061));
    float cheekLow=spot((vec2(abs(rel.x),rel.y)-vec2(.052,-.035))/vec2(.028,.023));
    float chinDip=spot((rel+vec2(0.,.069+.0061*isLin-.0035*isNuan))/vec2(.0097,.003));
    col*=1.-mask*vec3(.118,.188,.204)*(underside+.19*wing+.314*chinDip);
    col+=mask*vec3(.179,.115,.078)*(.132*bridge+.077*softTip);
    col+=mask*vec3(.061,.019,.018)*cheekLow*(1.-.49*isLin);
    col*=1.-cheekLow*vec3(.008,.084,.083)*(.94+.36*muscle.z-.21*isLin);
    // Lip tint extends just past the drawn contours. Its highlight is
    // attached to the lower skin island during speech, never to the teeth.
    float lipGlow=spot((lipUV+vec2(.17,.78))*vec2(2.07,4.28));
    float edgeTint=spot(lipUV*vec2(.964,.721));
    col=mix(col,vec3(.674,.196,.201),edgeTint*mask*.144*(1.-.78*border));
    col+=vec3(.216,.158,.096)*lipGlow*mask*(.68+.22*isNuan);
    col=mix(col,vec3(.742,.165,.139),mask*.133*cupid);
    col+=vec3(1.,.819,.753)*mask*(.097*highlight+.051*tear);
    col+=vec3(1.22,.421,.24)*mask*pow(1.-max(.0,dot(V,N)),3.)*.113;
    // A few short pencil marks in the warm edge of the cheeks.
    vec2 hatch=vec2(abs(rel.x)-.045,rel.y+.023);
    float tick=spot(hatch/vec2(.014,.0022))*
      (1.-smoothstep(.03,.135,abs(fract(188.*(hatch.x-.44*hatch.y))-.5)));
    col*=1.-tick*mask*vec3(.027,.27,.25)*(1.-.74*isLin);
    col += (1.-shadow)*mask*vec3(.011,.009,.008)*sebum*(.35+nose+.27*warmth);
    col += rim*.032*vec3(1.,.53,.29);
    col=mix(col,vec3(1.,.273,.193),max(0.,muscle.z)*pigment*.174);
`;

// Anime eyes have distinct painted areas. The iris moves with its bone while
// the reflection follows the virtual window and the lid darkens the top.
export const iris = `
    vec2 q = vec2((fract(uv.x*2.)-.5)*4.63,(uv.y-.502)*3.89);
    vec2 qp = q + vec2(0.,.022);
    float r=length(q);
    float a=atan(q.y,q.x);
    float arcs=canopyNoise(vec2(a*31.,r*3.8));
    vec3 ink=mix(vec3(.065,.018,.028),vec3(.017,.018,.036),isLin);
    vec3 honey=mix(vec3(.671,.206,.041),vec3(.048,.308,.393),isLin);
    honey=mix(honey,vec3(.872,.174,.125),isNuan);
    vec3 top=mix(ink*.64,irisTint*.39,smoothstep(-.47,.19,q.y));
    vec3 jewel=mix(irisTint*.51,honey,smoothstep(.05,.88,q.y));
    float shine=spot((q-vec2(-.04,.7))*vec2(1.8,5.));
    vec3 lens=mix(top,jewel,.19+.78*smoothstep(-.05,.13,q.y));
    float lower=smoothstep(-.03,.22,q.y)*(1.-smoothstep(.82,.91,r));
    lens*=1.+lower*(.36*(arcs-.5)+.22*smoothstep(.71,.81,r));
    float spokes=smoothstep(.53,.74,arcs)*smoothstep(.23,.55,q.y);
    vec3 amber=mix(vec3(1.,.51,.12),vec3(.207,.871,.946),isLin);
    amber=mix(amber,vec3(1.,.427,.229),isNuan);
    float caustic=(1.-smoothstep(.018,.066,abs(r-.733+.036*arcs)))*smoothstep(.175,.585,q.y);
    lens+=honey*shine*.43+amber*(.427*caustic+.217*spokes);
    lens*=1.-.36*lower*(1.-smoothstep(.53,.64,r));
    lens=mix(lens,ink*.69,smoothstep(.807,.959,r));
    lens+=.14*honey*smoothstep(.08,.52,q.y)*smoothstep(.91,.98,r);
    float pupil=length(qp*vec2(1.128,.969))/irisScale;
    lens=mix(ink*.356,lens,smoothstep(.455,.523,pupil));
    lens+=honey*spot((q-vec2(0.,.39))*vec2(5.43,9.))*.117;
    // The arch of the upper lid casts a crescent shadow. The broken ring
    // of the iris catches warm light below the pupil in half-closed eyes.
    float arc=q.y-.22*q.x*q.x;
    lens*=mix(vec3(.41,.392,.571),vec3(1.),smoothstep(-.398,-.301,arc));
    lens*=.81+.19*smoothstep(-.25,.242,arc);
    vec3 puddle=mix(vec3(.36,.111,.15),vec3(.021,.162,.185),isLin);
    lens+=.38*puddle*spot((qp+vec2(.084,-.14))*vec2(3.54,6.414));
    lens+=.25*amber*spot(vec2((r-.671+.025*arcs)*26.,(a-1.338)*2.7));
    vec2 c=q+vec2(.228*V.x-.155*N.x,.196*V.y);
    float side=sign(softDir.x);
    vec2 center=c-vec2(.43*side,-.224);
    float roundel=1.-smoothstep(.096,.136,length(center*vec2(.919,1.071)));
    roundel+=.83*(1.-smoothstep(.043,.066,length(center-vec2(-.208*side,.086))));
    float dot2=1.-smoothstep(.059,.081,length(c-vec2(-.497*side,.344)));
    vec2 star=(c-vec2(.26*side,.405))*mat2(.98,.2,-.2,.98);
    float ray=pow(max(0.,1.-(sqrt(abs(star.x))+.84*sqrt(abs(star.y)))*2.54),1.34);
    vec3 glass=vec3(.041,.054,.117)*spot((c+vec2(.0,.455))*vec2(1.29,5.1));
    glass+=amber*1.8*(1.-smoothstep(.027,.056,length(c-vec2(.255*side,.57))));
    glass+=vec3(1.14,1.075,1.02)*(roundel+dot2*.81+.137*spot(center*6.))+honey*(1.+isNuan)*ray;
    // Each room has a different aperture in the corneal reflection.
    float pane=spot((c+vec2(-.427*side,.333))*vec2(2.96,6.63));
    float skyLine=smoothstep(.0,.033,abs(c.x+.039));
    float slit=1.-smoothstep(.014,.056,abs(c.y+.27-.124*cos(4.81*c.x)));
    float rightGlint=1.-smoothstep(.031,.058,length(c-vec2(-.59*side,.513)));
    vec3 windowDye=mix(vec3(.217,.356,.75),vec3(.547,.283,.186),roomLamp);
    glass+=windowDye*(.113*slit*skyLine+.236*pane);
    glass+=vec3(.907,.82,.68)*rightGlint;
    glass+=amber*.242*spot((q-vec2(-.116,.674))*vec2(10.1,22.));
    float wet=clamp(muscle.y,0.,1.)*(1.-smoothstep(.14,.57,muscle.x));
    float well=spot(vec2(q.x*1.7,(q.y-.6+.147*q.x*q.x)*19.));
    glass+=vec3(.578,.647,.739)*well*wet;
    // Fine pigment threads diffuse the gold at the bottom of the iris.
    float filigree=canopyNoise(vec2(a*102.,r*4.12-1.27*arcs));
    float fiber=(filigree-.5)*smoothstep(.425,.702,r)*(1.-smoothstep(.76,.95,r));
    lens*=1.+.361*fiber;
    float lowerLimb=smoothstep(.46,.857,q.y);
    lens*=1.-.182*lowerLimb;
    float bow=spot(vec2((q.y-.684+.193*q.x*q.x)*42.3,(q.x-.073)*1.81));
    glass+=amber*bow*(.153+.357*filigree);
    glass+=vec3(.142,.172,.247)*spot((c-vec2(-.36*side,-.32))*vec2(6.3,9.61));
    // The pupil remains dark as the key light crosses the eye.
    lens*=1.-vec3(.24,.28,.198)*(1.-smoothstep(.24,.488,pupil));
    col=lens+reflectionLevel*glass*(.855+.145*roomMorning);
    col*=.95+.15*soft+.16*storm+.19*veil;
`;

export const textile = `
      vec2 loom=uv*mix(vec2(561.,708.),vec2(815.,1009.),isLin+isNuan);
      float yarn=stitch(loom);
      float rib=cos(6.283185*(loom.x*.194+.04*sin(loom.y*.5)))*
        (1.-smoothstep(.85,3.7,fwidth(loom.x)));
      float slub=canopyNoise(uv*vec2(346.,976.))-.5;
      float fluff=pow(max(0.,1.-abs(dot(N,V))),3.);
      float mohair=1.-isLin-isNuan;
      vec3 reflection=normalize(softDir+V);
      float grain=canopyNoise(uv*vec2(790.,368.));
      float satin=pow(max(0.,dot(N,reflection)),21.)*(.12+.31*grain);
      float twill=sin((loom.x+.428*loom.y)*2.1);
      twill*=1.-smoothstep(.33,1.8,length(fwidth(loom)));
      col*=1.+(.162+.097*mohair)*yarn+.04*rib+.091*slub+.038*isLin*twill;
      col+=isNuan*vec3(.113,.069,.087)*satin*(1.-.72*shadow);
      col+=vec3(.034,.031,.022)*mohair*fluff*(.29+grain*1.3);
      col+=isLin*vec3(.037,.043,.065)*pow(1.-max(0.,dot(N,V)),2.3)*(.41+grain);
      col+=vec3(1.,.8,.72)*(.045*fluff+.009*yarn+.007*slub)*(.8+.66*wrap);
`;


// Offsets in millimetres from the wrist of each original bind pose. The
// volar side faces down in a T-pose. Draw on the hand before skinning so
// a line never floats from the finger to the sleeve while the wrist turns.
export const palmDetail = `
  vec3 digit=1000.*vec3(bone,restSurface.y-(1.235+.158*isLin-.031*isNuan),
                        restSurface.z+.016+.012*isLin)/(1.+.30*isLin);
  vec2 pxSize=fwidth(digit.xz);
  if(hand>.01 && abs(digit.y)<30.){
    float u=digit.x, v=digit.z;
    float volar=1.-smoothstep(-5.,4.,digit.y-.039*u);
    float heel=spot((digit.xz-vec2(18.,-18.))/vec2(16.,17.));
    float pinky=spot((digit.xz-vec2(27.,17.))/vec2(21.,9.));
    float flexor=spot((digit.xz-vec2(27.,2.))/vec2(19.,10.));
    float web=spot((digit.xz-vec2(46.,-28.))/vec2(8.,11.));
    float fold=abs(v+.0175*(u-20.)*(u-20.)+2.-.22*(u-14.));
    float seam=abs(u-34.-.21*v+.007*(v+11.)*(v+11.));
    float crease=abs(u-45.+.27*v-.005*(v-10.)*(v-10.));
    float antialias=.39+.39*min(10.,length(pxSize));
    float stroke=(exp(-fold/antialias)*spot(vec2((u-24.)/17.,0.))
        +exp(-seam/antialias)*spot(vec2((v+4.)/16.,0.))
        +exp(-crease/antialias)*spot(vec2((v-9.)/15.,0.)))*.604/antialias;
    float outmost=smoothstep(14.,19.,v), first=1.-smoothstep(-19.,-14.,v);
    float joints=mix(84.,80.,outmost+first);
    float endJoint=joints+18.-2.*outmost;
    float bend=min(abs(u-joints-.026*v),abs(u-endJoint));
    float cut=exp(-bend/antialias)*min(1.,.8/antialias);
    float ridge=spot(vec2(bend*.22,0.));
    float radius=abs((v-.031*u+4.)/14.-floor((v-.031*u+4.)/14.+.5));
    float knuckles=spot(vec2((u-55.)*.157,3.05*radius));
    float tendon=exp(-radius*7.)*spot(vec2((u-32.)/21.,0.));
    float inward=spot((digit.xz-vec2(50.,0.))/vec2(7.,26.));
    float inside=volar*(.27*stroke+.068*flexor+.106*web+.134*inward);
    inside+=.16*cut*volar+.081*ridge+.134*knuckles*(1.-volar);
    skinTone*=1.-vec3(.31,.88,.87)*inside;
    skinTone+=vec3(.063,.016,.006)*volar*(heel+.75*pinky);
    skinTone+=vec3(.056,.042,.027)*(1.-volar)*tendon;
    skinTone+=vec3(.051,.016,.013)*volar*spot(vec2((u-endJoint-12.)/8.,0.));
    float nearTips=min(distance(wp,palm[restSurface.x<0.?2:7]),
                        distance(wp,palm[restSurface.x<0.?3:8]));
    float contact=(1.-smoothstep(.009,.041,nearTips))*(1.-smoothstep(41.,74.,u));
    skinTone*=1.-vec3(.16,.25,.239)*contact;
  }
`;

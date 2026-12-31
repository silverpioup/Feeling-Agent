import { netFloat } from "./world-ukidama.js";
import { skipping, rippleSlopes, rippleFoam } from "./world-skipping.js";
import { bindweed } from "./world-bindweed.js";
import { wakeGLSL } from "./world-fisher.js";
import { pigment } from "./world-paint.js";
import { tidePath } from "./world-dune.js";
import { coastLine } from "./world-coast-line.js";
import { reflectionGLSL } from "./world-atelier.js";
import * as THREE from "three";

// Golden hour on the tidal flats. All positions are metres, +Z points inland.
// Distant geography is projected cylindrically in the sky and off the water.
// The railway, boats, skerries and breaking waves remain in world coordinates.

const tools = `
 uniform float clockSec;
 uniform vec4 seaAir; // speed, gust, bearing, integrated wind travel
 uniform sampler2D field;
 uniform sampler2D clouds, ridge;
 uniform sampler2D groundShade;
 varying vec3 world;
 const float tau = 6.283185307;
 const vec3 lightDir = vec3(.191,.0663,-.97936);
 float sq(float n){return n*n;}
 float coast(vec2 p) {
   return -p.y + .24*p.x + .24*sin(.87*p.x) + .13*sin(2.1*p.x);
 }
 float wash(float x,float t) {
   // The matching audio swell uses 2π/.91 s per incoming wave.
   float a=.91*t+x*.33;
   return 4.94 + 1.26*sin(a) + .24*sin(2.*a+.3) + .29*sin(.44*t + x*1.3);
 }
 float breakPhase(vec2 p,float t) {
   return (p.x*.27 - p.y + .26*sin(.73*p.x-.39*t)+.19*sin(.48*p.y+.47*p.x)) * 1.35 + t*.91 - 5.11;
 }
`;
const oatBeds = [[-1.19,-1.46,1.16],[1.14,-1.92,.87],[-2.24,-1.3,.81],[2.28,-1.46,1.03],[-.998,-1.43,.46],[1.47,-1.69,.55],[-1.74,-1.56,.697],[1.78,-1.52,.91]];
const sky = pigment + `
 vec3 radiance(vec3 dir, float bias) {
   float theta=atan(dir.x,-dir.z);
   float alt=asin(clamp(dir.y,0.,1.));
   float sunDist=length(dir-lightDir);
   float v=.195+2.178*alt;
   float u=.508+.78*theta;
   float ridgeHeight=max(.342,.755-u*.766)+.049*smoothstep(.87,1.,u);
   float upper=smoothstep(ridgeHeight,ridgeHeight+.056,v);
   float ride=sin(.017*seaAir.w+.004*clockSec);
   float wisp=.015*ride+.002*sin(.033*seaAir.w+7.*v);
   float parallax=cos(theta)*cameraPosition.x;
   u+=upper*wisp*smoothstep(.036,.127,sunDist);
   u+=parallax*(1.-upper)*(.0039-.003*smoothstep(.23,.65,u));
   vec3 rgb=texture2D(clouds,vec2(u,clamp(v,.196,1.)),bias).rgb;
   float zenith=smoothstep(.927,1.042,v);
   if(abs(theta)>.378) {
     // Align the oar line on both survey plates. Buildings stay locked to
     // the coast; only the high-altitude band drifts with the wind.
     float c=theta<0.?1.016+.725*(theta+.544):.154+.459*(theta-.603);
     float y=.236+(theta<0.?2.124:1.41)*alt;
     float peak=theta<0.?.869:.4+.305*smoothstep(.12,.27,c);
     float up=smoothstep(peak,peak+.093,y);
     c+=up*wisp*.83+parallax*(1.-up)*.0048;
     vec3 extension=texture2D(ridge,vec2(c,clamp(y,.235,1.)),bias).rgb;
     float cloud=smoothstep(.70,.88,v);
     float line=theta<0.?.61:.554;
     float cut=abs(theta)-line-.013*sin(19.*v)-.004*sin(v*81.);
     float over=mix(smoothstep(-.015,.021,cut),smoothstep(-.068,.036,cut),cloud);
     if(theta>0.) over=mix(smoothstep(-.035,.014,cut),smoothstep(-.14,.054,cut),smoothstep(.3,.45,v));
     if(theta<0.)extension=extension*vec3(.83,.865,.91)+vec3(.002,.004,.008);
     rgb=mix(rgb,extension,over);
     zenith=mix(zenith,smoothstep(.937,1.038,y),over);
     upper=mix(upper,up,over);
   }
   vec3 col=pigment(rgb);
   col=mix(col,vec3(.012,.065,.217),zenith);
   float glow=smoothstep(.29,.64,rgb.r)*smoothstep(.074,.27,rgb.r-rgb.b)*(1.-upper);
   glow*=(1.-smoothstep(-.175,-.068,theta))*(1.-smoothstep(.085,.156,alt));
   col*=1.+.085*glow*sin(clockSec*.46+u*931.+v*22.);
   col+=vec3(.52,.21,.054)*exp(-sunDist*15.);
   col+=vec3(8.3,4.3,1.22)*(1.-smoothstep(.0079,.0093,sunDist));
   return col;
 }
`;
const grade = `
   gl_FragColor=vec4(col,1.);
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
`;
const fixed = `
  varying vec3 world;
  void main(){
    vec4 p = modelMatrix * vec4(position,1.);
    world=p.xyz;
    gl_Position=projectionMatrix * viewMatrix * p;
  }
`;

// Use one continuous grid for sand, backwash and swell. Spacing expands
// offshore so centimetre-scale crests resolve, with a stable far horizon.
function shoreGrid() {
  const geo = new THREE.PlaneGeometry(2,2,360,390);
  const p = geo.attributes.position;
  for(let i=0;i<p.count;i++) {
    const u = p.getX(i), v = (p.getY(i)+1)*.5;
    const z = 4 - 21*v - 7*v**3 - 380*v**31;
    const x = u * (5 + .18*Math.abs(z)) * (1 + .12*u*u + 13*u**8);
    p.setXYZ(i,x,0,z);
  }
  return geo;
}

const breakers = tools+`
 varying vec4 swell;
 varying vec3 waveNormal;
 vec3 ocean(vec2 p,float t) {
   float dist=coast(p), edge=dist-wash(p.x,t);
   float a=breakPhase(p,t);
   float shoal=smoothstep(.19,1.84,edge)*(1.-smoothstep(5.,15.,edge));
   // Gerstner displacement compresses the front and stretches the rear.
   // As the crest enters shallow water, a younger cross swell wrinkles it.
   float envelope=.76+.16*sin(p.x*.67+t*.27)+.11*sin(p.y*.46-p.x*.27-t*.24);
   float wave=sin(a);
   float crest=pow(.5+.5*wave,6.);
   float h=(.119*wave+(.064+(.239+.093*seaAir.x)*shoal)*crest)*envelope;
   h+=.046*sin(1.18*p.x+1.42*p.y-t*1.82+.34*wave)
      +.032*sin(1.08*p.x-2.6*p.y+t*2.38+.49*sin(.94*p.x+.4*t))
      +.017*sin(3.76*p.x+3.42*p.y-t*3.04);
   h+=.036*sin(.47*p.x-.63*p.y+t*.74);
   float sand=-.041*max(0.,dist-1.)+.015*sin(p.x*3.+p.y*4.)*smoothstep(1.,4.,dist);
   float washHeight=-.041*(wash(p.x,t)-1.)+.017;
   float sea=mix(washHeight,-.264+h,smoothstep(.18,1.79,edge));
   float surge=1.-smoothstep(-.82,.6,cos(.91*t+.33*p.x));
   float foamRoll=(.016+.033*surge)*exp(-sq((edge-.09)*6.));
   float pitch=((.081+shoal*(.19+.184*crest))*cos(a)-.148*crest*shoal)*smoothstep(.36,1.7,edge);
   swell=vec4(crest*shoal*envelope,edge,cos(a),surge);
   return vec3(p.x+.16*pitch,mix(sand,sea,smoothstep(-.12,.12,edge))+foamRoll,p.y-pitch);
 }
`;
const waterVertex = breakers+`
 void main(){
   vec2 p=position.xz;
   vec3 right=ocean(p+vec2(.017,0.),clockSec);
   vec3 front=ocean(p+vec2(0.,.017),clockSec);
   world=ocean(p,clockSec);
   waveNormal=normalize(cross(front-world,right-world));
   gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
 }
`;

const waterFragment = tools+sky+reflectionGLSL+`
 varying vec4 swell;
 varying vec3 waveNormal;
 uniform vec4 floatPose;
 uniform vec4 impacts[4];
 uniform vec2 beds[8];
 uniform sampler2D beach;
 vec4 noise4(vec2 p){return texture2D(field,p,-.5);}
 vec2 slope(vec2 p){return 2.*noise4(p).rg-1.;}
 void main(){
   float t=clockSec;
   vec2 p=world.xz;
   vec3 ray=normalize(world-cameraPosition);
   float d=length(world-cameraPosition);
   vec3 gn=normalize(waveNormal);
   if(gn.y<0.)gn=-gn;
   // Short capillary ripples on top of the long waves. Mip filtering
   // gradually integrates subpixel highlights toward the horizon.
   vec2 r1=p*vec2(.142,.37)+vec2(-.037*seaAir.w,-.052*t);
   vec2 r2=mat2(.56,-.28,.42,1.06)*p-vec2(.015,.074)*t;
   vec2 s1=slope(r1);
   vec2 s2=slope(r2+.001*s1);
   vec2 s3=slope(p*vec2(.044,.139)-vec2(.0004,.04)*t);
   vec2 wind=(s1*.058+s2*.046+s3*.086)*vec2(.78,1.39)*(.69+.66*seaAir.x);
   float amplitude=smoothstep(.11,2.41,swell.y);
   float sea=smoothstep(-.06,.04,swell.y);
   float reach=coast(p);
   float irregular=noise4(p*.34).b-.5;
   float wet=smoothstep(1.21,4.16,reach+irregular*.56);
   float retreat=smoothstep(3.46,4.31,reach+irregular*.39)*wet;
   vec3 n=normalize(mix(gn,vec3(0,1,0),.88*smoothstep(8.,47.,d))
                     +vec3(wind.x,0.,wind.y)*mix(.24,1.,amplitude));
   ${rippleSlopes}
   vec3 dry=vec3(0.,1.,0.);
   vec3 scan=vec3(.5,.5,.38);
   float grain=0.;
   if(swell.y<.4){
     // Damp Beach Sand 02 by Dimitrios Savva, Poly Haven CC0.
     // https://polyhaven.com/a/damp_beach_sand_02
     // XY in the shoreline scan stores tangent-space normals, B the
     // diffuse density. A rotated second frequency breaks up tile seams.
     vec2 q=mat2(.954,.3,-.3,.954)*p*.47+.093*irregular;
     vec3 sandMap=texture2D(beach,q).rgb;
     vec3 fineMap=texture2D(beach,mat2(.63,.77,-.77,.63)*p*.86).rgb;
     scan=mix(sandMap,fineMap,.32);
     vec2 bump=(scan.rg-.5)*vec2(2.21,-2.21);
     dry=normalize(vec3(bump.x,1.,bump.y));
     vec3 mirrorN=normalize(mix(vec3(0,1,0),gn,.17)+.026*vec3(s1.x,0.,s1.y));
     n=normalize(mix(normalize(mix(dry,mirrorN,.33+.65*wet)),n,sea));
     grain=noise4(p*2.1).b-.5;
   }
   vec3 reflected=reflect(ray,n);
   float angle=clamp(dot(-ray,n),0.,1.);
   float fresnel=.026+.812*pow(1.-angle,4.35);
   vec3 skyLight=radiance(normalize(vec3(reflected.x,abs(reflected.y),reflected.z)),1.4);
   vec3 trans=mix(vec3(.008,.071,.092),vec3(.008,.029,.082),smoothstep(6.,21.,d));
   float thin=swell.x*(.6+.4*smoothstep(-.5,.52,swell.z));
   trans+=vec3(.009,.17,.179)*thin;
   trans+=vec3(.073,.079,.094)*smoothstep(-.17,.5,n.z);
   vec4 town=projected(world,wind*vec2(.19,.73)+vec2(.0,.004*sin(4.2*p.x+2.83*p.y+t*2.)),-.264);
   skyLight=skyLight*(1.-.91*town.a)+town.rgb*.91;
   vec3 water=mix(trans,skyLight,fresnel);
   // Two lobes model a low sun reflected in rougher water beyond the flats.
   // The broad lobe persists under the broken path of individual glints.
   float drift=length(reflected.xz-lightDir.xz);
   float path=exp(-sq(drift/(.047+.065*amplitude)));
   float gleam=exp(-sq((reflected.y-.0663)/.21));
   float sparkle=exp(-sq(drift/.024)-sq((reflected.y-.0663)/.047));
   // Shadow of the skerry cuts the sun path just below the lantern.
   float offset=world.x+(world.z+51.25)*.1948-13.69;
   float lee=(1.-smoothstep(3.95,7.05,abs(offset)))*(1.-smoothstep(-49.,-29.,world.z));
   path*=1.-lee*.97;
   sparkle*=1.-lee;
   water*=1.-lee*vec3(.31,.246,.127);
   water+=vec3(1.9,.71,.19)*(path*gleam*.54+sparkle*5.8);
   // The lantern has its own much dimmer, vertically stretched reflection.
   vec3 toTower=normalize(vec3(13.69,4.29,-51.25)-world);
   float bearing=reflected.x-toTower.x;
   float lantern=(.53+1.25*pow(.5+.5*cos(t*.59),7.))*step(0.,dot(reflected.xz,toTower.xz));
   water+=vec3(.83,.36,.082)*lantern*exp(-sq(bearing/.011)-sq((reflected.y-toTower.y)/.12));
   // Foam folds round the breaking lip, then herds into streaks in its wake.
   // Local propagation and residual oscillation keep the surface connected.
   vec2 current=p+vec2(-.084*seaAir.w,-.29*t)+.14*vec2(sin(p.y*.89+t),sin(.71*t+p.x));
   vec2 thread=mat2(.71,-.12,.08,1.36)*current;
   vec2 curl=slope(thread*.162);
   float fibers=noise4(.24*thread+.02*curl).b;
   float streak=noise4(.78*thread+.036*curl+wind*.092).b;
   float lace=noise4(thread*vec2(1.65,2.03)+.06*curl+.11*wind).a;
   float fleck=noise4(3.4*thread+.14*wind).a;
   float breaks=.51*fibers+.32*streak+.17*lace;
   float lip=swell.y+(fibers-.5)*.25+(streak-.5)*.088+(lace-.4)*.03;
   float edgeAA=clamp(fwidth(lip),.008,.09);
   float front=(1.-smoothstep(.044,.081+edgeAA,abs(lip-.042)))*(.81+.27*swell.w);
   float trail=1.-smoothstep(.01,.77+.81*swell.w,abs(lip));
   float flood=pow(trail,1.13)*(.34+1.3*breaks);
   float leeward=exp(-sq((swell.z+.54)/.33));
   float topping=smoothstep(.68,1.52,1.29*swell.x+1.5*breaks-.33+leeward*.14);
   float remnant=smoothstep(.46,.86,breaks+.19*leeward)*(1.-smoothstep(2.7,9.,swell.y));
   float foam=max(max(front,flood),max(topping,remnant));
   float lacework=smoothstep(.49,.66,breaks+.15*streak);
   foam=max(foam,lacework*smoothstep(.28,.7,swell.x+.3*leeward));
   foam*=smoothstep(-.061-edgeAA,.023,lip);
   foam*=mix(.24,1.,smoothstep(.12,.89,.45*lace+.26*fleck+.57*breaks+.33*foam));
   // Sheared paint strokes run along the local front, catching light only
   // on its sunward lip. The wet lee below it remains translucent green.
   vec2 brush=mat2(.65,-.29,-.034,1.34)*(current+wind*.16);
   float stroke=noise4(brush*vec2(.17,2.84)+.01*curl).b;
   float ribbon=sin(.71*breakPhase(p,t)+p.x*.64+t*.39);
   float billow=smoothstep(.26,.81,stroke+.11*ribbon);
   float spray=smoothstep(.43,.77,swell.x+.16*leeward);
   float threadLight=smoothstep(.49,.64,.46*billow+.34*streak+.2*lace+.07*swell.x);
   float line=threadLight*smoothstep(.45,.79,1.-abs(swell.z+.39))*spray;
   float distanceFade=1.-smoothstep(15.,52.,d);
   float lobe=smoothstep(.59,.86,stroke+.13*streak+.12*swell.x);
   float plumeEdge=smoothstep(.32,.7,swell.x)*smoothstep(.16,.51,swell.z+.36);
   water=mix(water,water*vec3(.38,.84,.81)+vec3(.009,.074,.091),plumeEdge*.66);
   water+=vec3(.166,.157,.169)*lobe*distanceFade*(.2+.8*spray);
   water+=vec3(.63,.72,.78)*(line*.34+.135*plumeEdge*threadLight);
   foam*=1.-.46*(1.-billow)*smoothstep(.11,.33,swell.y)*spray;
   foam=max(foam,line*.91);
   vec3 bubbles=mix(vec3(.21,.225,.298),vec3(1.04,.74,.56),
     clamp(.32+.34*streak+.12*lace+.18*fleck+.24*swell.x+.29*n.y-.25*n.z,0.,1.));
   bubbles*=.84+.27*front+.18*pow(foam,2.)+.14*swell.w;
   vec3 sand=mix(vec3(.33,.202,.128),vec3(.092,.059,.048),wet);
   float ripple=noise4(p*vec2(.14,.95)).b-.5;
   float rough=clamp(dot(dry,lightDir),0.,1.);
   sand*=clamp(.29+1.51*scan.b+.24*grain+.09*ripple+.92*rough,.13,1.78);
   sand+=vec3(.023,.022,.053)*(.9+.3*grain);
   sand+=skyLight*wet*(.038+.41*fresnel+.29*retreat);
   sand+=vec3(1.2,.44,.16)*path*wet*(.033+.4*wet+.3*retreat);
   // Thin water left behind a retreating bore drains into rivulets.
   float drain=(1.-swell.w)*smoothstep(3.39,4.06,reach+irregular*.34);
   float stream=noise4(p*vec2(.54,.089)+vec2(0.,t*.064)).b;
   sand+=drain*(.07+.24*stream)*skyLight;
   foam=max(foam,(1.-sea)*drain*smoothstep(-1.66,0.,lip)*smoothstep(.68,.86,stream+.19*lace));
   if(d<8.5) {
     float ao=0.;
     for(int j=0;j<8;j++) {
       vec2 v=p-beds[j];
       vec2 under=v+vec2(.22,-1.)*clamp(v.y,0.,.74);
       ao+=.92*exp(-dot(v,v)*34.)+.5*exp(-dot(under,under)*14.-v.y*v.y*2.);
     }
     sand*=max(.16,1.-ao*(.83+.47*ripple));
     sand*=1.-.84*texture2D(groundShade,vec2(.5,.63)+(p-.034*wind)*.125).r;
   }
   ${wakeGLSL}
   vec3 col=mix(sand,water,sea);
   col=mix(col,bubbles,clamp(foam,0.,.97));
   ${rippleFoam}
   float shade=noise4(p*.012-vec2(.026,.006)*seaAir.w).b;
   col*=mix(vec3(.55,.64,.81),vec3(1.12,1.07,1.),smoothstep(.2,.65,shade));
   vec3 haze=mix(vec3(.19,.13,.192),vec3(.45,.24,.178),path);
   col=mix(col,haze,.63*smoothstep(31.,170.,d));
   ${grade}
 }
`;

// A repeatable multiscale slope field, granular sand and cellular foam atlas.
// Generated once, mip-filtered by the GPU toward the horizon.
function fields(rand) {
  const size=384, a=new Uint8Array(size*size*4);
  const grid=32;
  const cells=Array.from({length:grid*grid},()=>[rand(),rand()]);
  const orders=[3,6,12,24,48,96,192];
  const tiles=orders.map(n=>Float32Array.from({length:n*n},()=>rand()-.5));
  function fbm(x,y) {
    let r=0;
    for(let k=0;k<orders.length;k++){
      const n=orders[k], values=tiles[k];
      const px=x*n/size,py=y*n/size,i=px|0,j=py|0;
      const u=px-i,v=py-j;
      const t=u*u*(3-2*u),s=v*v*(3-2*v);
      const next=(i+1)%n, bottom=(j+1)%n*n;
      r+=((1-s)*((1-t)*values[i+j*n]+t*values[next+j*n])+
        s*((1-t)*values[i+bottom]+t*values[next+bottom]))*(.71**k);
    }
    return r;
  }
  const wave=new Float32Array(size*size);
  const clamp=v=>Math.min(255,Math.max(0,v));
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=y*size+x;
    const u=x*grid/size,v=y*grid/size;
    let r=5,second=5;
    for(let j=(v|0)-1;j<=(v|0)+1;j++) for(let k=(u|0)-1;k<=(u|0)+1;k++) {
      const cell=cells[((j+grid)%grid)*grid+(k+grid)%grid];
      const dist=(u-k-cell[0])**2+(v-j-cell[1])**2;
      if(dist<r){second=r;r=dist;}
      else if(dist<second)second=dist;
    }
    wave[i]=fbm(x,y);
    a[i*4+2]=clamp(124+153*wave[i]+52*(rand()-.5));
    a[i*4+3]=clamp(255-750*(Math.sqrt(second)-Math.sqrt(r)));
  }
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=y*size+x;
    const at=(u,v)=>wave[((v+size)%size)*size+((u+size)%size)];
    a[i*4]=clamp(127+860*(at(x+1,y)-at(x-1,y)));
    a[i*4+1]=clamp(127+860*(at(x,y+1)-at(x,y-1)));
  }
  const texture=new THREE.DataTexture(a,size,size);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

// Sea oats bend in gusts. Separate ribbons and sunlit seeds hold their shape
// at glancing angles when a viewer orbits away from the straight-ahead view.
function seaOats(add,rand,contact){
  const pos=[],colors=[],blades=[],paths=[];
  function point(p,col,root,amount,tangent=[0,1,0],width=0){
    paths.push(...tangent,width);
    pos.push(...p);colors.push(...col);blades.push(root,amount);
  }
  const mix=(a,b,t)=>a.map((v,i)=>v*(1-t)+b[i]*t);
  for(const [cx,cz,h] of oatBeds) {
    for(let i=0;i<190;i++) {
      const seed=i<10;
      const a=rand()*6.28, angle=rand()*6.28;
      const x=cx+.3*Math.cos(a)*rand(),z=cz+.139*Math.sin(a)*rand();
      const y0=-.052-.04*Math.max(0,-z-1);
      const lean=(seed?.13:.32)+rand()*(seed?.21:.73);
      const y=h*(.41+.64*rand())*(seed?1.17:1);
      const rx=Math.cos(angle)*lean*y,rz=Math.sin(angle)*lean*y;
      const twist=.45+rand()*2;
      const width=seed?.00177:.004+.0062*rand();
      const saturation=rand();
      const base=[.026,.015,.013];
      const tip=mix([.056,.105,.027],[.53,.227,.071],saturation);
      const glow=rand()**3;
      const stem=t=>[
        x+rx*t*t+.055*t*y,y0+y*(t-(seed?.15:.77)*lean*t*t*t),z+rz*t*t
      ];
      const segments=13;
      const path=[];
      for(let j=0;j<=segments;j++){
        const t=j/segments,b=stem(t),r=width*(1-(seed?.25:1)*t**3);
        const color=mix(base,tip,t**1.38).map(l=>l*(.49+1.43*glow)*(1.+.24*Math.sin(t*twist*3.+angle)));
        const ahead=stem(t+.002),tangent=ahead.map((v,i)=>v-b[i]);
        const spread=(.57+.43*Math.abs(Math.cos(angle+t*twist)))*r;
        const pts=[-1,1].map(sign=>[b,color,x,t*t*y,tangent,sign*spread]);
        if(path.length) {
          const prev=path[j-1];
          for(const k of [prev[0],pts[0],pts[1],pts[1],prev[1],prev[0]])point(...k);
        }
        if (j > 0) {
          // Integrate a soft shadow penumbra down the projected blade.
          // It broadens with elevation and drifts gently under each gust.
          const from=path[j-1][0][0],to=b;
          for(let step=0;step<6;step++){
            const [px,py,pz]=mix(from,to,step/6);
            const alt=py-y0-.044;
            if (alt < 0 || alt > .48) continue;
            const x=(4+px-1.64*alt)*96, z=(5.04+pz+8.2*alt)*96;
            const penumbra=.86+alt*8, thick=(seed?.11:.52)*width*2400/penumbra;
            const ox=Math.round(x),oz=Math.round(z),span=Math.ceil(penumbra);
            if(ox<span||oz<span||ox>=768-span||oz>=768-span)continue;
            for(let dz=-span;dz<=span;dz++)for(let dx=-span;dx<=span;dx++){
              const dist=((ox+dx-x)**2+(oz+dz-z)**2)/(penumbra**2);
              const id=(oz+dz)*768+ox+dx;
              if(dist<1)contact[id]=Math.min(124,contact[id]+thick*(1.-dist)*(1.-dist));
            }
          }
        }
        path.push(pts);
      }
      if(seed)for(let j=0;j<21;j++){
        const t=.86+j*.007,b=stem(t);
        const theta=j*2.4;
        const len=.012+.018*rand();
        const c=mix([.31,.105,.036],[1.35,.69,.19],rand());
        const tip=[b[0]+Math.cos(theta)*.014,b[1]+len,b[2]+Math.sin(theta)*.014];
        const mid=mix(b,tip,.5);
        for(const sign of [-1,1]){
          const m=[mid[0]+.003*sign,mid[1],mid[2]];
          for(const pt of [b,m,tip]) point(pt,c,x,t*t*y);
        }
      }
    }
  }
  bindweed(point);
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute("shade",new THREE.Float32BufferAttribute(colors,3));
  geo.setAttribute("stalk",new THREE.Float32BufferAttribute(paths,4));
  geo.setAttribute("blade",new THREE.Float32BufferAttribute(blades,2));
  add(geo,`
    attribute vec2 blade;
    attribute vec4 stalk;
    varying float side;
    attribute vec3 shade;
    varying vec3 light;
    uniform float clockSec;
    uniform vec4 seaAir;
    void main(){
      vec3 p=position;
      float a=clockSec*1.21+1.49*seaAir.w+p.z-blade.x*2.;
      float flow=.038*sin(a)+.024*sin(1.9*a+blade.x*5.)+.012*sin(3.8*a+blade.x*6.);
      flow=flow*(.86+seaAir.y)+.125*seaAir.x*seaAir.z;
      vec3 axis=normalize(cross(stalk.xyz,cameraPosition-p));
      side=sign(stalk.w);
      p+=axis*stalk.w;
      p.x+=flow*blade.y;
      p.z+=.036*blade.y*sin(a+.71);
      p.y-=abs(flow)*blade.y*.5;
      light=shade*(1.+flow);
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }
  `,`
    varying vec3 light;
    varying float side;
    void main(){
      vec3 col=light*(.73+.31*side+.28*abs(side)+.17*exp(-42.*side*side));
      ${grade}
    }
  `);
}

// Pebble sizes follow a long-tailed distribution. The drifts sit at the
// grass roots, and shells wash up in a thinner line just short of the tide.
function pebbles(add, rand, contact) {
  const pos=[],normal=[],info=[];

  function pebble(x,z,r){
    const a=rand()*Math.PI,dx=Math.cos(a),dz=Math.sin(a);
    const rz=r*(.59+.4*rand()), h=r*(.28+.48*rand());
    const dist=-z+.24*x+.24*Math.sin(.87*x)+.13*Math.sin(2.1*x);
    const height=-.041*Math.max(0,dist-1)+.015*Math.sin(x*3+z*4)*THREE.MathUtils.smoothstep(dist,1,4);
    // Bake soft contact in world-space under larger stones.
    if(r>.013){
      const cx=(4+x)*96,cy=(5.04+z)*96;
      const size=r*96, span=Math.ceil(size*2);
      for(let py=Math.floor(cy-span);py<=cy+span;py++)for(let px=Math.floor(cx-span);px<=cx+span;px++){
        const s=(px-cx)/size+.09, t=(py-cy)/size-.38;
        const q=py*768+px;
        contact[q]=Math.max(contact[q],Math.floor(230*Math.exp(-.88*(s*s+t*t))));
      }
    }
    const variant=rand(), cold=rand();
    const aspect=r>.042?17:7;
    const rings=r>.042?8:3;
    let last=[];
    for(let row=0;row<=rings;row++){
      const points=[];
      const angle=(row/rings)*1.95-.38;
      for(let j=0;j<aspect;j++){
        const az=j*Math.PI*2/aspect;
        const s=Math.cos(az)*Math.cos(angle),t=Math.sin(az)*Math.cos(angle);
        const scale=1+.065*(rand()-.5);
        const q=r*s*scale, w=rz*t*scale;
        const y=Math.sin(angle);
        const n=new THREE.Vector3(s*dx/r-t*dz/rz,y/h,t*dx/rz+s*dz/r).normalize();
        points.push([[x+q*dx-w*dz,height+h*(y-.04),z+w*dx+q*dz],n.toArray(),[variant,cold,y]]);
      }
      if(row)for(let j=0;j<aspect;j++){
        const k=(j+1)%aspect;
        for(const [p,n,v] of [last[j],points[j],last[k],last[k],points[k],points[j]]) {
          pos.push(...p);normal.push(...n);info.push(...v);
        }
      }
      last=points;
    }
  }
  for (const [x,z] of oatBeds) {
    for(let i=0;i<16;i++){
      const t=6.28*rand(), d=.13+.45*rand()**2;
      pebble(x+d*Math.cos(t),z+d*Math.sin(t),.007+.085*rand()**3);
    }
  }
  for (let i=0;i<190;i++){
    const x=(rand()-.5)*8;
    const z=-3.7+.17*Math.cos(2*x)+.63*(rand()-.5);
    pebble(x,z,.003+.017*rand()**3);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute("normal",new THREE.Float32BufferAttribute(normal,3));
  geo.setAttribute("info",new THREE.Float32BufferAttribute(info,3));
  const common="varying vec3 xyz, nrm, data;";
  add(geo,common+`
    attribute vec3 info;
    void main(){
      xyz=position; nrm=normal; data=info;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }
  `,common+tools+`
    void main(){
      vec3 n=normalize(nrm);
      vec3 mat=mix(vec3(.12,.078,.047),vec3(.071,.071,.096),data.y);
      float scatter=texture2D(field,xyz.xz*3.1).b;
      vec3 col=mat*(.15+1.09*data.x)*(.47+.75*scatter)*(.7+.45*n.y);
      col+=mat*vec3(4.5,1.99,.57)*max(0.,dot(n,lightDir));
      vec3 ray=normalize(xyz-cameraPosition);
      vec3 reflection=reflect(ray,n);
      float polish=pow(max(0.,dot(reflection,lightDir)),39.);
      col+=vec3(.86,.43,.26)*polish*(.31+.47*scatter);
      col+=vec3(.033,.024,.041)*(.23+.77*max(0.,n.y));
      col*=smoothstep(-.21,.43,data.z);
      ${grade}
    }
  `);
  return lookup(contact,768,768);
}

// Gulls circle the point. A broad pinion curls only on the return stroke.
// Position, bank, flapping and glide are continuous through every orbit.
function gulls(add) {
  const p=[],bird=[],shade=[];
  for(let i=0;i<5;i++){
    function point(a,c) { p.push(...a); bird.push(i); shade.push(c); }
    for(const sign of [-1,1]) {
      function wing(u,v) {
        const span=u*.59;
        const lead=.075+.052*Math.sin(u*3.8)-.156*u*u*u;
        const chord=(.173+.019*Math.sin(u*6.28))*Math.sqrt(1.-u**4);
        const camber=.023*Math.sin(Math.PI*v);
        return [sign*span,.02+.075*Math.sin(u*3.14)-.042*u*u+camber,lead-v*chord];
      }
      for(let k=0;k<14;k++)for(let m=0;m<3;m++){
        for(const [x,y] of [[0,0],[0,1],[1,0],[0,1],[1,0],[1,1]]) {
          point(wing((k+x)/14,(m+y)/3),k<10?.78:0.);
        }
      }
      for(const [x,y,z] of [[0,0,-.135],[.077,0,-.239],[0,.043,-.22]])point([sign*x,y,z],.55);
    }
    const body=new THREE.SphereGeometry(1,14,8).scale(.054,.062,.199).toNonIndexed();
    const head=new THREE.SphereGeometry(.044,8,5).translate(0,.043,.172).toNonIndexed();
    const beak=new THREE.ConeGeometry(.021,.118,6).rotateX(Math.PI*.5).translate(0,.043,.217).toNonIndexed();
    for(const geo of [body,head,beak]) {
      const pos=geo.attributes.position;
      for(let j=0;j<pos.count;j++)point([pos.getX(j),pos.getY(j),pos.getZ(j)],geo===beak?.23:.79);
      geo.dispose();
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
  geo.setAttribute("bird",new THREE.Float32BufferAttribute(bird,1));
  geo.setAttribute("shade",new THREE.Float32BufferAttribute(shade,1));
  const mesh=add(geo,`
    uniform float clockSec;
    uniform vec4 seaAir;
    attribute float bird, shade;
    varying float light;
    void main() {
      float t=clockSec;
      float a=t*.086+bird*.109-2.17+.023*seaAir.w;
      vec3 p=position;
      float u=abs(p.x);
      float flutter=.12+.88*smoothstep(.09,.91,sin(1.09*t+bird*2.31));
      float lift=sin(10.1*t+bird*2.02-u*2.59);
      float bank=.34*sin(t*.66+bird*2.59)+.21;
      float roll=bank+sign(p.x)*flutter*(.081+.72*lift);
      p.xy=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*p.xy;
      vec2 course=normalize(vec2(-sin(a),cos(a)*.39));
      p.xz=mat2(course.y,-course.x,course.x,course.y)*p.xz;
      p.xz+=vec2(cos(a)*36.,sin(a)*13.)+vec2(sin(3.9*bird)*3.,-20.-3.25*bird);
      p.y+=4.38+bird*.38+.5*sin(t*.76+bird*1.74)+.58*seaAir.y;
      light=shade*(.32+.51*abs(roll));
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }
  `,`
    varying float light;
    void main(){
      vec3 col=vec3(.073,.044,.077)+vec3(.28,.163,.067)*light;
      ${grade}
    }
  `);
  mesh.frustumCulled=false;
}

// Back-solve the crest at each droplet's birth. A droplet follows a ballistic
// arc after release instead of staying glued to a moving translucent plane.
function spindrift(add,rand){
  const geometry=new THREE.InstancedBufferGeometry();
  const tile=new THREE.PlaneGeometry(2,2);
  geometry.setAttribute("position",tile.attributes.position);
  geometry.setIndex(tile.index);
  const seeds=[];
  for(let i=0;i<6100;i++)seeds.push(rand()*21-10.5,rand(),rand(),rand());
  geometry.setAttribute("seed",new THREE.InstancedBufferAttribute(new Float32Array(seeds),4));
  const mist=add(geometry,breakers+`
    attribute vec4 seed;
    varying vec2 disk;
    varying float intensity;
    void main(){
      float age=fract(clockSec*(1.56+.69*seed.z)+seed.y)*.45;
      float t=clockSec-age;
      vec2 p=vec2(seed.x,.26*seed.x-8.7);
      float goal=tau*(floor((breakPhase(p,t)-1.5)/tau)+step(.53,seed.w)) + 1.5;
      p.y+=(breakPhase(p,t)-goal)/1.35;
      p.y+=(breakPhase(p,t)-goal)/1.35;
      vec3 lip=ocean(p,t);
      float rising=smoothstep(4.79,6.3,coast(p))*(1.-smoothstep(9.9,12.51,coast(p)));
      float release=smoothstep(.28,.88,swell.x)*rising;
      float plume=.5+.5*sin(p.x*4.7+.9*t+sin(11.*p.x-t));
      float v=.47+1.49*seed.z*plume+.39*seaAir.x;
      vec3 air=vec3(seaAir.z*seaAir.x*(.39+.66*seed.w),v-4.905*age,.71+.62*seed.y);
      vec4 q=viewMatrix*vec4(lip+air*age,1.);
      float dust=smoothstep(.27,.87,seed.y);
      float size=mix(.009,.036,dust)*(.71+.58*seed.z)*release;
      q.xy+=position.xy*size*vec2(1.2,.91);
      disk=position.xy;
      intensity=release*(.79-.66*dust)*smoothstep(0.,.04,age)*(1.-smoothstep(.21,.44,age));
      gl_Position=projectionMatrix*q;
    }
  `,`
    varying vec2 disk;
    varying float intensity;
    void main(){
      vec3 col=vec3(1.61,1.05,.78);
      ${grade}
      gl_FragColor.a=intensity*pow(max(0.,1.-dot(disk,disk)),2.);
    }
  `);
  mist.frustumCulled=false;
  mist.material.transparent=true;
  mist.material.side=THREE.FrontSide;
  mist.material.depthWrite=false;
}

function lookup(data,w,h){
  const tex=new THREE.DataTexture(data,w,h,THREE.RedFormat);
  tex.minFilter=tex.magFilter=THREE.LinearFilter;
  tex.needsUpdate=true;
  return tex;
}

export function createWorld(scene,renderer) {
  let seed=85943;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const uniforms={
    beds:{value:oatBeds.map(([x,z])=>new THREE.Vector2(x,z))},
    clockSec:{value:0}, clouds:{value:null},ridge:{value:null},
    seaAir:{value:new THREE.Vector4(.6,.5,.8,0)},
    field:{value:fields(rand)}, loaded:{value:0},
  };
  const loader=new THREE.TextureLoader();
  const ready=Promise.all([
    loader.loadAsync("/assets/inlet-gold.webp").then(skyMap=>{
      skyMap.colorSpace=THREE.SRGBColorSpace;
      skyMap.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
      uniforms.clouds.value=skyMap;
    }),
    loader.loadAsync("/assets/inlet-shrine.webp").then(cove=>{
      cove.colorSpace=THREE.SRGBColorSpace;
      cove.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
      uniforms.ridge.value=cove;
    }),
    loader.loadAsync("/assets/study-walnut.webp").then(wood=>{
      wood.wrapS=wood.wrapT=THREE.RepeatWrapping;
      wood.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      uniforms.spar={value:wood};
    }),
    loader.loadAsync("/assets/sunset-littoral.webp").then(beach=>{
      beach.wrapS=beach.wrapT=THREE.RepeatWrapping;
      beach.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      uniforms.beach={value:beach};
    }),
  ]);
  const add=(geometry,vertexShader,fragmentShader)=>{
    const mesh=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
      vertexShader,fragmentShader,uniforms,side:THREE.DoubleSide
    }));
    scene.add(mesh);
    return mesh;
  };
  const dome=add(new THREE.SphereGeometry(800,48,28),fixed,tools+sky+`
    void main(){
      vec3 col=radiance(normalize(world-cameraPosition),0.);
      ${grade}
    }
  `);
  dome.material.depthWrite=false;
  dome.renderOrder=-10;
  const railway=coastLine(scene,renderer,uniforms.clockSec,uniforms.seaAir);
  Object.assign(uniforms,railway.uniforms);
  const stone=skipping(scene,uniforms,breakers,grade);
  add(shoreGrid(),waterVertex,waterFragment);
  const contact=new Uint8Array(768*768);
  const hook=tidePath(add,contact);
  const float=netFloat(scene,hook,uniforms,tools+sky,grade);
  seaOats(add,rand,contact);
  uniforms.groundShade={ value:pebbles(add,rand,contact) };
  gulls(add);
  spindrift(add,rand);
  return {
    ready:Promise.all([ready,float.ready]), event:railway.event, notice:railway.notice,
    locate(...args){return float.locate(...args)||stone.locate(...args);},
    subject(name,pt) {
      if(name==="float")return float.position(pt);
      if(name==="beacon")return pt.set(13.69,5.61,-51.25);
      if(name==="shore")return pt.set(-1.88,-.264,-5.76);
      if(["train","boat"].includes(name) && railway.notice(pt)===name)return pt;
    },
    update(t,dt,camera,subject,air) {
      uniforms.clockSec.value=t;
      uniforms.seaAir.value.set(air?.wind??.6,air?.gust??.5,air?.direction??.8,air?.phase??t*.6);
      dome.position.copy(camera.position);
      float.update(t,air);
      stone.update(t);
      railway.update(t,camera);
    },
    dispose() { railway.dispose(); }
  };
}

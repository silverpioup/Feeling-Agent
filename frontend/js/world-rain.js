import { weatherDoll } from "./world-keepsakes.js";
import { seasonalWindow } from "./world-season.js";
import * as T from "three";
import { mergeGeometries } from "/vendor/BufferGeometryUtils.js";
import { roomDraft } from "./world-draft.js";

import { receiver } from "./world-radio.js";
import { harbourSet } from "./world-wharf.js";

const PI = Math.PI, TAU = 2 * PI;
const V = (x, y, z) => new T.Vector3(x, y, z);
const finish = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
const screenVertex = `
varying vec2 uv0;
void main() {
  uv0 = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
}`;
// Layers of raindrops in metres, anchored to the glass. A falling bead gathers
// water, pauses, then leaves a narrow clear path in the mist and satellite drops.
const paneVertex = `
varying vec4 clip;
varying vec3 world;
void main(){
  world = (modelMatrix*vec4(position,1.)).xyz;
  clip = projectionMatrix*viewMatrix*vec4(world,1.);
  gl_Position=clip;
}`;
const paneShader = `
uniform sampler2D outside;
uniform sampler2D randomness;
uniform float time, flash, rain;
uniform vec4 flow;
uniform vec2 pixel;
varying vec4 clip;
varying vec3 world;
vec4 noise(vec2 id) {return texture2D(randomness,(mod(id,256.)+.5)/256.);}
vec4 bead(vec2 p, float radius, float fade) {
  vec2 n = p/max(radius,.001);
  float d = dot(n,n);
  float coverage = (1.-smoothstep(.63,1.15,d))*fade;
  return vec4(n*coverage,coverage,0.);
}
vec4 scatter(vec2 p) {
  vec4 r = noise(floor(p));
  vec2 c = fract(p)-.5+(r.xy-.5)*.65;
  float age=fract(time*(.03+.114*r.y)+r.w*11.);
  float wet=smoothstep(0.,.13,age)*(1.-smoothstep(.55,1.,age));
  return bead(c,(.047+.127*r.w*r.w)*(.58+.56*wet),(.11+.86*r.z)*(.38+.76*wet)*rain);
}
vec4 drip(vec2 p, float t) {
  float lane = noise(vec2(floor(p.x),29.)).z;
  // Integrate a positive, pulsing velocity. A bead pins briefly to a
  // defect in the glass before rolling on along its fixed, winding track.
  float path=p.y;
  float age=t*(.145+.43*lane)+lane*47.;
  p.y+=age-.069*sin(age*13.);
  vec4 r = noise(floor(p));
  vec2 c = fract(p)-.5;
  c.x += (r.x-.5)*.53+.047*sin(path*13.+r.z*14.)+.017*cos(path*48.);
  float head = c.y;
  // Absorb the next stationary pearl as the two menisci touch.
  float spacing=path*7.+lane;
  vec2 pearl=vec2(c.x,(fract(spacing)-.5)*1.15);
  float gap=(fract(spacing-7.*head)-.5)/7.;
  float gather=1.-smoothstep(.005,.056,abs(gap));
  float radius = (.065+.091*r.z+.027*gather)*(.68+.47*rain);
  float len = 8.-smoothstep(-.02,.027,head)*3.;
  vec4 drop=bead(c*vec2(1.,len),radius,1.);
  float trail = (1.-smoothstep(.15,.49,c.y))*smoothstep(.0,.025,c.y);
  float line = 1.-smoothstep(.016,.117,abs(c.x));
  drop+=bead(pearl,.052+.022*r.z,(1.-gather)*smoothstep(-.025,.0,-head)*
    (1.-smoothstep(.26,.49,abs(head))));
  vec2 trailPoint = vec2(c.x, (fract(path*21.)-.5)*.29);
  vec4 remnant = bead(trailPoint,.03+.035*r.z,trail);
  drop += remnant;
  drop.w = line*trail;
  drop.y += .28*line*trail;
  return drop*smoothstep(.08,.42,r.w+.44*rain-.28);
}
// Random impacts on the pane. Each crown spreads out into separate beads,
// then the centre flattens and begins creeping down under gravity.
vec4 strike(vec2 p) {
  vec2 cell=floor(p);
  float k=.39*time+noise(cell).x;
  vec4 r=noise(cell+floor(k)*83.);
  vec2 q=fract(p)-.5+.58*(r.xy-.5);
  float age=fract(k);
  q.y+=.081*age*age;
  float crown=1.-exp(-41.*age);
  float life=smoothstep(0.,.018,age)*(1.-smoothstep(.24,.94,age));
  vec4 n=bead(q,.046+.024*crown-.017*age,life);
  if(age<.17) {
    float spoke=sin(7.*atan(q.y,q.x)+r.z*31.);
    float ring=abs(length(q)-.19*crown);
    float edge=(1.-smoothstep(.002,.019,ring))*smoothstep(-.35,.71,spoke);
    n+=vec4(normalize(q+vec2(.0001))*edge,edge,0.)*(1.-smoothstep(.0,.17,age));
  }
  return n*smoothstep(.47,.71,r.w*rain);
}
// Optical streaks are stretched along the falling velocity. Anchor the
// changing slant to each streak's centre so a gust cannot shear the sky.
float shower(vec2 p,float speed,float density,float slope) {
  vec2 a=vec2(p.x-flow.y*.85,p.y+time*speed)*vec2(29.,6.8)*density;
  vec4 r=noise(floor(a)+speed*32.);
  vec2 q=fract(a)-.5+.4*(r.xy-.5);
  float edge=abs(q.x+q.y*slope*4.26);
  float breadth=max(.032,.49*fwidth(a.x));
  float line=(1.-smoothstep(.0,breadth,edge))*(1.-smoothstep(.05,.288,abs(q.y)));
  return line*r.z*r.z*smoothstep(.14,.54,r.w+.33*rain-.19);
}

void main() {
  vec2 uv = clip.xy/clip.w*.5+.5;
  vec2 p = world.xy;
  vec4 a = drip(p*vec2(10.1,.911),time*.61+flow.y*.22);
  vec4 b = drip(p*vec2(21.8,2.18)+41.6,time*.74+flow.y*.37);
  float wipe = min(1.,a.w+b.w);
  vec4 fine = scatter(p*51.)*.68+scatter(p*24.+21.3);
  vec4 n = a+b+(fine+strike(p*8.))*(1.-wipe);
  n.z = min(n.z,1.);
  vec2 offset = n.xy * vec2(-.075,-.089);
  // Simulate a lens focused at the window, with small, sharp inverted
  // images of distant lights in the refracting beads.
  float blur = mix(.00138,.00035, max(n.z, wipe*.72))/pixel.y;
  // Rain ripples in the water film, plus fine wind-driven streaks outside.
  float slope=flow.w*flow.z*.22;
  float fineRain=shower(p,3.83,1.,slope)+.7*shower(p+62.,2.04,1.76,slope*1.42);
  vec2 ray = uv + offset + vec2(.00011*sin(p.y*27.+p.x*94.),0.);
  vec3 outsideColor = vec3(0.);
  vec2 v = vec2(.91,.42);
  for(int i=0;i<11;i++){
    v=mat2(-.737,-.676,.676,-.737)*v;
    outsideColor += textureLod(outside,ray+v*(sqrt(float(i)+.17)*.302)*pixel*blur,
      max(.0,log2(max(1.,blur))-.97)).rgb;
  }
  outsideColor /= 11.;
  vec3 dir = normalize(world-cameraPosition);
  vec3 color = outsideColor * vec3(.962,.99,1.04);
  color *= 1.-smoothstep(.065,.426,dir.y)*.23;
  color += (.025+.141*rain)*fineRain*vec3(.49,.68,1.);
  color += vec3(.005,.010,.016)*exp(-16.*abs(dir.y+.038));
  color += vec3(.001,.003,.006)*(1.-max(wipe,n.z));
  color *= (1.+flash*.24)*(1.-n.z*.55 + n.y*.48);
  color += flash*vec3(.026,.047,.081)*smoothstep(-.2,.23,dir.y);
  color += vec3(.22,.45,.89) * smoothstep(.31,.71,-n.y);
  color += vec3(.77,1.21,1.72) * smoothstep(.39,.81,dot(n.xy,vec2(.26,-1.)));
  color += vec3(.041,.057,.082)*max(0.,n.y);
  float angle = 1.-abs(dir.z);
  // Image of the warm reading lamp in the glass, at its mirrored depth.
  vec2 reflected = p + dir.xy*vec2(.33)/max(.15,-dir.z)+offset*.6;
  vec2 delta = reflected-vec2(-.534,1.108);
  float glow = exp(-8.*length(delta));
  vec3 warm = vec3(1.,.415,.088);
  color += warm*(.118+.65*n.z)*glow;
  color += warm*.173*(1.-smoothstep(.122,.23,length(delta*vec2(1.,.86))));
  color += vec3(.024,.042,.06)*angle;
  color *= smoothstep(.71,.954,p.y);
  gl_FragColor = vec4(color,1.);
  ${finish}
}`;

function furnish(scene, ivy, bindings, veneer, draft) {
  const batches = new Map();
  const phong = (color, shininess=21, specular=0x302725, map=null) =>
    new T.MeshPhongMaterial({color, shininess, specular, map});
  const grain = veneer;
  grain.wrapS=grain.wrapT=T.RepeatWrapping;
  // Preserve the distribution of ornaments independently of the wood map.
  let seed=5194;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const wood=phong(0xfbdcb6,26,0x866c5b,grain);
  const stain=phong(0xcfae93,16,0x625977,grain);
  const espresso=phong(0x231913,17);
  const bronze=phong(0x5c3d20,94,0xc39355);
  const brass=phong(0xab793e,97,0xffe2aa);
  const black=phong(0x151624,33,0x595758);
  const metal=phong(0x45516a,55,0x939ad0);
  const paper=phong(0xddc8a9,7,0x121001);
  paper.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      float page=sin(vViewPosition.y*4740.-vViewPosition.z*27.);
      diffuseColor.rgb*=.78+.12*page;`);
  };
  const turquoise=phong(0x658484,54,0xffd6a8);
  const wax=phong(0xefe3d2,52,0xffdfaf);
  const panel=phong(0x51454a,9);
  // Soft occlusion and diffuse spill beneath the window mouldings. The
  // wide lobe on polished timber follows the reflected lamp as the eye moves.
  function timber(shader) {
    shader.uniforms.flow=draft.flow;
    shader.vertexShader="varying vec3 roomPosition;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>","#include <begin_vertex>\nroomPosition=position;");
    shader.fragmentShader="uniform vec4 flow; varying vec3 roomPosition;\n"+shader.fragmentShader.replace(
      "#include <opaque_fragment>",`
        vec3 p=roomPosition;
        vec3 viewRay=normalize(p-cameraPosition);
        vec3 lampTint=vec3(1.,.369,.066);
        // The broken reflections in the bay throw soft bands of cool light
        // into the room. Mask it by the mullions and the window recess.
        float projected=p.x-.16*p.z;
        float ripple=sin(22.*projected-flow.y*2.3+sin(p.z*11.+flow.y*3.));
        float reflectedSky=.54+.23*ripple+.19*sin(46.*projected+p.z*14.+flow.y*4.);
        float clearPane=smoothstep(.015,.18,min(abs(projected+.39),abs(projected-.965)));
        vec3 blue=vec3(.011,.026,.059)*reflectedSky*clearPane;
        if(p.y<.005) {
          vec2 ground=p.xz;
          vec2 towardsWindow=p.xz + viewRay.xz*.47/max(.18,-viewRay.y);
          float windowDistance=abs(towardsWindow.y+1.36);
          float spill=exp(-1.9*windowDistance);
          float edge=min(abs(towardsWindow.x+.39),abs(towardsWindow.x-.965));
          vec3 reflection=vec3(.018,.044,.094)*spill*(.66+.34*smoothstep(.016,.075,edge));
          vec2 lampPos=ground+viewRay.xz*1.16/max(.15,-viewRay.y)-vec2(-.534,-1.059);
          float reflected=exp(-1.8*length(lampPos*vec2(1.65,.77)));
          reflection+=lampTint*.22*reflected;
          outgoingLight*=.49;
          outgoingLight+=reflection*(.54+diffuseColor.r)+blue*exp(-abs(p.z+.42)*1.91);
          outgoingLight*=.35+.65*smoothstep(-1.32,-.53,p.z);
        } else if(p.y>.75) {
          float back=smoothstep(-1.25,-1.08,p.z);
          float d=length((p.xz-vec2(-.515,-1.059))*vec2(1.,.66));
          outgoingLight*=.44+.56*back;
          vec2 reflection=p.xz+viewRay.xz*.37/max(.12,-viewRay.y)-vec2(-.515,-1.059);
          outgoingLight += lampTint*exp(-6.*d)*(.16+.32*diffuseColor.r);
          outgoingLight += lampTint*.11*exp(-5.*length(reflection*vec2(1.,.28)));
          outgoingLight += blue*(1.-smoothstep(.751,.758,p.y));
        } else {
          float occlusion=.35+.65*smoothstep(.0,.29,min(p.y,.7-p.y));
          float edge=abs(fract(p.x/.76+.5)-.5)*.76;
          outgoingLight*=occlusion*(.37+.63*smoothstep(.015,.129,edge));
          outgoingLight+=vec3(.0011,.002,.0044)*occlusion;
        }
        #include <opaque_fragment>
      `);
  }
  wood.onBeforeCompile=stain.onBeforeCompile=panel.onBeforeCompile=timber;
  const warm= new T.MeshBasicMaterial({color:new T.Color(2.7,1.25,.42)});
  function add(g,m,x=0,y=0,z=0,rx=0,ry=0,rz=0) {
    if(g.index){ const indexed=g;g=g.toNonIndexed();indexed.dispose(); }
    if(rx)g.rotateX(rx);
    if(ry)g.rotateY(ry);
    if(rz)g.rotateZ(rz);
    g.translate(x,y,z);
    if(!batches.has(m))batches.set(m,[]);
    batches.get(m).push(g);
  }
  function box(m,x,y,z,w,h,d,ry=0) {
    const geo=new T.BoxGeometry(w,h,d);
    if(m.map===grain) {
      const {uv,normal}=geo.attributes;
      const offset=random();
      for(let i=0;i<uv.count;i++){
        uv.setXY(i,uv.getX(i)*(Math.abs(normal.getX(i))>.5 ? d : w)*1.65,
          uv.getY(i)*(Math.abs(normal.getY(i))>.5 ? d : h)*1.96+offset);
      }
    }
    add(geo,m,x,y,z,0,ry);
  }
  function lathe(m,x,y,z,points,n=42) {
    add(new T.LatheGeometry(points.map(([r,h])=>new T.Vector2(r,h)),n),m,x,y,z);
  }
  function tube(m,points,radius=.002,segments=10) {
    const curve=new T.CatmullRomCurve3(points.map(p=>V(...p)));
    add(new T.TubeGeometry(curve,segments,radius,6),m);
  }
  function band(m,x,y,z,r,radius=.002) {
    add(new T.TorusGeometry(r,radius,5,34),m,x,y,z,PI*.5);
  }
  const contact = new T.ShaderMaterial({
    vertexShader:screenVertex, transparent:true,depthWrite:false,
    fragmentShader:`varying vec2 uv0;
      void main(){ vec2 d=2.*uv0-1.;
        gl_FragColor=vec4(.005,.002,.001,.94*(1.-smoothstep(.09,.97,dot(d,d))));
        ${finish}
      }`,
  });
  const ao=(x,y,z,w,d)=>add(new T.PlaneGeometry(w,d),contact,x,y+.0008,z,-PI*.5);
  // Floor and wainscoting beneath the brass-edged, double-glazed picture window.
  box(espresso,0,-.054,1,11,.1,9);
  for(let i=0;i<34;i++){
    const z=i*.185-1.3;
    const shift=(i%3)*.81;
    for(let j=-2;j<3;j++)box(i%5 ? stain : wood, j*2.61+shift,-.024,z,2.608,.048,.183);
  }
  const sill=.752;
  box(panel,0,.35,-1.42,10,.78,.18);
  box(stain,0,.068,-1.29,10,.135,.06);
  box(stain,0,.591,-1.25,10,.15,.17);
  box(black,0,.659,-1.09,10,.05,.411);
  box(stain,0,.687,-1.1,10,.059,.498);
  box(wood,0,sill-.021,-1.1,10,.042,.52);
  box(bronze,0,sill-.043,-.844,10,.004,.009);
  for(let i=-4;i<=4;i++){
    box(stain,i*.76,.335,-1.3,.068,.409,.04);
    box(bronze,i*.76+.031,.335,-1.278,.002,.409,.004);
    box(stain,i*.76+.38,.158,-1.298,.689,.035,.038);
    box(stain,i*.76+.38,.524,-1.298,.689,.035,.038);
    for(const sign of [-1,1]){
      box(stain,i*.76+sign*.046,.34,-1.301,.023,.348,.03);
    }
  }
  for (const x of [-3.57,-2.05,-.39,.965,2.445,3.92]){
    const width = x===-.39 ? .043 : .066;
    box(black,x,2,-1.35,width,2.58,.097);
    box(metal,x-width*.44,2,-1.299,.004,2.58,.01);
    box(espresso,x+.004,2,-1.297,width*.70,2.58,.009);
    box(bronze,x+width*.46,2,-1.298,.003,2.58,.008);
  }
  for(const y of [sill+.035,2.15,3.08]){
    box(black,0,y,-1.35,10,.059,.105);
    box(metal,0,y+.021,-1.294,10,.004,.012);
    box(espresso,0,y,-1.29,10,.034,.014);
    box(bronze,0,y-.029,-1.304,10,.006,.016);
  }
  box(black,0,.77,-1.26,10,.035,.062);
  box(bronze,0,.788,-1.24,10,.002,.004);
  for(const s of [-1,1]) {
    box(panel,s*4.2,1.59,1,.26,3.23,5.4);
    box(stain,s*4,1.7,-1.249,.54,3.5,.315);
  }
  box(panel,0,3.18,.9,10,.22,6.4);

  // Ribbed washi egg on a low three-legged frame. A continuous warped
  // surface carries the fibres so they remain still when the lens moves.
  const lampX=-.534, lampZ=-1.059, cy=1.108;
  const hoop=phong(0x402d1e,22);
  for(let i=0;i<3;i++){
    const a=i*2.0944+.45;
    const pt=(r,y)=>[lampX+r*Math.cos(a),y,lampZ+r*Math.sin(a)];
    tube(hoop,[pt(.131,sill+.002),pt(.114,sill+.012),pt(.073,.901),pt(.065,.918)],.0049,16);
    const foot=pt(.131,sill+.005);
    add(new T.SphereGeometry(.008,10,8),bronze,...foot);
  }
  ao(lampX,sill,lampZ,.42,.41);
  tube(black,[[lampX,.954,lampZ],[-.594,.756,-1.12],[-1.12,.756,-1.17],[-1.27,.756,-1.235]],.003);
  const paperSkin=new T.ShaderMaterial({
    vertexShader:screenVertex,side:T.DoubleSide,
    fragmentShader:`varying vec2 uv0;
      float rnd(vec2 q){return fract(sin(dot(mod(q,133.),vec2(91.173,13.727)))*5123.419);}
      void main(){
        vec2 t=uv0;
        float f=t.y*27.+.025*sin(t.x*37.8+t.y*9.);
        float rib=1.-.38*(1.-smoothstep(.021,.084,abs(fract(f+.5)-.5)));
        float sticks=smoothstep(.0,.017,abs(fract(6.*t.x+.5)-.5));
        float paper=.87+.17*rnd(floor(t*vec2(973.,1287.)))+.08*rnd(floor(t*vec2(136.,481.)));
        float light=pow(max(.0,sin(3.141593*t.y)),.62);
        vec3 dye=mix(vec3(.96,.213,.044),vec3(2.14,.973,.315),light);
        gl_FragColor=vec4(dye*paper*rib*(.73+.27*sticks)*(.77+.42*light),1.);
        ${finish}
      }`
  });
  const profile=[];
  for(let i=0;i<=162;i++){
    const k=i/162, a=(k-.5)*2.54;
    profile.push([.184*Math.cos(a)*(.986+.014*Math.cos(k*27*TAU+PI))*(1.-.13*(k-.5)),.213*Math.sin(a)]);
  }
  lathe(paperSkin,lampX,cy,lampZ,profile,88);
  for(let i of [0,162]){
    const [r,y]=profile[i];
    band(hoop,lampX,cy+y,lampZ,r,.005);
    add(new T.CircleGeometry(r,44),espresso,lampX,cy+y,lampZ,i?-PI/2:PI/2);
  }
  tube(hoop,[[lampX-.069,cy+.201,lampZ],[lampX-.048,cy+.255,lampZ],
    [lampX+.047,cy+.255,lampZ],[lampX+.069,cy+.201,lampZ]],.0034,22);
  const lamp=new T.PointLight(0xffb56e,1.67,3.45,1.65);
  lamp.position.set(lampX,1.095,lampZ+.04);
  scene.add(lamp);
  // A low additive halo with no white rectangle, depth-tested against the shade.
  const bloom=new T.Mesh(new T.PlaneGeometry(1.13,.95),new T.ShaderMaterial({
    vertexShader:screenVertex,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
    fragmentShader:`varying vec2 uv0;
      void main(){vec2 p=uv0-.5;
        gl_FragColor=vec4(1.,.327,.049,.34*exp(-21.*dot(p,p)));}`
  }));
  bloom.position.set(lampX,cy,lampZ+.21);
  scene.add(bloom);

  const leather=[phong(0x7a4a48),phong(0x66826c),phong(0x365a7b),phong(0xb39868)];
  const jacket=phong(0xffeeee,39,0x5c4733,bindings);
  function stack(x,y,z,n) {
    ao(x,y,z,.494,.372);
    for(let i=0;i<n;i++){
      const h=.027+random()*.027;
      const width=.217+random()*.082;
      const angle=random()*.53-.265;
      const cover=leather[i%4];
      box(paper,x,y+h*.5,z,width-.009,h,.176,angle);
      for(const s of [0,1])box(cover,x,y+h*s,z,width,.004,.184,angle);
      box(cover,x+.089*Math.sin(angle),y+h*.5,z+.089*Math.cos(angle),width,h,.012,angle);
      const spine=new T.PlaneGeometry(width,h,1,10);
      const {position,uv}=spine.attributes;
      const band=Math.floor(random()*12);
      for(let j=0;j<position.count;j++){
        const u=uv.getX(j),v=uv.getY(j);
        position.setZ(j,.0048*Math.sin(v*PI));
        uv.setXY(j,(band+.02+.96*v)/12,.01+.98*u);
      }
      spine.computeVertexNormals();
      add(spine,jacket,x+.0954*Math.sin(angle),y+h*.5,z+.0954*Math.cos(angle),0,angle);
      y+=h+.004;
    }
  }
  stack(-.924,sill,-1.025,5);
  stack(1.028,sill,-1.025,4);
  stack(-1.89,sill,-1.031,3);

  function tea(x,z,mat) {
    ao(x,sill,z,.193,.157);
    lathe(wood,x,sill,z,[[.079,0],[.081,.007],[0,.008]]);
    const y = sill+.008;
    lathe(mat,x,y,z,[[0,0],[.035,0],[.036,.004],[.047,.009],[.051,.015],[.053,.033],[.053,.088],[.055,.101],[.054,.104],
      [.051,.105],[.048,.104],[.047,.081],[0,.02]]);
    band(brass,x,y+.101,z,.053,.0013);
    band(bronze,x,y+.013,z,.051,.0009);
    band(mat,x,y+.029,z,.05271,.0017);
    lathe(espresso,x,y+.091,z,[[.049,0],[0,.0001]]);
    tube(mat,[[x+.047,y+.083,z],[x+.085,y+.081,z],[x+.094,y+.055,z],
      [x+.076,y+.026,z],[x+.045,y+.021,z]],.0076,20);
  }
  tea(.342,-.956,wax);
  const radio=receiver(scene,veneer);
  ao(.499,sill,-1.159,.355,.218);
  tea(-.301,-1.063,turquoise);
  // A brass tea spoon beside the saucer.
  box(brass,.201,.757,-.923,.126,.004,.008,.43);
  add(new T.SphereGeometry(.016,22,12).scale(1,.23,.74),brass,.14,.756,-.894,0,.43);
  ao(.201,sill,-.917,.214,.057);

  draft.tea(scene,.342,.854,-.956,.295,[.8,.9,1.06],.8);
  draft.tea(scene,-.301,.854,-1.062,.264,[1.16,.95,.82],3.6);


  // Trailing pothos. Each blade bends about its midrib; paler lateral veins
  // pick up the warmer room light on the underside.
  const green = new T.MeshPhongMaterial({vertexColors:true,side:T.DoubleSide,shininess:22,
    specular:0x39403b,map:ivy,alphaTest:.54});
  green.onBeforeCompile=shader=>{
    shader.vertexShader="varying vec2 leafUV;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\n leafUV=uv;");
    shader.fragmentShader="varying vec2 leafUV;\n"+shader.fragmentShader.replace(
      "#include <color_fragment>",`#include <color_fragment>
      vec2 p=leafUV;
      p=fract(p*2.);
      float x=abs(p.x-.5);
      float d=(p.y+x*.24+.016*sin(p.x*6.+p.y*17.));
      float speckle=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
      float veins=pow(.5+.5*cos(d*64.),8.)*exp(-x*2.);
      diffuseColor.rgb*=.92+.09*speckle+veins*.065;
      diffuseColor.rgb+=vec3(.013,.018,.006)*exp(-122.*x);
      `);
  };
  const stemMat=phong(0x668435);
  draft.foliage(stemMat);
  draft.foliage(green);
  function leaf(base,tip,w,c) {
    const dir=tip.clone().sub(base), length=dir.length();
    const side=V(dir.y,-dir.x,.36*length*Math.sin(base.x*16.+base.y*22.)).normalize();
    const geo=new T.PlaneGeometry(1,1,6,10);
    const pos=geo.attributes.position;
    const colors = [];
    const variant=Math.floor(4*Math.abs(Math.sin(119.2*base.y+312.6*base.x)))%4;
    for(let i=0;i<pos.count;i++){
      const s=i%7/3-1, p=Math.floor(i/7)/10;
      const blade=Math.sin(Math.pow(p,.69)*PI);
      const point=base.clone().addScaledVector(dir,p-.09).addScaledVector(side,w*s);
      geo.attributes.uv.setXY(i,((s*.481+.5)+variant%2)*.5,(.987-p*.967+Math.floor(variant/2))*.5);
      point.z += blade*w*(.16+.37*Math.abs(s)) - p*p*length*.21;
      point.y += Math.sin(p*PI)*length*.11;
      pos.setXYZ(i,point.x,point.y,point.z);
      const col=c.clone().lerp(new T.Color(.94,.98,.91),.86).multiplyScalar((.69+p*.46)*(s>0?.96:1.08));
      colors.push(col.r,col.g,col.b);
    }
    geo.setAttribute("color",new T.Float32BufferAttribute(colors,3));
    geo.computeVertexNormals();
    add(geo,green);
  }
  function tendril(x,y,z,count,angle) {
    const pts=[];
    const origin=V(x,y,z);
    for(let j=0;j<count;j++){
      const s=j%2?1:-1;
      const dy=.054*j;
      const p=origin.clone().add(V(dy*angle+.039*Math.sin(j*.65),-dy,.03*Math.cos(j*.58)));
      pts.push(p.toArray());
      const tip=p.clone().add(V(s*(.024+.076*random()),-.053-.075*random(),.015+random()*.07));
      const c=new T.Color().setHSL(.21+random()*.054,.46+random()*.17,.123+random()*.111);
      leaf(p,tip,.023+.036*random(),c);
    }
    tube(stemMat,pts,.002,36);
  }
  tendril(.487,2.449,-1.061,14,.14);
  tendril(.751,2.356,-1.02,19,.035);
  tendril(.326,2.65,-1.11,14,.137);
  tendril(-1.19,2.32,-.93,20,-.02);
  tendril(-.91,2.58,-1.05,13,.091);
  tendril(1.02,2.55,-1.083,23,-.09);
  tendril(.645,2.47,-1.025,9,-.15);
  function plant(x,z,mat) {
    lathe(mat,x,sill,z,[[0,0],[.071,0],[.079,.008],[.103,.164],[.105,.189],[.102,.192],[.095,.19],[.09,.14],[0,.14]]);
    for(let i=0;i<5;i++)band(mat,x,sill+.02+.022*i,z,.081+.0036*i,.0022);
    ao(x,sill,z,.37,.33);
    const root=V(x,sill+.145,z);
    for(let i=0;i<24;i++) {
      const angle=i*2.4;
      const reach=.036+.12*random();
      const start=root.clone().add(V(reach*Math.sin(angle),.081+.27*random(),reach*Math.cos(angle)));
      const to=start.clone().add(V(.16*Math.sin(angle),.11-.29*random(),.15*Math.cos(angle)));
      tube(stemMat,[root.toArray(),V(.31*start.x+.69*x,sill+.213,z).toArray(),start.toArray()],.0018,8);
      leaf(start,to,.04+.036*random(),new T.Color().setHSL(.23+random()*.06,.6,.10+.14*random()));
    }
  }
  plant(.728,-1.16,turquoise);
  plant(-1.38,-1.047,bronze);
  plant(1.827,-.983,espresso);

  // Gathered floor-length curtains at the edges of the window bay.
  for(const s of [-1,1]){
    const textile=new T.PlaneGeometry(1,1,82,29);
    const pos=textile.attributes.position;
    for(let i=0;i<pos.count;i++){
      const u=pos.getX(i)+.5,v=pos.getY(i)+.5;
      const y=.021+2.96*v;
      const x=1.33+.86*u-.226*Math.sin(6.5*v+2.2)*(1.-u);
      const f=u*35+Math.sin(v*5.+x*7.)*.5;
      pos.setXYZ(i,s*x,y,.061*Math.cos(f)+.019*Math.sin(2.*f)-.662);
    }
    textile.computeVertexNormals();
    const cloth=phong(0x87757a,4,0x282128);
    cloth.side=T.DoubleSide;
    draft.drape(textile,1.12);
    scene.add(new T.Mesh(textile,cloth));
  }
  // Return the panelling and the window seat along both side walls.
  // Soft lights in the reading niches give the room depth at grazing angles.
  const cushion=phong(0x695155,6,0x131115);
  for(const s of [-1,1]){
    box(espresso,4.02*s,.358,.36,.1,.716,3.14);
    for(let j=0;j<12;j++)box(stain,3.95*s,.36,-1.12+j*.254,.052,.699,.023);
    box(wood,3.96*s,.751,.33,.16,.06,3.08);
    box(bronze,3.89*s,.704,.33,.027,.013,3.08);
    box(wood,3.726*s,.183,.017,.52,.366,1.8);
    box(stain,3.712*s,.384,.017,.612,.045,1.88);
    for(const z of [-.595,.017,.629]) {
      box(cushion,s*3.72,.458,z,.591,.108,.607);
      box(bronze,s*3.457,.203,z,.031,.019,.087);
    }
    const x=3.91*s;
    box(bronze,4.028*s,1.605,.02,.082,.43,.158);
    box(brass,3.94*s,1.511,.02,.208,.042,.036);
    lathe(bronze,x,1.49,.02,[[.02,0],[.071,.045],[.067,.063]],24);
    lathe(warm,x,1.55,.02,[[.068,0],[.069,.28],[.055,.283]],28);
    for(const y of [1.56,1.822]) band(brass,x,y,.02,.068,.004);
    const sconce=new T.PointLight(0xffb66b,.86,2.45,1.6);
    sconce.position.set(3.63*s,1.72,.02);
    scene.add(sconce);
  }
  for(const [material,parts] of batches) {
    const g = mergeGeometries(parts);
    for(const part of parts) part.dispose();
    scene.add(new T.Mesh(g,material));
  }
  const sky = new T.DirectionalLight(0x91c3ff,1.44);
  sky.position.set(.4,1.3,-1.97);
  const fill = new T.DirectionalLight(0xbddaff,.59);
  fill.position.set(-.6,.88,1.3);
  scene.add(sky,fill,new T.HemisphereLight(0xbad9ff,0x69516b,.88));
  return {sky,radio};
}

export function createWorld(scene,renderer) {
  let seed=80021;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const loader = new T.TextureLoader(), pending = [];
  function colour(name, room="rain") {
    let done;
    pending.push(new Promise(resolve=>{ done=resolve; }));
    const tex=loader.load("/assets/"+room+"-"+name+".webp",done,undefined,done);
    tex.colorSpace=T.SRGBColorSpace;
    tex.anisotropy=4;
    return tex;
  }
  const harbour=colour("shiore");
  harbour.wrapS=T.MirroredRepeatWrapping;
  const draft=roomDraft("rain");
  const port=harbourSet(renderer,draft,harbour,colour("fronts"));
  const {city,timer}=port;
  const seasonal=seasonalWindow(scene,true),doll=weatherDoll(scene);
  pending.push(doll.ready);
  const {sky,radio}=furnish(scene,colour("ivy"),colour("foil","study"),colour("walnut","study"),draft);
  const pixels=Uint8Array.from({length:256*256*4},()=>random()*256);
  const randomness=new T.DataTexture(pixels,256,256);
  randomness.needsUpdate=true;
  const target=new T.WebGLRenderTarget(752,752,{
    type:renderer.extensions.has("EXT_color_buffer_float")?T.HalfFloatType:T.UnsignedByteType,
    generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,
  });
  const uniforms={
    outside:{value:target.texture}, randomness:{value:randomness}, time:timer,
    pixel:{value:new T.Vector2(1/752,1/752)},flash:{value:0},flow:draft.flow,rain:{value:.7},
  };
  const glass=new T.Mesh(new T.PlaneGeometry(10,2.56),new T.ShaderMaterial({
    uniforms,vertexShader:paneVertex,fragmentShader:paneShader,
  }));
  glass.position.set(0,1.99,-1.389);
  scene.add(glass);
  scene.background=new T.Color(0x151a22);
  const buffer=new T.Vector2();
  return {
    ready:Promise.all(pending),
    locate(...args){return doll.locate(...args)||radio.locate(...args);},
    subject(name,pt,t,air) {
      if(name==="teru")return doll.position(pt);
      if(name==="radio")return pt.set(.499,.859,-1.159);
      if(name==="tower")return pt.set(3.6,4.63,-19);
      if(name==="launch" && port.notice(pt,t,air)==="launch")return pt;
    },
    event:port.event, notice:port.notice,
    update(t,dt,camera,subject,air){
      draft.update(t,air);
      seasonal(t,air);
      doll.update(t,air);
      radio.update(t);
      const storm=t%37.-21.;
      // A broad cloud glow only, with no strobe or rapid contrast shift.
      const flash=air?.flash ?? Math.exp(-storm*storm*6.);
      uniforms.rain.value=air?.rain ?? .66+.23*Math.cos(t*.4);
      uniforms.flash.value=flash;
      sky.intensity=1.44+flash*.76;
      renderer.getDrawingBufferSize(buffer);
      const h=buffer.y,w=buffer.x;
      if(h<1||w<1)return;
      if(target.width!==w||target.height!==h){
        target.setSize(w,h);
        uniforms.pixel.value.set(1/w,1/h);
      }
      port.update(t,camera,uniforms.rain.value);
      const prev=renderer.getRenderTarget();
      const clear=renderer.autoClear;
      try {
        renderer.autoClear=true;
        renderer.setRenderTarget(target);
        renderer.render(city,camera);
      } finally {
        renderer.setRenderTarget(prev);
        renderer.autoClear=clear;
      }
    },
    dispose(){
      target.dispose();
      port.dispose();
      randomness.dispose();
      city.traverse(obj=>{
        if(obj.isInstancedMesh)obj.dispose();
        obj.geometry?.dispose();
        obj.material?.dispose();
      });
    },
  };
}

import { readingLamp } from "./world-keepsakes.js";
import { ephemera } from "./world-ephemera.js";
import { readingNook } from "./world-nook.js";
import { bindery } from "./world-bindery.js";
import { seasonalWindow } from "./world-season.js";
// A walnut reading room. All distances in metres. The far skyline is
// sampled by direction only, through a physically recessed sash window.
import * as T from "three";
import { GLTFLoader } from "/vendor/GLTFLoader.js";
import { mergeGeometries } from "/vendor/BufferGeometryUtils.js";
import { roomDraft } from "./world-draft.js";

const root = "/assets/study-";
const tau = Math.PI * 2;
const V = (x,y,z) => new T.Vector3(x,y,z);
const standard = (color, extra) => new T.MeshStandardMaterial({color, ...extra});

export function createWorld(scene, renderer) {
  const load = new T.TextureLoader(), gltf = new GLTFLoader();
  const draft = roomDraft("lamp");
  const seasonal=seasonalWindow(scene);
  const pending = [], time = draft.clock;
  let seed = 1337;
  function rand() {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function texture(name, raw=false) {
    let complete;
    pending.push(new Promise(resolve => complete = resolve));
    const tex = load.load((name.startsWith("/")?name:root+name) + ".webp", complete, undefined, complete);
    tex.wrapS = tex.wrapT = T.RepeatWrapping;
    tex.anisotropy = 4;
    tex.colorSpace = raw ? T.NoColorSpace : T.SRGBColorSpace;
    return tex;
  }
  function prop(name, build) {
    pending.push(gltf.loadAsync(root + name + ".glb").then(({scene: item}) => {
      item.traverse(o => {
        if (!o.isMesh) return;
        o.receiveShadow = true;
        o.castShadow = !o.material.transparent;
        if (o.material.map) o.material.map.anisotropy = 4;
      });
      build(item);
    }));
  }
  function mesh(geo, mat, x=0, y=0, z=0) {
    const obj = new T.Mesh(geo, mat);
    obj.receiveShadow = obj.castShadow = true;
    obj.position.set(x,y,z);
    scene.add(obj);
    return obj;
  }
  const batches = new Map();
  // Project grain along the longest axis of each board. Preserve detail at
  // end faces, even on the thin strips of moulding inside the window.
  function board(mat,x,y,z,w,h,d,angle=0) {
    let geo = new T.BoxGeometry(w,h,d);
    const {position:p,normal:n,uv}=geo.attributes;
    const a=rand(),b=rand();
    for(let i=0;i<p.count;i++){
      const vertical = Math.abs(n.getY(i)) < .5;
      const u = Math.abs(n.getX(i))>.5 ? p.getZ(i) : p.getX(i);
      const v = vertical ? p.getY(i) : p.getZ(i);
      const turn = h>w && vertical;
      uv.setXY(i,(turn?v:u)*.76+a, (turn?u:v)*.94+b);
    }
    geo.rotateY(angle).translate(x,y,z);
    if(!batches.has(mat)) batches.set(mat,[]);
    batches.get(mat).push(geo);
  }
  function consolidate() {
    for(const [mat, list] of batches) {
      mesh(mergeGeometries(list),mat);
      for (const g of list) g.dispose();
    }
    batches.clear();
  }
  function place(item,x,y,z,angle=0,scale=1) {
    item.position.set(x,y,z);
    item.scale.setScalar(scale);
    item.rotation.y = angle;
    scene.add(item);
  }

  const wood = standard(0xc09a79,{map:texture("walnut"),normalMap:texture("walnut-n",true),roughness:.38});
  const trim = wood.clone(); trim.color.setHex(0x754533);
  const ivory=standard(0x958674,{roughness:.9});
  const shade=standard(0x271d18);
  const brass=standard(0xd29a53,{roughness:.28,metalness:.72});
  const linen=texture("linen"), weave=texture("linen-n",true);
  const camellia=texture("camellia");
  camellia.wrapS=T.ClampToEdgeWrapping;
  camellia.wrapT=T.ClampToEdgeWrapping;
  const skyline=texture("shanghai");
  const dusk=texture("twilight");
  dusk.wrapS=T.MirroredRepeatWrapping; dusk.wrapT=T.ClampToEdgeWrapping;
  skyline.mapping=T.EquirectangularReflectionMapping;
  scene.background=new T.Color(0x262139);
  scene.environment=skyline;
  scene.environmentIntensity=.36;
  scene.fog=new T.FogExp2(0x584357,.021);

  const ground=standard(0xbb9d8a,{map:texture("floor"),normalMap:texture("floor-n",true),
    roughness:.43, normalScale:new T.Vector2(.38,.38)});
  ground.map.repeat.set(2.5,2.5); ground.normalMap.repeat.copy(ground.map.repeat);
  const floor = mesh(new T.PlaneGeometry(8,9),ground,0,-.003,0);
  floor.rotation.x=-Math.PI/2;
  floor.castShadow=false;
  // A short pile, stitched selvedge and loose wool fringe. The textile
  // sits flush with the companion's ground contact plane at world y=0.
  const rugMap=texture("rug");
  const wool=standard(0xe4caba,{map:rugMap,bumpMap:rugMap,bumpScale:.0015,roughness:.98});
  const rug=mesh(new T.PlaneGeometry(2.55,1.7),wool,0,0,.18);
  rug.rotation.x=-Math.PI/2;
  rug.castShadow=false;
  const tassels=[];
  for(let sign of [-1,1])for(let j=0;j<452;j++){
    const d=-.662+j*.00372, len=.039+.012*Math.sin(j*2.3);
    tassels.push(new T.PlaneGeometry(len,.0027).rotateX(-Math.PI/2)
      .rotateY(.144*Math.cos(j*.793)).translate((1.274+len/2)*sign,-.001,d));
  }
  const threads=mesh(mergeGeometries(tassels),standard(0x998368,{roughness:1}));
  threads.castShadow=false;
  tassels.forEach(g=>g.dispose());
  // Broad indirect light loses energy beneath the furniture. Local
  // occlusion stays anchored at the points where legs meet the parquet.
  const falloff= new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:`varying vec2 v;void main(){v=2.*uv-1.;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 v;
      void main(){ float d=dot(v,v);
        gl_FragColor=vec4(.001,.0005,.0004,.77*max(0.,exp(-4.2*d)-.016)); }`
  });
  const shadeAt=(x,z,w,h)=>{
    const o=mesh(new T.PlaneGeometry(w,h).rotateX(-Math.PI/2),falloff,x,.0009,z);
    o.castShadow=o.receiveShadow=false;
  };
  shadeAt(-.78,-1,2.51,1.5);
  shadeAt(-1.47,-1.94,5.2,.89);
  // Room shell, wainscoting, coves and window sill.
  board(ivory,0,3.07,.2,7,.09,6.5);
  for(const s of [-1,1]){
    board(ivory,3.24*s,1.5,.24,.11,3.1,6.6);
    board(wood,3.17*s,.47,.26,.1,.94,6.65);
    for(let i=0;i<14;i++) board(trim,3.11*s,.47,-2.75+i*.44,.03,.92,.042);
    for(const y of [.08,.94,2.94]) board(wood,3.10*s,y,.22,.1,.061,6.5);
  }
  const back=-2.46;
  board(ivory,-1.87,1.51,back,3.46,3.1,.12);
  board(ivory,2.485,1.51,back,1.94,3.1,.12);
  board(wood,.69,.373,back,1.704,.75,.12);
  board(wood,.69,2.78,back,1.704,.59,.12);
  for(const x of [-.125,1.525]) board(wood,x,1.58,-2.37,.105,1.96,.2);
  for(const y of [.746,2.501]) board(wood,.69,y,-2.37,1.76,.101,.2);
  for(const x of [-.053,.263,1.07,1.456]) {
    board(trim,x,1.603,-2.389,.041,1.72,.075);
    board(wood,x,1.603,-2.348,.018,1.72,.023);
  }
  for(const y of [.815,1.971,2.416]) board(trim,.7,y,-2.383,1.56,.039,.07);
  board(wood,.71,.77,-2.2,1.92,.067,.49);
  board(trim,.71,.724,-2.068,1.89,.04,.18);
  const town = new T.ShaderMaterial({
    uniforms:{town:{value:dusk},time},side:T.DoubleSide,
    vertexShader:`varying vec3 P;
      void main(){P=(modelMatrix*vec4(position,1.)).xyz;
      gl_Position=projectionMatrix*viewMatrix*vec4(P,1.);}`,
    fragmentShader:`varying vec3 P;
    uniform sampler2D town;
    uniform float time;
    void main(){
      vec3 d=normalize(P-cameraPosition);
      vec2 uv=vec2(.415+atan(d.x,-d.z)*.976, .342+asin(d.y)*1.9);
      if(uv.y<.175)uv.y=.175*exp((uv.y-.175)*5.714);
      // Cloud strata drift at different velocities above the ridgeline.
      float sky=smoothstep(.46,.68,uv.y);
      uv.x+=sky*(.013*sin(.18*time)+.033*sin(.096*time+uv.y*2.));
      vec3 c=texture2D(town,uv).rgb;
      c=mix(c,vec3(.079,.084,.281),smoothstep(.91,1.28,uv.y));
      float city=1.-smoothstep(.25,.4,uv.y);
      float twinkle=sin(1345.*uv.x+2.3*time)*cos(193.67*uv.y-time);
      c+=city*vec3(1.,.52,.13)*max(0.,c.r-.28)*(.64+.46*twinkle);
      c*=vec3(1.14,.818,.867);
      // A commuter train on the slope, occluded by the nearer sash.
      vec2 track=vec2(d.x+.023*cameraPosition.x,d.y+.062+(.012*d.x)+.009*(cameraPosition.y-1.35));
      float z=track.y;
      float rail=1.-smoothstep(.0016,.0023,abs(z+.0027));
      float pole=(1.-smoothstep(.03,.054,abs(fract(track.x*9.)-.43)))*step(z,0.);
      c=mix(c,vec3(.055,.042,.085),.81*max(rail,pole));
      c*=1.-.31*(1.-smoothstep(-.012,-.002,z));
      float train=mod(.040*time+.36,1.19)-track.x;
      if(z>0. && z<.017 && train>0. && train<.34){
        float car=fract(train/.085);
        float body=smoothstep(.0,.018,car)*(1.-smoothstep(.947,.988,car));
        vec3 paint=mix(vec3(.148,.161,.267),vec3(.855,.515,.407),smoothstep(.014,.017,z));
        if(z<.005)paint=vec3(.341,.038,.019);
        if(z>.006&&z<.012&&car>.078&&car<.928)paint=mix(paint,vec3(1.82,1.,.439),step(.28,fract(car*9.)));
        c=mix(c,paint,body);
      }
      vec3 light=vec3(-.49,1.33,-4.12);
      vec3 h=normalize(light-cameraPosition);
      float reflection=length(d-h);
      c+=vec3(1.,.41,.105)*(.018+.04*exp(-reflection*6.));
      gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`
  });
  const outside = mesh(new T.PlaneGeometry(2.7,2.4),town,.69,1.62,-2.54);
  outside.castShadow=false;

  // Two folds of fabric with anchored stitching at the ceiling rail.
  const curtain = standard(0xc7583b,{map:linen,normalMap:weave,roughness:.9,side:T.DoubleSide});
  curtain.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <color_fragment>",`
      #include <color_fragment>
      vec2 thread=vMapUv;
      float edge=1.-smoothstep(.019,.023,thread.x);
      float pass=1.-smoothstep(.0014,.0028,abs(thread.x-.031));
      float embroidery=1.-smoothstep(.002,.0036,abs(thread.x-.059-.011*cos(thread.y*189.)));
      float glint=1.-smoothstep(.006,.019,length(vec2(thread.x-.06,.049*(fract(thread.y*30.)-.5))));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.55,.22,.043),.56*max(pass,max(edge,embroidery*.63)));
      diffuseColor.rgb+=vec3(.079,.033,.028)*glint;
      diffuseColor.rgb*=.78+.26*thread.y;
    `);
  };
  const fabric = new T.PlaneGeometry(1,1,84,21);
  const cloth = fabric.attributes.position;
  for(let i=0;i<cloth.count;i++){
    const u=cloth.getX(i)+.5,v=cloth.getY(i)+.5;
    const tie=Math.exp(-((v-.399)**2)*15);
    const lobe=u*tau*7.3+.26*Math.sin(u*19)+.43*v;
    const x=.91+.39*tie+.91*u-.18*tie*u;
    const z=-1.94+(.058-.025*tie)*Math.cos(lobe)+.033*Math.sin(v*5.);
    cloth.setXYZ(i,x,.085+2.57*v+.022*Math.sin(lobe)*(1-v),z);
  }
  fabric.computeVertexNormals();
  mesh(fabric,curtain);
  draft.drape(fabric,.88);
  // A lighter voile lifts in front of the sash, behind the heavy velvet.
  const voile=new T.PlaneGeometry(1,1,52,30);
  const { position: net,uv: hem }=voile.attributes;
  for(let i=0;i<net.count;i++){
    const u=hem.getX(i),v=hem.getY(i);
    const f=u*23.+v*2.+.37*Math.cos(9*u+4*v);
    net.setXYZ(i,.87+.39*Math.sin((1-v)*Math.PI*.75)+u*.36,
      .84+1.81*v+.014*Math.sin(f)*(1-v),-2.145+.025*Math.cos(f));
  }
  voile.computeVertexNormals();
  const gauze=standard(0xe5d1b9,{map:linen,normalMap:weave,roughness:1,side:T.DoubleSide,
    transparent:true,opacity:.41,depthWrite:false,emissive:0x373553});
  gauze.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <map_fragment>",`
      #include <map_fragment>
      float stitch=1.-smoothstep(.004,.009,abs(vMapUv.x-.014));
      diffuseColor.a+=.28*stitch+.28*(1.-smoothstep(.016,.021,vMapUv.y));
    `);
  };
  mesh(voile,gauze).castShadow=false;
  draft.drape(voile,1.27);
  board(brass,.81,2.662,-1.94,2.12,.03,.03);

  // The bookcase has six levels. One shelf holds older leather folios.
  const backZ=-2.123;
  const levels=[.39,.753,1.112,1.475,1.873,2.244,2.62];
  board(trim,-1.694,1.37,-2.32,3.1,2.74,.066);
  for(const x of [-3.147,-2.36,-1.62,-.866,-.13]) {
    board(wood,x,1.34,backZ,.05,2.68,.411);
    board(trim,x,1.34,-1.914,.065,2.7,.023);
    board(wood,x,1.34,-1.901,.038,2.7,.013);
  }
  for (const y of [...levels,.055]) {
    board(wood,-1.64,y,backZ,3.07,.038,.425);
    board(trim,-1.64,y-.008,-1.915,3.09,.048,.027);
    board(wood,-1.64,y+.01,-1.891,3.08,.014,.016);
  }
  const pileY=bindery(texture,mesh,board,levels,brass,wood,trim);
  prop("library",books=>{
    const assets = books.children.slice();
    const groups=new Map();
    for(const j of [1]) {
      let x=-.826;
      for(let i=0;i<14;i++) {
        const book=assets[(i+3*j)%assets.length];
        const h=.218+.082*rand();
        const w=.028+.018*rand();
        if(x+w>-.175) break;
        book.position.set(x+w*.51,levels[j]+.021,-1.958+.031*rand());
        book.scale.set(w/.039,h/.237,1);
        book.rotation.z=.014*(rand()-.5);
        book.updateMatrixWorld(true);
        book.traverse(o=>{
          if(!o.isMesh)return;
          const geo=o.geometry.clone().applyMatrix4(o.matrixWorld);
          if(!groups.has(o.material)) groups.set(o.material,[]);
          groups.get(o.material).push(geo);
        });
        x+=w+.002;
      }
    }
    for(const [mat,geos] of groups) {
      const g=mergeGeometries(geos);
      mesh(g,mat);
      geos.forEach(item=>item.dispose());
    }
    books.traverse(o=>o.geometry?.dispose());
  });
  prop("timepiece",o=>place(o,-.52,1.132,-2.047,.04,1.37));
  const nook=readingNook({mesh,board,prop,wood,trim,brass,linen,weave,shadeAt,scene});
  prop("plant",o=>{
    const leaves=new Set();
    o.traverse(item=>{
      if(!item.isMesh || !/stem|leaves/.test(item.name)) return;
      if(leaves.has(item.material)) return;
      leaves.add(item.material);
      draft.foliage(item.material);
    });
    place(o,1.03,.802,-2.171,-.17,.674);
  });


  const surface=.872, lampX=-.475, lampZ=-.912;
  board(wood,-.772,surface-.032,-.955,1.61,.063,.774);
  board(trim,-.772,surface-.076,-.955,1.57,.039,.74);
  board(brass,-.772,surface-.057,-.954,1.615,.003,.776);
  board(wood,-.772,surface-.198,-.99,1.52,.032,.637);
  board(wood,-.77,surface-.14,-.99,1.51,.122,.622);
  for(const x of [-1.44,-.137])for(const z of [-1.268,-.679]) {
    shadeAt(x,z,.26,.25);
    board(wood,x,.603,z,.084,.236,.084);
    const leg = new T.LatheGeometry([[.026,.055],[.031,.07],[.027,.126],[.033,.372],
      [.041,.422],[.04,.45],[.028,.463],[.03,.478],[.042,.49]].map(([r,y])=>new T.Vector2(r,y)),24);
    mesh(leg,wood,x,0,z);
    mesh(new T.CylinderGeometry(.028,.02,.062,24),brass,x,.031,z);
    mesh(new T.TorusGeometry(.039,.003,8,32).rotateX(Math.PI/2),brass,x,.451,z);
  }
  for(const x of [-.309,-.77,-1.221]){
    board(trim,x,surface-.15,-.659,.434,.123,.051);
    board(wood,x,surface-.15,-.638,.404,.096,.03);
    for(const s of [-1,1]) {
      mesh(new T.CylinderGeometry(.019,.019,.006,32).rotateX(Math.PI/2),brass,x+s*.047,surface-.144,-.619);
      board(brass,x+s*.047,surface-.15,-.604,.009,.01,.032);
    }
    mesh(new T.CylinderGeometry(.006,.006,.112,24).rotateZ(Math.PI/2),brass,x,surface-.15,-.59);
  }
  // Framed wood reliefs made of successive, individually cut layers.
  // Recess the landscape behind walnut rails and a fine brass fillet.
  const paper = standard(0xe5cda5,{map:linen,roughness:.9});
  const hills = [0xa58c6b,0x726d5c,0x47544b,0x233735].map(c=>standard(c,{roughness:.91}));
  const gilt = standard(0xe19c48,{metalness:.47,roughness:.45});
  function landscape(side, z, width, offset) {
    const cy=1.763, h=.87, x=side*3.151;
    board(trim,x,cy,z,.055,h,width);
    board(brass,x-.03*side,cy,z,.008,h-.063,width-.063);
    board(paper,x-.036*side,cy,z,.007,h-.079,width-.079);
    for (const sign of [-1,1]) {
      board(wood,x-.035*side,cy+sign*(h-.022)/2,z,.039,.026,width);
      board(wood,x-.035*side,cy,z+sign*(width-.022)/2,.039,h,.026);
    }
    const disk = new T.CircleGeometry(.093,48).rotateY(-side*Math.PI/2);
    mesh(disk,gilt,x-.04*side,cy+.135,z+.16*width*side);
    const w=width*.5-.103;
    hills.forEach((mat,i)=>{
      const edge=new T.Shape();
      edge.moveTo(-w,-.33);
      for(let k=0;k<=64;k++){
        const u=(k/32-1)*w;
        const theta=u*5.+offset+i*1.13;
        const y=.061-i*.082+.057*Math.sin(theta)+.035*Math.sin(2.2*theta)+.008*Math.sin(theta*8.);
        edge.lineTo(u,y);
      }
      edge.lineTo(w,-.33);
      const layer = new T.ShapeGeometry(edge).rotateY(-side*Math.PI/2);
      mesh(layer,mat,x-(.042+i*.0018)*side,cy,z);
    });
  }
  landscape(-1,-.54,1.49,.8);
  landscape(1,-.994,.77,2.3);
  landscape(1,-.126,.77,.1);
  ephemera({mesh,board,surface,wood,trim,brass,linen,weave,print:camellia,photo:texture("/assets/inlet-gold"),pileY});
  consolidate();

  function imprint(shader,code,stage="#include <color_fragment>") {
    shader.uniforms.album={value:camellia};
    shader.uniforms.origin={value:V(lampX,surface,lampZ)};
    shader.vertexShader="varying vec3 engraving;uniform vec3 origin;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>", "#include <begin_vertex>\nengraving=(modelMatrix*vec4(position,1.)).xyz-origin;");
    shader.fragmentShader="varying vec3 engraving;uniform sampler2D album;\n"+shader.fragmentShader
      .replace(stage,stage+"\n"+code);
  }
  const reading=readingLamp(scene,V(lampX,surface,lampZ));
  pending.push(reading.ready);
  prop("desk",o=>{
    o.traverse(item=>{
      if(!item.isMesh) return;
      const mat = item.material;
      if(mat.name.includes("Fluted")) {
        reading.addShade(item);
        // Treat the pleated diffuser as thin fabric, lit by a filament.
        item.castShadow=false;
        mat.side=T.DoubleSide;
        mat.onBeforeCompile = shader=>{
          shader.uniforms.flame=reading.power;
          shader.fragmentShader="uniform float flame;\n"+shader.fragmentShader;
          imprint(shader,`
            float height=clamp((engraving.y-.337)/.223,0.,1.);
            float phi=atan(engraving.x,engraving.z);
            float fold=.77+.23*sin(phi*78.);
            float t=fract(.379+phi*.629);
            vec3 print=texture2D(album,vec2(.008+.478*t,.015+.956*height)).rgb;
            vec3 dye=clamp(1.-print*vec3(1.29,1.67,2.13),0.,1.);
            float band=abs(height-.516);
            float stitch=1.-smoothstep(.006,.012,abs(band-.432));
            float threads=.954+.046*cos(height*711.+4.*sin(447.*phi));
            float rim=1.-.51*smoothstep(.38,.52,band);
            float lace=1.-.50*stitch;
            vec3 silk=1.-(.089+.279*(1.-smoothstep(.11,.52,height)))*dye*(1.-smoothstep(.346,.49,abs(t-.5)));
            diffuseColor.rgb*=silk*lace*.62;
            totalEmissiveRadiance=vec3(2.03,.836,.198)*flame*silk*silk*lace*fold*threads*rim*(.81+.22*height);
          `,"#include <emissivemap_fragment>");
        };
      }
      if(mat.name.includes("Silk") || mat.name.includes("Burnish"))item.castShadow=false;
      if(mat.name.includes("Pages")){
        mat.side=T.DoubleSide;
        mat.color.setHex(0xfff8ec);
        mat.onBeforeCompile = shader=>{
          imprint(shader,`
            vec2 p=mat2(.97,-.24,.24,.97)*(vec2(engraving.x,-engraving.z)-vec2(.345,.017));
            vec2 book=vec2(.5)+p/vec2(.296,.217);
            vec3 ink=texture2D(album,book).rgb;
            diffuseColor.rgb*=ink*(.78+.22*smoothstep(.0,.017,abs(p.x)));
          `);
        };
      }
      if(mat.name.includes("Ivory")){
        mat.color.setHex(0xfff5df);
        mat.roughness=.145;
        mat.onBeforeCompile = shader=>{
          imprint(shader,`
            vec3 p=engraving-vec3(.148,0.,.147);
            float theta=atan(p.x,p.z);
            float u=fract(.5+theta*.47746);
            float h=clamp((p.y-.021)/.067,0.,1.);
            vec3 decal=texture2D(album,vec2(.027+.425*u,h)).rgb*vec3(1.07,1.44,1.86);
            float inside=1.-smoothstep(.043,.052,length(p.xz));
            float band=smoothstep(.0,.09,h)*(1.-smoothstep(.91,1.,h));
            float overlap=1.-smoothstep(.38,.49,abs(u-.5));
            diffuseColor.rgb*=mix(vec3(1.),decal*decal,band*overlap*inside*.89);
            diffuseColor.rgb*=mix(vec3(1.),vec3(.04,.28,.23),1.-smoothstep(.0008,.0017,abs(p.y-.025)));
          `);
        };
      }
    });
    place(o,lampX,surface,lampZ);
  });
  // Warm practical light, an indirect bounce from the ceiling and a cool
  // edge from the window. Bake the unmoving point light's cube shadow once.
  const light=new T.PointLight(0xffbf79,1.39,3.65,2);
  light.position.set(lampX,surface+.426,lampZ);
  light.castShadow=true;
  light.shadow.mapSize.set(1024,1024);
  // Exclude the socket touching the bulb from its own shadow frustum.
  light.shadow.camera.near=.113;
  light.shadow.camera.far=3.65;
  light.shadow.bias=-.00037;
  light.shadow.normalBias=.00162;
  light.shadow.autoUpdate=false;
  light.shadow.needsUpdate=true;
  scene.add(light);
  const omni=new T.PointLight(0xffc098,3.17,6.5,2);
  omni.position.set(-1.9,2.43,.27);
  scene.add(omni);
  const rim=new T.PointLight(0xffb799,2.31,4.6,2);
  rim.position.set(.52,1.79,-2.17);
  scene.add(rim);
  scene.add(new T.HemisphereLight(0xf2e0ff,0xa67666,.85));
  // The light really passes through the wooden lattice. The city quad does
  // not cast, so it never blocks these rays. Static, softened depth is reused.
  const sash=new T.DirectionalLight(0xffae73,1.89);
  sash.position.set(3.72,3.15,-6.444);
  sash.target.position.set(0,1.09,-1.375);
  Object.assign(sash.shadow.camera,{left:-1.92,right:1.92,top:1.91,bottom:-1.91,near:.2,far:11});
  sash.shadow.camera.updateProjectionMatrix();
  sash.castShadow=true;
  sash.shadow.mapSize.set(1536,1536);
  sash.shadow.bias=-.00012;
  sash.shadow.normalBias=.0029;
  sash.shadow.autoUpdate=false;
  sash.shadow.needsUpdate=true;
  scene.add(sash,sash.target);

  // Small falloff beyond the textile, no full-screen bloom.
  const glow = mesh(new T.PlaneGeometry(1.18,1.12),new T.ShaderMaterial({
    uniforms:{flame:reading.power},
    depthWrite:false, transparent:true,blending:T.AdditiveBlending,
    vertexShader:`varying vec2 st;
      void main(){
        st=uv*2.-1.;
        vec4 center=modelViewMatrix*vec4(0.,0.,0.,1.);
        center.xy+=position.xy;
        gl_Position=projectionMatrix*center;
      }`,
    fragmentShader:`varying vec2 st;
      uniform float flame;
      void main(){
        float w=max(0.,exp(-dot(st,st)*5.)-.007);
        gl_FragColor=vec4(1.,.458,.125,.165*flame*w);
      }`
  }),lampX,1.313,lampZ+.17);
  glow.castShadow=false;
  draft.tea(scene,lampX+.148,surface+.098,lampZ+.147,.33,[1.73,1.36,1.06],.2);

  // A loose top sheet held down by the spectacles. Bend the fore-edge
  // along an arc of constant length and let it settle between drafts.
  const topLeaf=new T.PlaneGeometry(1,1,26,12);
  const page=standard(0xfff8ec,{map:camellia,side:T.DoubleSide,roughness:.91});
  page.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <map_fragment>",`
      vec2 p=vMapUv;
      vec3 ink=texture2D(map,vec2(p.x*.48+.5,.025+p.y*.95)).rgb;
      diffuseColor.rgb*=ink*(.78+.22*smoothstep(0.,.117,p.x));`);
  };
  mesh(topLeaf,page,lampX+.345,surface,lampZ-.017).castShadow=false;
  function turnCorner(t,gust) {
    const {position:p,uv}=topLeaf.attributes;
    const lift=.018+1.21*T.MathUtils.smoothstep(gust,.59,.897)*(.81+.19*Math.cos(t*6.7));
    for(let i=0;i<p.count;i++){
      const f=uv.getX(i), v=(uv.getY(i)-.5)*.203;
      const u=.145*f, len=Math.max(0,u-.083+.163*v);
      const angle=lift*len/.077*(.92+.36*v/.1);
      const edge=u-len+(angle>.0001 ? len*Math.sin(angle)/angle : len);
      const curl=angle>.0001 ? len*(1-Math.cos(angle))/angle : 0;
      const y=.023+.0134*Math.sin(Math.PI*f)+curl;
      p.setXYZ(i,.97*edge-.24*v,y,-.24*edge-.97*v);
    }
    p.needsUpdate=true;
    topLeaf.computeVertexNormals();
  }

  // Brass moon suspended on a fine cord, with a second, lighter crystal
  // drop. Light from the window catches a different facet as it swings.
  const chime=new T.Group(), drop=new T.Group();
  const chain=new T.MeshBasicMaterial({color:0x805232});
  const gold=standard(0xffbb53,{roughness:.36,metalness:.91,emissive:0x703b11});
  // The window's point proxy sits only a handspan from the mobile. Limit
  // the highlight to what the broad source would produce at that distance.
  gold.onBeforeCompile=s=>{
    s.fragmentShader=s.fragmentShader.replace("#include <opaque_fragment>",`
      outgoingLight=vec3(1.,.79,.54)*outgoingLight/(1.+1.1*outgoingLight);
      #include <opaque_fragment>`);
  };
  const moon=new T.Shape();
  moon.absarc(0,0,.057,Math.PI*.34,Math.PI*1.66,false);
  moon.bezierCurveTo(-.045,-.036,-.034,.043,.057*Math.cos(Math.PI*.34),.057*Math.sin(Math.PI*.34));
  const ornament=(parent,geo,mat,x,y,z=0)=>{
    const part=new T.Mesh(geo,mat);
    part.position.set(x,y,z);
    parent.add(part);
  };
  ornament(chime,new T.CylinderGeometry(.0021,.0021,.166,7),chain,0,-.083);
  ornament(chime,new T.TorusGeometry(.007,.0018,6,16),gold,0,-.166);
  ornament(chime,new T.ExtrudeGeometry(moon,{depth:.003,bevelSegments:2,bevelSize:.0018,bevelThickness:.002}),gold,.009,-.225);
  ornament(chime,new T.TorusGeometry(.061,.0017,6,42),gold,0,-.226);
  ornament(chime,new T.OctahedronGeometry(.014),gold,.014,-.225);
  ornament(drop,new T.CylinderGeometry(.0019,.0019,.064,6),chain,0,-.032);
  ornament(drop,new T.OctahedronGeometry(.014).scale(1,1.72,1),
    standard(0x245769,{emissive:0x115064,roughness:.34,metalness:.74,flatShading:true}),0,-.077);
  drop.position.y=-.287;
  chime.add(drop);
  chime.position.set(.503,1.97,-2.32);
  scene.add(chime);

  // Only motes crossing the lamp's cone become visible. Fading the ends
  // of their convective path prevents particles popping as they recirculate.
  const dustGeo=new T.BufferGeometry();
  dustGeo.setAttribute("position",new T.Float32BufferAttribute(Array.from({length:3*165},rand),3));
  const dust=new T.Points(dustGeo,new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{time,flow:draft.flow,height:{value:540}},
    vertexShader:`uniform float time,height;uniform vec4 flow;varying float intensity;
      void main(){
        vec3 q=position;
        float age=fract(q.y+time*(.026+.039*q.x));
        float theta=time*(.6+.56*q.z)+71.*q.y;
        vec3 p=vec3((q.x-.5)*1.16,age*1.16-.36,(q.z-.5)*.81);
        p+=vec3(.059*sin(theta)+flow.x*.048*sin(time*.91+age*3.),
          .03*cos(1.37*theta),.06*cos(theta*.7));
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        gl_PointSize=clamp(height*(.004+.008*q.y)/(-eye.z),2.,16.);
        intensity=exp(-4.7*dot(p,p))*(.54+.37*cos(2.*theta))*
          smoothstep(.0,.24,age)*(1.-smoothstep(.77,1.,age));
      }`,
    fragmentShader:`varying float intensity;
      void main(){
        vec2 d=gl_PointCoord-.5;
        gl_FragColor=vec4(1.,.64,.32,intensity*exp(-19.*dot(d,d)));
      }`
  }));
  dust.frustumCulled=false;
  dust.position.set(lampX,1.37,lampZ+.068);
  scene.add(dust);
  const buffer=new T.Vector2();

  return {
    ready:Promise.all(pending),
    bulb:reading.value, setLight:reading.setLevel,
    get dimmed(){return reading.dimmed;},
    locate(...args){return reading.locate(...args)||nook.locate(...args);},
    subject(name,pt) {
      if(name==="cat")return pt.set(.724,.91,-1.601);
      if(name==="lamp")return pt.set(lampX,surface+.426,lampZ);
    },
    notice(pt,t){
      const twitch=t%17.1;
      if(twitch>7.09 && twitch<7.86){
        pt.set(.724,.91,-1.601);
        return "cat";
      }
    },
    update(t,dt,camera,subject,air){
      draft.update(t,air);
      nook.update(t);
      reading.update(t,air);
      light.intensity=1.39*reading.power.value;
      sash.intensity=1.517+.243*Math.sin(t*.273+.33)+.154*Math.cos(t*.128);
      seasonal(t,air);
      const gust=air?.gust ?? draft.flow.value.x;
      const swing=t*4.53+.28*Math.sin(t*.8);
      chime.rotation.z=.055*gust+(.059+.085*gust)*Math.sin(swing);
      chime.rotation.x=.063*Math.sin(t*3.71);
      chime.rotation.y=.72*Math.sin(t*1.42)+.27*Math.sin(t*.61);
      drop.rotation.z=.14*Math.sin(swing-1.35)+.063*Math.cos(t*8.7);
      drop.rotation.y=t*1.62;
      turnCorner(t,gust);
      dust.material.uniforms.height.value=renderer.getDrawingBufferSize(buffer).y;
    },
  };
}

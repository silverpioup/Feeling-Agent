import * as T from "three";
import { GLTFLoader } from "/vendor/GLTFLoader.js";

// All of the meshes are drawn in metres, with an origin at their physical
// attachment points. The room owns its copy and frees it on a room change.
export async function keepsakes(file, install) {
  const {scene}=await new GLTFLoader().loadAsync("/assets/"+file+".glb");
  const pieces={};
  scene.traverse(o=>{
    if(!o.isMesh)return;
    o.receiveShadow=true;
    pieces[o.name]=o;
  });
  install(pieces);
}

export function readingLamp(scene, origin) {
  const power={value:1};
  const ray=new T.Raycaster(),pick=[];
  const anchor=new T.Group();
  anchor.position.copy(origin);
  scene.add(anchor);
  let bead, from=1, target=1, start=-2;
  const ready=keepsakes("study-pull",({Scallop,JadePull})=>{
    Scallop.material.emissive.setHex(0x331802);
    JadePull.material.emissive.setHex(0x160e01);
    Scallop.position.y=.337;
    bead=JadePull;
    bead.position.set(-.057,.337,.139);
    anchor.add(Scallop,bead);
    pick.push(Scallop,bead);
  });
  function setLevel(level,t){
    const next=level==="dim"?.182:level==="bright"?1:target;
    if(next===target)return false;
    from=power.value;
    target=next;
    start=t;
    return true;
  }
  return {
    power,ready,setLevel,
    addShade:o=>pick.push(o),
    value(t,motion=1){
      const age=Math.max(0,t-start);
      const ramp=motion?T.MathUtils.smoothstep(age,.025,.61):1;
      return power.value=T.MathUtils.lerp(from,target,ramp);
    },
    get dimmed(){return target<.5;},
    locate(camera,ndc,t,tap){
      ray.setFromCamera(ndc,camera);
      if(!ray.intersectObjects(pick,false).length)return;
      if(tap)setLevel(target<.5?"bright":"dim",t);
      return {key:"lamp",label:target<.5?"拉亮台灯":"把台灯调暗一点",dimmed:target<.5};
    },
    update(t,air){
      if(!bead)return;
      const a=Math.max(0,t-start);
      const pull=Math.sin(Math.min(a*11.2,Math.PI));
      const swing=Math.sin(a*9.1)*Math.exp(-1.87*a);
      const drift=.015*Math.sin(t*2.6+.32*air.phase)*air.gust;
      bead.position.y=.337-.009*pull;
      bead.rotation.z=drift+.174*swing;
      bead.rotation.x=-.093*swing;
      bead.rotation.y=.19*Math.sin(t*.64)+.51*swing;
    }
  };
}

function softStitch(m,flutter) {
  m.material.emissive.setHex(0x180d09);
  m.material.onBeforeCompile=shader=>{
    shader.uniforms.warp=flutter;
    shader.vertexShader="varying vec3 textile; uniform vec2 warp;\n"+shader.vertexShader.replace(
      "#include <begin_vertex>",`
        #include <begin_vertex>
        textile=position;
        float hem=smoothstep(.044,.119,-position.y);
        float fold=warp.x*4.2+position.x*44.+position.z*29.;
        transformed.x+=hem*warp.y*(.008+.003*sin(fold));
        transformed.z+=hem*.0029*cos(fold)*(.36+abs(warp.y));
        transformed.y+=hem*abs(warp.y)*(.002+.003*sin(fold));`);
    shader.fragmentShader="varying vec3 textile;\n"+shader.fragmentShader.replace("#include <opaque_fragment>",`
      vec2 fiber=(textile.xy+.66*textile.zz)*7405.;
      vec2 visible=1.-smoothstep(vec2(.57),vec2(2.93),fwidth(fiber));
      float dye=dot(visible,sin(fiber+sin(fiber.yx*.386)));
      vec3 view=normalize(vViewPosition);
      float hair=pow(max(0.,1.-dot(view,normal)),3.);
      outgoingLight*=vec3(.984+.039*dye);
      outgoingLight+=diffuseColor.rgb*(vec3(.062,.067,.131)+hair*vec3(.16,.23,.44));
      #include <opaque_fragment>`);
  };
}

export function weatherDoll(scene) {
  const support=new T.Group(), body=new T.Group(),point=new T.Vector3();
  const ray=new T.Raycaster(),thread=new T.MeshStandardMaterial({color:0x8b6038,metalness:.21});
  const warp={value:new T.Vector2()};
  support.position.set(-.439,2.139,-1.198);
  body.position.y=-.507;
  const cord=new T.Mesh(new T.CylinderGeometry(.00123,.00123,.469,7),thread);
  cord.position.y=-.2345;
  support.add(cord,body);
  scene.add(support);
  let cape,suzu,knock=-30,sign=1;
  const ready=keepsakes("rain-teru",({Teru,Kumihimo,RainCape,SmallSuzu})=>{
    cape=RainCape;
    suzu=SmallSuzu;
    body.add(Teru,Kumihimo,cape,suzu);
    suzu.position.set(.008,-.032,.0205);
    softStitch(cape,warp);
    softStitch(Teru,warp);
    Kumihimo.material.emissive.setHex(0x340807);
    SmallSuzu.material.emissive.setHex(0x552309);
  });
  return {
    ready,position:pt=>body.getWorldPosition(pt),
    locate(camera,ndc,t,tap) {
      ray.setFromCamera(ndc,camera);
      if(!ray.intersectObject(body,true).length)return;
      if(tap){
        sign=ndc.x>body.getWorldPosition(point).project(camera).x?-1:1;
        knock=t;
      }
      return {key:"teru",label:"轻拨晴天娃娃"};
    },
    update(t,air) {
      const lag=Math.max(0,t-knock);
      // 50.7 cm from the rail to the centre of the cloth ball.
      const swing=sign*Math.sin(4.398*lag)*Math.exp(-.96*lag);
      const follow=sign*Math.sin(9.3*lag)*Math.exp(-1.36*lag);
      const wind=air.gust, drift=.034*Math.sin(4.15*t)+wind*.065*Math.sin(3.64*t);
      support.rotation.z=drift+.169*swing;
      support.rotation.x=.028*Math.cos(t*2.84)-.054*swing;
      body.rotation.y=.384*Math.sin(t*1.2)+.128+.733*follow-.512*swing;
      body.rotation.z=.087*follow-.096*swing;
      if(cape){
        cape.rotation.y=.156*Math.cos(t*2.4)+.291*follow;
        suzu.rotation.z=.161*Math.cos(6.1*t)+.63*follow;
        suzu.rotation.x=-.127-.116*Math.sin(4.2*t)-.119*swing;
      }
      warp.value.set(t,.47*wind*Math.sin(3.8*t-.62)+.984*follow-.61*swing);
    }
  };
}


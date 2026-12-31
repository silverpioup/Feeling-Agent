import * as T from "three";

// The indoor response lags the air outside. Everything is a function of the
// scene clock, so all the subpixel samples of a portrait have identical folds.
export function roomDraft(room) {
  const clock = {value:0}, flow = {value:new T.Vector4()};
  const curtains = [];
  let previousTime;

  function update(t,air) {
    const gust = air?.gust ?? .52+.36*Math.sin(t*.87);
    const wind = air?.wind ?? (.4+gust)*(room==="rain"?.56:.19);
    const phase = air?.phase ?? t*(room==="rain"?.56:.19);
    const direction = air?.direction ?? .86;
    const force = Math.min(1,.17+.44*gust+wind*(room==="rain"?.42:1.26));
    clock.value=t;
    flow.value.set(force,phase,direction,wind);
    if (previousTime===t) return;
    previousTime=t;
    for(const {geo,rest,weight} of curtains) {
      const {uv,position:p} = geo.attributes;
      for(let i=0; i<p.count; ++i) {
        const j=i*3, u=uv.getX(i), v=uv.getY(i);
        const wave=t*1.43+phase*1.4+3.8*v-1.34*u+rest[j]*1.6;
        const swing=Math.sin(wave)+.32*Math.sin(1.71*wave+2.7*u);
        const ripple=Math.sin(2.16*wave-6*u+2*v);
        // The free edge responds first. The heavier hem drags below it.
        const a=weight*(1-v)*(.45+.55*(1-u))*(.47+.82*force);
        p.setXYZ(i,
          rest[j]+a*(.11*swing+.027*ripple+.058*force*direction),
          rest[j+1]+a*(.024*swing*swing+.016*ripple),
          rest[j+2]+a*(.067+.108*Math.cos(wave-1.1)+.04*ripple));
      }
      p.needsUpdate=true;
      geo.computeVertexNormals();
    }
  }

  function drape(geo,weight=1) {
    const {position,normal}=geo.attributes;
    position.setUsage(T.DynamicDrawUsage);
    normal.setUsage(T.DynamicDrawUsage);
    curtains.push({geo,weight,rest:position.array.slice()});
  }

  // A common displacement field for branch, petiole and blade keeps their
  // shared ends joined. Small leaf tips flutter faster than the pendulum.
  function foliage(material) {
    const compile=material.onBeforeCompile;
    material.customProgramCacheKey=()=>room+"-draft-"+material.type+"-"+material.vertexColors;
    material.onBeforeCompile=function(shader,renderer) {
      compile.call(this,shader,renderer);
      shader.uniforms.draftClock=clock;
      shader.uniforms.airFlow=flow;
      shader.vertexShader="uniform float draftClock; uniform vec4 airFlow;\n"+shader.vertexShader.replace(
        "#include <begin_vertex>",`#include <begin_vertex>
        vec3 pos=position;
        float hang=${room==="rain" ? "smoothstep(1.255,1.37,pos.y)" : "0."};
        float bend=${room==="rain" ?
          "mix(smoothstep(.94,1.27,pos.y),1.-smoothstep(1.36,2.42,pos.y),hang)" :
          "smoothstep(.51,1.36,pos.y)"};
        float phi=draftClock*1.79+airFlow.y*1.4+pos.y*2.8+pos.x*1.67;
        float amount=bend*airFlow.x;
        float flutter=sin(phi*2.61+pos.x*19.+pos.z*21.);
        float sway=.77*sin(phi)+.23*sin(1.42*phi+4.*pos.z);
        transformed.x+=amount*((.046+.042*hang)*sway+.007*flutter+.026*airFlow.z);
        transformed.z+=amount*(.033*cos(phi)+.009*flutter);
        transformed.y+=amount*(.009*hang*sway*sway+.007*flutter);
      `);
    };
  }

  // A luminous core splits into cooler spirals. Offset is measured from the
  // lip so the base stays planted even with the camera high over the cup.
  function tea(scene,x,y,z,height,tint,phase) {
    const mist = new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{clock,flow,phase:{value:phase},tint:{value:new T.Color(...tint)}},
      vertexShader:`varying vec2 v;
        void main(){
          v=uv;
          vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);
          p.x+=position.x;
          p.xyz+=modelViewMatrix[1].xyz*position.y;
          gl_Position=projectionMatrix*p;
        }`,
      fragmentShader:`varying vec2 v;
        uniform float clock,phase;
        uniform vec4 flow;
        uniform vec3 tint;
        void main(){
          float y=v.y, t=clock*1.88+phase;
          float x=(v.x-.5)-y*(flow.x*flow.z*.2+.15*sin(y*5.-t*.73));
          float mist=0.;
          for(int i=0;i<3;i++){
            float j=float(i), p=t*(1.+.18*j)-y*9.+2.1*j;
            float puff=.5+.5*sin(1.3*p+sin(t-.28*y));
            float d=x+.056*cos(.72*p)+(.021+.082*y)*sin(1.24*p+j)+.017*puff*sin(2.*p+9.*x);
            float w=.021+.066*y+.021*puff;
            mist+=exp(-d*d/(w*w))*(.39+.61*puff);
          }
          float fade=smoothstep(.0,.091,y)*(1.-smoothstep(.06,.98,y));
          gl_FragColor=vec4(tint,.166*mist*fade);
        }`
    });
    const plume=new T.Mesh(new T.PlaneGeometry(height*.84,height).translate(0,height*.5,0),mist);
    plume.position.set(x,y,z);
    scene.add(plume);
  }

  return {clock,flow,update,drape,foliage,tea};
}

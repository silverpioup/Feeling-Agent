import * as T from "three";
import { keepsakes } from "./world-keepsakes.js";

// Draw the actual articulated fish through the water/air interface. The
// projection is to the exit point on the lake, not to the submerged vertex.
// Waves, surface reflection and any object covering the lake come afterwards.
export function fishPass(renderer,uniforms,lake) {
  const pond=new T.Scene();
  const map=new T.WebGLRenderTarget(2,2,{type:renderer.extensions.has("EXT_color_buffer_float")
    ? T.HalfFloatType : T.UnsignedByteType});
  const size=new T.Vector2(),clear=new T.Color();
  const material=new T.ShaderMaterial({
    vertexColors:true,
    uniforms:{shoal:uniforms.shoal,time:uniforms.time,rings:uniforms.rings,breezeState:uniforms.breezeState},
    vertexShader:lake+`
      uniform float time;
      uniform vec4 shoal[3],rings[3],breezeState;
      varying vec3 N,local,tint,under;
      varying float breed,depth;
      void main(){
        int i=gl_InstanceID;
        float s=float(i);
        vec4 track=shoal[i];
        vec2 axis=normalize(track.zw);
        vec2 side=vec2(-axis.y,axis.x);
        float f=time*(5.31+1.069*s)+1.07*s+.43*sin(2.71*time);
        float bend=smoothstep(-.23,.44,-position.x);
        float phase=f+position.x*11.2;
        float swim=sin(phase);
        float curve=.117*bend*swim;
        vec3 q=position;
        q.z+=curve;
        q.x+=.042*bend*swim*swim;
        float fin=smoothstep(.067,.138,abs(position.z))*(1.-smoothstep(.154,.243,position.x));
        q.y+=fin*(.041*sin(f+.54+position.z)+.025);
        float roll=.128*sin(.518*f)+.05*swim;
        q.yz=mat2(cos(roll),sin(roll),-sin(roll),cos(roll))*q.yz;
        float factor=1.051+.066*sin(s*2.14);
        vec2 xz=track.xy+factor*(axis*q.x+side*q.z);
        float wave=lakeWave(xz,time,breezeState).x;
        float drop=.128+.49*rings[i].w+.013*sin(f*.73);
        depth=max(.003,drop-q.y*factor);
        vec3 p=vec3(xz.x,-.28+wave-depth,xz.y);
        vec3 view=normalize(cameraPosition-p);
        vec2 h=view.xz;
        vec2 across=h*depth*inversesqrt(max(.05,1.77778-dot(h,h)));
        vec2 exitAt=xz+across;
        for(int j=0;j<2;j++){
          vec3 toAir=normalize(cameraPosition-vec3(exitAt.x,-.28+wave,exitAt.y));
          h=toAir.xz;
          exitAt=xz+h*depth*inversesqrt(max(.05,1.77778-dot(h,h)));
        }
        float water=-.28+lakeWave(exitAt,time,breezeState).x;
        vec4 clip=projectionMatrix*viewMatrix*vec4(exitAt.x,water,exitAt.y,1.);
        clip.z=clip.w*clamp(-.97+4.13*depth,-.98,.987);
        gl_Position=clip;
        vec3 n=normal;
        n.xz=mat2(1.,.49*bend*cos(phase),-.49*bend*cos(phase),1.)*n.xz;
        N=normalize(vec3(axis.x*n.x+side.x*n.z,n.y,axis.y*n.x+side.y*n.z));
        tint=color.rgb;
        local=position;
        under=p;
        breed=s;
      }`,
    fragmentShader:`
      varying vec3 N,local,tint,under;
      varying float depth,breed;
      uniform float time;
      void main(){
        vec3 n=normalize(N);
        vec3 view=normalize(cameraPosition-under);
        vec3 light=normalize(vec3(.31,.836,-.52));
        float sun=.52+.64*max(.0,dot(n,light));
        // Offset scale rows turn into a soft lustre on the far side.
        float u=atan(local.y,local.z);
        vec2 grid=vec2(local.x*57.,u*5.62);
        grid.x+=.5*mod(floor(grid.y),2.);
        float scaleShape=length(fract(grid)-.5);
        float detail=(1.-smoothstep(.016,.131,abs(scaleShape-.393)))*
          (1.-smoothstep(.36,1.1,length(fwidth(grid))));
        float flank=smoothstep(-.286,-.14,local.x)*(1.-smoothstep(.135,.213,local.x));
        float spot=sin(local.x*33.1+1.6*u)+sin(local.z*47.1)+.28*cos(5.*u);
        vec3 paint=tint;
        if(breed>1.5)paint=vec3(1.,.366,.037)*(.38+.76*paint.r);
        else if(breed>.5){
          paint=mix(paint,vec3(.032,.017,.027),flank*smoothstep(1.14,1.35,spot));
          paint.r+=.322*smoothstep(.18,.61,tint.r);
          paint.gb*=vec2(.77,.619);
        }
        float caustic=sin(under.x*23.+time*3.1)+cos(under.z*38.-1.6*time)
           +.58*sin(dot(under.xz,vec2(61.,-28.))+2.*time);
        float sparkle=pow(max(.0,dot(n,normalize(light+view))),53.);
        vec3 result=paint*sun*(1.24-.17*detail*flank+.29*smoothstep(1.2,2.3,caustic))+
              vec3(.83,.89,.966)*sparkle*.51;
        result*=exp(-depth*vec3(2.416,1.35,.783));
        float transmission=clamp(1.08-.69*depth,.61,1.);
        gl_FragColor=vec4(result*transmission,transmission);
      }`
  });
  let group;
  const ready=keepsakes("morning-nishiki",({Nishiki})=>{
    Nishiki.material.dispose();
    group=new T.InstancedMesh(Nishiki.geometry,material,3);
    group.frustumCulled=false;
    pond.add(group);
  });
  const pixels={value:new T.Vector2()};
  return {
    ready,
    textures:{koiCover:{value:map.texture},screenStep:pixels},
    update(camera){
      renderer.getDrawingBufferSize(size);
      pixels.value.set(1/size.x,1/size.y);
      const scale=Math.min(.93,2184/Math.max(size.x,size.y));
      map.setSize(Math.max(2,Math.round(size.x*scale)),Math.max(2,Math.round(size.y*scale)));
      const old=renderer.getRenderTarget(),alpha=renderer.getClearAlpha(),auto=renderer.autoClear;
      renderer.getClearColor(clear);
      try {
        renderer.autoClear=true;
        renderer.setClearColor(0,0);
        renderer.setRenderTarget(map);
        renderer.render(pond,camera);
      } finally {
        renderer.setRenderTarget(old);
        renderer.setClearColor(clear,alpha);
        renderer.autoClear=auto;
      }
    },
    dispose(){group?.geometry.dispose();group?.dispose();map.dispose();material.dispose();}
  };
}


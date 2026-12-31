import * as T from "three";

// Painted timber, masonry and metal accents share a single geometry per moving
// assembly. Each board has a warm top plane, a cooler return and a dark eave.
// Colours here are linear and continue through the room's HDR lens.
const TAU=Math.PI*2;
export const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
export const ink=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
export function brushSeed(seed) {
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

export function paint(root,clock,air,tint,material=null) {
  const pos=[],col=[],wave=[];
  function tri(a,b,c,x,y=x,z=x,move=0){
    pos.push(...a,...b,...c);
    col.push(...x,...y,...z);
    wave.push(0,move,move);
  }
  function quad(a,b,c,d,x,y=x,z=x,w=x) {
    tri(a,b,c,x,y,z);tri(a,c,d,x,z,w);
  }
  function beam(a,b,h,w,hue,top=1.35) {
    const A=new T.Vector3(...a), B=new T.Vector3(...b);
    const tangent=B.clone().sub(A).normalize();
    const r=Math.abs(tangent.y)>.9?new T.Vector3(0,0,-1):new T.Vector3(0,1,0);
    const side=tangent.clone().cross(r).normalize(), up=side.clone().cross(tangent).normalize();
    const corners=P=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>P.clone().addScaledVector(side,i*w*.5).addScaledVector(up,j*h*.5).toArray());
    const p=corners(A),q=corners(B);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      const shade=[.43,.65,top,.97][i];
      const c=ink(hue,shade);
      quad(p[i],p[j],q[j],q[i],c,c,c,c);
    }
    quad(...p,ink(hue,.78));quad(...q,ink(hue,.89));
  }
  function block(x,y,z,w,h,d,hue,top){
    beam([x-w*.5,y,z],[x+w*.5,y,z],h,d,hue,top);
  }
  function lathe(x,y,z,levels,hue,n=10) {
    const p=(a,r,H)=>[x+r*Math.cos(a),y+H,z+r*Math.sin(a)];
    for(let j=1;j<levels.length;j++) {
      const [h0,r0,c0=hue]=levels[j-1],[h1,r1,c1=hue]=levels[j];
      for(let i=0;i<n;i++){
        const a=TAU*i/n,b=TAU*(i+1)/n;
        const f=.72+.30*Math.cos(b)+.22*Math.cos(a*2);
        const u=ink(c0,f),v=ink(c1,f);
        quad(p(a,r0,h0),p(b,r0,h0),p(b,r1,h1),p(a,r1,h1),u,u,v,v);
      }
    }
  }
  function mesh() {
    const g=new T.BufferGeometry();
    g.setAttribute("position",new T.Float32BufferAttribute(pos,3));
    g.setAttribute("paint",new T.Float32BufferAttribute(col,3));
    g.setAttribute("sway",new T.Float32BufferAttribute(wave,1));
    const m=material||new T.ShaderMaterial({
      side:T.DoubleSide,
      uniforms:{seconds:clock,breeze:air,atmosphere:{value:new T.Vector4(...tint)}},
      vertexShader:`
        attribute vec3 paint;
        attribute float sway;
        uniform float seconds;
        uniform vec4 breeze;
        varying vec3 pigment,wp;
        void main(){
          pigment=paint;
          wp=(modelMatrix*vec4(position,1.)).xyz;
          vec3 p=wp;
          float t=seconds*1.65+.7*breeze.w+wp.x*.91+wp.z*.78;
          wp.x+=sway*(breeze.x+.67*sin(t)+.25*sin(t*2.3+wp.x));
          wp.y+=sway*(.5*sin(t*2.47+p.y*1.3)-.13);
          gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
        }`,
      fragmentShader:`
        varying vec3 pigment,wp;
        uniform float seconds;
        uniform vec4 atmosphere,breeze;
        float grain(vec2 p){
          vec3 t=fract(p.xyx*vec3(.11369,.13787,.16931));
          t+=dot(t,t.yzx+19.19);
          return fract((t.x+t.y)*t.z);
        }
        float fabric(vec2 p){
          vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
          return mix(mix(grain(i),grain(i+vec2(1.,0.)),f.x),
                     mix(grain(i+vec2(0.,1.)),grain(i+1.),f.x),f.y);
        }
        void main(){
          float h=length(wp-cameraPosition);
          float fade=1.-exp(-atmosphere.w*h);
          float mottled=.5+.25*sin(wp.x*7.1+wp.z*4.4+breeze.w*.75)
              +.25*sin(wp.y*8.4+wp.z*7.8+wp.x*4.-1.4*seconds);
          float glint=smoothstep(.73,.86,mottled);
          vec3 colour=pigment;
          if(atmosphere.w>.01){
            vec2 q=wp.xy+wp.z*vec2(.23,.67);
            float patina=fabric(q*14.7)*.47+fabric(q*47.)*.35+fabric(q*79.3)*.18;
            float moss=step(colour.r,colour.g);
            colour*=.63+patina*.76+(patina-.5)*moss*.68;
            float leaves=fabric(1.8*q+vec2(breeze.w*.14,0.))*.57+.43*patina;
            float dapple=smoothstep(.41,.64,leaves+.09*mottled);
            colour*=mix(vec3(.39,.52,.63),vec3(1.19,1.11,.91),dapple);
            colour+=vec3(.116,.103,.026)*glint*moss*dapple;
            colour*=.63+.37*smoothstep(.02,1.42,wp.y);
          }
          if(atmosphere.w<.01){
            vec3 dir=normalize(wp-cameraPosition);
            float toward=exp(-3.82*length(dir-vec3(.191,.0663,-.97936)));
            vec2 uv=wp.xy+wp.z*vec2(.27,.35);
            float stone=.43*fabric(uv*1.17)+.36*fabric(uv*3.64)+.21*fabric(uv*7.13);
            float ridges=fabric(vec2(uv.x*.71-uv.y*.137,uv.y*.29));
            float lit=smoothstep(.39,.79,stone+.57*(ridges-.5));
            float lamp=smoothstep(.52,1.12,colour.r);
            colour*=.59+.41*lit+.37*stone;
            colour*=mix(vec3(.96,.83,.97),vec3(1.31,.92,.71),toward);
            float moss=smoothstep(.007,.026,colour.g-colour.r);
            colour*=mix(vec3(.81,.87,.93),vec3(.97,1.,1.),smoothstep(0.,3.2,wp.y));
            colour=mix(colour,colour*vec3(.57,.81,.64),moss);
            colour+=vec3(.057,.028,.013)*lit*(.43+moss);
            colour+=vec3(.086,.057,.028)*moss*glint;
            float seaMist=1.-smoothstep(-.28,7.43,wp.y);
            vec3 tint=mix(atmosphere.rgb,vec3(.33,.121,.082),toward*.67);
            colour=mix(colour,tint,(fade+.091*seaMist)*(1.-.66*lamp));
            colour+=vec3(.34,.101,.043)*pow(toward,3.)*(.8+.39*seaMist);
          } else colour=mix(colour,atmosphere.rgb,fade);
          gl_FragColor=vec4(colour,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    });
    const object=new T.Mesh(g,m);
    root.add(object);
    return object;
  }
  return {tri,quad,block,beam,lathe,mesh};
}

// Only render the little landmark group, not another copy of the full room.
// A lower resolution keeps the far reflections softer than the objects.
export function mirrorOf(root,renderer,y) {
  const cam=new T.PerspectiveCamera(), normal=new T.Vector3(0,1,0), v=new T.Vector3();
  const size=new T.Vector2(), clear=new T.Color();
  const target=new T.WebGLRenderTarget(2,2,{type:renderer.extensions.has("EXT_color_buffer_float")?T.HalfFloatType:T.UnsignedByteType});
  const uniforms={reflection:{value:target.texture},reflectionProject:{value:new T.Matrix4()}};
  function update(camera){
    renderer.getDrawingBufferSize(size);
    const w=Math.max(256,Math.min(1080,Math.round(size.x*.56)));
    target.setSize(w,Math.max(2,Math.round(w/camera.aspect)));
    camera.updateMatrixWorld();
    cam.position.copy(camera.position);cam.position.y=2*y-cam.position.y;
    cam.up.setFromMatrixColumn(camera.matrixWorld,1).reflect(normal);
    cam.lookAt(camera.getWorldDirection(v).reflect(normal).add(cam.position));
    cam.projectionMatrix.copy(camera.projectionMatrix);
    cam.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    cam.updateMatrixWorld();
    uniforms.reflectionProject.value.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    const prev=renderer.getRenderTarget(), alpha=renderer.getClearAlpha(), auto=renderer.autoClear;
    renderer.getClearColor(clear);
    try {
      renderer.autoClear=true;renderer.setClearColor(0,0);renderer.setRenderTarget(target);
      renderer.render(root,cam);
    } finally {
      renderer.setRenderTarget(prev);renderer.setClearColor(clear,alpha);renderer.autoClear=auto;
    }
  }
  return {uniforms,update,dispose:()=>target.dispose()};
}
export const reflectionGLSL=`
  uniform sampler2D reflection;
  uniform mat4 reflectionProject;
  vec4 projected(vec3 wp,vec2 gradient,float planeY) {
    vec4 p=reflectionProject*vec4(wp.x,planeY,wp.z,1.);
    vec2 uv=.5+.5*p.xy/p.w+gradient;
    if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))return vec4(0.);
    return texture2D(reflection,uv);
  }
`;


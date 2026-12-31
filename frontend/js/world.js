import * as T from "three";
import {Diffusion,lens} from "./film.js";

// Every environment shares the lens, projection and metre scale of the VRM.
// Maintain the complete drawing-buffer resolution through the lens pass.
const places = {
  lamp: () => import("./world-lamp.js"),
  morning: () => import("./world-morning.js"),
  rain: () => import("./world-rain.js"),
  sunset: () => import("./world-sunset.js"),
};
const grade = {
  lamp:    [[.85,.97,1.22],[1.04,.99,.95],1.05,1.65],
  rain:    [[.86,1.06,1.14],[1.01,.97,1.02],1.18,1.12],
  morning: [[.87,1.04,1.09],[1.02,.99,.95],.78,1.48],
  sunset:  [[1.,.92,1.12],[1.03,.98,.96],.92,1.12],
};
// Direction to the dominant emitter, followed by the direct-light fraction.
const source = {
  lamp: [-.61, .97, -1, .49], rain: [-.73, 1, -1.2, .36],
  morning: [.38, .54, -.93, .50], sunset: [.19, .10, -.978, .68],
};
const post = `
varying vec2 st;
uniform sampler2D radiance, previous, depthMap, figure;
uniform mat4 clipToLight;
uniform float aperture, nearZ, farZ, focus, blend, strength;
uniform float sampleWeight, printScale;
uniform vec2 pixel;
float occlusion() {
  // Reproject actual visible surfaces (boards, sand, etc.) into the light's view.
  vec4 q = clipToLight * vec4(st * 2. - 1., texture2D(depthMap,st).r * 2. - 1., 1.);
  vec3 p = .5 + .5 * q.xyz / q.w;
  if (any(lessThan(p,vec3(0.))) || any(greaterThan(p,vec3(1.)))) return 0.;
  float separation = p.z - texture2D(figure, p.xy).r;
  float radius = .003 + .018 * smoothstep(0.,.21,separation);
  vec2 d = vec2(1., 0.);
  float shade = 0.;
  for(int i=1; i<=12; ++i) {
    float depth = textureLod(figure,p.xy + d * radius * sqrt(float(i)/12.),0.).r;
    shade += smoothstep(.0004,.002,p.z - depth);
    d = mat2(-.737369, .67549, -.67549, -.737369) * d;
  }
  return shade / 12.;
}
float distanceAt(vec2 uv){
  float v = texture2D(depthMap,uv).x;
  return nearZ * farZ / (farZ - v * (farZ - nearZ));
}
${lens}
uniform vec3 cameraEye;
uniform float windowLight;
// Integrate warm light through the same four mullions and curtain as the
// shadow-casting window. Stop at the first opaque surface, including the VRM.
vec3 sashDust(vec3 c) {
  vec4 point=clipToWorld*vec4(st*2.-1.,texture2D(depthMap,st).r*2.-1.,1.);
  vec3 segment=point.xyz/point.w-cameraEye;
  float reach=min(length(segment),6.);
  vec3 dir=normalize(segment);
  float strength=0.;
  for(int i=0;i<12;i++){
    vec3 p=cameraEye+dir*((float(i)+.5)*reach/12.);
    vec2 w=p.xy+vec2(.734,.406)*(p.z+2.38);
    float d=min(min(w.x+.029,1.127-w.x),min(w.y-.842,2.433-w.y));
    d=min(d,min(abs(w.y-1.971),min(abs(w.x-.263),abs(w.x-1.07)))-.021);
    float gate=smoothstep(-.047,.066,d);
    strength+=gate*smoothstep(-2.46,-2.28,p.z)*(1.-smoothstep(-.83,.87,p.z));
  }
  float alignment=max(0.,.504*dir.x+.278*dir.y-.81*dir.z);
  return c+vec3(.055,.022,.011)*windowLight*strength*(reach/12.)*(.17+.83*pow(alignment,4.));
}
void main() {
  float z = distanceAt(st);
  float coc = smoothstep(.13, .92, abs(1. - focus / max(.1,z)));
  float r = coc * aperture;
  vec3 rgb = texture2D(radiance,st).rgb;
  if (r > .08) {
    vec2 dir = vec2(1.,0.);
    vec3 sum = rgb;
    float w = 1.;
    for (int i=1; i<=12; ++i) {
      float l = sqrt(float(i)/12.);
      vec2 offset = dir * l;
      vec3 sampleLight = textureLod(radiance,st + pixel * r * offset,0.).rgb;
      sum += sampleLight;
      w += 1.;
      dir = mat2(-.737369, .67549, -.67549, -.737369) * dir;
    }
    rgb = sum / w;
  } else rgb = printScale>1.61 ? desktopPixel(rgb) : resolveEdge(rgb);
  if (strength > 0.) {
    vec4 pos=clipToWorld*vec4(st*2.-1.,texture2D(depthMap,st).r*2.-1.,1.);
    if(pos.y/pos.w<.012) rgb *= 1. - vec3(1.,.97,.82) * strength * occlusion();
  }
  rgb *= mix(1.,contact(z),.26+.74*smoothstep(.22,.61,abs(z-focus)));
  if(windowLight>0.)rgb=sashDust(rgb);
  if(blend<1.) rgb = mix(texture2D(previous, st).rgb, rgb, smoothstep(0.,1.,blend));
  gl_FragColor=vec4(expose(rgb),sampleWeight);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb += (noise(gl_FragCoord.xy)-.5)*.006;
}`;

function release(world) {
  if (!world) return;
  world.controller.dispose?.();
  const { scene } = world;
  const resources = new Set([scene.background, scene.environment]);
  scene.traverse(obj => {
    if (obj.isLight || obj.isInstancedMesh) resources.add(obj);
    if (obj.geometry) resources.add(obj.geometry);
    for (const material of [obj.material].flat()) {
      if (!material || resources.has(material)) continue;
      resources.add(material);
      for (const item of Object.values(material)) if (item?.isTexture) resources.add(item);
      for (const uniform of Object.values(material.uniforms || {})) {
        if (uniform.value?.isTexture && !uniform.value.isRenderTargetTexture) resources.add(uniform.value);
      }
    }
  });
  resources.forEach(x => x?.dispose?.());
  scene.clear();
}

// A single air mass drives the water, rain, foliage, fabrics and portrait.
// Phase is the integral of wind speed. A gust accelerates a wave train without
// teleporting its crests. Re-sampling a still frame never advances this field.
export function airAt(place, t, flash, air) {
  const outside = place === "sunset" || place === "morning";
  const coast = place === "sunset", storm = place === "rain";
  const avg = coast ? .61 : storm ? .56 : outside ? .43 : .19;
  const x = t*.743 + (storm ? 1.6 : 0), y = t*1.971 + .7, z = t*.287;
  const gust = .5 + .26*Math.sin(x) + .14*Math.sin(y) + .10*Math.cos(z);
  air.wind = avg * (.39 + 1.22*gust);
  air.gust = gust;
  air.direction = .8 + .17*Math.sin(.53*t) + .03*Math.cos(2.1*t);
  air.phase = avg*(t + 1.22*(-.26*Math.cos(x)/.743 - .14*Math.cos(y)/1.971 + .10*Math.sin(z)/.287));
  air.rain = storm ? .57 + .28*gust + .15*Math.cos(.381*t) : 0;
  air.flash = flash;
  air.draft = air.wind * (outside ? 1 : storm ? .12 : .31);
  return air;
}

export function motionPreference() {
  try {
    const choice = localStorage.getItem("feeling-motion");
    if (["still","natural","gentle"].includes(choice)) return choice;
  } catch {}
  return matchMedia("(prefers-reduced-motion: reduce)").matches ? "still" : "natural";
}

export class Environment {
  constructor(renderer) {
    this.renderer = renderer;
    this.motion = motionPreference();
    // Retain only visited rooms on roomy desktop machines. A suspended
    // scene gets no simulation ticks or renders, and owns no screen buffers.
    this.keepWarm = navigator.deviceMemory>=8 && !matchMedia("(pointer:coarse)").matches;
    this.visited = new Map();
    this.visualTime = 0;
    this.air = airAt("lamp",0,0,{});
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.size = new T.Vector2();
    this.time = 0;
    this.generation = 0;
    this.weather = 0;
    this.frameTime = 0;
    this.bufferType = renderer.extensions.has("EXT_color_buffer_float") ? T.HalfFloatType : T.UnsignedByteType;
    this.sun = new T.OrthographicCamera(-1.3,1.3,1.3,-1.3,.1,10);
    this.fillLight = new T.OrthographicCamera(-.84,.84,1.12,-1.12,.1,6);
    this.bounce = new T.WebGLRenderTarget(1536,1536,{
      depthTexture:new T.DepthTexture(1536,1536,T.UnsignedIntType)
    });
    this.portrait = {
      softMap:{value:null},softMatrix:{value:new T.Matrix4()},
      softDir:{value:new T.Vector3()},softReady:{value:0},
    };
    this.silhouette = new T.WebGLRenderTarget(1536,1536,{
      depthTexture:new T.DepthTexture(1536,1536,T.UnsignedIntType)
    });
    this.uniforms = {
      figure:{value:null}, clipToLight:{value:new T.Matrix4()}, strength:{value:0},
      shadowTint:{value:new T.Vector3()}, balance:{value:new T.Vector3()}, haze:{value:0},
      sampleWeight:{value:1}, printScale:{value:1}, cameraEye:{value:new T.Vector3()},windowLight:{value:0},
      clipToWorld:{value:new T.Matrix4()},
      radiance: { value: null }, previous: { value: null }, depthMap: { value: null },
      nearZ: { value: .06 }, farZ: { value: 1000 }, focus: { value: 1 },
      pixel: { value: new T.Vector2() }, aperture: { value: 0 }, blend: { value: 1 },
    };
    this.bloom = new Diffusion(this.bufferType, this.uniforms);
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({
      uniforms: this.uniforms, depthTest: false, depthWrite: false, transparent:true,
      vertexShader: "varying vec2 st; void main(){ st=uv; gl_Position=vec4(position.xy,0.,1.); }",
      fragmentShader: post,
    }));
    this.quad.frustumCulled = false;
    this.screen = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  get reduced() { return this.motion !== "natural"; }

  advance(dt, sync) {
    const now = sync ?? this.time + dt;
    const delta = Math.max(0,now-this.time);
    this.time = now;
    const speed = this.motion === "still" ? 0 : this.reduced ? .38 : 1;
    this.visualTime += speed * delta;
    const place = this.active?.place;
    this.weather = place === "rain" && !this.reduced ? Math.exp(-(((now % 37) - 21) ** 2) * 6) : 0;
    airAt(place,this.visualTime,this.weather,this.air);
    this.air.draft *= speed;
    this.air.bulb = this.active?.controller?.bulb?.(this.visualTime,speed) ?? 1;
  }

  // Submit complete batches of shaders to the GPU before trying to read
  // their uniforms. The first draw of a large room otherwise performs a
  // blocking program link for nearly every material. Compile with the same
  // linear off-screen colour space used for the actual portrait.
  prepare(scene, wait=false, litScene=scene) {
    const r=this.renderer, original=r.getRenderTarget();
    try {
      r.setRenderTarget(this.bounce);
      if(wait && r.extensions.has("KHR_parallel_shader_compile"))
        return r.compileAsync(scene,this.fillLight,litScene);
      r.compile(scene,this.fillLight,litScene);
    } finally {
      r.setRenderTarget(original);
    }
  }

  async set(place) {
    if (place === this.requested) return;
    this.requested = place;
    const generation = ++this.generation;
    if (place === this.active?.place) return;
    let next;
    try {
      next = this.visited.get(place);
      if (next) {
        this.visited.delete(place);
      } else {
        const { createWorld } = await places[place]();
        if (generation !== this.generation) return;
        const scene = new T.Scene();
        const controller = createWorld(scene, this.renderer);
        next = { scene, controller, place };
        // A room with a GLB or large maps can defer the cut until they arrive.
        await controller.ready;
        if (generation !== this.generation) { release(next); return; }
        await this.prepare(scene,true);
        if (generation !== this.generation) { release(next); return; }
      }
      if (this.keepWarm && this.active) {
        this.active.phase=this.visualTime;
        this.visited.set(this.active.place,this.active);
      } else release(this.active);
      this.active = next;
      this.time = this.weather = 0;
      this.visualTime = next.phase || 0;
      this.previous?.dispose();
      this.previous = this.target;
      this.target = new T.WebGLRenderTarget(2, 2, {
        type: this.bufferType, depthTexture: new T.DepthTexture(2, 2, T.UnsignedIntType),
      });
      this.uniforms.blend.value = this.previous && !this.reduced ? 0 : 1;
      this.uniforms.previous.value = this.previous?.texture || this.target.texture;
      this.uniforms.radiance.value = this.target.texture;
      this.uniforms.depthMap.value = this.target.depthTexture;
      this.renderer.domElement.dataset.environment = place;
    } catch (error) {
      if (next && next !== this.active) release(next);
      if (generation !== this.generation) return;
      console.error("Unable to build environment", place, error);
      this.requested = null;
      this.renderer.domElement.dispatchEvent(new CustomEvent("worlderror", { detail: place }));
    }
  }

  castFigure(camera, subject, place, distance) {
    const u = this.uniforms;
    u.strength.value = 0;
    const [x,y,z,power] = source[place];
    const light = this.sun;
    light.position.set(x,y,z).setLength(3.6);
    light.position.y += .86;
    light.lookAt(0,.86,0);
    // Keep dust and the shoe contact patches out of the silhouette.
    const skip = subject.children.filter(c => c.visible && (c.isMesh || c.isPoints));
    skip.forEach(c => { c.visible = false; });
    const f=this.fillLight, p=this.portrait;
    p.softReady.value=0;
    p.softMap.value=null;
    p.softDir.value.set(place==="rain"?.66:-.67, place==="morning"?.99:.72, 1.).normalize();
    f.position.copy(p.softDir.value).multiplyScalar(3);
    f.position.y+=.9;
    f.lookAt(0,.9,0);
    // Preserve each VRM material’s alpha cutouts, including shortened garments.
    try {
      this.renderer.setRenderTarget(this.bounce);
      this.renderer.render(subject, f);
      if(distance>=1.9) {
        this.renderer.setRenderTarget(this.silhouette);
        this.renderer.render(subject, light);
      }
    } finally {
      skip.forEach(c => { c.visible = true; });
    }
    p.softMatrix.value.multiplyMatrices(f.projectionMatrix,f.matrixWorldInverse);
    p.softMap.value=this.bounce.depthTexture;
    p.softReady.value=1;
    if(distance<1.9)return;
    u.clipToLight.value.multiplyMatrices(light.projectionMatrix,light.matrixWorldInverse)
      .multiply(camera.matrixWorld).multiply(camera.projectionMatrixInverse);
    u.strength.value = power * (place==="lamp" ? this.air.bulb??1 : 1) * T.MathUtils.smoothstep(distance,1.9,2.35);
    u.figure.value = this.silhouette.depthTexture;
  }

  render(camera, subject, dt, distance, sampleIndex=1) {
    const r = this.renderer, view = this.active;
    if (!view) { if(!this.requested)r.render(subject,camera); return; }
    const { scene, controller, place } = view;
    const u = this.uniforms;
    if(dt>0) this.frameTime += (dt - this.frameTime) * .05;
    r.getDrawingBufferSize(this.size);
    const w = Math.max(2,this.size.x), h = Math.max(2,this.size.y);
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w,h);
    u.pixel.value.set(1/w,1/h);
    u.printScale.value=camera.view?.enabled?1:this.presentationScale||1;
    const [shade,balance,haze,blur] = grade[place];
    u.shadowTint.value.fromArray(shade);
    u.balance.value.fromArray(balance);
    u.haze.value = haze;
    const look=this.viewFocus?.weight||0;
    u.aperture.value = blur * h / 900 * (1-.428*look);
    u.focus.value = look>0 ? T.MathUtils.lerp(distance,this.viewFocus.distance,look) : distance;
    u.nearZ.value = camera.near;
    u.farZ.value = camera.far;
    u.blend.value = Math.min(1, u.blend.value + dt * 4.2);
    if (u.blend.value === 1 && this.previous) {
      this.previous.dispose();
      this.previous = null;
      u.previous.value = this.target.texture;
    }
    camera.updateMatrixWorld();
    u.cameraEye.value.copy(camera.position);
    u.windowLight.value=place==="lamp"?.96+.14*Math.sin(this.visualTime*.273+.33):0;
    u.clipToWorld.value.multiplyMatrices(camera.matrixWorld,camera.projectionMatrixInverse);
    const step = this.motion === "still" ? 0 : this.reduced ? dt*.38 : dt;
    controller.update?.(this.visualTime, step, camera, subject, this.air);
    this.castFigure(camera, subject, place, distance);
    r.setRenderTarget(this.target);
    r.render(scene, camera);
    r.autoClear = false;
    try { r.render(subject, camera); }
    finally { r.autoClear = true; }
    this.bloom.draw(r,this.screen,this.target);
    r.setRenderTarget(null);
    // Resolve subpixel samples in a single animation tick before canvas swap.
    u.sampleWeight.value=1/sampleIndex;
    r.autoClear=sampleIndex===1;
    try { r.render(this.quad, this.screen); }
    finally { r.autoClear=true; }
  }

  dispose() {
    ++this.generation;
    for(const room of this.visited.values())release(room);
    this.visited.clear();
    release(this.active);
    this.previous?.dispose();
    this.target?.dispose();
    this.silhouette.dispose();
    this.bounce.dispose();
    this.bloom.dispose();
    this.quad.material.dispose();
    this.quad.geometry.dispose();
  }
}
